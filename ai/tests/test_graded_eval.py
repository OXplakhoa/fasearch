"""Unit tests for graded search evaluation metrics and CSV qrels importer.

Written with unittest.TestCase so tests run cleanly under both pytest
(gates.sh) and standard-library `python -m unittest`.
"""

from __future__ import annotations

import csv
import math
from pathlib import Path
import sys
import tempfile
import unittest

AI_DIR = Path(__file__).resolve().parents[1]
if str(AI_DIR) not in sys.path:
    sys.path.insert(0, str(AI_DIR))

from eval.import_qrels import import_csv_to_qrels
from eval.io_utils import load_qrels, load_queries
from eval.metrics import (
    QuerySpec,
    RetrievedItem,
    evaluate_query_records,
    is_query_labelled,
    ndcg_at_k,
    recall_at_k,
    reciprocal_rank,
)
from eval.run_eval import render_summary_markdown


class TestGradedMetrics(unittest.TestCase):
    def test_recall_at_k_known_examples(self) -> None:
        qrel = {"p1": 2, "p2": 1, "p3": 0, "p4": 2}
        # Relevant = {p1, p2, p4} -> 3 items
        self.assertAlmostEqual(recall_at_k(["p1", "p3", "p2"], qrel, k=3), 2.0 / 3.0)
        self.assertAlmostEqual(recall_at_k(["p1", "p4", "p2"], qrel, k=3), 1.0)
        self.assertAlmostEqual(recall_at_k(["p3", "x", "y"], qrel, k=3), 0.0)
        self.assertAlmostEqual(recall_at_k(["p1", "p2", "p4"], qrel, k=1), 1.0 / 3.0)

    def test_recall_at_k_deduplicates_top_k(self) -> None:
        qrel = {"p1": 2, "p2": 1}
        self.assertAlmostEqual(recall_at_k(["p1", "p1", "p3"], qrel, k=3), 0.5)

    def test_recall_at_k_edge_cases(self) -> None:
        self.assertEqual(recall_at_k(["p1"], {}, k=10), 0.0)
        self.assertEqual(recall_at_k(["p1"], {"p1": 0}, k=10), 0.0)
        self.assertEqual(recall_at_k(["p1"], {"p1": 2}, k=0), 0.0)

    def test_ndcg_at_k_ideal_and_swapped(self) -> None:
        # Grades: p1=2 (gain=3), p2=1 (gain=1), p3=0 (gain=0)
        qrel = {"p1": 2, "p2": 1, "p3": 0}
        # Ideal order: p1 at rank 1, p2 at rank 2
        self.assertAlmostEqual(ndcg_at_k(["p1", "p2", "p3"], qrel, k=3), 1.0)

        # Swapped order: p2 at rank 1, p1 at rank 2
        idcg = 3.0 / math.log2(2) + 1.0 / math.log2(3)
        dcg = 1.0 / math.log2(2) + 3.0 / math.log2(3)
        self.assertAlmostEqual(ndcg_at_k(["p2", "p1", "p3"], qrel, k=3), dcg / idcg)

    def test_ndcg_at_k_single_hit_at_rank_2(self) -> None:
        qrel = {"p1": 2}
        expected = (3.0 / math.log2(3)) / (3.0 / math.log2(2))
        self.assertAlmostEqual(ndcg_at_k(["x", "p1", "y"], qrel, k=10), expected)

    def test_ndcg_at_k_deduplicates_repeats(self) -> None:
        qrel = {"p1": 2}
        # Second appearance of p1 must not inflate nDCG above 1.0
        self.assertAlmostEqual(ndcg_at_k(["p1", "p1"], qrel, k=2), 1.0)

    def test_ndcg_at_k_zero_when_no_positive_grades(self) -> None:
        self.assertEqual(ndcg_at_k(["p1", "p2"], {"p1": 0, "p2": 0}, k=10), 0.0)
        self.assertEqual(ndcg_at_k(["p1"], {}, k=10), 0.0)

    def test_reciprocal_rank(self) -> None:
        qrel = {"p1": 0, "p2": 1, "p3": 2}
        self.assertAlmostEqual(reciprocal_rank(["p3", "p2"], qrel), 1.0)
        self.assertAlmostEqual(reciprocal_rank(["p1", "x", "p2"], qrel), 1.0 / 3.0)
        self.assertEqual(reciprocal_rank(["p1", "x"], qrel), 0.0)
        self.assertEqual(reciprocal_rank(["p1", "x", "p2"], qrel, k=2), 0.0)

    def test_evaluate_query_records_excludes_unlabelled_and_groups_by_type_lang(self) -> None:
        q1 = QuerySpec(id="q1", type="text", query="ao thun", lang="vi")
        q2 = QuerySpec(id="q2", type="text", query="white shirt", lang="en")
        q3 = QuerySpec(id="q3", type="image", query="/tmp/img.jpg", lang="na", source="catalog")

        entries = [
            {
                "query": q1,
                "retrieved": [
                    RetrievedItem(rank=1, product_id="10", point_id="10", score=0.9),
                    RetrievedItem(rank=2, product_id="20", point_id="20", score=0.8),
                ],
                "latency_ms": 10.0,
            },
            {
                "query": q2,
                "retrieved": [
                    RetrievedItem(rank=1, product_id="99", point_id="99", score=0.7),
                ],
                "latency_ms": 20.0,
            },
            {
                "query": q3,
                "retrieved": [
                    RetrievedItem(rank=1, product_id="30", point_id="30", score=0.95),
                ],
                "latency_ms": 30.0,
            },
        ]
        # q2 is unlabelled; q1 and q3 are labelled
        qrels = {
            "q1": {"10": 2, "20": 0},
            "q3": {"30": 2, "31": 1},
        }
        self.assertTrue(is_query_labelled(qrels["q1"]))
        self.assertFalse(is_query_labelled(qrels.get("q2")))

        summary = evaluate_query_records(entries, qrels=qrels, k=10)
        overall = summary["overall"]
        self.assertEqual(overall["total_queries"], 3)
        self.assertEqual(overall["labelled_queries"], 2)
        self.assertEqual(overall["unlabelled_queries"], 1)

        # q1: recall=1.0, ndcg=1.0, mrr=1.0
        # q3: recall=0.5, ndcg=(3/log2(2)) / (3/log2(2) + 1/log2(3)), mrr=1.0
        q3_ndcg = 3.0 / (3.0 + (1.0 / math.log2(3)))
        self.assertAlmostEqual(overall["recall_at_10"], round((1.0 + 0.5) / 2.0, 4))
        self.assertAlmostEqual(overall["ndcg_at_10"], round((1.0 + q3_ndcg) / 2.0, 4))
        self.assertAlmostEqual(overall["mrr"], 1.0)

        self.assertEqual(summary["by_type"]["text"]["labelled_queries"], 1)
        self.assertEqual(summary["by_type"]["text"]["unlabelled_queries"], 1)
        self.assertEqual(summary["by_type"]["image"]["labelled_queries"], 1)
        self.assertIsNone(summary["by_lang"]["en"]["recall_at_10"])
        self.assertEqual(len(summary["unlabelled_queries"]), 1)
        self.assertEqual(summary["unlabelled_queries"][0]["id"], "q2")


