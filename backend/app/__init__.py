"""
GrepThink 2.0 Backend Application
"""

import logging

# Both HTTP clients log every address they request at INFO, and an address can hold what a log must
# not: the email somebody is looked up by, a team's repository, a chat webhook's token. Set here
# because every way into the app (the server, Vercel's entrypoint, a script, a test) imports this
# package first. httpx is the database's client (supabase-py), httpx2 the one our own calls and the
# MCP SDK use.
for _name in ("httpx", "httpx2"):
    logging.getLogger(_name).setLevel(logging.WARNING)
