"""Ordered permission rules for the OpenCode workshop agents.

OpenCode evaluates an agent's permission list in order and the last matching rule
wins. The source agent files carry the full list; this module provides the shared
baseline, the shared hard-deny block, and the evaluator used by the checker and the
tests.
"""

from __future__ import annotations

from fnmatch import fnmatchcase

RULE_KEYS = {"action", "resource", "effect"}
EFFECTS = {"allow", "ask", "deny"}

BASELINE_RULES = [
    {"action": "*", "resource": "*", "effect": "deny"},
    {"action": "read", "resource": "*", "effect": "allow"},
    {"action": "glob", "resource": "*", "effect": "allow"},
    {"action": "grep", "resource": "*", "effect": "allow"},
    {"action": "webfetch", "resource": "*", "effect": "allow"},
    {"action": "websearch", "resource": "*", "effect": "allow"},
    {"action": "question", "resource": "*", "effect": "allow"},
    {"action": "external_directory", "resource": "*", "effect": "allow"},
    {"action": "shell", "resource": "*", "effect": "ask"},
]

HARD_DENY_RULES = [
    {"action": "shell", "resource": "*publish-benchmarks*", "effect": "deny"},
    {"action": "shell", "resource": "*publish-minimaps*", "effect": "deny"},
    {"action": "shell", "resource": "*wrangler*", "effect": "deny"},
    {"action": "shell", "resource": "cf *", "effect": "deny"},
    {"action": "shell", "resource": "fly*", "effect": "deny"},
    {"action": "shell", "resource": "task web:deploy*", "effect": "deny"},
    {"action": "shell", "resource": "task api:release*", "effect": "deny"},
    {"action": "shell", "resource": "gh pr merge*", "effect": "deny"},
    {"action": "shell", "resource": "git push* master*", "effect": "deny"},
    {"action": "shell", "resource": "git push*:master*", "effect": "deny"},
    {"action": "github_*_write", "resource": "*", "effect": "deny"},
    {"action": "github_create_*", "resource": "*", "effect": "deny"},
    {"action": "github_add_*", "resource": "*", "effect": "deny"},
    {"action": "github_update_*", "resource": "*", "effect": "deny"},
    {"action": "github_delete_*", "resource": "*", "effect": "deny"},
    {"action": "github_merge_*", "resource": "*", "effect": "deny"},
    {"action": "github_push_*", "resource": "*", "effect": "deny"},
    {"action": "github_fork_*", "resource": "*", "effect": "deny"},
    {"action": "github_assign_*", "resource": "*", "effect": "deny"},
    {"action": "github_request_*", "resource": "*", "effect": "deny"},
    {"action": "execute", "resource": "*", "effect": "deny"},
]

PUBLISHER_HARD_DENY_RULES = [
    rule
    for rule in HARD_DENY_RULES
    if rule["resource"] not in {"*publish-benchmarks*", "*publish-minimaps*"}
]


def hard_deny_rules_for(agent_name: str) -> list[dict]:
    """Return the shared hard-deny block for an agent.

    The publisher is the only role allowed to reach the publish scripts, so its
    block omits those two patterns. Everything else stays identical.
    """

    return PUBLISHER_HARD_DENY_RULES if agent_name == "sd-publisher" else HARD_DENY_RULES


def validate_rule(rule: object) -> dict:
    if not isinstance(rule, dict):
        raise ValueError(f"permission rule must be a mapping, got {type(rule).__name__}")
    keys = set(rule)
    if keys != RULE_KEYS:
        missing = sorted(RULE_KEYS - keys)
        extra = sorted(keys - RULE_KEYS)
        parts = []
        if missing:
            parts.append(f"missing {', '.join(missing)}")
        if extra:
            parts.append(f"unexpected {', '.join(extra)}")
        raise ValueError(f"permission rule keys are wrong: {'; '.join(parts)}")
    for key in ("action", "resource", "effect"):
        value = rule[key]
        if not isinstance(value, str) or not value:
            raise ValueError(f"permission rule {key} must be a non-empty string")
    if rule["effect"] not in EFFECTS:
        raise ValueError(f"permission effect must be one of {sorted(EFFECTS)}")
    return {key: rule[key] for key in ("action", "resource", "effect")}


def validate_rules(rules: object) -> list[dict]:
    if not isinstance(rules, list) or not rules:
        raise ValueError("permissions must be a non-empty list")
    return [validate_rule(rule) for rule in rules]


def matches(pattern: str, value: str) -> bool:
    return fnmatchcase(value, pattern)


def decide(
    rules: list[dict],
    action: str,
    resource: str,
    default: str = "allow",
) -> str:
    """Evaluate the ordered rule list for one request."""

    effect = default
    for rule in rules:
        if matches(rule["action"], action) and matches(rule["resource"], resource):
            effect = rule["effect"]
    return effect


def allowed_skills(rules: list[dict]) -> list[str]:
    return sorted(
        {
            rule["resource"]
            for rule in rules
            if rule["action"] == "skill"
            and rule["effect"] == "allow"
            and rule["resource"] != "*"
        }
    )


def broad_skill_allow(rules: list[dict]) -> bool:
    return any(
        rule["action"] == "skill"
        and rule["effect"] == "allow"
        and rule["resource"] == "*"
        for rule in rules
    )


def validate_layers(agent_name: str, rules: list[dict]) -> list[str]:
    """Validate the baseline, role, and hard-deny layer order.

    The check is structural: the first rules must be the shared baseline, the last
    rules must be the shared hard-deny block, and the role layer in between must
    put its allows and asks before its denies.
    """

    findings: list[str] = []
    expected_tail = hard_deny_rules_for(agent_name)
    if len(rules) < len(BASELINE_RULES) + len(expected_tail):
        return [
            "permission list is too short for the shared baseline and hard-deny block"
        ]
    if rules[: len(BASELINE_RULES)] != BASELINE_RULES:
        findings.append("baseline layer does not match the shared baseline")
    if rules[-len(expected_tail) :] != expected_tail:
        findings.append("hard-deny block is not the shared block in final position")

    role = rules[len(BASELINE_RULES) : -len(expected_tail)]
    seen_deny = False
    for rule in role:
        if rule["action"] == "*" and rule["resource"] == "*":
            findings.append("role layer contains a broad * * rule")
        if rule["effect"] == "deny":
            seen_deny = True
        elif seen_deny:
            findings.append(
                "role allow or ask after a role deny: "
                f"{rule['action']} {rule['resource']}"
            )
    return findings
