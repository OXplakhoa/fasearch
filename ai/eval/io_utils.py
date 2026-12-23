"""I/O helpers for loading queries JSONL, qrels JSON, and catalog lookup."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional

from eval.metrics import QuerySpec

VALID_QUERY_TYPES = {"text", "image"}
VALID_GRADES = {0, 1, 2}


def load_queries(path: Path) -> List[QuerySpec]:
    """Load queries from a JSONL file.

    Each non-empty line must be a JSON object with: id, type (text|image), query, lang.
    Optional fields: notes, source, source_product_id.
    """
    specs: List[QuerySpec] = []
    seen_ids = set()
    with open(path, "r", encoding="utf-8") as handle:
        for line_no, raw_line in enumerate(handle, start=1):
            stripped = raw_line.strip()
            if not stripped:
                continue
            try:
                obj = json.loads(stripped)
            except json.JSONDecodeError as exc:
                raise ValueError(f"{path}:{line_no}: invalid JSON: {exc}") from exc
            if not isinstance(obj, dict):
                raise ValueError(f"{path}:{line_no}: expected JSON object")

            qid = str(obj.get("id", "")).strip()
            qtype = str(obj.get("type", "")).strip().lower()
            query = str(obj.get("query", "")).strip()
            lang = str(obj.get("lang", "")).strip().lower() or ("na" if qtype == "image" else "en")
            notes = str(obj.get("notes", "") or "").strip()
            source = str(obj.get("source", "") or "").strip()
            src_pid = obj.get("source_product_id")
            src_pid_str = str(src_pid).strip() if src_pid is not None and str(src_pid).strip() else None

            if not qid:
                raise ValueError(f"{path}:{line_no}: missing 'id'")
            if qid in seen_ids:
                raise ValueError(f"{path}:{line_no}: duplicate query id '{qid}'")
            if qtype not in VALID_QUERY_TYPES:
                raise ValueError(f"{path}:{line_no}: invalid type '{qtype}' (expected text|image)")
            if not query:
                raise ValueError(f"{path}:{line_no}: missing 'query'")

            seen_ids.add(qid)
            specs.append(
                QuerySpec(
                    id=qid,
                    type=qtype,
                    query=query,
                    lang=lang,
                    notes=notes,
                    source=source,
                    source_product_id=src_pid_str,
                )
            )
    return specs


def load_qrels(path: Path) -> Dict[str, Dict[str, int]]:
    """Load graded qrels JSON mapping query_id -> {product_id: grade (0|1|2)}."""
    with open(path, "r", encoding="utf-8") as handle:
        raw = json.load(handle)
    if not isinstance(raw, dict):
        raise ValueError(f"{path}: qrels must be a JSON object")

    qrels: Dict[str, Dict[str, int]] = {}
    for qid, rels in raw.items():
        qid_str = str(qid).strip()
        if not isinstance(rels, dict):
            raise ValueError(f"{path}: qrels['{qid_str}'] must be an object mapping product_id -> grade")
        parsed: Dict[str, int] = {}
        for pid, grade in rels.items():
            if isinstance(grade, bool) or not isinstance(grade, int) or grade not in VALID_GRADES:
                raise ValueError(
                    f"{path}: invalid grade {grade!r} for query '{qid_str}', product '{pid}' (expected 0, 1, or 2)"
                )
            parsed[str(pid).strip()] = grade
        if parsed:
            qrels[qid_str] = parsed
    return qrels


def save_qrels(path: Path, qrels: Mapping[str, Mapping[str, int]]) -> None:
    """Persist qrels JSON sorted by query ID."""
    path.parent.mkdir(parents=True, exist_ok=True)
    ordered = {qid: dict(sorted(rels.items())) for qid, rels in sorted(qrels.items())}
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(ordered, handle, indent=2, ensure_ascii=False)
        handle.write("\n")


def load_catalog_lookup(path: Optional[Path]) -> Dict[str, Dict[str, Any]]:
    """Load optional product metadata lookup keyed by product_id string."""
    if path is None or not path.exists():
        return {}
    with open(path, "r", encoding="utf-8") as handle:
        raw = json.load(handle)
    if not isinstance(raw, dict):
        raise ValueError(f"{path}: catalog lookup must be a JSON object")
    return {str(k).strip(): v for k, v in raw.items() if isinstance(v, dict)}


def resolve_image_path(raw_path: str, queries_dir: Optional[Path] = None) -> Path:
    """Resolve an image query path directly or relative to queries_dir."""
    candidate = Path(raw_path)
    if candidate.is_absolute() or candidate.exists():
        return candidate
    if queries_dir is not None:
        rel = queries_dir / candidate
        if rel.exists():
            return rel
    return candidate
