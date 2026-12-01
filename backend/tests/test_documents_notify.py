"""Who hears that a team finalized a document, and what the email says (``app.documents.notify``)."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest

from app.core.db import get_client
from app.core.errors import DatabaseUnavailableError
from app.documents import notify
from app.notifications.controller import NOTIFICATION_TYPES
from app.outbox.kinds import RenderContext, get_kind
from tests.documents_support import CLASS, MEETING_TA, PID, REVIEW_TA, SM, documents_db

PROJECT = {"id": PID, "name": "Trailhead", "class_id": CLASS, "assigned_ta_id": MEETING_TA}


@pytest.mark.parametrize(
    ("assigned", "review", "finalizer", "expected"),
    [
        (MEETING_TA, [REVIEW_TA], SM, [MEETING_TA, REVIEW_TA]),
        (MEETING_TA, [MEETING_TA], SM, [MEETING_TA]),  # one TA in both seats hears once
        (MEETING_TA, [REVIEW_TA], MEETING_TA, [REVIEW_TA]),  # never the finalizer
        (MEETING_TA.upper(), [], MEETING_TA, []),  # ids compare in any case
        (None, [], SM, []),
    ],
)
def test_the_recipients_are_the_teams_tas_once_without_the_finalizer(
    assigned, review, finalizer, expected
):
    project = {**PROJECT, "assigned_ta_id": assigned}
    assert notify.recipients(project, review, finalizer) == expected


def test_a_team_without_tas_costs_one_wave_of_reads_and_tells_nobody(monkeypatch):
    db = documents_db(monkeypatch, project_review_tas=[])
    notify.notify_finalized(
        get_client(),
        project={**PROJECT, "assigned_ta_id": None},
        document_id="d1",
        document_title="Release summary",
        revision=1,
        finalizer_id=SM,
    )
    # The Review TAs and the class, side by side; nothing after them.
    assert db.executes == 2
    assert db.rows("notifications") == [] and db.rows("email_outbox") == []


def test_a_ta_without_an_email_address_is_told_in_the_app_only(monkeypatch):
    db = documents_db(monkeypatch)
    next(p for p in db.rows("profiles") if p["id"] == REVIEW_TA)["email"] = None

    notify.notify_finalized(
        get_client(),
        project=PROJECT,
        document_id="d1",
        document_title="Release summary",
        revision=3,
        finalizer_id=SM,
    )

    assert sorted(n["user_id"] for n in db.rows("notifications")) == sorted([MEETING_TA, REVIEW_TA])
    assert [e["user_id"] for e in db.rows("email_outbox")] == [MEETING_TA]


def test_a_retried_notice_names_the_same_keys(monkeypatch):
    """The outbox turns away a dedupe key it holds (its unique key, an upsert that ignores duplicates):
    a second notice of one revision names the same keys, so it queues nothing new."""
    documents_db(monkeypatch)
    queued: list[list[str]] = []

    def enqueue(client, rows, **options):
        queued.append(sorted(row.dedupe_key for row in rows))

    monkeypatch.setattr("app.outbox.controller.enqueue", enqueue)
    for _ in range(2):
        notify.notify_finalized(
            get_client(),
            project=PROJECT,
            document_id="d1",
            document_title="Release summary",
            revision=3,
            finalizer_id=SM,
        )
    assert (
        queued
        == [
            sorted(
                [f"document_finalized:d1:3:{MEETING_TA}", f"document_finalized:d1:3:{REVIEW_TA}"]
            )
        ]
        * 2
    )


def _payloads(db) -> dict[str, dict]:
    return {row["user_id"]: row["payload"] for row in db.rows("email_outbox")}


def test_each_ta_gets_a_payload_of_their_own_that_says_which_ta_they_are(monkeypatch):
    db = documents_db(monkeypatch)
    monkeypatch.setattr(notify, "_now", lambda: datetime(2026, 10, 10, 6, 59, tzinfo=UTC))

    notify.notify_finalized(
        get_client(),
        project=PROJECT,
        document_id="d1",
        document_title="Sprint 2 report",
        document_kind="Sprint report",
        revision=3,
        finalizer_id=SM,
    )

    payloads = _payloads(db)
    assert set(payloads) == {MEETING_TA, REVIEW_TA}
    assert payloads[MEETING_TA]["recipient_role"] == "meeting_ta"
    assert payloads[REVIEW_TA]["recipient_role"] == "review_ta"
    shared = {key: value for key, value in payloads[MEETING_TA].items() if key != "recipient_role"}
    assert shared == {k: v for k, v in payloads[REVIEW_TA].items() if k != "recipient_role"}
    assert shared["project_name"] == "Trailhead"
    assert shared["document_title"] == "Sprint 2 report"
    assert shared["document_kind"] == "Sprint report"
    assert shared["link"].endswith(f"/app/projects/{PID}/documents/d1")
    assert shared["finalized_at"] == "2026-10-10T06:59:00+00:00"
    assert shared["timezone"] == "America/Los_Angeles"
    # Everything in a payload is a string: the outbox stores it as JSON.
    assert all(isinstance(value, str) for value in payloads[MEETING_TA].values())


def test_a_ta_in_both_seats_reads_as_the_meeting_ta(monkeypatch):
    db = documents_db(monkeypatch, project_review_tas=[{"project_id": PID, "user_id": MEETING_TA}])
    notify.notify_finalized(
        get_client(),
        project=PROJECT,
        document_id="d1",
        document_title="Release summary",
        revision=1,
        finalizer_id=SM,
    )
    assert _payloads(db)[MEETING_TA]["recipient_role"] == "meeting_ta"


def test_the_notice_reads_in_two_waves_before_it_writes(monkeypatch):
    db = documents_db(monkeypatch)
    notify.notify_finalized(
        get_client(),
        project=PROJECT,
        document_id="d1",
        document_title="Release summary",
        revision=1,
        finalizer_id=SM,
    )
    reads = [
        q["table"]
        for q in db.queries
        if q["table"] in ("project_review_tas", "classes", "profiles")
    ]
    assert sorted(reads[:2]) == ["classes", "project_review_tas"]
    assert reads[2:] == ["profiles"]


def test_the_queued_email_names_the_team_the_document_and_the_readers_seat(monkeypatch):
    db = documents_db(monkeypatch)
    notify.notify_finalized(
        get_client(),
        project={**PROJECT, "name": "Trail<head>"},
        document_id="d1",
        document_title="Sprint 2 report",
        document_kind="Sprint report",
        revision=3,
        finalizer_id=SM,
    )
    row = next(r for r in db.rows("email_outbox") if r["user_id"] == REVIEW_TA)
    rendered = get_kind("document_finalized").render(
        row["payload"], RenderContext(recipient_email=row["to_email"])
    )
    assert rendered.subject == "Trail<head> finalized Sprint 2 report"
    assert row["payload"]["link"] in rendered.text.splitlines()
    assert "Trail&lt;head&gt;" in rendered.html and "Trail<head>" not in rendered.html
    assert "You got this because you're Trail<head>'s Review TA" in rendered.text
    assert f"Sent to {row['to_email']}" in rendered.text
    assert "Document: Sprint report" in rendered.text


def test_a_line_break_in_a_name_stays_out_of_the_subject():
    rendered = get_kind("document_finalized").render(
        {"project_name": "Trail\nhead", "document_title": "Release summary", "link": "https://x"},
        RenderContext(),
    )
    assert rendered.subject == "Trail head finalized Release summary"


def test_the_email_is_a_transactional_outbox_kind_and_the_notice_a_known_type():
    kind = get_kind("document_finalized")
    assert kind is not None and kind.category is None
    assert "document_finalized" in NOTIFICATION_TYPES


def test_the_notice_goes_out_when_the_schools_cannot_be_read(monkeypatch):
    db = documents_db(monkeypatch)

    def unreadable(_institution_id):
        raise DatabaseUnavailableError(operation="read", target="institutions")

    monkeypatch.setattr(notify, "institution_timezone", unreadable)
    notify.notify_finalized(
        get_client(),
        project=PROJECT,
        document_id="d1",
        document_title="Release summary",
        revision=1,
        finalizer_id=SM,
    )
    assert len(db.rows("notifications")) == 2
    payloads = _payloads(db)
    assert set(payloads) == {MEETING_TA, REVIEW_TA} and "timezone" not in payloads[MEETING_TA]
    rendered = get_kind("document_finalized").render(payloads[MEETING_TA], RenderContext())
    assert " UTC." in rendered.text
