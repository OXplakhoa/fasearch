"""Run search evaluation against a live AI search service and write JSON + Markdown reports."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import logging
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional

from eval.client import search_image, search_text
from eval.io_utils import load_catalog_lookup, load_qrels, load_queries, resolve_image_path
from eval.metrics import QueryEvalRecord, RetrievedItem, evaluate_query_records

logger = logging.getLogger(__name__)

DEFAULT_ENGINE_URL = "http://127.0.0.1:8024"
DEFAULT_CATALOG_PATH = Path(__file__).resolve().parent / "data" / "catalog_lookup.json"


def _fmt_metric(value: Optional[float]) -> str:
    return f"{value:.4f}" if value is not None else "n/a"


def _fmt_ms(value: Optional[float]) -> str:
    return f"{value:.1f}" if value is not None else "n/a"


def render_summary_markdown(report: Mapping[str, Any]) -> str:
    """Render a concise Markdown summary table for overall, by-type, and by-lang metrics."""
    k = report["k"]
    recall_key = f"recall_at_{k}"
    ndcg_key = f"ndcg_at_{k}"
    label_status = report.get("label_status", "canonical")
    overall = report["overall"]

    lines: List[str] = [
        "# Search Evaluation Summary",
        "",
        f"- **Timestamp (UTC):** {report['timestamp']}",
        f"- **Engine:** `{report['engine_url']}`",
        f"- **Queries:** `{report['queries_file']}` ({overall['total_queries']} total)",
        f"- **Qrels:** `{report['qrels_file'] or 'none'}`",
        f"- **Label status:** **{label_status.upper()}**",
    ]
    if report.get("provisional"):
        lines.extend(
            [
                "",
                "> **PROVISIONAL BASELINE:** Computed using automatic weak labels "
                "(catalog source product = grade 2; text queries unlabelled). "
                "Do not compare final decisions until owner-labelled qrels are imported.",
            ]
        )

    lines.extend(
        [
            "",
            "| Slice | Group | Labelled | Unlabelled | "
            f"Recall@{k} | nDCG@{k} | MRR | Mean Latency (ms) |",
            "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
            "| overall | all | {labelled} | {unlabelled} | {rec} | {ndcg} | {mrr} | {lat} |".format(
                labelled=overall["labelled_queries"],
                unlabelled=overall["unlabelled_queries"],
                rec=_fmt_metric(overall[recall_key]),
                ndcg=_fmt_metric(overall[ndcg_key]),
                mrr=_fmt_metric(overall["mrr"]),
                lat=_fmt_ms(overall["latency_mean_ms"]),
            ),
        ]
    )

    for qtype, stats in report["by_type"].items():
        lines.append(
            "| type | {grp} | {labelled} | {unlabelled} | {rec} | {ndcg} | {mrr} | {lat} |".format(
                grp=qtype,
                labelled=stats["labelled_queries"],
                unlabelled=stats["unlabelled_queries"],
                rec=_fmt_metric(stats[recall_key]),
                ndcg=_fmt_metric(stats[ndcg_key]),
                mrr=_fmt_metric(stats["mrr"]),
                lat=_fmt_ms(stats["latency_mean_ms"]),
            )
        )

    for qlang, stats in report["by_lang"].items():
        lines.append(
            "| lang | {grp} | {labelled} | {unlabelled} | {rec} | {ndcg} | {mrr} | {lat} |".format(
                grp=qlang,
                labelled=stats["labelled_queries"],
                unlabelled=stats["unlabelled_queries"],
                rec=_fmt_metric(stats[recall_key]),
                ndcg=_fmt_metric(stats[ndcg_key]),
                mrr=_fmt_metric(stats["mrr"]),
                lat=_fmt_ms(stats["latency_mean_ms"]),
            )
        )

    unlabelled = report.get("unlabelled_queries", [])
    lines.extend(
        [
            "",
            f"## Unlabelled Queries ({len(unlabelled)} excluded from metrics)",
            "",
        ]
    )
    if not unlabelled:
        lines.append("None — all queries have at least one relevance judgement.")
    else:
        by_type_unlabelled: Dict[str, int] = {}
        for item in unlabelled:
            t = item["type"]
            by_type_unlabelled[t] = by_type_unlabelled.get(t, 0) + 1
        breakdown = ", ".join(f"{t}: {cnt}" for t, cnt in sorted(by_type_unlabelled.items()))
        lines.append(f"- Breakdown: {breakdown}")
        sample_ids = ", ".join(item["id"] for item in unlabelled[:15])
        suffix = f", ... (+{len(unlabelled) - 15} more)" if len(unlabelled) > 15 else ""
        lines.append(f"- Query IDs: `{sample_ids}`{suffix}")

    lines.append("")
    return "\n".join(lines)


def _serialize_record(record: QueryEvalRecord, k: int) -> Dict[str, Any]:
    return {
        "id": record.query.id,
        "type": record.query.type,
        "lang": record.query.lang,
        "query": record.query.query,
        "notes": record.query.notes,
        "source": record.query.source,
        "source_product_id": record.query.source_product_id,
        "labelled": record.labelled,
        f"recall_at_{k}": round(record.recall_at_k, 4) if record.recall_at_k is not None else None,
        f"ndcg_at_{k}": round(record.ndcg_at_k, 4) if record.ndcg_at_k is not None else None,
        "mrr": round(record.reciprocal_rank, 4) if record.reciprocal_rank is not None else None,
        "relevant_total": record.relevant_total,
        f"relevant_retrieved_at_{k}": record.relevant_retrieved_at_k,
        f"grades_at_{k}": record.grades_at_k,
        "latency_ms": round(record.latency_ms, 2),
        "translated_query": record.translated_query,
        "query_language": record.query_language,
        "error": record.error,
        "retrieved": [
            {
                "rank": item.rank,
                "product_id": item.product_id,
                "eval_id": item.eval_id,
                "point_id": item.point_id,
                "score": round(item.score, 6),
                "name": item.name,
                "brand": item.brand,
                "file_name": item.file_name,
                "image_url": item.image_url,
            }
            for item in record.retrieved
        ],
    }


def run_evaluation(
    queries_path: Path,
    engine_url: str,
    out_dir: Path,
    qrels_path: Optional[Path] = None,
    k: int = 10,
    limit: int = 10,
    timeout: float = 30.0,
    catalog_path: Optional[Path] = None,
    provisional: bool = False,
) -> Dict[str, Any]:
    """Execute all queries against engine_url, compute graded metrics, and save outputs."""
    specs = load_queries(queries_path)
    qrels = load_qrels(qrels_path) if qrels_path is not None else {}
    effective_catalog = catalog_path if catalog_path is not None else (
        DEFAULT_CATALOG_PATH if DEFAULT_CATALOG_PATH.exists() else None
    )
    catalog_lookup = load_catalog_lookup(effective_catalog)

    fetch_limit = max(limit, k)
    if fetch_limit > 24:
        raise ValueError("limit/k cannot exceed AI service MAX_SEARCH_LIMIT (24)")

    raw_entries: List[Dict[str, Any]] = []
    for spec in specs:
        retrieved: List[RetrievedItem] = []
        latency_ms = 0.0
        translated_query: Optional[str] = None
        query_language: Optional[str] = None
        error_msg: Optional[str] = None
        try:
            if spec.type == "text":
                retrieved, latency_ms, translated_query, query_language = search_text(
                    engine_url=engine_url,
                    query=spec.query,
                    limit=fetch_limit,
                    timeout=timeout,
                    catalog_lookup=catalog_lookup,
                )
            elif spec.type == "image":
                img_path = resolve_image_path(spec.query, queries_path.parent)
                retrieved, latency_ms = search_image(
                    engine_url=engine_url,
                    image_path=img_path,
                    limit=fetch_limit,
                    timeout=timeout,
                    catalog_lookup=catalog_lookup,
                )
            else:
                raise ValueError(f"Unsupported query type: {spec.type}")
        except Exception as exc:
            logger.error("Query %s failed: %s", spec.id, exc)
            error_msg = str(exc)

        raw_entries.append(
            {
                "query": spec,
                "retrieved": retrieved,
                "latency_ms": latency_ms,
                "translated_query": translated_query,
                "query_language": query_language,
                "error": error_msg,
            }
        )

    evaluated = evaluate_query_records(raw_entries, qrels=qrels, k=k)
    label_status = "provisional" if provisional else ("canonical" if qrels_path else "unlabelled")

    report: Dict[str, Any] = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "engine_url": engine_url,
        "queries_file": str(queries_path),
        "qrels_file": str(qrels_path) if qrels_path else None,
        "provisional": provisional,
        "label_status": label_status,
        "k": k,
        "overall": evaluated["overall"],
        "by_type": evaluated["by_type"],
        "by_lang": evaluated["by_lang"],
        "unlabelled_queries": evaluated["unlabelled_queries"],
        "per_query": [_serialize_record(r, k=k) for r in evaluated["records"]],
    }

    out_dir.mkdir(parents=True, exist_ok=True)
    results_file = out_dir / "results.json"
    summary_file = out_dir / "summary.md"

    with open(results_file, "w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=2, ensure_ascii=False)
        handle.write("\n")

    summary_md = render_summary_markdown(report)
    with open(summary_file, "w", encoding="utf-8") as handle:
        handle.write(summary_md)

    return report


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    parser = argparse.ArgumentParser(description="Run FaSearch AI search evaluation.")
    parser.add_argument("--queries", required=True, type=Path, help="Path to queries JSONL file.")
    parser.add_argument("--qrels", type=Path, default=None, help="Path to graded qrels JSON file.")
    parser.add_argument("--engine", default=DEFAULT_ENGINE_URL, help="AI search service base URL.")
    parser.add_argument("--out", required=True, type=Path, help="Output directory for results.json and summary.md.")
    parser.add_argument("--k", type=int, default=10, help="Cutoff K for Recall@K, nDCG@K, and MRR@K.")
    parser.add_argument("--limit", type=int, default=10, help="Results requested per query (1..24).")
    parser.add_argument("--catalog", type=Path, default=None, help="Optional catalog_lookup.json path.")
    parser.add_argument("--timeout", type=float, default=30.0, help="HTTP request timeout in seconds.")
    parser.add_argument(
        "--provisional",
        action="store_true",
        help="Mark output clearly as provisional baseline (e.g. automatic weak labels).",
    )
    args = parser.parse_args()

    report = run_evaluation(
        queries_path=args.queries,
        engine_url=args.engine,
        out_dir=args.out,
        qrels_path=args.qrels,
        k=args.k,
        limit=args.limit,
        timeout=args.timeout,
        catalog_path=args.catalog,
        provisional=args.provisional,
    )
    overall = report["overall"]
    k = report["k"]
    logger.info(
        "Evaluation complete (%s): labelled=%d, unlabelled=%d, Recall@%d=%s, nDCG@%d=%s, MRR=%s",
        report["label_status"],
        overall["labelled_queries"],
        overall["unlabelled_queries"],
        k,
        _fmt_metric(overall[f"recall_at_{k}"]),
        k,
        _fmt_metric(overall[f"ndcg_at_{k}"]),
        _fmt_metric(overall["mrr"]),
    )


if __name__ == "__main__":
    main()
