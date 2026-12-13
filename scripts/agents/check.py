"""Validate the workshop agent definitions and their generated runtime view."""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

import permissions
import sync
from model import (
    display_model_is_allowed,
    extract_skill_references,
    full_permissions,
    load_agents,
    model_is_allowed,
    parse_model_policy,
    parse_workshop_tables,
)

ROOT = Path(__file__).resolve().parents[2]

READ_ONLY_AGENTS = {
    "algorithm-scout",
    "algorithm-reviewer",
    "algorithm-education-reviewer",
    "algorithm-adjudicator",
    "algorithm-evidence-verifier",
    "explainer-brainstormer",
    "explainer-plan-reviewer",
    "explainer-build-reviewer",
    "explainer-learner-reviewer",
    "blog-brainstormer",
    "blog-editor",
    "blog-researcher",
    "sd-plan-reviewer",
    "sd-build-reviewer",
    "sd-adversarial-reviewer",
    "readability-checker",
}

REPRESENTATIVE_DECISIONS = [
    ("algorithm-reviewer", "edit", "src/tsp/mod.rs", "deny"),
    ("algorithm-reviewer", "subagent", "algorithm-scout", "deny"),
    ("algorithm-reviewer", "shell", "task web:deploy:release", "deny"),
    ("algorithm-reviewer", "execute", "*", "deny"),
    ("algorithm-reviewer", "github_create_pull_request", "*", "deny"),
    ("algorithm-reviewer", "github_get_pull_request", "*", "deny"),
    ("algorithm-reviewer", "shell", "graphify update .", "deny"),
    ("algorithm-reviewer", "skill", "algorithm-research", "allow"),
    ("sd-plan-reviewer", "edit", "/tmp/opencode/reviews/body.md", "allow"),
    ("sd-plan-reviewer", "edit", "src/tsp/mod.rs", "deny"),
    ("algorithm-evidence-verifier", "edit", "/tmp/opencode/research/x/verify/y", "allow"),
    ("algorithm-evidence-verifier", "edit", "src/tsp/mod.rs", "deny"),
    ("sd-planner", "edit", "openspec/changes/x/proposal.md", "allow"),
    ("sd-planner", "edit", "src/tsp/mod.rs", "deny"),
    ("sd-implementor", "edit", "src/tsp/mod.rs", "allow"),
    ("sd-implementor", "edit", ".agents/agents/algorithm-scout.md", "deny"),
    ("sd-implementor", "shell", "task bench:tierA", "deny"),
    ("sd-implementor", "shell", "scripts/publish-benchmarks.sh", "deny"),
    ("sd-implementor", "shell", "task web:deploy:release", "deny"),
    ("sd-implementor", "shell", "graphify update .", "allow"),
    ("sd-benchmarker", "shell", "task bench:tierA", "allow"),
    ("sd-benchmarker", "shell", "scripts/publish-benchmarks.sh", "deny"),
    ("sd-benchmarker", "edit", "bench/solvers.json", "allow"),
    ("sd-benchmarker", "edit", "src/tsp/mod.rs", "deny"),
    (
        "sd-publisher",
        "shell",
        "scripts/publish-benchmarks.sh --tier a --solver x --only r2 --dry-run",
        "allow",
    ),
    (
        "sd-publisher",
        "shell",
        "scripts/publish-benchmarks.sh --tier a --solver x --only r2",
        "ask",
    ),
    ("sd-publisher", "shell", "task bench:tierA", "deny"),
    ("sd-publisher", "shell", "gh pr merge 12", "deny"),
    ("sd-publisher", "shell", "gh api -X PUT repos/x/y", "ask"),
    ("sd-publisher", "edit", ".agents/agents/algorithm-scout.md", "ask"),
    ("sd-publisher", "edit", "src/tsp/mod.rs", "deny"),
    ("explainer-retrospective", "edit", ".agents/agents/algorithm-scout.md", "ask"),
    ("explainer-learner-reviewer", "skill", "explainer-workflow", "deny"),
    ("explainer-learner-reviewer", "playwright_navigate", "*", "allow"),
    ("explainer-build-reviewer", "playwright_navigate", "*", "allow"),
    ("blog-editor", "edit", "teeline-web/src/content/blog/x.md", "deny"),
    ("blog-editor", "webfetch", "*", "allow"),
    ("blog-editor", "websearch", "*", "deny"),
    ("blog-editor", "shell", "npx tsc --noEmit", "deny"),
    ("blog-editor", "shell", "npm install", "deny"),
    ("blog-editor", "shell", "curl https://example.com", "deny"),
    ("blog-editor", "shell", "wget https://example.com", "deny"),
    ("blog-editor", "shell", "pip install textstat", "deny"),
    ("blog-writer", "websearch", "*", "deny"),
    ("blog-writer", "webfetch", "*", "deny"),
    ("blog-writer", "shell", "npx prettier --write x.md", "allow"),
    ("blog-writer", "shell", "npx tsc --noEmit", "allow"),
    ("blog-writer", "shell", "npx vitest run", "allow"),
    ("blog-writer", "shell", "npm run build:check", "allow"),
    ("blog-writer", "shell", "npx eslint x", "ask"),
    ("blog-writer", "shell", "npx wrangler deploy", "deny"),
    ("blog-brainstormer", "websearch", "*", "deny"),
    ("blog-brainstormer", "webfetch", "*", "deny"),
    ("blog-researcher", "websearch", "*", "allow"),
    ("blog-researcher", "webfetch", "*", "allow"),
    ("blog-researcher", "edit", "teeline-web/src/content/blog/x.md", "deny"),
    ("blog-researcher", "shell", "npx prettier x", "deny"),
    ("blog-researcher", "shell", "npm install", "deny"),
    ("blog-researcher", "shell", "curl https://example.com", "deny"),
    ("blog-researcher", "shell", "wget https://example.com", "deny"),
    ("blog-researcher", "shell", "pip install x", "deny"),
    ("blog-researcher", "skill", "algorithm-research", "deny"),
    ("blog-researcher", "subagent", "blog-writer", "deny"),
    ("algorithm-scout", "websearch", "*", "allow"),
    ("algorithm-scout", "shell", "gh issue view 1", "allow"),
    ("algorithm-scout", "shell", "gh issue close 1", "ask"),
    ("algorithm-reviewer", "webfetch", "*", "allow"),
    ("sd-plan-reviewer", "shell", "gh pr comment 1", "allow"),
    ("sd-plan-reviewer", "shell", "gh pr merge 1", "deny"),
    ("sd-implementor", "shell", "gh pr create --fill", "allow"),
    ("sd-implementor", "shell", "gh pr merge 1", "deny"),
    ("readability-checker", "edit", "docs/x.md", "deny"),
    ("readability-checker", "shell", "pip install textstat", "allow"),
    ("readability-checker", "shell", "python3 script.py", "allow"),
]


