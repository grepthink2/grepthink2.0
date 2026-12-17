"""scripts/vercel.sh: only the read-only commands and rollback reach the Vercel CLI.

Each test runs a copy of the script inside a throwaway git repository, so its profile
(``.vercel/``) is a temporary one and never the main checkout's, with a stub ``npx`` first on
``PATH`` that records the arguments it gets instead of starting the CLI.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "vercel.sh"

pytestmark = pytest.mark.skipif(
    shutil.which("bash") is None or shutil.which("git") is None,
    reason="needs bash and git",
)


@pytest.fixture
def run(tmp_path: Path):
    calls = tmp_path / "npx-calls"
    stub_bin = tmp_path / "bin"
    stub_bin.mkdir()
    npx = stub_bin / "npx"
    npx.write_text("#!/usr/bin/env bash\n" + f"printf '%s\\n' \"$*\" >> '{calls}'\n")
    npx.chmod(0o755)
    # No GIT_DIR or the like from a hook, so git finds the throwaway repository, not this one.
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env["PATH"] = f"{stub_bin}{os.pathsep}{env['PATH']}"

    repo = tmp_path / "repo"
    (repo / "scripts").mkdir(parents=True)
    shutil.copy(SCRIPT, repo / "scripts" / "vercel.sh")
    subprocess.run(["git", "init", "-q", str(repo)], check=True, env=env)

    # A saved token and both projects already linked, so an allowed command goes straight to exec.
    profile = repo / ".vercel"
    (profile / "global").mkdir(parents=True)
    (profile / "global" / "auth.json").write_text('{"token": "x"}\n')
    for target in ("frontend", "backend"):
        (profile / target).mkdir()
        (profile / target / ".linked-project").write_text(f"grepthink2-0-{target}\n")

    def run(*args: str) -> tuple[subprocess.CompletedProcess[str], list[str]]:
        result = subprocess.run(
            ["bash", str(repo / "scripts" / "vercel.sh"), *args],
            capture_output=True,
            text=True,
            env=env,
            timeout=30,
        )
        lines = calls.read_text().splitlines() if calls.exists() else []
        return result, lines

    run.repo = repo.resolve()
    return run


@pytest.mark.parametrize(
    "args",
    [
        ["deploy"],
        ["deploy", "--prod"],
        ["redeploy", "https://example.vercel.app"],
        ["promote", "https://example.vercel.app"],
        ["."],
        ["frontend/dist"],
        ["--prod"],
        ["-y"],
        ["env"],
        ["env", "add", "SECRET", "production"],
        ["env", "rm", "SECRET", "production"],
        ["env", "pull"],
        ["domains"],
        ["domains", "add", "example.com"],
        ["domains", "rm", "example.com"],
        ["alias", "set", "https://example.vercel.app", "grepthink.com"],
        ["remove", "https://example.vercel.app"],
        ["link"],
    ],
)
def test_refuses_every_other_command_before_the_cli_starts(run, args):
    result, calls = run("backend", *args)

    assert result.returncode == 2
    assert "Refused" in result.stderr
    assert calls == []


@pytest.mark.parametrize(
    "args",
    [
        ["env", "ls", "production"],
        ["domains", "ls"],
        ["ls"],
        ["inspect", "https://example.vercel.app"],
        ["logs", "https://example.vercel.app"],
        ["rollback"],
        ["--help"],
        ["-h"],
    ],
)
def test_passes_the_allowed_commands_to_the_cli(run, args):
    result, calls = run("backend", *args)

    assert result.returncode == 0, result.stderr
    workdir = run.repo / ".vercel" / "backend"
    assert len(calls) == 1
    assert calls[0].endswith(f"--scope grepthink --cwd {workdir} {' '.join(args)}")


def test_needs_a_subcommand(run):
    result, calls = run("frontend")

    assert result.returncode == 2
    assert "usage:" in result.stderr
    assert calls == []
