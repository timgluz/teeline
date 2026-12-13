"""Shared fixtures for the agent workshop tool tests."""

from __future__ import annotations

import json
from pathlib import Path

from permissions import BASELINE_RULES, HARD_DENY_RULES, PUBLISHER_HARD_DENY_RULES

DEFAULT_MODEL = "google/gemini-4-hydrogen"


def yaml_permissions(rules: list[dict]) -> str:
    lines = ["permissions:"]
    for rule in rules:
        lines.append(f"  - action: {json.dumps(rule['action'])}")
        lines.append(f"    resource: {json.dumps(rule['resource'])}")
        lines.append(f"    effect: {json.dumps(rule['effect'])}")
    return "\n".join(lines)


def agent_text(
    name: str = "a",
    *,
    summary: str = "Test agent.",
    model: str = DEFAULT_MODEL,
    body: str = "# A\n",
    role_rules: list[dict] | None = None,
    publisher: bool = False,
    description: str = "A test agent.",
) -> str:
    tail = PUBLISHER_HARD_DENY_RULES if publisher else HARD_DENY_RULES
    rules = BASELINE_RULES + (role_rules or []) + tail
    return (
        "---\n"
        f"name: {name}\n"
        "description: |\n"
        f"  {description}\n"
        f"model: {model}\n"
        "color: blue\n"
        f"summary: {json.dumps(summary)}\n"
        f"{yaml_permissions(rules)}\n"
        "---\n"
        f"{body}"
    )


def docs_text(agent_names: list[str] | None = None) -> str:
    names = agent_names or ["a"]
    rows = "\n".join(
        f"| `{name}` | Gemini Hydrogen | Plan | Test role |" for name in names
    )
    return (
        "# Agents\n\n"
        "## Model policy\n\n"
        "| Role family | Model | Used for |\n"
        "| --- | --- | --- |\n"
        "| Explore | `google/gemini-4-hydrogen` | Scouting |\n\n"
        "## Blog posts\n\n"
        "| Agent | Model | Role |\n"
        "| --- | --- | --- |\n\n"
        "## Explainers\n\n"
        "| Agent | Model | Phase | Role |\n"
        "| --- | --- | --- | --- |\n\n"
        "## Algorithm research\n\n"
        "| Agent | Model | Phase | Role |\n"
        "| --- | --- | --- | --- |\n"
        f"{rows}\n\n"
        "## Software development\n\n"
        "| Agent | Model | Phase | Role |\n"
        "| --- | --- | --- | --- |\n\n"
        "## Runtime\n\n"
        "| Tool | Agents |\n"
        "| --- | --- |\n"
        "| Graphify | `runtime-only-agent` |\n"
    )


def write_root(
    root: Path,
    *,
    agents: dict[str, str] | None = None,
    docs: str | None = None,
    skill: str | None = "algorithm-research",
) -> Path:
    agents = agents or {"a": agent_text()}
    agents_dir = root / ".agents" / "agents"
    agents_dir.mkdir(parents=True)
    for name, text in agents.items():
        (agents_dir / f"{name}.md").write_text(text, encoding="utf-8")
    if skill:
        skill_dir = root / ".agents" / "skills" / skill
        skill_dir.mkdir(parents=True)
        (skill_dir / "SKILL.md").write_text(
            "---\nname: test\n---\n# Test\n", encoding="utf-8"
        )
    docs_path = root / "docs" / "agents.md"
    docs_path.parent.mkdir(parents=True)
    docs_path.write_text(docs if docs is not None else docs_text(sorted(agents)), encoding="utf-8")
    return root
