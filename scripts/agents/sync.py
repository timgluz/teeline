"""Generate and check the OpenCode runtime view for the workshop agents."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from model import build_runtime_document, load_agents

ROOT = Path(__file__).resolve().parents[2]
GENERATED_MARKER = "# Generated from .agents/agents/"


def agents_dir(root: Path) -> Path:
    return root / ".agents" / "agents"


def runtime_dir(root: Path) -> Path:
    return root / ".opencode" / "agents"


def generate_all(root: Path) -> dict[str, str]:
    agents = load_agents(agents_dir(root))
    return {
        name: build_runtime_document(agent) for name, agent in agents.items()
    }


def write_all(root: Path) -> dict[str, str]:
    documents = generate_all(root)
    target = runtime_dir(root)
    target.mkdir(parents=True, exist_ok=True)
    for name, content in documents.items():
        (target / f"{name}.md").write_text(content, encoding="utf-8")
    for path in target.glob("*.md"):
        if path.stem not in documents and is_generated(path):
            path.unlink()
    return documents


def is_generated(path: Path) -> bool:
    try:
        head = path.read_text(encoding="utf-8")[:400]
    except OSError:
        return False
    return GENERATED_MARKER in head


def check_all(root: Path) -> list[str]:
    findings: list[str] = []
    expected = generate_all(root)
    target = runtime_dir(root)
    if not target.is_dir():
        return [f"missing runtime directory: {target}"]
    for name, content in expected.items():
        path = target / f"{name}.md"
        if not path.exists():
            findings.append(f"missing runtime file: {path}")
        elif path.read_text(encoding="utf-8") != content:
            findings.append(f"stale runtime file: {path}")
    for path in sorted(target.glob("*.md")):
        if path.stem not in expected:
            findings.append(f"extra runtime file: {path}")
    return findings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="report stale files")
    parser.add_argument(
        "--root",
        type=Path,
        default=ROOT,
        help="repository root (defaults to this worktree)",
    )
    args = parser.parse_args(argv)

    try:
        if args.check:
            findings = check_all(args.root)
            if findings:
                for finding in findings:
                    print(f"agents: {finding}", file=sys.stderr)
                return 1
            print("agents: runtime view is current")
            return 0
        documents = write_all(args.root)
        print(f"agents: wrote {len(documents)} runtime files")
        return 0
    except ValueError as error:
        print(f"agents: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
