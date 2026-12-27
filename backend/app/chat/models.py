"""Request models for a team's chat connections."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, StrictBool

#: The reminder kinds a team switches on and off, as the API names them.
ToggleName = Literal["ta_meetings", "team_meetings", "final_review", "deadlines", "sprints"]


class ConnectRequest(BaseModel):
    """What the service handed the browser at the end of an install.

    Both are checked by the controller and neither has a shape here: a validation error echoes
    what was sent, and these are credentials while they live.
    """

    code: str | None = None
    state: str | None = None


class UpdateTogglesRequest(BaseModel):
    """``{"toggles": {<name>: bool}}``: the kinds named change, the others stay."""

    toggles: dict[ToggleName, StrictBool]
