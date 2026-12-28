"""A class's own image: who may change it, which files are accepted, and which stored file goes.

``FakeSupabase`` has no Storage, so a small double records what is uploaded and deleted.
"""

from __future__ import annotations

import pytest
from fastapi import HTTPException

from app.classes import controller as classes
from app.utils import class_image
from tests.conftest import header_for
from tests.fake_supabase import FakeSupabase

INSTR = "10000000-0000-0000-0000-000000000001"
TA = "10000000-0000-0000-0000-000000000002"
STUDENT = "10000000-0000-0000-0000-000000000003"
STRANGER = "10000000-0000-0000-0000-000000000004"
CLASS = "c0000000-0000-0000-0000-000000000001"
OTHER_CLASS = "c0000000-0000-0000-0000-000000000002"
MISSING = "c0000000-0000-0000-0000-000000000009"

PUBLIC = "https://test.supabase.co/storage/v1/object/public/class"
OLD_NAME = "a" * 32 + ".jpg"
OLD = f"{PUBLIC}/{CLASS}/{OLD_NAME}"
BANNER = f"{PUBLIC}/{CLASS}/banner.svg"

JPEG = b"\xff\xd8\xff\xe0 a jpeg"
PNG = b"\x89PNG\r\n\x1a\n a png"
WEBP = b"RIFF\x10\x00\x00\x00WEBP a webp"
SVG = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'


class FakeStorage:
    """The one bucket the code may use: path to (content type, bytes)."""

    def __init__(self):
        self.files: dict[str, tuple[str, bytes]] = {}
        self.fails: set[str] = set()

    def from_(self, bucket: str) -> FakeStorage:
        assert bucket == "class"
        return self

    def upload(self, path: str, file: bytes, file_options: dict) -> None:
        if "upload" in self.fails:
            raise RuntimeError("storage is down")
        assert path not in self.files
        self.files[path] = (file_options["content-type"], file)

    def get_public_url(self, path: str) -> str:
        return f"{PUBLIC}/{path}"

    def remove(self, paths: list[str]) -> None:
        if "remove" in self.fails:
            raise RuntimeError("storage is down")
        for path in paths:
            del self.files[path]


@pytest.fixture
def db(monkeypatch):
    fake = FakeSupabase(
        classes=[
            {"id": CLASS, "created_by": INSTR, "name": "CSE 115A", "image_url": OLD},
            {"id": OTHER_CLASS, "created_by": STRANGER, "name": "CSE 115B", "image_url": None},
        ],
        class_enrollments=[
            {"class_id": CLASS, "user_id": TA, "enrollment_role": "ta"},
            {"class_id": CLASS, "user_id": STUDENT, "enrollment_role": "student"},
        ],
    )
    fake.storage = FakeStorage()
    fake.storage.files = {
        f"{CLASS}/{OLD_NAME}": ("image/jpeg", JPEG),
        f"{CLASS}/banner.svg": ("image/svg+xml", SVG),
        f"{OTHER_CLASS}/{OLD_NAME}": ("image/jpeg", JPEG),
    }
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


def _image_url(db) -> str | None:
    return next(row["image_url"] for row in db.rows("classes") if row["id"] == CLASS)


def _set_image_url(db, url: str | None) -> None:
    next(row for row in db.rows("classes") if row["id"] == CLASS)["image_url"] = url


def _url(class_id: str = CLASS) -> str:
    return f"/api/classes/{class_id}/image"


# ------------------------------------------------------- who


@pytest.mark.parametrize(
    ("caller", "class_id", "status"),
    [(TA, CLASS, 403), (STUDENT, CLASS, 403), (STRANGER, CLASS, 403), (INSTR, MISSING, 404)],
)
def test_only_the_class_instructor_changes_the_image(client, db, caller, class_id, status):
    before = dict(db.storage.files)
    headers = header_for(sub=caller)
    # A file that would be refused too: who is asking is settled first.
    sent = client.post(_url(class_id), files={"file": ("x.svg", SVG)}, headers=headers)
    removed = client.delete(_url(class_id), headers=headers)
    assert (sent.status_code, removed.status_code) == (status, status)
    assert _image_url(db) == OLD
    assert db.storage.files == before


# ------------------------------------------------------- the file


