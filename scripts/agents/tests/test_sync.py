"""Tests for the runtime view generator and stale-file check."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

import sync
from tests.helpers import write_root


class SyncTests(unittest.TestCase):
    def test_write_and_check(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            write_root(root)
            sync.write_all(root)
            self.assertTrue((root / ".opencode/agents/a.md").exists())
            self.assertEqual(sync.check_all(root), [])

    def test_stale_file(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            write_root(root)
            sync.write_all(root)
            source = root / ".agents/agents/a.md"
            source.write_text(
                source.read_text(encoding="utf-8").replace(
                    "Test agent.", "Changed summary."
                ),
                encoding="utf-8",
            )
            findings = sync.check_all(root)
            self.assertTrue(any("stale runtime file" in finding for finding in findings))

    def test_missing_and_extra_files(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            write_root(root)
            sync.write_all(root)
            (root / ".opencode/agents/a.md").unlink()
            extra = root / ".opencode/agents/extra.md"
            extra.write_text(
                "---\n# Generated from .agents/agents/extra.md by task agents:sync. "
                "Do not edit.\n---\n# Extra\n",
                encoding="utf-8",
            )
            findings = sync.check_all(root)
            self.assertTrue(any("missing runtime file" in finding for finding in findings))
            self.assertTrue(any("extra runtime file" in finding for finding in findings))

    def test_write_prunes_generated_extra(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            write_root(root)
            sync.write_all(root)
            extra = root / ".opencode/agents/extra.md"
            extra.write_text(
                "---\n# Generated from .agents/agents/extra.md by task agents:sync. "
                "Do not edit.\n---\n# Extra\n",
                encoding="utf-8",
            )
            sync.write_all(root)
            self.assertFalse(extra.exists())

    def test_body_preserved(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            write_root(root)
            sync.write_all(root)
            source = (root / ".agents/agents/a.md").read_text(encoding="utf-8")
            body = source.split("---", 2)[2]
            generated = (root / ".opencode/agents/a.md").read_text(encoding="utf-8")
            self.assertTrue(generated.endswith(body))


if __name__ == "__main__":
    unittest.main()