def check_source(root: Path, only_agent: str | None = None) -> list[str]:
    findings: list[str] = []
    try:
        agents = load_agents(root / ".agents" / "agents")
    except ValueError as error:
        return [str(error)]

    if only_agent is not None and only_agent not in agents:
        return [f"unknown agent: {only_agent}"]

    docs_path = root / "docs" / "agents.md"
    try:
        docs_text = docs_path.read_text(encoding="utf-8")
        policy_ids = parse_model_policy(docs_text)
        docs_rows = parse_workshop_tables(docs_text)
    except (OSError, ValueError) as error:
        return [str(error)]

    selected = [only_agent] if only_agent else sorted(agents)
    for name in selected:
        agent = agents[name]
        full = full_permissions(agent)
        findings.extend(
            f"{name}: {finding}"
            for finding in permissions.validate_layers(name, full)
        )

        if not model_is_allowed(agent.model, policy_ids):
            findings.append(f"{name}: model {agent.model!r} is not in the model policy")

        rows = [row for row in docs_rows if row[1] == name]
        if len(rows) != 1:
            findings.append(
                f"{name}: expected one workshop table row, found {len(rows)}"
            )
        elif not display_model_is_allowed(agent.model, rows[0][2]):
            findings.append(
                f"{name}: workshop table model {rows[0][2]!r} does not match "
                f"{agent.model!r}"
            )

        references = extract_skill_references(agent.body)
        for skill in references:
            skill_path = root / ".agents" / "skills" / skill / "SKILL.md"
            if not skill.startswith("openspec-") and not skill_path.exists():
                findings.append(f"{name}: missing skill directory {skill_path}")
            if permissions.decide(full, "skill", skill) != "allow":
                findings.append(f"{name}: skill {skill!r} is not allowed")
        allowed = set(permissions.allowed_skills(full))
        for skill in sorted(allowed - set(references)):
            findings.append(f"{name}: skill {skill!r} is allowed but not referenced")
        if permissions.broad_skill_allow(full):
            findings.append(f"{name}: broad skill allow is not permitted")

    if only_agent is None:
        findings.extend(check_workshop_membership(agents, docs_rows))
        for name in sorted(READ_ONLY_AGENTS):
            if name not in agents:
                findings.append(f"missing read-only agent: {name}")
            elif permissions.decide(
                full_permissions(agents[name]), "edit", "src/x.rs"
            ) != "deny":
                findings.append(f"{name}: read-only agent can edit src/x.rs")
        for name in sorted(
            name
            for name in agents
            if name.startswith("blog-") and name != "blog-researcher"
        ):
            if permissions.decide(
                full_permissions(agents[name]), "websearch", "*"
            ) == "allow":
                findings.append(f"{name}: blog role allows websearch")
        for name, action, resource, expected in REPRESENTATIVE_DECISIONS:
            if name not in agents:
                findings.append(f"{name}: representative decision agent is missing")
                continue
            actual = permissions.decide(
                full_permissions(agents[name]), action, resource
            )
            if actual != expected:
                findings.append(
                    f"{name}: {action} {resource!r} is {actual}, expected {expected}"
                )

    return findings