@pytest.mark.parametrize(
    ("data", "extension", "content_type"),
    [(JPEG, "jpg", "image/jpeg"), (PNG, "png", "image/png"), (WEBP, "webp", "image/webp")],
)
def test_an_upload_replaces_the_image_under_a_new_name(client, db, data, extension, content_type):
    # The name and type the browser declares are wrong on purpose: only the content counts.
    res = client.post(
        _url(), files={"file": ("x.svg", data, "image/svg+xml")}, headers=header_for(sub=INSTR)
    )
    assert res.status_code == 200
    url = res.json()["image_url"]
    assert res.json()["id"] == CLASS
    assert _image_url(db) == url
    path = url.removeprefix(f"{PUBLIC}/")
    assert path.startswith(f"{CLASS}/")
    assert path.endswith(f".{extension}")
    assert db.storage.files[path] == (content_type, data)
    # The old file is gone; the generated banner and the other class's file are not.
    assert set(db.storage.files) == {path, f"{CLASS}/banner.svg", f"{OTHER_CLASS}/{OLD_NAME}"}


@pytest.mark.parametrize("data", [SVG, b"", b"GIF89a", b"RIFF\x10\x00\x00\x00WAVE"])
def test_any_other_file_is_refused_whatever_it_is_called(client, db, data):
    res = client.post(
        _url(), files={"file": ("photo.jpg", data, "image/jpeg")}, headers=header_for(sub=INSTR)
    )
    assert (res.status_code, res.json()["detail"]) == (400, "Choose a JPEG, PNG or WebP image.")
    assert _image_url(db) == OLD


def test_the_limit_is_two_megabytes(client, db):
    longest = JPEG.ljust(class_image.MAX_IMAGE_BYTES, b"\0")
    headers = header_for(sub=INSTR)
    assert client.post(_url(), files={"file": longest + b"\0"}, headers=headers).status_code == 413
    assert _image_url(db) == OLD
    assert client.post(_url(), files={"file": longest}, headers=headers).status_code == 200


# ------------------------------------------------------- removing it


def test_removing_the_image_clears_it_and_deletes_the_file(client, db):
    for _ in range(2):  # a second time has nothing to do, and is no error
        res = client.delete(_url(), headers=header_for(sub=INSTR))
        assert (res.status_code, res.json()["image_url"]) == (200, None)
    assert set(db.storage.files) == {f"{CLASS}/banner.svg", f"{OTHER_CLASS}/{OLD_NAME}"}


@pytest.mark.parametrize(
    "url",
    [
        None,
        BANNER,
        f"{PUBLIC}/{OTHER_CLASS}/{OLD_NAME}",
        f"{PUBLIC}/{CLASS}/nested/{OLD_NAME}",
        f"{PUBLIC}/{CLASS}/../{OTHER_CLASS}/{OLD_NAME}",
        f"https://example.org/{OLD_NAME}",
    ],
)
def test_only_a_file_uploaded_for_this_class_is_ever_deleted(db, url):
    _set_image_url(db, url)
    before = dict(db.storage.files)
    classes.remove_class_image(CLASS, INSTR)
    assert db.storage.files == before


# ------------------------------------------------------- when something fails


def test_a_failed_delete_leaves_an_unused_file_and_the_change_stands(db):
    db.storage.fails = {"remove"}
    row = classes.set_class_image(CLASS, PNG, INSTR)
    assert _image_url(db) == row["image_url"] != OLD
    assert f"{CLASS}/{OLD_NAME}" in db.storage.files


def test_a_failed_upload_changes_nothing(db):
    db.storage.fails = {"upload"}
    with pytest.raises(HTTPException) as exc:
        classes.set_class_image(CLASS, PNG, INSTR)
    assert exc.value.status_code == 500
    assert _image_url(db) == OLD
    assert f"{CLASS}/{OLD_NAME}" in db.storage.files


def test_an_update_that_finds_no_class_keeps_the_old_file_and_drops_the_new_one(db, monkeypatch):
    db.storage.files[f"{MISSING}/{OLD_NAME}"] = ("image/jpeg", JPEG)
    before = dict(db.storage.files)
    old = f"{PUBLIC}/{MISSING}/{OLD_NAME}"
    row = {"id": MISSING, "created_by": INSTR, "image_url": old}
    monkeypatch.setattr(classes, "_require_owner", lambda *args, **kwargs: row)
    with pytest.raises(HTTPException) as exc:
        classes.set_class_image(MISSING, PNG, INSTR)
    assert exc.value.status_code == 500
    assert db.storage.files == before


def test_an_update_that_raises_keeps_both_files(db, monkeypatch):
    # The write may have gone through before the connection dropped.
    real_table = db.table

    def table(name):
        query = real_table(name)
        monkeypatch.setattr(query, "update", _raise, raising=False)
        return query

    monkeypatch.setattr(db, "table", table)
    with pytest.raises(ConnectionError):
        classes.set_class_image(CLASS, PNG, INSTR)
    assert f"{CLASS}/{OLD_NAME}" in db.storage.files
    assert len(db.storage.files) == 4


def _raise(*_args, **_kwargs):
    raise ConnectionError("dropped")
