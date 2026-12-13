"""Tests for the ordered permission evaluator and the shared layers."""

from __future__ import annotations

import unittest

import permissions as p


def allow(action: str, resource: str) -> dict:
    return {"action": action, "resource": resource, "effect": "allow"}


def deny(action: str, resource: str) -> dict:
    return {"action": action, "resource": resource, "effect": "deny"}


def ask(action: str, resource: str) -> dict:
    return {"action": action, "resource": resource, "effect": "ask"}


class DecideTests(unittest.TestCase):
    def test_last_match_wins(self) -> None:
        rules = [allow("shell", "foo *"), deny("shell", "foo *")]
        self.assertEqual(p.decide(rules, "shell", "foo bar"), "deny")
        rules = [deny("shell", "foo *"), allow("shell", "foo *")]
        self.assertEqual(p.decide(rules, "shell", "foo bar"), "allow")

    def test_baseline(self) -> None:
        self.assertEqual(p.decide(p.BASELINE_RULES, "edit", "src/x"), "deny")
        self.assertEqual(p.decide(p.BASELINE_RULES, "shell", "anything"), "ask")
        self.assertEqual(p.decide(p.BASELINE_RULES, "read", "src/x"), "allow")
        self.assertEqual(
            p.decide(p.BASELINE_RULES, "webfetch", "https://example.com"), "deny"
        )
        self.assertEqual(p.decide(p.BASELINE_RULES, "websearch", "x"), "deny")

    def test_web_is_role_scoped(self) -> None:
        rules = (
            p.BASELINE_RULES
            + [allow("webfetch", "*"), allow("websearch", "*")]
            + p.HARD_DENY_RULES
        )
        self.assertEqual(p.decide(rules, "webfetch", "https://example.com"), "allow")
        self.assertEqual(p.decide(rules, "websearch", "x"), "allow")

    def test_hard_deny_overrides_broad_allow(self) -> None:
        rules = p.BASELINE_RULES + [allow("shell", "task *")] + p.HARD_DENY_RULES
        self.assertEqual(p.decide(rules, "shell", "task web:deploy:release"), "deny")
        self.assertEqual(p.decide(rules, "shell", "task bench:tierA"), "allow")

    def test_publisher_publish_exception(self) -> None:
        role = [
            ask("shell", "*publish-benchmarks*"),
            allow("shell", "*publish-benchmarks*--dry-run*"),
        ]
        rules = p.BASELINE_RULES + role + p.PUBLISHER_HARD_DENY_RULES
        self.assertEqual(
            p.decide(
                rules,
                "shell",
                "scripts/publish-benchmarks.sh --tier a --solver x --dry-run",
            ),
            "allow",
        )
        self.assertEqual(
            p.decide(
                rules,
                "shell",
                "scripts/publish-benchmarks.sh --tier a --solver x",
            ),
            "ask",
        )
        self.assertEqual(p.decide(rules, "shell", "wrangler deploy"), "deny")

    def test_allowed_skills(self) -> None:
        rules = p.BASELINE_RULES + [
            allow("skill", "algorithm-research"),
            allow("skill", "explainer-workflow"),
        ]
        self.assertEqual(
            p.allowed_skills(rules), ["algorithm-research", "explainer-workflow"]
        )
        self.assertFalse(p.broad_skill_allow(rules))
        self.assertTrue(p.broad_skill_allow(rules + [allow("skill", "*")]))


class LayerTests(unittest.TestCase):
    def test_valid_layers(self) -> None:
        rules = p.BASELINE_RULES + [
            allow("shell", "git status *"),
            allow("skill", "algorithm-research"),
        ] + p.HARD_DENY_RULES
        self.assertEqual(p.validate_layers("a", rules), [])

    def test_publisher_layers(self) -> None:
        rules = p.BASELINE_RULES + [
            ask("shell", "*publish-benchmarks*"),
            allow("shell", "*publish-benchmarks*--dry-run*"),
        ] + p.PUBLISHER_HARD_DENY_RULES
        self.assertEqual(p.validate_layers("sd-publisher", rules), [])

    def test_misplaced_hard_deny(self) -> None:
        rules = p.BASELINE_RULES + [
            deny("shell", "*publish-benchmarks*"),
            allow("shell", "git status *"),
        ] + p.HARD_DENY_RULES
        findings = p.validate_layers("a", rules)
        self.assertTrue(any("role allow or ask after a role deny" in f for f in findings))

    def test_allow_after_role_deny(self) -> None:
        rules = p.BASELINE_RULES + [
            deny("shell", "task bench:*"),
            allow("shell", "task *"),
        ] + p.HARD_DENY_RULES
        findings = p.validate_layers("a", rules)
        self.assertTrue(any("role allow or ask after a role deny" in f for f in findings))

    def test_short_list(self) -> None:
        findings = p.validate_layers("a", p.BASELINE_RULES)
        self.assertTrue(any("too short" in f for f in findings))


if __name__ == "__main__":
    unittest.main()
