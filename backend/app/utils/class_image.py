"""
A class's own image in Supabase Storage: what file is accepted, and storing and deleting one.

The files share the public ``class`` bucket with the generated banners (``class_banner.py``), each
in its class's folder.
"""

import logging
import re
from urllib.parse import urlsplit
from uuid import uuid4

from app.utils.class_banner import STORAGE_BUCKET

logger = logging.getLogger(__name__)

#: The web client sends a JPEG of at most 1200 x 400, far below this.
MAX_IMAGE_BYTES = 2 * 1024 * 1024

_CONTENT_TYPES = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp"}
#: The names :func:`store` gives. The generated ``banner.svg`` is not one, so it is never deleted.
_STORED_NAME = re.compile(r"[0-9a-f]{32}\.(?:jpg|png|webp)")


def image_extension(data: bytes) -> str | None:
    """``jpg``, ``png`` or ``webp`` by the file's first bytes, ``None`` for anything else.

    A file's name and declared type are the sender's word, so neither is read. SVG is left out: it
    can carry scripts.
    """
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def store(client, class_id: str, data: bytes, extension: str) -> str:
    """Store the image and return its public URL. Raises when Storage refuses it.

    Every image gets a new name, so no browser or CDN goes on showing the one before it.
    """
    path = f"{class_id}/{uuid4().hex}.{extension}"
    bucket = client.storage.from_(STORAGE_BUCKET)
    bucket.upload(path=path, file=data, file_options={"content-type": _CONTENT_TYPES[extension]})
    return bucket.get_public_url(path)


def delete_stored(client, class_id: str, url: str | None) -> None:
    """Delete the image at ``url`` when :func:`store` put it there for this class.

    Any other address (no image, the generated banner, another class's file) is left alone. A
    failure is logged and leaves an unused file.
    """
    folder, _, name = urlsplit(url or "").path.rpartition("/")
    if not folder.endswith(f"/{STORAGE_BUCKET}/{class_id}") or not _STORED_NAME.fullmatch(name):
        return
    try:
        client.storage.from_(STORAGE_BUCKET).remove([f"{class_id}/{name}"])
    except Exception:
        logger.exception("Failed to delete an old class image | class_id=%s", class_id)
