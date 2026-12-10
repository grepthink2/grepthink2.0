"""Office hours: ``/api/classes/{class_id}/office-hours`` and ``/api/office-hours/{id}``.

The class instructor and the class TAs post weekly slots as themselves; everyone in the class reads
them; the host edits a slot and calls off single weeks; the host or the class instructor removes
one. A slot named by id answers 404 to someone with no tie to its class, and 403 to someone in the
class who may not do the action.

One class at a school on UTC-8 (``Etc/GMT+8``), term Mon Sep 28 to Fri Dec 4. The clock reads
Tue Nov 10, noon at the school.

* OH_TA: TA's, Mondays 1 PM for an hour in BE 312. Called off Nov 2 (past), Nov 16 and Nov 23.
* OH_INSTR: the instructor's, Fridays 10 AM for 30 minutes on Zoom.
* OH_OTHER: OTHER_TA's, in another class.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core import authz
from app.core.errors import DatabaseError
from app.office_hours import controller
from app.office_hours.models import CancellationsUpdate, OfficeHoursCreate, OfficeHoursUpdate
from tests.conftest import make_token
from tests.fake_supabase import FakeSupabase
from tests.office_hours_support import RELATIONS, office_hours_row

SCHOOL = "00000000-0000-4000-8000-0000000000e8"
INSTR = "10000000-0000-0000-0000-000000000001"
OTHER_INSTR = "10000000-0000-0000-0000-000000000002"
TA = "20000000-0000-0000-0000-000000000001"
TA2 = "20000000-0000-0000-0000-000000000002"
OTHER_TA = "20000000-0000-0000-0000-000000000009"  # a TA of OTHER_CLASS only
S1 = "30000000-0000-0000-0000-000000000001"
OUTSIDER = "40000000-0000-0000-0000-000000000001"
CLASS = "c0000000-0000-0000-0000-000000000001"
OTHER_CLASS = "c0000000-0000-0000-0000-000000000002"
MISSING_CLASS = "c0000000-0000-0000-0000-00000000dead"
OH_TA = "f0000000-0000-0000-0000-000000000001"
OH_INSTR = "f0000000-0000-0000-0000-000000000002"
OH_OTHER = "f0000000-0000-0000-0000-000000000003"
OH_MISSING = "f0000000-0000-0000-0000-00000000dead"

NOW = datetime(2026, 11, 10, 20, tzinfo=UTC)  # Tue Nov 10, noon at the school
NAMES = {INSTR: "Ines", OTHER_INSTR: "Omar", TA: "Tara", TA2: "Theo", OTHER_TA: "Olga", S1: "Sam"}


@pytest.fixture
def db(monkeypatch):
    from app.institutions import controller as institutions

    school = {"id": SCHOOL, "name": "Test U", "timezone": "Etc/GMT+8", "email_domains": []}
    monkeypatch.setattr(institutions, "_cache", (float("inf"), [school]))
    term = {"term": "fall", "start_date": "2026-09-28", "end_date": "2026-12-04"}
    fake = FakeSupabase(
        relations=RELATIONS,
        profiles=[
            {
                "id": uid,
                "email": f"{name.lower()}@ucsc.edu",
                "first_name": name,
                "last_name": "Lee",
                "image_url": None,
            }
            for uid, name in NAMES.items()
        ],
        classes=[
            {"id": CLASS, "created_by": INSTR, "institution_id": SCHOOL, **term},
            {"id": OTHER_CLASS, "created_by": OTHER_INSTR, "institution_id": SCHOOL, **term},
        ],
        class_enrollments=[
            {"id": "e1", "class_id": CLASS, "user_id": TA, "enrollment_role": "ta"},
            {"id": "e2", "class_id": CLASS, "user_id": TA2, "enrollment_role": "ta"},
            {"id": "e3", "class_id": CLASS, "user_id": S1, "enrollment_role": "student"},
            {"id": "e4", "class_id": OTHER_CLASS, "user_id": OTHER_TA, "enrollment_role": "ta"},
        ],
        office_hours=[
            office_hours_row(OH_INSTR, CLASS, INSTR, "friday", "10:00:00", minutes=30)
            | {"zoom_url": "https://ucsc.zoom.us/j/oh"},
            office_hours_row(
                OH_TA, CLASS, TA, "monday", "13:00:00", location="BE 312", note="Bring questions"
            ),
            office_hours_row(OH_OTHER, OTHER_CLASS, OTHER_TA, "tuesday", "09:00:00", location="E2"),
        ],
        office_hour_cancellations=[
            {"office_hour_id": OH_TA, "day": "2026-11-02"},
            {"office_hour_id": OH_TA, "day": "2026-11-16"},
            {"office_hour_id": OH_TA, "day": "2026-11-23"},
        ],
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    monkeypatch.setattr("app.assignments.deadlines.now_utc", lambda: NOW)
    return fake


def _as(user_id: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(sub=user_id)}"}


def _slot(db: FakeSupabase, oid: str) -> dict:
    return next(r for r in db.rows("office_hours") if r["id"] == oid)


def _cancelled(db: FakeSupabase, oid: str) -> list[str]:
    return sorted(
        c["day"] for c in db.rows("office_hour_cancellations") if c["office_hour_id"] == oid
    )


def _person(uid: str, role: str, *, you: bool = False) -> dict:
    return {"id": uid, "name": f"{NAMES[uid]} Lee", "avatar_url": None, "you": you, "role": role}


def _occurrence(day: str, starts_at: str, ends_at: str, cancelled: bool = False) -> dict:
    return {"day": day, "starts_at": starts_at, "ends_at": ends_at, "cancelled": cancelled}


def _writes(db: FakeSupabase) -> list[dict]:
    return [q for q in db.queries if q["op"] in {"insert", "update", "upsert", "delete"}]


def _refused(fn, status: int, detail: str, db: FakeSupabase) -> None:
    with pytest.raises(HTTPException) as caught:
        fn()
    assert (caught.value.status_code, caught.value.detail) == (status, detail)
    assert _writes(db) == []


def _new(**fields) -> OfficeHoursCreate:
    fields.setdefault("day_of_week", "wednesday")
    fields.setdefault("start_time", "15:30")
    fields.setdefault("location", "BE 105")
    return OfficeHoursCreate(**fields)


TA_SLOT = {
    "id": OH_TA,
    "class_id": CLASS,
    "host": _person(TA, "TA"),
    "day_of_week": "monday",
    "start_time": "13:00",
    "duration_minutes": 60,
    "location": "BE 312",
    "zoom_url": None,
    "note": "Bring questions",
    "cancelled_days": ["2026-11-16", "2026-11-23"],  # Nov 2 is before today
    "occurrences": [
        _occurrence("2026-11-16", "2026-11-16T21:00:00+00:00", "2026-11-16T22:00:00+00:00", True),
        _occurrence("2026-11-23", "2026-11-23T21:00:00+00:00", "2026-11-23T22:00:00+00:00", True),
        _occurrence("2026-11-30", "2026-11-30T21:00:00+00:00", "2026-11-30T22:00:00+00:00"),
    ],
    "updated_at": "2026-09-20T18:00:00+00:00",
}


# ------------------------------------------------------------------------ reading ----


def test_everyone_in_the_class_reads_every_hosts_slots_by_day_in_three_reads(db):
    out = controller.list_office_hours(CLASS, S1)

    assert [slot["id"] for slot in out["office_hours"]] == [OH_TA, OH_INSTR]  # Monday, Friday
    assert out["office_hours"][0] == TA_SLOT
    instr = out["office_hours"][1]
    assert instr["host"] == _person(INSTR, "Instructor")
    assert (instr["zoom_url"], instr["location"], instr["cancelled_days"]) == (
        "https://ucsc.zoom.us/j/oh",
        None,
        [],
    )
    assert [o["day"] for o in instr["occurrences"]] == [
        "2026-11-13",
        "2026-11-20",
        "2026-11-27",
        "2026-12-04",  # the term's last day
    ]
    assert db.executes == 3  # the class, the caller's enrollment, the slots with their embeds


def test_the_list_over_http(client: TestClient, db):
    response = client.get(f"/api/classes/{CLASS}/office-hours", headers=_as(S1))
    assert response.status_code == 200
    assert response.json()["office_hours"][0] == TA_SLOT


@pytest.mark.parametrize("caller", [INSTR, TA, TA2, S1])
def test_the_instructor_and_everyone_enrolled_read_the_list(db, caller):
    out = controller.list_office_hours(CLASS, caller)
    assert len(out["office_hours"]) == 2
    mine = [slot for slot in out["office_hours"] if slot["host"]["you"]]
    assert [slot["id"] for slot in mine] == {INSTR: [OH_INSTR], TA: [OH_TA]}.get(caller, [])


@pytest.mark.parametrize(
    ("caller", "class_id", "status", "detail"),
    [
        (S1, MISSING_CLASS, 404, authz.CLASS_NOT_FOUND),
        (OUTSIDER, CLASS, 403, authz.NOT_CLASS_MEMBER),
        (OTHER_INSTR, CLASS, 403, authz.NOT_CLASS_MEMBER),
        (OTHER_TA, CLASS, 403, authz.NOT_CLASS_MEMBER),
    ],
)
def test_who_may_not_read_the_list(db, caller, class_id, status, detail):
    _refused(lambda: controller.list_office_hours(class_id, caller), status, detail, db)


def test_a_slot_that_ends_before_its_class_starts_meeting_has_no_occurrences(db):
    db.rows("classes")[0]["start_date"] = None
    out = controller.list_office_hours(CLASS, S1)
    assert [slot["occurrences"] for slot in out["office_hours"]] == [[], []]


# ------------------------------------------------------------------------ posting ----


@pytest.mark.parametrize(("host", "role"), [(TA2, "TA"), (INSTR, "Instructor")])
def test_a_ta_or_the_instructor_posts_office_hours_as_themselves(db, host, role):
    out = controller.create_office_hours(
        CLASS, host, _new(day_of_week=" Wednesday ", note="  Drop in  ")
    )

    stored = db.rows("office_hours")[-1]
    assert stored == {
        "id": out["id"],
        "class_id": CLASS,
        "host_id": host,
        "day_of_week": "wednesday",
        "start_time": "15:30",
        "duration_minutes": 60,
        "location": "BE 105",
        "zoom_url": None,
        "note": "Drop in",
        "created_at": NOW.isoformat(),
        "updated_at": NOW.isoformat(),
    }
    json.dumps(stored)  # a time or an id object would fail on its way to PostgREST
    assert out["host"] == _person(host, role, you=True)
    assert out["start_time"] == "15:30"
    # Wednesdays from tomorrow (Nov 11) through the term, at 3:30 PM at the school.
    assert [o["starts_at"] for o in out["occurrences"]][:2] == [
        "2026-11-11T23:30:00+00:00",
        "2026-11-18T23:30:00+00:00",
    ]
    assert db.executes == 4  # the class, the enrollment and the host's slots at once; the insert


def test_the_host_is_the_caller_whatever_the_body_says(client: TestClient, db):
    response = client.post(
        f"/api/classes/{CLASS}/office-hours",
        json={"day_of_week": "monday", "start_time": "09:00", "location": "BE 1", "host_id": TA},
        headers=_as(TA2),
    )
    assert response.status_code == 201
    assert db.rows("office_hours")[-1]["host_id"] == TA2
    assert response.json()["host"]["id"] == TA2


@pytest.mark.parametrize(
    ("caller", "class_id", "status", "detail"),
    [
        (S1, CLASS, 403, controller.ONLY_STAFF_POST),
        (OUTSIDER, CLASS, 403, authz.NOT_CLASS_MEMBER),
        (OTHER_TA, CLASS, 403, authz.NOT_CLASS_MEMBER),
        (OTHER_INSTR, CLASS, 403, authz.NOT_CLASS_MEMBER),
        (TA, MISSING_CLASS, 404, authz.CLASS_NOT_FOUND),
    ],
)
def test_who_may_not_post(db, caller, class_id, status, detail):
    _refused(lambda: controller.create_office_hours(class_id, caller, _new()), status, detail, db)


def test_a_host_holds_at_most_ten_slots_in_a_class(db):
    for k in range(9):  # TA holds OH_TA already: nine more make ten
        controller.create_office_hours(CLASS, TA, _new(start_time=f"{8 + k:02d}:00"))
    db.reset_counter()
    _refused(
        lambda: controller.create_office_hours(CLASS, TA, _new()), 409, controller.TOO_MANY, db
    )
    # Another host's slots, and the host's in another class, do not count.
    db.rows("office_hours").extend(
        office_hours_row(f"x-{k}", OTHER_CLASS, TA2, "monday", "09:00:00") for k in range(10)
    )
    controller.create_office_hours(CLASS, TA2, _new())


# ----------------------------------------------------------------- what a slot holds ----


@pytest.mark.parametrize(
    ("fields", "message"),
    [
        ({"day_of_week": "someday"}, "day_of_week"),
        ({"start_time": "25:00"}, "start_time"),
        ({"start_time": "15:30:15"}, "hours and minutes"),
        ({"start_time": "15:30+02:00"}, "campus time"),
        ({"duration_minutes": 10}, "duration_minutes"),
        ({"duration_minutes": 241}, "duration_minutes"),
        ({"location": "x" * 121}, "location"),
        ({"note": "x" * 501}, "note"),
        ({"zoom_url": "http://ucsc.zoom.us/j/1"}, "full link"),
        ({"zoom_url": "javascript:alert(1)"}, "full link"),
        ({"zoom_url": "https:ucsc.zoom.us"}, "full link"),
        ({"zoom_url": "https://ucsc.zoom.us/j/1 2"}, "spaces"),
        ({"zoom_url": "https://ucsc.zoom.us/" + "x" * 480}, "zoom_url"),
    ],
)
def test_what_a_new_slot_may_not_be(fields, message):
    with pytest.raises(ValidationError) as caught:
        _new(**fields)
    assert message in str(caught.value)


def test_a_zoom_link_alone_is_a_place_and_blank_text_is_none():
    slot = _new(location="", zoom_url=" https://ucsc.zoom.us/j/1 ", note=" ", duration_minutes=240)
    assert (slot.location, slot.zoom_url, slot.note) == (None, "https://ucsc.zoom.us/j/1", None)


@pytest.mark.parametrize("place", [{}, {"location": "   ", "zoom_url": ""}])
def test_a_slot_without_a_place_is_a_422_before_anything_is_read(client: TestClient, db, place):
    response = client.post(
        f"/api/classes/{CLASS}/office-hours",
        json={"day_of_week": "monday", "start_time": "09:00", **place},
        headers=_as(TA),
    )
    # The same plain detail an edit answers, so the form shows it either way.
    assert (response.status_code, response.json()["detail"]) == (422, controller.PLACE_REQUIRED)
    assert db.executes == 0


def test_an_edit_that_leaves_no_place_answers_the_same_detail_over_http(client: TestClient, db):
    response = client.patch(
        f"/api/office-hours/{OH_INSTR}", json={"zoom_url": None}, headers=_as(INSTR)
    )
    assert (response.status_code, response.json()["detail"]) == (422, controller.PLACE_REQUIRED)


def test_a_zoom_link_keeps_its_path_and_gets_a_lower_case_scheme():
    # urlsplit reads the scheme in any case; the table's CHECK wants "https://".
    slot = _new(location=None, zoom_url="HTTPS://ucsc.zoom.us/j/AbC?pwd=XyZ")
    assert slot.zoom_url == "https://ucsc.zoom.us/j/AbC?pwd=XyZ"
    assert OfficeHoursUpdate(zoom_url="Https://z.example/J").zoom_url == "https://z.example/J"


@pytest.mark.parametrize("field", ["day_of_week", "start_time", "duration_minutes"])
def test_an_edit_cannot_clear_the_day_the_time_or_the_length(field):
    with pytest.raises(ValidationError):
        OfficeHoursUpdate(**{field: None})


# ------------------------------------------------------------------------ editing ----


def test_the_host_moves_their_slot_in_two_round_trips(db):
    out = controller.update_office_hours(
        OH_TA, TA, OfficeHoursUpdate(start_time="14:15", duration_minutes=45)
    )
    assert (out["start_time"], out["duration_minutes"]) == ("14:15", 45)
    assert out["occurrences"][0] == _occurrence(
        "2026-11-16", "2026-11-16T22:15:00+00:00", "2026-11-16T23:00:00+00:00", True
    )
    assert out["updated_at"] == NOW.isoformat()
    assert (_slot(db, OH_TA)["start_time"], _slot(db, OH_TA)["updated_at"]) == (
        "14:15",
        NOW.isoformat(),
    )
    # Same day of the week: every cancellation stays.
    assert _cancelled(db, OH_TA) == ["2026-11-02", "2026-11-16", "2026-11-23"]
    assert db.executes == 2  # the slot with its class, host and cancellations; the update


def test_a_new_day_of_the_week_drops_the_cancellations_from_today_on(db):
    out = controller.update_office_hours(OH_TA, TA, OfficeHoursUpdate(day_of_week="thursday"))
    assert _cancelled(db, OH_TA) == ["2026-11-02"]  # the past one stays as it was
    assert out["cancelled_days"] == []
    assert [o["day"] for o in out["occurrences"]][:2] == ["2026-11-12", "2026-11-19"]
    assert not any(o["cancelled"] for o in out["occurrences"])
    assert db.executes == 3


def test_the_place_can_change_as_long_as_one_remains(db):
    out = controller.update_office_hours(
        OH_TA, TA, OfficeHoursUpdate(location=None, zoom_url="https://ucsc.zoom.us/j/9")
    )
    assert (out["location"], out["zoom_url"]) == (None, "https://ucsc.zoom.us/j/9")
    db.reset_counter()
    _refused(
        lambda: controller.update_office_hours(OH_INSTR, INSTR, OfficeHoursUpdate(zoom_url="")),
        422,
        "Give a room or a Zoom link",
        db,
    )
    assert _slot(db, OH_INSTR)["zoom_url"] == "https://ucsc.zoom.us/j/oh"


def test_an_edit_cannot_move_a_slot_to_another_class_or_host(client: TestClient, db):
    response = client.patch(
        f"/api/office-hours/{OH_TA}",
        json={"note": "Moved", "class_id": OTHER_CLASS, "host_id": TA2},
        headers=_as(TA),
    )
    assert response.status_code == 200
    stored = _slot(db, OH_TA)
    assert (stored["class_id"], stored["host_id"], stored["note"]) == (CLASS, TA, "Moved")
    assert (response.json()["class_id"], response.json()["host"]["id"]) == (CLASS, TA)


def test_an_edit_that_names_no_field_is_400_before_anything_is_read(client: TestClient, db):
    response = client.patch(f"/api/office-hours/{OH_TA}", json={}, headers=_as(TA))
    assert (response.status_code, response.json()["detail"]) == (400, controller.NOTHING_TO_UPDATE)
    assert db.executes == 0


@pytest.mark.parametrize(
    ("caller", "oid", "status", "detail"),
    [
        (TA2, OH_TA, 403, controller.ONLY_HOST),  # another TA of the class
        (INSTR, OH_TA, 403, controller.ONLY_HOST),  # the instructor removes, never edits
        (S1, OH_TA, 403, controller.ONLY_HOST),
        (OUTSIDER, OH_TA, 404, controller.NOT_FOUND),
        (OTHER_TA, OH_TA, 404, controller.NOT_FOUND),  # a slot of a class they are not in
        (OTHER_INSTR, OH_TA, 404, controller.NOT_FOUND),
        (TA, OH_MISSING, 404, controller.NOT_FOUND),
    ],
)
def test_who_may_not_edit(db, caller, oid, status, detail):
    _refused(
        lambda: controller.update_office_hours(oid, caller, OfficeHoursUpdate(note="x")),
        status,
        detail,
        db,
    )


# ----------------------------------------------------------------------- removing ----


@pytest.mark.parametrize("caller", [TA, INSTR])
def test_the_host_or_the_class_instructor_removes_a_slot(client: TestClient, db, caller):
    response = client.delete(f"/api/office-hours/{OH_TA}", headers=_as(caller))
    assert response.status_code == 204
    assert [r["id"] for r in db.rows("office_hours")] == [OH_INSTR, OH_OTHER]
    assert db.executes == 2  # the slot, the delete (its cancellations go by the foreign key)


@pytest.mark.parametrize(
    ("caller", "oid", "status", "detail"),
    [
        (TA2, OH_TA, 403, controller.ONLY_HOST_OR_INSTRUCTOR_REMOVES),
        (TA, OH_INSTR, 403, controller.ONLY_HOST_OR_INSTRUCTOR_REMOVES),
        (S1, OH_TA, 403, controller.ONLY_HOST_OR_INSTRUCTOR_REMOVES),
        (OTHER_INSTR, OH_TA, 404, controller.NOT_FOUND),
        (OUTSIDER, OH_TA, 404, controller.NOT_FOUND),
        (INSTR, OH_OTHER, 404, controller.NOT_FOUND),  # another class's slot
        (INSTR, OH_MISSING, 404, controller.NOT_FOUND),
    ],
)
def test_who_may_not_remove(db, caller, oid, status, detail):
    _refused(lambda: controller.delete_office_hours(oid, caller), status, detail, db)


# ------------------------------------------------------------------- cancelled dates ----


def test_the_host_sets_the_cancelled_dates_in_one_request(client: TestClient, db):
    # Restore Nov 23, keep Nov 16, call off Nov 30.
    response = client.put(
        f"/api/office-hours/{OH_TA}/cancellations",
        json={"days": ["2026-11-30", "2026-11-16", "2026-11-30"]},
        headers=_as(TA),
    )
    assert response.status_code == 200
    out = response.json()
    assert out["cancelled_days"] == ["2026-11-16", "2026-11-30"]
    assert [(o["day"], o["cancelled"]) for o in out["occurrences"]] == [
        ("2026-11-16", True),
        ("2026-11-23", False),
        ("2026-11-30", True),
    ]
    assert _cancelled(db, OH_TA) == ["2026-11-02", "2026-11-16", "2026-11-30"]
    assert db.executes == 3  # the slot, one delete, one upsert
    json.dumps(db.rows("office_hour_cancellations"))


def _stale(db: FakeSupabase) -> None:
    """Cancelled days that are no longer meetings of OH_TA: a Tuesday from before its day changed,
    and a Monday past the term's last day."""
    db.rows("office_hour_cancellations").extend(
        [
            {"office_hour_id": OH_TA, "day": "2026-11-17"},
            {"office_hour_id": OH_TA, "day": "2026-12-07"},
        ]
    )


