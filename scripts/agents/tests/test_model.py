"""Tests for the source agent parser and runtime document builder."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

import model
from tests.helpers import agent_text, docs_text, write_root


class ParseTests(unittest.TestCase):
    def test_parse_agent(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            write_root(root)
            agent = model.parse_agent(root / ".agents/agents/a.md")
            self.assertEqual(agent.name, "a")
            self.assertEqual(agent.summary, "Test agent.")
            self.assertEqual(agent.model, "openrouter/google/gemini-4-hydrogen")
            self.assertIn("permissions", {key for key in dir(agent)})
            self.assertTrue(agent.body.startswith("# A"))

    def test_missing_field(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "a.md"
            path.write_text(
                "---\nname: a\ndescription: x\nmodel: m\n---\n# A\n",
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "missing"):
                model.parse_agent(path)

    def test_name_mismatch(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "a.md"
            path.write_text(agent_text(name="b"), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "does not match"):
                model.parse_agent(path)

    def test_multiline_summary(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "a.md"
            path.write_text(
                agent_text().replace(
                    'summary: "Test agent."',
                    'summary: |\n  two lines',
                ),
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "summary"):
                model.parse_agent(path)


class RuntimeDocumentTests(unittest.TestCase):
    def test_document_shape_and_body(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            write_root(root)
            agent = model.parse_agent(root / ".agents/agents/a.md")
            document = model.build_runtime_document(agent)
            self.assertIn("# Generated from .agents/agents/a.md", document)
            self.assertIn("mode:", document)
            self.assertIn("mode: subagent", document)
            self.assertIn('description: "Test agent."', document)
            self.assertIn('model: "openrouter/google/gemini-4-hydrogen"', document)
            self.assertNotIn("color:", document)
            self.assertNotIn("tools:", document)
            self.assertTrue(document.endswith(agent.body))


class SkillReferenceTests(unittest.TestCase):
    def test_path_and_prose_forms(self) -> None:
        body = (
            "- `.agents/skills/algorithm-research/SKILL.md`\n"
            "- The `openspec-propose` skill\n"
            "- the `benchmark-solver` Skill\n"
        )
        self.assertEqual(
            model.extract_skill_references(body),
            ["algorithm-research", "benchmark-solver", "openspec-propose"],
        )


class DocsTests(unittest.TestCase):
    def test_model_policy_scope(self) -> None:
        identifiers = model.parse_model_policy(docs_text())
        self.assertEqual(identifiers, {"openrouter/google/gemini-4-hydrogen"})

    def test_workshop_tables_ignore_runtime(self) -> None:
        rows = model.parse_workshop_tables(docs_text())
        self.assertEqual(rows, [("## Algorithm research", "a", "Gemini Hydrogen")])

    def test_display_alias(self) -> None:
        self.assertTrue(
            model.display_model_is_allowed(
                "openrouter/anthropic/claude-opus-5.5", "Opus 5.5"
            )
        )
        self.assertFalse(
            model.display_model_is_allowed(
                "anthropic/claude-opus-5-5", "Opus 5.5"
            )
        )
        self.assertFalse(
            model.display_model_is_allowed(
                "deepseek/deepseek-flash", "Opus 5.5"
            )
        )


if __name__ == "__main__":
    unittest.main()