def check_workshop_membership(agents, docs_rows: list[tuple[str, str, str]]) -> list[str]:
    findings: list[str] = []
    by_agent: dict[str, list[tuple[str, str, str]]] = {}
    for row in docs_rows:
        by_agent.setdefault(row[1], []).append(row)
    for name in sorted(set(by_agent) - set(agents)):
        findings.append(f"{name}: workshop table names an unknown agent")
    return findings


def check_git_tracking(
    root: Path, names: list[str], runner=None
) -> list[str]:
    findings: list[str] = []

    def run(args: list[str]) -> tuple[int, str, str]:
        if runner is not None:
            return runner(args)
        result = subprocess.run(
            args,
            cwd=root,
            capture_output=True,
            text=True,
            check=False,
        )
        return result.returncode, result.stdout, result.stderr

    for name in sorted(names):
        relative = f".opencode/agents/{name}.md"
        ignored_code, _, _ = run(["git", "check-ignore", "-q", relative])
        if ignored_code == 0:
            findings.append(f"runtime file is ignored by git: {relative}")
        tracked_code, _, _ = run(["git", "ls-files", "--error-unmatch", relative])
        if tracked_code != 0:
            findings.append(f"runtime file is not tracked: {relative}")
    return findings


def check_all(root: Path, only_agent: str | None = None) -> list[str]:
    findings = check_source(root, only_agent)
    if only_agent is not None:
        return findings
    try:
        agents = load_agents(root / ".agents" / "agents")
    except ValueError:
        return findings
    try:
        findings.extend(sync.check_all(root))
    except ValueError as error:
        findings.append(str(error))
        return findings
    findings.extend(check_git_tracking(root, list(agents)))
    return findings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--root",
        type=Path,
        default=ROOT,
        help="repository root (defaults to this worktree)",
    )
    parser.add_argument(
        "--agent",
        help="source-only check for one agent",
    )
    args = parser.parse_args(argv)

    findings = check_all(args.root, args.agent)
    if findings:
        for finding in findings:
            print(f"agents: {finding}", file=sys.stderr)
        return 1
    scope = args.agent or "all agents"
    print(f"agents: {scope} are consistent")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