def test_the_slot_shows_only_cancelled_days_that_are_meetings(db):
    _stale(db)
    out = controller.list_office_hours(CLASS, TA)["office_hours"]
    assert next(o for o in out if o["id"] == OH_TA)["cancelled_days"] == [
        "2026-11-16",
        "2026-11-23",
    ]


def test_a_stale_cancelled_day_does_not_block_a_save_and_is_cleared(db):
    _stale(db)
    out = controller.set_cancellations(
        OH_TA, TA, CancellationsUpdate(days=["2026-11-16", "2026-11-30"])
    )
    assert out["cancelled_days"] == ["2026-11-16", "2026-11-30"]
    assert _cancelled(db, OH_TA) == ["2026-11-02", "2026-11-16", "2026-11-30"]
    assert db.executes == 3  # the slot, one delete, one upsert


def test_only_the_days_being_added_must_be_meetings(db):
    _stale(db)
    # Nov 17 is cancelled already: sending it back is no error, and it is not shown.
    out = controller.set_cancellations(
        OH_TA, TA, CancellationsUpdate(days=["2026-11-16", "2026-11-17"])
    )
    assert out["cancelled_days"] == ["2026-11-16"]


def test_a_week_called_off_twice_at_once_is_stored_once(db, monkeypatch):
    load = controller._load

    def load_then_race(client, oid):
        row = load(client, oid)
        # Another request calls off Nov 30 after this one read the slot.
        db.rows("office_hour_cancellations").append({"office_hour_id": OH_TA, "day": "2026-11-30"})
        return row

    monkeypatch.setattr(controller, "_load", load_then_race)
    out = controller.set_cancellations(
        OH_TA, TA, CancellationsUpdate(days=["2026-11-16", "2026-11-23", "2026-11-30"])
    )
    assert out["cancelled_days"] == ["2026-11-16", "2026-11-23", "2026-11-30"]
    assert _cancelled(db, OH_TA) == ["2026-11-02", "2026-11-16", "2026-11-23", "2026-11-30"]


