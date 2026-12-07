"""Import owner-labelled pool CSV into graded qrels JSON."""

from __future__ import annotations

import argparse
import csv
import logging
from pathlib import Path
from typing import Dict

from eval.io_utils import save_qrels

logger = logging.getLogger(__name__)

VALID_GRADE_STRINGS = {
    "0": 0,
    "0.0": 0,
    "1": 1,
    "1.0": 1,
    "2": 2,
    "2.0": 2,
}


def import_csv_to_qrels(csv_path: Path) -> Dict[str, Dict[str, int]]:
    """Parse a labelled pool CSV into {query_id: {product_id: grade}}.

    Rows with empty grade are skipped. Queries without any graded row are omitted
    so run_eval treats them as unlabelled.
    """
    qrels: Dict[str, Dict[str, int]] = {}
    with open(csv_path, "r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None:
            raise ValueError(f"{csv_path}: CSV file is empty or missing header")
        fields = {name.strip(): name for name in reader.fieldnames if name}
        required = {"product_id", "grade"}
        missing = required - set(fields)
        if missing:
            raise ValueError(f"{csv_path}: missing required columns: {sorted(missing)}")
        qid_col = fields.get("query_id") or fields.get("query")
        if not qid_col:
            raise ValueError(f"{csv_path}: missing 'query_id' (or 'query') column")

        pid_col = fields["product_id"]
        grade_col = fields["grade"]

        for row_num, row in enumerate(reader, start=2):
            raw_grade = (row.get(grade_col) or "").strip()
            if not raw_grade:
                continue
            if raw_grade not in VALID_GRADE_STRINGS:
                qid_dbg = (row.get(qid_col) or "").strip()
                raise ValueError(
                    f"{csv_path}:{row_num}: invalid grade {raw_grade!r} for query '{qid_dbg}' (expected 0, 1, or 2)"
                )
            grade = VALID_GRADE_STRINGS[raw_grade]
            qid = (row.get(qid_col) or "").strip()
            pid = (row.get(pid_col) or "").strip()
            if not qid or not pid:
                raise ValueError(f"{csv_path}:{row_num}: blank query_id or product_id on graded row")

            bucket = qrels.setdefault(qid, {})
            # If duplicate product rows appear for one query, keep the highest grade.
            bucket[pid] = max(bucket.get(pid, grade), grade)

    return qrels


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    parser = argparse.ArgumentParser(description="Convert labelled pool CSV to graded qrels JSON.")
    parser.add_argument("--pool", required=True, type=Path, help="Path to labelled pool CSV.")
    parser.add_argument("--out", required=True, type=Path, help="Output qrels JSON path.")
    args = parser.parse_args()

    qrels = import_csv_to_qrels(args.pool)
    save_qrels(args.out, qrels)
    total_pairs = sum(len(v) for v in qrels.values())
    logger.info("Imported %d judgements across %d queries -> %s", total_pairs, len(qrels), args.out)


if __name__ == "__main__":
    main()
