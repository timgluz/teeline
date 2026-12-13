"""Parse and validate the workshop agent source files.

The source of truth is `.agents/agents/<name>.md`. The frontmatter carries the
prompt metadata and the OpenCode permission list; the body is the system prompt.
The runtime frontmatter is generated from this module.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path

import yaml

from permissions import BASELINE_RULES, hard_deny_rules_for, validate_rules

REQUIRED_FIELDS = ("name", "description", "summary", "model", "permissions")
NAME_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")
SKILL_PATH_RE = re.compile(
    r"\.agents/skills/([a-z0-9][a-z0-9-]*)/SKILL\.md", re.IGNORECASE
)
SKILL_PROSE_RE = re.compile(
    r"the\s+`([a-z0-9][a-z0-9-]*)`\s+skill", re.IGNORECASE
)

DISPLAY_ALIASES = {
    "Gemini Hydrogen": "google/gemini-4-hydrogen",
    "Gemini Carbon": "google/gemini-4-carbon",
    "Kimi K3.1 Pro": "openrouter/moonshotai/kimi-k3.1-pro",
    "DeepSeek V4 Pro": "deepseek/deepseek-v4-pro",
    "DeepSeek Flash": "deepseek/deepseek-flash",
    "Opus 5.5": "anthropic/claude-opus-5-5",
    "GPT-6.3 Astra": "openrouter/openai/gpt-6.3-astra",
    "GPT-6.2 Sol": "openrouter/openai/gpt-6.2-sol",
    "Grok 4.7 (trial)": "openrouter/x-ai/grok-4.7",
    "Fable 5.2": "anthropic/claude-fable-5-2",
}

MIGRATION_ALIASES = {
    "anthropic/claude-opus-5-5": "openrouter/anthropic/claude-opus-5.5",
    "anthropic/claude-fable-5-2": "openrouter/anthropic/claude-fable-5.2",
}

WORKSHOP_SECTIONS = (
    "## Blog posts",
    "## Explainers",
    "## Algorithm research",
    "## Software development",
)


@dataclass(frozen=True)
class Agent:
    name: str
    description: str
    summary: str
    model: str
    permissions: list[dict]
    body: str
    path: Path


def full_permissions(agent: Agent) -> list[dict]:
    """Compose the runtime list: shared baseline, role layer, shared hard-deny."""

    return (
        BASELINE_RULES
        + list(agent.permissions)
        + hard_deny_rules_for(agent.name)
    )


def split_frontmatter(text: str, path: Path | None = None) -> tuple[str, str]:
    lines = text.splitlines(keepends=True)
    if not lines or lines[0].strip() != "---":
        raise ValueError(f"{path or 'agent'}: missing opening frontmatter fence")
    for index in range(1, len(lines)):
        if lines[index].strip() == "---":
            return "".join(lines[1:index]), "".join(lines[index + 1 :])
    raise ValueError(f"{path or 'agent'}: missing closing frontmatter fence")


def parse_agent(path: Path) -> Agent:
    text = path.read_text(encoding="utf-8")
    frontmatter, body = split_frontmatter(text, path)
    try:
        data = yaml.safe_load(frontmatter) or {}
    except yaml.YAMLError as error:
        raise ValueError(f"{path}: invalid frontmatter YAML: {error}") from error
    if not isinstance(data, dict):
        raise ValueError(f"{path}: frontmatter must be a mapping")

    missing = [field for field in REQUIRED_FIELDS if field not in data]
    if missing:
        raise ValueError(f"{path}: missing {', '.join(missing)}")

    name = data["name"]
    if not isinstance(name, str) or not NAME_RE.fullmatch(name):
        raise ValueError(f"{path}: name must be kebab-case")
    if name != path.stem:
        raise ValueError(f"{path}: name {name!r} does not match the filename")

    description = data["description"]
    if not isinstance(description, str) or not description.strip():
        raise ValueError(f"{path}: description must be a non-empty string")

    summary = data["summary"]
    if (
        not isinstance(summary, str)
        or not summary.strip()
        or "\n" in summary
        or "<example>" in summary
    ):
        raise ValueError(f"{path}: summary must be one non-empty line")

    model = data["model"]
    if not isinstance(model, str) or not model.strip():
        raise ValueError(f"{path}: model must be a non-empty string")

    try:
        permissions = validate_rules(data["permissions"])
    except ValueError as error:
        raise ValueError(f"{path}: {error}") from error

    return Agent(
        name=name,
        description=description,
        summary=summary,
        model=model,
        permissions=permissions,
        body=body,
        path=path,
    )


def load_agents(agents_dir: Path) -> dict[str, Agent]:
    agents: dict[str, Agent] = {}
    for path in sorted(agents_dir.glob("*.md")):
        agent = parse_agent(path)
        if agent.name in agents:
            raise ValueError(f"duplicate agent name: {agent.name}")
        agents[agent.name] = agent
    if not agents:
        raise ValueError(f"no agents found in {agents_dir}")
    return agents


def build_runtime_document(agent: Agent) -> str:
    """Build the deterministic `.opencode/agents/<name>.md` content."""

    header = (
        f"# Generated from .agents/agents/{agent.name}.md by task agents:sync. "
        "Do not edit."
    )
    lines = [
        "---",
        header,
        f"name: {json.dumps(agent.name)}",
        f"description: {json.dumps(agent.summary)}",
        "mode: subagent",
        f"model: {json.dumps(agent.model)}",
        "permissions:",
    ]
    for rule in full_permissions(agent):
        lines.append(f"  - action: {json.dumps(rule['action'])}")
        lines.append(f"    resource: {json.dumps(rule['resource'])}")
        lines.append(f"    effect: {json.dumps(rule['effect'])}")
    lines.append("---")
    suffix = agent.body if agent.body.startswith("\n") else "\n" + agent.body
    return "\n".join(lines) + suffix


def extract_skill_references(body: str) -> list[str]:
    references = {
        match.group(1).lower() for match in SKILL_PATH_RE.finditer(body)
    }
    references.update(
        match.group(1).lower() for match in SKILL_PROSE_RE.finditer(body)
    )
    return sorted(references)


def _section(text: str, heading: str) -> str:
    lines = text.splitlines()
    start = None
    for index, line in enumerate(lines):
        if line.strip() == heading:
            start = index + 1
            break
    if start is None:
        raise ValueError(f"docs/agents.md: missing {heading!r}")
    end = len(lines)
    for index in range(start, len(lines)):
        if lines[index].startswith("## "):
            end = index
            break
    return "\n".join(lines[start:end])


def _table_rows(section: str) -> list[list[str]]:
    rows: list[list[str]] = []
    for line in section.splitlines():
        stripped = line.strip()
        if not stripped.startswith("|"):
            continue
        cells = [cell.strip() for cell in stripped.strip("|").split("|")]
        first = cells[0]
        if first.lower() == "agent" or set(first) <= set("-: "):
            continue
        rows.append(cells)
    return rows


def parse_model_policy(text: str) -> set[str]:
    section = _section(text, "## Model policy")
    identifiers: set[str] = set()
    for cells in _table_rows(section):
        if len(cells) < 3:
            continue
        match = re.search(r"`([^`]+)`", cells[1])
        if match:
            identifiers.add(match.group(1))
    if not identifiers:
        raise ValueError("docs/agents.md: model policy table has no model IDs")
    return identifiers


def parse_workshop_tables(text: str) -> list[tuple[str, str, str]]:
    """Return (section, agent name, display model) for each workshop row."""

    rows: list[tuple[str, str, str]] = []
    for section_name in WORKSHOP_SECTIONS:
        section = _section(text, section_name)
        for cells in _table_rows(section):
            if len(cells) < 2:
                continue
            match = re.search(r"`([^`]+)`", cells[0])
            if not match:
                continue
            rows.append((section_name, match.group(1), cells[1]))
    return rows


def model_is_allowed(model: str, policy_ids: set[str]) -> bool:
    return model in policy_ids or model in MIGRATION_ALIASES.values()


def display_model_is_allowed(agent_model: str, display_model: str) -> bool:
    expected = DISPLAY_ALIASES.get(display_model)
    if expected is None:
        return False
    allowed = {expected, MIGRATION_ALIASES.get(expected)}
    return agent_model in allowed
