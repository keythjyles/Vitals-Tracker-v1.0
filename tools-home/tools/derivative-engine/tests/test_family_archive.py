"""Actual ZIP/family integrity and recovery checks; no production mutation."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from family_archive import archive_family, restore_family, inventory, directories, verify_archive


class FamilyArchive(unittest.TestCase):
    def test_whole_family_roundtrip_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            family = root / 'Master'
            family.mkdir()
            for name, body in [('Master.mp4', b'original'), ('1_Master.mp4', b'derivative'),
                               ('branches/2_1_Master.mp4', b'branch'),
                               ('covers/1_Master.png', b'portrait'),
                               ('recipes/1_Master.json', b'{"recipe":1}'),
                               ('delivery_receipts/1_Master.json', b'{"saved":true}'),
                               ('lineage.json', b'{"schema":"GS-Production-Family-1"}')]:
                p = family / name
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(body)
            before = inventory(family)
            (family / 'empty_branch').mkdir()
            (family / 'empty_covers').mkdir()
            result = archive_family(family, root / 'Master.zip')
            self.assertTrue(result['verified'])
            restored = root / 'Recovered_Master'
            self.assertTrue(restore_family(root / 'Master.zip', restored)['verified'])
            self.assertEqual(inventory(restored), before)
            self.assertEqual(inventory(family), before)
            self.assertEqual(directories(restored), directories(family))
            with self.assertRaises(FileExistsError):
                restore_family(root / 'Master.zip', restored)
            with self.assertRaises(FileExistsError):
                archive_family(family, root / 'Master.zip')
            with self.assertRaises(ValueError):
                archive_family(family, family / 'inside.zip')

    def test_corrupt_or_incomplete_archive_is_never_restored(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            family = root / 'Master'
            family.mkdir()
            (family / 'lineage.json').write_text('{}')
            (family / 'Master.mp4').write_bytes(b'original')
            archive_family(family, root / 'good.zip')
            with zipfile.ZipFile(root / 'good.zip') as z:
                manifest = json.loads(z.read('__gs_family_archive__.json'))
            for attack in ['corrupt', 'omission', 'traversal', 'unexpected']:
                with zipfile.ZipFile(root / (attack + '.zip'), 'x') as z:
                    z.writestr('__gs_family_archive__.json', json.dumps(manifest))
                    z.writestr('lineage.json', '{}')
                    if attack != 'omission':
                        z.writestr('Master.mp4', b'changed' if attack == 'corrupt' else b'original')
                    if attack == 'traversal':
                        z.writestr('../escape', b'bad')
                    if attack == 'unexpected':
                        z.writestr('orphan.mp4', b'unindexed')
                destination = root / (attack + '_restored')
                with self.assertRaises(ValueError):
                    restore_family(root / (attack + '.zip'), destination)
                self.assertFalse(destination.exists())


if __name__ == '__main__':
    unittest.main(verbosity=2)