class TestCsvQrelsImporter(unittest.TestCase):
    def test_import_csv_to_qrels(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            csv_path = Path(tmp) / "pool.csv"
            with open(csv_path, "w", encoding="utf-8-sig", newline="") as f:
                writer = csv.DictWriter(
                    f,
                    fieldnames=["query_id", "query", "rank", "product_id", "name", "brand", "image_url", "grade"],
                )
                writer.writeheader()
                writer.writerow({"query_id": "q1", "query": "tee", "rank": 1, "product_id": "101", "grade": "2"})
                writer.writerow({"query_id": "q1", "query": "tee", "rank": 2, "product_id": "102", "grade": "1.0"})
                writer.writerow({"query_id": "q1", "query": "tee", "rank": 3, "product_id": "103", "grade": "0"})
                writer.writerow({"query_id": "q2", "query": "cap", "rank": 1, "product_id": "201", "grade": ""})

            qrels = import_csv_to_qrels(csv_path)
            self.assertEqual(qrels, {"q1": {"101": 2, "102": 1, "103": 0}})

    def test_import_csv_rejects_invalid_grade(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            csv_path = Path(tmp) / "bad.csv"
            with open(csv_path, "w", encoding="utf-8", newline="") as f:
                writer = csv.DictWriter(f, fieldnames=["query_id", "product_id", "grade"])
                writer.writeheader()
                writer.writerow({"query_id": "q1", "product_id": "101", "grade": "3"})

            with self.assertRaises(ValueError):
                import_csv_to_qrels(csv_path)


class TestIoAndReporting(unittest.TestCase):
    def test_load_queries_and_qrels(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            qpath = Path(tmp) / "queries.jsonl"
            qpath.write_text(
                '{"id": "q1", "type": "text", "query": "áo thun", "lang": "vi", "notes": "n1"}\n'
                '{"id": "q2", "type": "image", "query": "/tmp/a.jpg", "lang": "na", "source": "catalog"}\n',
                encoding="utf-8",
            )
            specs = load_queries(qpath)
            self.assertEqual(len(specs), 2)
            self.assertEqual(specs[0].id, "q1")
            self.assertEqual(specs[1].source, "catalog")

            rpath = Path(tmp) / "qrels.json"
            rpath.write_text('{"q1": {"10": 2, "11": 0}}', encoding="utf-8")
            qrels = load_qrels(rpath)
            self.assertEqual(qrels, {"q1": {"10": 2, "11": 0}})

    def test_render_summary_markdown_provisional_banner(self) -> None:
        report = {
            "timestamp": "2026-12-07T00:00:00Z",
            "engine_url": "http://127.0.0.1:8024",
            "queries_file": "eval/data/queries.jsonl",
            "qrels_file": "eval/data/provisional_qrels.json",
            "provisional": True,
            "label_status": "provisional",
            "k": 10,
            "overall": {
                "total_queries": 2,
                "labelled_queries": 1,
                "unlabelled_queries": 1,
                "recall_at_10": 1.0,
                "ndcg_at_10": 1.0,
                "mrr": 1.0,
                "latency_mean_ms": 12.3,
            },
            "by_type": {
                "image": {
                    "labelled_queries": 1,
                    "unlabelled_queries": 0,
                    "recall_at_10": 1.0,
                    "ndcg_at_10": 1.0,
                    "mrr": 1.0,
                    "latency_mean_ms": 12.3,
                }
            },
            "by_lang": {},
            "unlabelled_queries": [{"id": "t001", "type": "text", "lang": "vi", "query": "ao", "notes": ""}],
        }
        md = render_summary_markdown(report)
        self.assertIn("PROVISIONAL BASELINE", md)
        self.assertIn("Unlabelled Queries (1 excluded from metrics)", md)


if __name__ == "__main__":
    unittest.main()
