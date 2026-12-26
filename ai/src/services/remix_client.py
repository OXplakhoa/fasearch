"""Gọi dịch vụ Remix (tìm bằng ảnh kèm câu nói). Remix tắt hoặc lỗi thì trả None để tầng gọi quay về CLIP."""

import http.client
import json
import logging
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional

from src.core.config import settings
from src.core.exceptions import InvalidInputError
from src.db.enums import MatchGroup
from src.services.query_translation import translate_for_search

logger = logging.getLogger(__name__)

PHOTO_KINDS = frozenset({
    "bag", "blazer", "dress", "hat", "hoodie", "jacket", "jeans", "other", "pants", "polo", "shirt", "shoes",
    "shorts", "skirt", "sweater", "t-shirt",
})


def validate_photo_kind(kind: Optional[str]) -> Optional[str]:
    """Loại món khách tự chọn; rỗng nghĩa là để Remix tự đoán."""
    clean = (kind or "").strip().lower()
    if not clean:
        return None
    if clean not in PHOTO_KINDS:
        raise InvalidInputError("Loại món trong ảnh không hợp lệ")
    return clean


def _to_items(product_ids: List[str], match: MatchGroup, offset: int) -> List[Dict[str, Any]]:
    # Remix trả sẵn thứ tự; điểm chỉ giữ thứ tự đó cho BE (BE xếp theo score giảm dần).
    return [
        {
            "id": pid,
            "score": round(1.0 - (offset + rank) / 1000.0, 3),
            "image_path": "",
            "file_name": "",
            "catalog": "",
            "product_id": pid,
            "metadata": {},
            "match": match,
        }
        for rank, pid in enumerate(product_ids)
    ]


def search_remix(photo: bytes, query: str, limit: int, kind: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """Trả {results, photo_kind, photo_kinds}; None khi Remix chưa bật, không trả lời, trả sai hoặc không có món nào."""
    if not settings.remix.url:
        return None
    params = {"q": query}
    english = translate_for_search(query)
    if english and english != query:
        params["en"] = english
    if kind:
        params["kind"] = kind
    request = urllib.request.Request(
        f"{settings.remix.url}/remix?{urllib.parse.urlencode(params)}",
        data=photo,
        headers={"Content-Type": "application/octet-stream"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=settings.remix.timeout_seconds) as response:
            body = json.load(response)
        exact = [str(pid) for pid in body["exact"]]
        near = [str(pid) for pid in body["near"]]
        photo_kind, photo_kinds = str(body["kind"]), [str(k) for k in body["kinds"]]
    except (OSError, http.client.HTTPException, ValueError, KeyError, TypeError) as error:
        logger.warning("Remix không trả lời được, dùng CLIP: %s", error)
        return None
    results = _to_items(exact, MatchGroup.EXACT, 0) + _to_items(near, MatchGroup.NEAR, len(exact))
    if not results:
        return None
    return {"results": results[:limit], "photo_kind": photo_kind, "photo_kinds": photo_kinds}
