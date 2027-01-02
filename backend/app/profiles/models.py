"""
Profile request/response models
"""

from typing import Annotated

from pydantic import AfterValidator, BaseModel

from app.forms.blocks import is_storable

# As the database counts them: ``char_length`` in the CHECKs of ``profiles``, which is code points.
BIO_MAX = 500
LOCATION_MAX = 100


def _plain_text(text: str, limit: int) -> str | None:
    """``text`` without the space around it, or None when nothing is left."""
    if not is_storable(text):
        raise ValueError("has a character that can't be saved")
    text = text.strip()
    if len(text) > limit:
        raise ValueError(f"must be {limit} characters or fewer")
    return text or None


def _bio(text: str | None) -> str | None:
    """A bio keeps its line breaks, each as one newline."""
    if text is None:
        return None
    return _plain_text(text.replace("\r\n", "\n").replace("\r", "\n"), BIO_MAX)


def _location(text: str | None) -> str | None:
    """A location is one line."""
    return None if text is None else _plain_text(" ".join(text.split()), LOCATION_MAX)


class ProfileUpdateRequest(BaseModel):
    first_name: str | None = None
    last_name: str | None = None
    linkedin: str | None = None
    github: str | None = None
    image_url: str | None = None
    edu_email: str | None = None
    bio: Annotated[str | None, AfterValidator(_bio)] = None
    location: Annotated[str | None, AfterValidator(_location)] = None


class SendEduVerificationRequest(BaseModel):
    edu_email: str


class VerifyEduEmailRequest(BaseModel):
    edu_email: str
    code: str
