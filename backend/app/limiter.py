from fastapi import Request
from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)


def person_or_address(request: Request) -> str:
    """The key for a signed-in route's limit: the caller's user id, or the address without one.

    A campus network can put a whole class behind one address, so a limit counted by address would
    refuse people for what their classmates did. ``verify_supabase_token`` stores the id, and
    slowapi checks a route's limit after its dependencies have run.
    """
    return getattr(request.state, "user_id", None) or get_remote_address(request)
