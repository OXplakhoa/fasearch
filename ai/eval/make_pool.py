"""Pool top-K search results into a spreadsheet-friendly CSV for owner relevance labelling."""

from __future__ import annotations

import argparse
import csv
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional

from eval.client import search_image, search_text
from eval.import_qrels import import_csv_to_qrels
from eval.io_utils import load_catalog_lookup, load_queries, resolve_image_path, save_qrels
from eval.metrics import RetrievedItem

logger = logging.getLogger(__name__)

DEFAULT_ENGINE_URL = "http://127.0.0.1:8024"
DEFAULT_CATALOG_PATH = Path(__file__).resolve().parent / "data" / "catalog_lookup.json"

POOL_COLUMNS = [
    "query_id",
    "query_type",
    "lang",
    "query",
    "rank",
    "product_id",
    "name",
    "brand",
    "image_url",
    "score",
    "grade",
]


def build_pool_rows(
    queries_path: Path,
    engine_url: str,
    limit: int = 20,
    timeout: float = 30.0,
    catalog_path: Optional[Path] = None,
    image_base_url: str = "",
) -> List[Dict[str, Any]]:
    """Query the search engine for each query and return flat CSV row dicts."""
    specs = load_queries(queries_path)
    effective_catalog = catalog_path if catalog_path is not None else (
        DEFAULT_CATALOG_PATH if DEFAULT_CATALOG_PATH.exists() else None
    )
    catalog_lookup = load_catalog_lookup(effective_catalog)

    rows: List[Dict[str, Any]] = []
    for spec in specs:
        items: List[RetrievedItem]
        if spec.type == "text":
            items, _, _, _ = search_text(
                engine_url=engine_url,
                query=spec.query,
                limit=limit,
                timeout=timeout,
                catalog_lookup=catalog_lookup,
                image_base_url=image_base_url,
            )
        elif spec.type == "image":
            img_path = resolve_image_path(spec.query, queries_path.parent)
            items, _ = search_image(
                engine_url=engine_url,
                image_path=img_path,
                limit=limit,
                timeout=timeout,
                catalog_lookup=catalog_lookup,
                image_base_url=image_base_url,
            )
        else:
            raise ValueError(f"Unsupported query type: {spec.type}")

        seen_pids = set()
        for item in items:
            pid = item.eval_id
            if pid in seen_pids:
                continue
            seen_pids.add(pid)
            rows.append(
                {
                    "query_id": spec.id,
                    "query_type": spec.type,
                    "lang": spec.lang,
                    "query": spec.query,
                    "rank": item.rank,
                    "product_id": pid,
                    "name": item.name,
                    "brand": item.brand,
                    "image_url": item.image_url,
                    "score": round(item.score, 6),
                    "grade": "",
                }
            )
    return rows


def write_pool_csv(out_path: Path, rows: List[Dict[str, Any]]) -> None:
    """Write pooled results as UTF-8 BOM CSV for Excel/Google Sheets compatibility."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=POOL_COLUMNS)
        writer.writeheader()
        for row in rows:
            writer.writerow(row)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    parser = argparse.ArgumentParser(
        description="Pool top-K search results into a CSV for labelling, or import a labelled CSV to qrels."
    )
    parser.add_argument("--queries", type=Path, help="Path to queries JSONL file (pool mode).")
    parser.add_argument("--engine", default=DEFAULT_ENGINE_URL, help="AI search service base URL.")
    parser.add_argument("--limit", type=int, default=20, help="Top-K results to pool per query (1..24).")
    parser.add_argument("--catalog", type=Path, default=None, help="Optional catalog_lookup.json path.")
    parser.add_argument("--image-base-url", default="", help="Optional base URL prefix for relative image paths.")
    parser.add_argument("--timeout", type=float, default=30.0, help="HTTP request timeout in seconds.")
    parser.add_argument("--import-csv", type=Path, default=None, help="Convert a filled pool CSV into qrels JSON.")
    parser.add_argument("--out", required=True, type=Path, help="Output CSV path (pool) or JSON path (import).")
    args = parser.parse_args()

    if args.import_csv is not None:
        qrels = import_csv_to_qrels(args.import_csv)
        save_qrels(args.out, qrels)
        logger.info("Imported %d labelled queries -> %s", len(qrels), args.out)
        return

    if args.queries is None:
        parser.error("--queries is required unless --import-csv is provided")
    if args.limit < 1 or args.limit > 24:
        parser.error("--limit must be between 1 and 24")

    rows = build_pool_rows(
        queries_path=args.queries,
        engine_url=args.engine,
        limit=args.limit,
        timeout=args.timeout,
        catalog_path=args.catalog,
        image_base_url=args.image_base_url,
    )
    write_pool_csv(args.out, rows)
    logger.info("Wrote %d pooled rows -> %s", len(rows), args.out)


if __name__ == "__main__":
    main()