def test_no_days_restores_every_upcoming_week_and_leaves_the_past(db):
    out = controller.set_cancellations(OH_TA, TA, CancellationsUpdate(days=[]))
    assert out["cancelled_days"] == []
    assert _cancelled(db, OH_TA) == ["2026-11-02"]
    assert db.executes == 2  # the slot, one delete


def test_the_same_set_again_writes_nothing(db):
    controller.set_cancellations(OH_TA, TA, CancellationsUpdate(days=["2026-11-16", "2026-11-23"]))
    assert _writes(db) == []


def test_todays_meeting_can_be_called_off(db, monkeypatch):
    monkeypatch.setattr(
        "app.assignments.deadlines.now_utc", lambda: datetime(2026, 11, 13, 19, tzinfo=UTC)
    )  # Friday at 11 AM: the 10 AM meeting has started
    out = controller.set_cancellations(OH_INSTR, INSTR, CancellationsUpdate(days=["2026-11-13"]))
    assert out["cancelled_days"] == ["2026-11-13"]


@pytest.mark.parametrize(
    "day",
    [
        "2026-11-17",  # a Tuesday: not this slot's day
        "2026-11-09",  # a Monday before today
        "2026-11-02",  # cancelled already, but in the past
        "2026-12-07",  # a Monday after the term's last day
    ],
)
def test_a_day_that_is_not_an_upcoming_meeting_is_a_422(db, day):
    _refused(
        lambda: controller.set_cancellations(
            OH_TA, TA, CancellationsUpdate(days=["2026-11-30", day])
        ),
        422,
        controller.NOT_AN_UPCOMING_DAY,
        db,
    )


