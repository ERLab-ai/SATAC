"""Inventory is deterministic and does not infer knowledge or modify archives."""
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from pipelines.audit_spatial_foundation import inventory, neighbors, ring, read_pinned, CELL_FILE, CELL_BLOB


class SpatialFoundationInventoryTest(unittest.TestCase):
    def test_pinned_counts_and_source_scope(self):
        a = inventory()
        self.assertEqual(a["cells"], 2480)
        self.assertEqual(a["area_km2"], {"minimum": 1791.2, "maximum": 2102.0,
                                         "sum_full_hexagons": 4842567.0})
        self.assertEqual(a["watercourse"], {"positive_length_cells": 251, "sum_mapped_km": 11807.82})
        self.assertEqual(a["geology"]["cells_with_inherited_association"], 1847)
        self.assertEqual(a["geology"]["cells_without_inherited_association"], 633)
        self.assertEqual(a["geology"]["cells_with_watercourse_and_province"], 159)
        self.assertEqual(a["neighbors"]["undirected_edges"], 7042)
        self.assertEqual(sum(a["neighbors"]["component_sizes"]), 2480)
        self.assertIn("land-center", a["coverage"])
        self.assertEqual(a["geodesic_check"]["status"], "not_run")
        self.assertEqual(a, inventory())

    def test_geometry_and_adjacency(self):
        a = inventory(include_cells=True)
        cells = {c["cell_id"]: c for c in a["cell_inventory"]}
        self.assertEqual(len(cells), 2480)
        for ident, c in cells.items():
            points = c["geometry"]["coordinates"][0]
            self.assertEqual(len(points), 7)
            self.assertEqual(points[0], points[-1])
            self.assertEqual(len({tuple(p) for p in points[:-1]}), 6)
            self.assertEqual(c["geometry_role"], "derived_display_grid")
            self.assertEqual(c["knowledge_coverage"], "not_assessed")
            for n in c["neighbor_ids"]:
                self.assertIn(ident, cells[n]["neighbor_ids"])
        self.assertIn((552, 131), neighbors(551, 131))
        self.assertIn((551, 131), neighbors(552, 131))
        self.assertEqual(len(ring(551, 131)), 7)

    def test_modified_input_is_rejected(self):
        with TemporaryDirectory() as root:
            (Path(root) / CELL_FILE).write_bytes(b"{}")
            with self.assertRaisesRegex(ValueError, "pinned grid input mismatch"):
                read_pinned(root, CELL_FILE, CELL_BLOB)
