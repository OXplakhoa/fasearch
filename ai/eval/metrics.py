"""Graded Information Retrieval metrics and aggregation for search evaluation.

Relevance grades:
    0 = not relevant
    1 = partially relevant / Lookalike
    2 = exact / highly relevant match

Unlabelled queries (missing from qrels or having an empty judgement map) are
tracked separately and excluded from metric averages.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import math
import statistics
from typing import Any, Dict, List, Mapping, Optional, Sequence


@dataclass(frozen=True)
class QuerySpec:
    """Single evaluation query loaded from queries JSONL."""

    id: str
    type: str  # "text" | "image"
    query: str
    lang: str = "na"
    notes: str = ""
    source: str = ""
    source_product_id: Optional[str] = None


@dataclass(frozen=True)
class RetrievedItem:
    """Normalized search result item returned by the AI search engine."""

    rank: int
    product_id: Optional[str]
    point_id: str
    score: float
    file_name: str = ""
    catalog: str = ""
    brand: str = ""
    name: str = ""
    image_url: str = ""

    @property
    def eval_id(self) -> str:
        """Identifier used to match against qrels product IDs."""
        if self.product_id is not None and str(self.product_id).strip():
            return str(self.product_id).strip()
        return f"point:{self.point_id}"


@dataclass(frozen=True)
class QueryEvalRecord:
    """Per-query retrieval output and computed metrics."""

    query: QuerySpec
    retrieved: List[RetrievedItem]
    latency_ms: float
    labelled: bool
    recall_at_k: Optional[float]
    ndcg_at_k: Optional[float]
    reciprocal_rank: Optional[float]
    relevant_total: int
    relevant_retrieved_at_k: int
    grades_at_k: List[int] = field(default_factory=list)
    translated_query: Optional[str] = None
    query_language: Optional[str] = None
    error: Optional[str] = None


def is_query_labelled(qrel: Optional[Mapping[str, int]]) -> bool:
    """Return True if at least one relevance judgement exists for the query."""
    return bool(qrel)


def _dedup_top_k(retrieved_ids: Sequence[str], k: int) -> List[Optional[str]]:
    """Return length <= k list keeping first occurrence of each ID; duplicates become None."""
    if k <= 0:
        return []
    seen = set()
    out: List[Optional[str]] = []
    for item_id in retrieved_ids[:k]:
        key = str(item_id).strip()
        if not key or key in seen:
            out.append(None)
        else:
            seen.add(key)
            out.append(key)
    return out


def recall_at_k(retrieved_ids: Sequence[str], qrel: Mapping[str, int], k: int = 10) -> float:
    """Compute Recall@K using binary threshold grade >= 1.

    Duplicate product IDs within top-K only count once.
    Returns 0.0 if k <= 0 or no item in qrel has grade >= 1.
    """
    if k <= 0 or not qrel:
        return 0.0
    relevant = {pid for pid, grade in qrel.items() if int(grade) >= 1}
    if not relevant:
        return 0.0
    deduped = _dedup_top_k(retrieved_ids, k)
    hits = sum(1 for pid in deduped if pid is not None and pid in relevant)
    return hits / float(len(relevant))


def ndcg_at_k(retrieved_ids: Sequence[str], qrel: Mapping[str, int], k: int = 10) -> float:
    """Compute nDCG@K with exponential gain (2**grade - 1) / log2(rank + 1).

    Duplicate product IDs within top-K receive 0 gain on repeat appearances so
    nDCG@K stays bounded in [0.0, 1.0].
    """
    if k <= 0 or not qrel:
        return 0.0
    ideal_grades = sorted((int(g) for g in qrel.values() if int(g) > 0), reverse=True)[:k]
    if not ideal_grades:
        return 0.0
    idcg = sum(((2 ** g) - 1) / math.log2(rank + 1) for rank, g in enumerate(ideal_grades, start=1))
    if idcg <= 0.0:
        return 0.0

    deduped = _dedup_top_k(retrieved_ids, k)
    dcg = 0.0
    for rank, pid in enumerate(deduped, start=1):
        if pid is None:
            continue
        grade = max(0, int(qrel.get(pid, 0)))
        if grade > 0:
            dcg += ((2 ** grade) - 1) / math.log2(rank + 1)
    return dcg / idcg


def reciprocal_rank(
    retrieved_ids: Sequence[str],
    qrel: Mapping[str, int],
    k: Optional[int] = None,
) -> float:
    """Compute Reciprocal Rank (1 / 1-indexed rank) of the first item with grade >= 1."""
    if not qrel:
        return 0.0
    window = retrieved_ids[:k] if k is not None else retrieved_ids
    for rank, item_id in enumerate(window, start=1):
        key = str(item_id).strip()
        if int(qrel.get(key, 0)) >= 1:
            return 1.0 / float(rank)
    return 0.0


def _percentile(values: Sequence[float], pct: float) -> Optional[float]:
    if not values:
        return None
    ordered = sorted(values)
    if len(ordered) == 1:
        return ordered[0]
    rank = (pct / 100.0) * (len(ordered) - 1)
    lo = int(math.floor(rank))
    hi = int(math.ceil(rank))
    if lo == hi:
        return ordered[lo]
    return ordered[lo] + (rank - lo) * (ordered[hi] - ordered[lo])


def _aggregate_group(records: Sequence[QueryEvalRecord], k: int) -> Dict[str, Any]:
    labelled = [r for r in records if r.labelled]
    unlabelled = [r for r in records if not r.labelled]
    latencies = [r.latency_ms for r in records if r.error is None]

    mean_recall = (
        sum(r.recall_at_k for r in labelled if r.recall_at_k is not None) / len(labelled)
        if labelled
        else None
    )
    mean_ndcg = (
        sum(r.ndcg_at_k for r in labelled if r.ndcg_at_k is not None) / len(labelled)
        if labelled
        else None
    )
    mean_mrr = (
        sum(r.reciprocal_rank for r in labelled if r.reciprocal_rank is not None) / len(labelled)
        if labelled
        else None
    )

    return {
        "total_queries": len(records),
        "labelled_queries": len(labelled),
        "unlabelled_queries": len(unlabelled),
        "error_queries": sum(1 for r in records if r.error is not None),
        f"recall_at_{k}": round(mean_recall, 4) if mean_recall is not None else None,
        f"ndcg_at_{k}": round(mean_ndcg, 4) if mean_ndcg is not None else None,
        "mrr": round(mean_mrr, 4) if mean_mrr is not None else None,
        "latency_mean_ms": round(statistics.mean(latencies), 2) if latencies else None,
        "latency_p50_ms": round(_percentile(latencies, 50), 2) if latencies else None,
        "latency_p95_ms": round(_percentile(latencies, 95), 2) if latencies else None,
    }


def evaluate_query_records(
    specs_with_results: Sequence[Dict[str, Any]],
    qrels: Mapping[str, Mapping[str, int]],
    k: int = 10,
) -> Dict[str, Any]:
    """Score retrieved results against graded qrels and build full summary + per-query records.

    Args:
        specs_with_results: List of dicts with keys:
            - query: QuerySpec
            - retrieved: List[RetrievedItem]
            - latency_ms: float
            - translated_query: Optional[str]
            - query_language: Optional[str]
            - error: Optional[str]
        qrels: Mapping query_id -> {product_id -> grade (0/1/2)}.
        k: Cutoff K for Recall@K, nDCG@K, and MRR@K.
    """
    if k <= 0:
        raise ValueError("k must be positive")

    records: List[QueryEvalRecord] = []
    for entry in specs_with_results:
        spec: QuerySpec = entry["query"]
        retrieved: List[RetrievedItem] = entry["retrieved"]
        latency_ms = float(entry.get("latency_ms", 0.0))
        qrel = qrels.get(spec.id)
        labelled = is_query_labelled(qrel)

        retrieved_ids = [item.eval_id for item in retrieved]
        if labelled and qrel is not None:
            rec_k = recall_at_k(retrieved_ids, qrel, k=k)
            ndcg_k = ndcg_at_k(retrieved_ids, qrel, k=k)
            rr = reciprocal_rank(retrieved_ids, qrel, k=k)
            rel_total = sum(1 for g in qrel.values() if int(g) >= 1)
            seen_hits = set()
            rel_hits = 0
            grades_k = []
            for item in retrieved[:k]:
                eid = item.eval_id
                g = int(qrel.get(eid, 0))
                grades_k.append(g)
                if g >= 1 and eid not in seen_hits:
                    seen_hits.add(eid)
                    rel_hits += 1
        else:
            rec_k = None
            ndcg_k = None
            rr = None
            rel_total = 0
            rel_hits = 0
            grades_k = []

        records.append(
            QueryEvalRecord(
                query=spec,
                retrieved=retrieved,
                latency_ms=latency_ms,
                labelled=labelled,
                recall_at_k=rec_k,
                ndcg_at_k=ndcg_k,
                reciprocal_rank=rr,
                relevant_total=rel_total,
                relevant_retrieved_at_k=rel_hits,
                grades_at_k=grades_k,
                translated_query=entry.get("translated_query"),
                query_language=entry.get("query_language"),
                error=entry.get("error"),
            )
        )

    by_type: Dict[str, Dict[str, Any]] = {}
    for qtype in sorted({r.query.type for r in records}):
        by_type[qtype] = _aggregate_group([r for r in records if r.query.type == qtype], k)

    by_lang: Dict[str, Dict[str, Any]] = {}
    for qlang in sorted({r.query.lang for r in records}):
        by_lang[qlang] = _aggregate_group([r for r in records if r.query.lang == qlang], k)

    unlabelled_list = [
        {
            "id": r.query.id,
            "type": r.query.type,
            "lang": r.query.lang,
            "query": r.query.query,
            "notes": r.query.notes,
        }
        for r in records
        if not r.labelled
    ]

    return {
        "k": k,
        "overall": _aggregate_group(records, k),
        "by_type": by_type,
        "by_lang": by_lang,
        "unlabelled_queries": unlabelled_list,
        "records": records,
    }