@pytest.mark.parametrize(
    ("caller", "status", "detail"),
    [
        (INSTR, 403, controller.ONLY_HOST),
        (TA2, 403, controller.ONLY_HOST),
        (S1, 403, controller.ONLY_HOST),
        (OTHER_TA, 404, controller.NOT_FOUND),
    ],
)
def test_only_the_host_calls_off_a_week(db, caller, status, detail):
    _refused(
        lambda: controller.set_cancellations(OH_TA, caller, CancellationsUpdate(days=[])),
        status,
        detail,
        db,
    )


def test_a_request_names_at_most_sixty_days():
    with pytest.raises(ValidationError):
        CancellationsUpdate(days=[f"2026-01-{d:02d}" for d in range(1, 32)] * 2)


# --------------------------------------------------------------- when a TA steps down ----


def test_demoting_a_ta_removes_their_office_hours_in_that_class_before_the_role_flips(db):
    from app.tas import controller as tas

    db.rows("office_hours").append(
        office_hours_row("oh-ta-elsewhere", OTHER_CLASS, TA, "monday", "09:00:00", location="E2")
    )
    tas.demote_ta(INSTR, CLASS, TA)

    assert {r["id"] for r in db.rows("office_hours")} == {OH_INSTR, OH_OTHER, "oh-ta-elsewhere"}
    ops = [(q["table"], q["op"]) for q in db.queries if q["op"] != "select"]
    assert ops.index(("office_hours", "delete")) < ops.index(("class_enrollments", "update"))


def test_a_ta_who_leaves_the_class_keeps_no_office_hours_there(db):
    from app.classes import controller as classes

    db.rows("projects")
    classes.leave_class(CLASS, TA)
    assert {r["id"] for r in db.rows("office_hours")} == {OH_INSTR, OH_OTHER}


@pytest.mark.parametrize("pg_code", ["PGRST205", "42P01"])
def test_demoting_a_ta_works_before_the_office_hours_table_exists(db, monkeypatch, pg_code):
    from app.tas import controller as tas

    real_execute = type(db.table("office_hours")).execute

    def execute(query):
        if query._table == "office_hours":
            query._record()
            raise DatabaseError(
                operation="write", target="office_hours", pg_code=pg_code, pg_message="missing"
            )
        return real_execute(query)

    monkeypatch.setattr(type(db.table("office_hours")), "execute", execute)
    tas.demote_ta(INSTR, CLASS, TA)
    assert next(e for e in db.rows("class_enrollments") if e["user_id"] == TA)[
        "enrollment_role"
    ] == ("student")
