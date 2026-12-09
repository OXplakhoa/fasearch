"""HTTP client for the FaSearch AI search endpoints (/api/search/text, /api/search/image)."""

from __future__ import annotations

import json
import mimetypes
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Tuple

from eval.metrics import RetrievedItem


def _normalize_item(
    raw: Mapping[str, Any],
    rank: int,
    catalog_lookup: Optional[Mapping[str, Mapping[str, Any]]] = None,
    image_base_url: str = "",
) -> RetrievedItem:
    pid_raw = raw.get("product_id")
    pid = str(pid_raw).strip() if pid_raw is not None and str(pid_raw).strip() else None
    point_id = str(raw.get("id", "")).strip()
    score = float(raw.get("score", 0.0))
    file_name = str(raw.get("file_name", "") or "").strip()
    catalog = str(raw.get("catalog", "") or "").strip()
    meta = raw.get("metadata") if isinstance(raw.get("metadata"), dict) else {}

    cat_info = (catalog_lookup or {}).get(pid, {}) if pid else {}

    name = str(
        cat_info.get("name")
        or meta.get("name")
        or meta.get("product_name")
        or meta.get("model")
        or ""
    ).strip()

    brand = str(
        cat_info.get("brand")
        or meta.get("brand_name")
        or meta.get("brand_slug")
        or catalog
        or ""
    ).strip()

    raw_img_url = str(
        cat_info.get("image_url")
        or raw.get("image_path")
        or (f"/api/v1/products/images/{file_name}" if file_name else "")
    ).strip()
    if image_base_url and raw_img_url.startswith("/"):
        image_url = f"{image_base_url.rstrip('/')}{raw_img_url}"
    else:
        image_url = raw_img_url

    return RetrievedItem(
        rank=rank,
        product_id=pid,
        point_id=point_id,
        score=score,
        file_name=file_name,
        catalog=catalog,
        brand=brand,
        name=name,
        image_url=image_url,
    )


def _decode_response(body_bytes: bytes) -> Dict[str, Any]:
    payload = json.loads(body_bytes.decode("utf-8"))
    if not isinstance(payload, dict) or not payload.get("success"):
        msg = payload.get("message") if isinstance(payload, dict) else "Invalid response"
        raise RuntimeError(f"AI search API returned error: {msg}")
    data = payload.get("data")
    if not isinstance(data, dict):
        raise RuntimeError("AI search API response missing 'data' object")
    return data


def search_text(
    engine_url: str,
    query: str,
    limit: int = 10,
    timeout: float = 30.0,
    catalog_lookup: Optional[Mapping[str, Mapping[str, Any]]] = None,
    image_base_url: str = "",
) -> Tuple[List[RetrievedItem], float, Optional[str], Optional[str]]:
    """Call POST {engine_url}/api/search/text and return items, latency_ms, translated_query, lang."""
    url = f"{engine_url.rstrip('/')}/api/search/text"
    body = json.dumps({"query": query, "limit": limit}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )

    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw_bytes = resp.read()
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {exc.code} calling {url}: {err_body}") from exc
    latency_ms = (time.perf_counter() - t0) * 1000.0

    data = _decode_response(raw_bytes)
    results = [
        _normalize_item(item, rank=idx, catalog_lookup=catalog_lookup, image_base_url=image_base_url)
        for idx, item in enumerate(data.get("results", []), start=1)
    ]
    return (
        results,
        latency_ms,
        data.get("translated_query"),
        data.get("query_language"),
    )


def _encode_multipart(file_field: str, file_path: Path, form_fields: Mapping[str, str]) -> Tuple[bytes, str]:
    boundary = f"----fasearchEval{uuid.uuid4().hex}"
    chunks: List[bytes] = []

    for name, value in form_fields.items():
        chunks.append(f"--{boundary}\r\n".encode("utf-8"))
        chunks.append(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode("utf-8"))
        chunks.append(f"{value}\r\n".encode("utf-8"))

    mime_type, _ = mimetypes.guess_type(str(file_path))
    content_type = mime_type or "application/octet-stream"
    file_bytes = file_path.read_bytes()

    chunks.append(f"--{boundary}\r\n".encode("utf-8"))
    chunks.append(
        f'Content-Disposition: form-data; name="{file_field}"; filename="{file_path.name}"\r\n'.encode("utf-8")
    )
    chunks.append(f"Content-Type: {content_type}\r\n\r\n".encode("utf-8"))
    chunks.append(file_bytes)
    chunks.append(b"\r\n")
    chunks.append(f"--{boundary}--\r\n".encode("utf-8"))

    return b"".join(chunks), f"multipart/form-data; boundary={boundary}"


def search_image(
    engine_url: str,
    image_path: Path,
    limit: int = 10,
    timeout: float = 30.0,
    catalog_lookup: Optional[Mapping[str, Mapping[str, Any]]] = None,
    image_base_url: str = "",
) -> Tuple[List[RetrievedItem], float]:
    """Call POST {engine_url}/api/search/image with multipart upload and return items, latency_ms."""
    if not image_path.exists():
        raise FileNotFoundError(f"Query image not found: {image_path}")

    url = f"{engine_url.rstrip('/')}/api/search/image"
    body, content_type = _encode_multipart("file", image_path, {"limit": str(limit)})
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": content_type, "Accept": "application/json"},
        method="POST",
    )

    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw_bytes = resp.read()
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {exc.code} calling {url}: {err_body}") from exc
    latency_ms = (time.perf_counter() - t0) * 1000.0

    data = _decode_response(raw_bytes)
    results = [
        _normalize_item(item, rank=idx, catalog_lookup=catalog_lookup, image_base_url=image_base_url)
        for idx, item in enumerate(data.get("results", []), start=1)
    ]
    return results, latency_ms
