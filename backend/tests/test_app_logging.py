"""What the app's own log holds, with ``app.main`` loaded as a server loads it.

In a process of its own: pytest puts its handlers on the root logger before the app is imported, so
here the MCP SDK's ``logging.basicConfig`` (INFO, for every logger) would do nothing.
"""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parent.parent
EMAIL = "jane.doe@ucsc.edu"

#: Vercel's runtime sets logging up itself, before it imports the app, with a handler that prints
#: ``record.getMessage()`` and never asks for a formatter.
VERCEL = """
class Handler(logging.Handler):
    def emit(self, record):
        print(record.getMessage(), file=sys.stderr)
logging.basicConfig(level=logging.INFO, handlers=[Handler()], force=True)
"""

SCRIPT = """
import http.server, logging, os, sys, threading
{logging_setup}

class Database(http.server.BaseHTTPRequestHandler):
    asked = []
    def do_GET(self):
        self.asked.append(self.path)
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", "2")
        self.end_headers()
        self.wfile.write(b"[]")
    def log_message(self, *args):
        pass

server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Database)
threading.Thread(target=server.serve_forever, daemon=True).start()
address = f"http://127.0.0.1:{{server.server_port}}"
os.environ["SUPABASE_URL"] = address

from app.main import app
{after_import}
import httpx2
from fastapi.testclient import TestClient

answer = TestClient(app).post("/api/check-user-exists", json={{"email": "{email}"}})
assert answer.status_code == 200, answer.text
assert any("jane.doe" in path for path in Database.asked), "nobody was looked up"
httpx2.get(address + "/rest/v1/profiles", params={{"email": "eq.{email}"}})
logging.getLogger("app.probe").info("an INFO line of our own")

@app.get("/probe")
def probe():
    logging.getLogger("app.probe").info("a line of a request")

TestClient(app).get("/probe", headers={{"x-vercel-id": "iad1::a-request-id"}})
"""


def _log(logging_setup: str = "", after_import: str = "") -> str:
    """Everything the process wrote while it looked ``EMAIL`` up, with both HTTP clients."""
    script = SCRIPT.format(logging_setup=logging_setup, after_import=after_import, email=EMAIL)
    run = subprocess.run(
        [sys.executable, "-c", script],
        cwd=BACKEND,
        env={**os.environ, "SUPABASE_KEY": "anon", "SUPABASE_SERVICE_ROLE_KEY": "service"},
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert run.returncode == 0, run.stderr
    return run.stdout + run.stderr


@pytest.mark.parametrize("logging_setup", ["", VERCEL], ids=["as the MCP SDK sets it", "on Vercel"])
def test_looking_somebody_up_by_email_leaves_neither_the_email_nor_the_request_in_the_log(
    logging_setup,
):
    log = _log(logging_setup)

    assert "an INFO line of our own\n" in log  # outside a request, so without an id
    assert "a line of a request | request_id=iad1::a-request-id\n" in log
    assert "HTTP Request" not in log
    assert "jane.doe" not in log


def test_the_two_clients_would_log_the_address_without_that():
    """The control: the test above really makes the requests that used to be logged."""
    loud = "\n".join(
        f'logging.getLogger("{name}").setLevel(logging.INFO)' for name in ("httpx", "httpx2")
    )
    log = _log(after_import=loud)

    lookups = [line for line in log.splitlines() if "HTTP Request: GET" in line]
    assert len([line for line in lookups if "jane.doe%40ucsc.edu" in line]) == 2
