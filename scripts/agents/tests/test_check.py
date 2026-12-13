"""Tests for the static checker and its failure modes."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

import check
import model
import permissions
from tests.helpers import agent_text, docs_text, write_root


def skill_allow(name: str) -> dict:
    return {"action": "skill", "resource": name, "effect": "allow"}


class SourceCheckTests(unittest.TestCase):
    def test_valid_agent(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            write_root(root)
            self.assertEqual(check.check_source(root, "a"), [])

    def test_missing_skill(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            text = agent_text(
                body="- `.agents/skills/missing/SKILL.md`\n",
                role_rules=[skill_allow("missing")],
            )
            write_root(root, agents={"a": text})
            findings = check.check_source(root, "a")
            self.assertTrue(any("missing skill directory" in f for f in findings))

    def test_missing_docs_row(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            write_root(
                root,
                agents={"a": agent_text(), "b": agent_text(name="b")},
                docs=docs_text(["a"]),
            )
            findings = check.check_source(root, "b")
            self.assertTrue(any("expected one workshop table row" in f for f in findings))

    def test_duplicate_docs_row(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            write_root(
                root,
                agents={"a": agent_text()},
                docs=docs_text(["a", "a"]),
            )
            findings = check.check_source(root, "a")
            self.assertTrue(
                any("expected one workshop table row" in f for f in findings)
            )

    def test_invalid_frontmatter(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            write_root(root)
            (root / ".agents/agents/a.md").write_text(
                "---\nname: a\ndescription: x\nmodel: m\n---\n# A\n",
                encoding="utf-8",
            )
            findings = check.check_source(root, "a")
            self.assertTrue(any("missing" in f for f in findings))

    def test_prose_skill_reference(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            text = agent_text(
                body="The `algorithm-research` skill.\n",
                role_rules=[skill_allow("algorithm-research")],
            )
            write_root(root, agents={"a": text})
            self.assertEqual(check.check_source(root, "a"), [])

    def test_environment_openspec_skill(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            text = agent_text(
                body="- `.agents/skills/openspec-propose/SKILL.md`\n",
                role_rules=[skill_allow("openspec-propose")],
            )
            write_root(root, agents={"a": text})
            self.assertEqual(check.check_source(root, "a"), [])

    def test_unreferenced_skill_allow(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            text = agent_text(role_rules=[skill_allow("algorithm-research")])
            write_root(root, agents={"a": text})
            findings = check.check_source(root, "a")
            self.assertTrue(any("allowed but not referenced" in f for f in findings))


class MembershipTests(unittest.TestCase):
    def test_unknown_agent(self) -> None:
        findings = check.check_workshop_membership(
            {"a": object()},
            [("## Algorithm research", "zzz", "Gemini Hydrogen")],
        )
        self.assertTrue(any("unknown agent" in f for f in findings))


class GitTrackingTests(unittest.TestCase):
    def test_ignored_and_untracked(self) -> None:
        def runner(args):
            if args[1] == "check-ignore":
                return 0, "", ""
            return 1, "", ""

        findings = check.check_git_tracking(Path("."), ["a"], runner)
        self.assertTrue(any("ignored by git" in f for f in findings))
        self.assertTrue(any("not tracked" in f for f in findings))

    def test_tracked_and_not_ignored(self) -> None:
        def runner(args):
            if args[1] == "check-ignore":
                return 1, "", ""
            return 0, "", ""

        self.assertEqual(check.check_git_tracking(Path("."), ["a"], runner), [])


class RealAgentTests(unittest.TestCase):
    def test_representative_decisions(self) -> None:
        root = Path(__file__).resolve().parents[3]
        agents = model.load_agents(root / ".agents/agents")
        for name, action, resource, expected in check.REPRESENTATIVE_DECISIONS:
            with self.subTest(agent=name, action=action, resource=resource):
                actual = permissions.decide(
                    model.full_permissions(agents[name]), action, resource
                )
                self.assertEqual(actual, expected)


if __name__ == "__main__":
    unittest.main()
