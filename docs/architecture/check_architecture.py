"""Documentation consistency checks; run after reviewing source changes."""
import hashlib
import json
import unittest
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from build_architecture_explorer import ROOT, DOC, build

# This batch's documentation files are excluded from the original-source inventory.
ADDITIONS = {'architecture-explorer.html', 'build_architecture_explorer.py', 'docs/architecture/check_architecture.py', 'docs/architecture/catalog.json', 'docs/architecture/journeys.json', 'docs/architecture/explorer.template.html', 'docs/architecture/README.md'}

def current_files():
    return {p.relative_to(ROOT).as_posix() for p in ROOT.rglob('*') if p.is_file() and not any(x in {'.git','__pycache__','node_modules','.DS_Store','.pytest_cache','test-results','playwright-report'} for x in p.relative_to(ROOT).parts) and p.relative_to(ROOT).as_posix() not in ADDITIONS}

class ArchitectureExplorerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog = json.loads((DOC / 'catalog.json').read_text())
        cls.files = {f['path']:f for f in cls.catalog['files']}
    def test_inventory(self):
        self.assertEqual(len(self.files),len(self.catalog['files']))
        self.assertEqual(current_files(),set(self.files))
    def test_source_hashes(self):
        for path, item in self.files.items():
            with self.subTest(path=path):
                self.assertEqual(hashlib.sha256((ROOT/path).read_bytes()).hexdigest(),item['sha256'])
    def test_descriptions(self):
        for item in self.files.values():
            for key in ('name','layer','purpose','importance','execution','status'):
                self.assertTrue(item[key].strip())
    def test_relationships(self):
        for e in self.catalog['edges']:
            self.assertIn(e['source'],self.files)
            self.assertIn(e['target'],self.files)
            self.assertNotEqual(e['source'],e['target'])
            self.assertGreaterEqual(e['line'],1)
            self.assertLessEqual(e['line'],len((ROOT/e['source']).read_text(errors='replace').splitlines()))
    def test_journeys(self):
        journeys=json.loads((DOC/'journeys.json').read_text())
        self.assertEqual(len(journeys),12)
        for j in journeys:
            self.assertTrue(j['summary'] and j['caution'])
            for s in j['steps']:
                for p in s[1:]: self.assertIn(p,self.files)
    def test_generated_html(self):
        self.assertEqual((ROOT/'architecture-explorer.html').read_text(),build())

if __name__=='__main__': unittest.main()
