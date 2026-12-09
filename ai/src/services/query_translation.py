"""Dịch truy vấn tiếng Việt và tiếng Nhật sang tiếng Anh trước khi mã hóa CLIP.

Luồng (theo TASK ai-vi-translate-20261105, đại diện duyệt offline mặc định):
  1. Phát hiện tiếng Nhật qua kana hoặc kanji. Phát hiện tiếng Việt nếu có dấu HOẶC chứa token Việt
     không dấu thường gặp (``ao``, ``quan``, ``giay``, ``vay``, ``mau`` ...).
     Tiếng Anh/ngôn ngữ khác giữ nguyên.
  2. Glossary thời trang (file data ``fashion_glossary_vi_en.json``, dễ mở rộng):
     thay cụm từ Việt -> Anh, alias dài nhất khớp trước.
     Glossary CHỈ áp dụng khi phát hiện tiếng Việt (tránh làm hỏng query Anh
     như "red cap" vì alias ``cap``/``cặp`` nghĩa là bag).
  3. Phần còn lại dịch bằng MarianMT ``Helsinki-NLP/opus-mt-vi-en`` (CPU,
     lazy-load một lần, có timeout guard); cache LRU theo query chuẩn hóa.
     Truy vấn tiếng Nhật: glossary ``fashion_glossary_ja_en.json`` chạy TRƯỚC (alias dài nhất
     khớp trước, bỏ trợ từ の/と/な/系/用...). Chỉ phần tiếng Nhật còn sót lại (nếu có) mới
     đưa cho MarianMT ``Helsinki-NLP/opus-mt-ja-en``; glossary phủ hết thì bỏ qua MT.
  4. Dùng text tiếng Anh cho CLIP text search và phần text multimodal.
     Response bổ sung field non-breaking ``translated_query``/``query_language``.
  5. Lỗi/timeout -> fallback về query gốc, KHÔNG bao giờ 500.

Cờ cấu hình qua env:
  ``QUERY_TRANSLATION=offline|google|off`` (mặc định ``offline``).
  Chế độ ``google`` đọc ``GOOGLE_TRANSLATE_API_KEY`` từ env nếu có
  (đã cài adapter nhưng mặc định TẮT; không gọi khi thiếu key).
  ``QUERY_TRANSLATION_TIMEOUT_S`` (mặc định 20), ``QUERY_TRANSLATION_MODEL``
  (mặc định Helsinki-NLP/opus-mt-vi-en), ``QUERY_TRANSLATION_JA_MODEL``
  (mặc định Helsinki-NLP/opus-mt-ja-en), ``QUERY_TRANSLATION_CACHE_SIZE``.
"""

import json
import logging
import os
import re
import threading
import unicodedata
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeoutError
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import TYPE_CHECKING, Dict, List, Literal, Optional, Tuple

if TYPE_CHECKING:
    from transformers import MarianMTModel, MarianTokenizer

logger = logging.getLogger(__name__)

GLOSSARY_PATH = Path(__file__).resolve().parent / "fashion_glossary_vi_en.json"
JA_GLOSSARY_PATH = Path(__file__).resolve().parent / "fashion_glossary_ja_en.json"

DEFAULT_MT_MODEL = "Helsinki-NLP/opus-mt-vi-en"
DEFAULT_JA_MT_MODEL = "Helsinki-NLP/opus-mt-ja-en"
DEFAULT_TIMEOUT_S = 20.0
DEFAULT_CACHE_SIZE = 512

# Token Việt không dấu thường gặp -> fallback phát hiện khi query không có dấu.
VI_ASCII_TOKENS = frozenset({
    "ao", "quan", "giay", "dep", "vay", "dam", "tui", "balo", "vi",
    "mu", "non", "khan", "mau", "den", "trang", "do", "xanh", "hong", "vang",
    "tim", "xam", "nau", "kem", "mua", "ban", "xinh", "re", "moi",
    "nam", "nu", "tre", "em", "be", "trai", "gai", "cong", "so",
    "thoi", "kieu", "dang", "co", "tay", "chan", "du", "tiec",
    "the", "thao", "bien", "pho", "hoa", "soc", "caro", "tron", "dai",
    "ngan", "rong", "om", "lung", "thung", "cao", "thap",
    "da",  # "túi da"/"giày da" còn sót sau glossary vẫn là tiếng Việt
})

# Regex phát hiện dấu tiếng Việt (bao gồm đ/Đ và nguyên âm có dấu).
_VI_DIACRITIC_RE = re.compile(
    r"[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]",
    re.IGNORECASE,
)
_JA_SCRIPT_RE = re.compile(
    r"[\u3041-\u309f\u30a1-\u30ff\uff66-\uff9f\u31f0-\u31ff"
    r"\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff"
    r"\U00020000-\U0002ebef\U0002f800-\U0002fa1f\U00030000-\U000323af]"
)


@dataclass(frozen=True)
class QueryTranslation:
    """Kết quả dịch một câu query (không bao giờ raise)."""

    original_query: str
    translated_query: str
    query_language: Literal["vi", "en", "ja"]
    engine: str  # off|passthrough|glossary|offline|google|fallback


def _normalize(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip())


def detect_query_language(query: str) -> Literal["vi", "en", "ja"]:
    """Nhận diện tiếng Nhật qua kana hoặc kanji và tiếng Việt qua dấu hoặc từ khóa."""
    text = _normalize(query)
    if not text:
        return "en"
    if _JA_SCRIPT_RE.search(text):
        return "ja"
    if _VI_DIACRITIC_RE.search(text):
        return "vi"
    tokens = set(re.findall(r"[a-z0-9]+", text.lower()))
    if tokens & VI_ASCII_TOKENS:
        return "vi"
    return "en"


def _load_glossary() -> List[Tuple[str, str]]:
    """Đọc data file glossary -> [(alias_lower, english)] alias dài trước.

    File thiếu/hỏng -> fallback tối thiểu để không bao giờ 500.
    """
    try:
        with open(GLOSSARY_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        pairs: List[Tuple[str, str]] = []
        for entry in data.get("entries", []):
            en = str(entry.get("en", "")).strip()
            for alias in entry.get("vi", []):
                alias = str(alias).strip().lower()
                if alias and en:
                    pairs.append((alias, en))
        pairs.sort(key=lambda p: len(p[0]), reverse=True)
        return pairs
    except Exception as e:
        logger.warning(f"Không đọc được glossary {GLOSSARY_PATH}: {e}; dùng fallback tối thiểu")
        return [
            ("áo thun", "t-shirt"), ("ao thun", "t-shirt"),
            ("áo sơ mi", "shirt"), ("ao so mi", "shirt"),
            ("áo khoác", "jacket"), ("ao khoac", "jacket"),
            ("quần jean", "jeans"), ("quan jean", "jeans"),
            ("quần short", "shorts"), ("quan short", "shorts"),
            ("váy", "skirt"), ("vay", "skirt"),
            ("đầm", "dress"), ("dam", "dress"),
            ("giày thể thao", "sneakers"), ("giay the thao", "sneakers"),
            ("đen", "black"), ("den", "black"),
            ("trắng", "white"), ("trang", "white"),
        ]


_GLOSSARY_PAIRS: Optional[List[Tuple[str, str]]] = None
_GLOSSARY_LOCK = threading.Lock()


def _glossary_pairs() -> List[Tuple[str, str]]:
    global _GLOSSARY_PAIRS
    if _GLOSSARY_PAIRS is None:
        with _GLOSSARY_LOCK:
            if _GLOSSARY_PAIRS is None:
                _GLOSSARY_PAIRS = _load_glossary()
    return _GLOSSARY_PAIRS


def _compile_glossary_pattern(pairs: List[Tuple[str, str]]) -> "re.Pattern[str]":
    return re.compile(
        r"(?<!\w)(" + "|".join(re.escape(a) for a, _ in pairs) + r")(?!\w)",
        re.IGNORECASE,
    )


_GLOSSARY_PATTERN: Optional["re.Pattern[str]"] = None


def _glossary_pattern() -> "re.Pattern[str]":
    global _GLOSSARY_PATTERN
    if _GLOSSARY_PATTERN is None:
        with _GLOSSARY_LOCK:
            if _GLOSSARY_PATTERN is None:
                _GLOSSARY_PATTERN = _compile_glossary_pattern(_glossary_pairs())
    return _GLOSSARY_PATTERN


_EN_TOKENS: Optional[frozenset] = None


def _en_tokens() -> frozenset:
    """Token tiếng Anh do chính glossary sinh ra (vd ao/dai từ 'ao dai dress')."""
    global _EN_TOKENS
    if _EN_TOKENS is None:
        with _GLOSSARY_LOCK:
            if _EN_TOKENS is None:
                toks = set()
                for _, en in _glossary_pairs():
                    toks.update(re.findall(r"[a-z0-9]+", en.lower()))
                _EN_TOKENS = frozenset(toks)
    return _EN_TOKENS


def _has_vietnamese_remainder(text: str) -> bool:
    """Glossary output còn sót tiếng Việt không (bỏ qua token Anh do glossary sinh)."""
    clean = _normalize(text)
    if _VI_DIACRITIC_RE.search(clean):
        return True
    tokens = set(re.findall(r"[a-z0-9]+", clean.lower()))
    return bool(tokens & VI_ASCII_TOKENS - _en_tokens())


def apply_glossary(text: str) -> Tuple[str, bool]:
    """Thay cụm Việt -> Anh theo glossary. Trả về (text_mới, có_thay_đổi)."""
    clean = _normalize(text)
    if not clean:
        return clean, False
    mapping: Dict[str, str] = {a: en for a, en in _glossary_pairs()}
    pattern = _glossary_pattern()

    changed = False

    def _repl(m: "re.Match[str]") -> str:
        nonlocal changed
        changed = True
        return mapping[m.group(0).lower()]

    out = pattern.sub(_repl, clean)
    out = _normalize(out)
    return out, changed


# ---- Glossary tiếng Nhật (chạy trước MT; katakana thời trang hay bị MT dịch sai) ----

# Trợ từ/liên từ/dấu câu nối ở rìa đoạn còn sót giữa hai cụm glossary.
_JA_GAP_EDGE_RE = re.compile(
    r"^(?:[\s のとなやも系用風にでをがは・、。,「」『』（）()\[\]【】〜~!！?？]|向け)+"
    r"|(?:[\s のとなやも系用風にでをがは・、。,「」『』（）()\[\]【】〜~!！?？]|向け)+$"
)

_JA_GLOSSARY_PAIRS: Optional[List[Tuple[str, str]]] = None
_JA_GLOSSARY_PATTERN: Optional["re.Pattern[str]"] = None


def _ja_norm(text: str) -> str:
    """NFKC (full-width ASCII, half-width kana) rồi gộp khoảng trắng."""
    return _normalize(unicodedata.normalize("NFKC", text or ""))


def _load_ja_glossary() -> List[Tuple[str, str]]:
    """Đọc glossary ja -> [(alias_nfkc_lower, english)] alias dài trước. en rỗng = bỏ từ đệm."""
    try:
        with open(JA_GLOSSARY_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        pairs: List[Tuple[str, str]] = []
        for entry in data.get("entries", []):
            en = str(entry.get("en", "")).strip()
            for alias in entry.get("ja", []):
                alias = _ja_norm(str(alias)).lower()
                if alias:
                    pairs.append((alias, en))
        pairs.sort(key=lambda p: len(p[0]), reverse=True)
        return pairs
    except Exception as e:
        logger.warning(f"Không đọc được glossary ja {JA_GLOSSARY_PATH}: {e}; dùng fallback tối thiểu")
        return [("黒", "black"), ("白", "white"), ("シャツ", "shirt"), ("ワンピース", "dress")]


def _ja_glossary() -> Tuple[Dict[str, str], "re.Pattern[str]"]:
    global _JA_GLOSSARY_PAIRS, _JA_GLOSSARY_PATTERN
    if _JA_GLOSSARY_PATTERN is None:
        with _GLOSSARY_LOCK:
            if _JA_GLOSSARY_PATTERN is None:
                pairs = _load_ja_glossary()
                _JA_GLOSSARY_PAIRS = pairs
                _JA_GLOSSARY_PATTERN = re.compile(
                    "(" + "|".join(re.escape(a) for a, _ in pairs) + ")", re.IGNORECASE
                )
    assert _JA_GLOSSARY_PAIRS is not None and _JA_GLOSSARY_PATTERN is not None
    return dict(_JA_GLOSSARY_PAIRS), _JA_GLOSSARY_PATTERN


def apply_ja_glossary(text: str) -> Tuple[List[Tuple[str, bool]], bool]:
    """Tách query Nhật thành [(đoạn, đã_dịch_bằng_glossary)], alias dài nhất khớp trước.

    Đoạn chưa dịch đã được cắt trợ từ ở rìa; đoạn rỗng bị bỏ. Trả về (parts, có_khớp).
    """
    clean = _ja_norm(text)
    mapping, pattern = _ja_glossary()
    parts: List[Tuple[str, bool]] = []
    changed = False
    pos = 0

    def _gap(raw: str) -> None:
        gap = _JA_GAP_EDGE_RE.sub("", raw).strip()
        if gap:
            parts.append((gap, False))

    for m in pattern.finditer(clean):
        _gap(clean[pos:m.start()])
        changed = True
        en = mapping[m.group(0).lower()]
        if en:
            parts.append((en, True))
        pos = m.end()
    _gap(clean[pos:])
    return parts, changed


def _join_parts(parts: List[Tuple[str, bool]]) -> str:
    return _normalize(" ".join(p for p, _ in parts))


def translation_mode() -> str:
    mode = os.getenv("QUERY_TRANSLATION", "offline").strip().lower()
    return mode if mode in ("offline", "google", "off") else "offline"


def translation_timeout() -> float:
    try:
        return max(1.0, float(os.getenv("QUERY_TRANSLATION_TIMEOUT_S", DEFAULT_TIMEOUT_S)))
    except ValueError:
        return DEFAULT_TIMEOUT_S


def translation_model_id(language: Literal["vi", "ja"] = "vi") -> str:
    if language == "ja":
        return os.getenv("QUERY_TRANSLATION_JA_MODEL", DEFAULT_JA_MT_MODEL).strip() or DEFAULT_JA_MT_MODEL
    return os.getenv("QUERY_TRANSLATION_MODEL", DEFAULT_MT_MODEL).strip() or DEFAULT_MT_MODEL


# ---- MarianMT (lazy, CPU, timeout guard) ----

_mt_models: Dict[str, Optional[Tuple["MarianTokenizer", "MarianMTModel"]]] = {}
_mt_lock = threading.Lock()


def _offline_env() -> bool:
    return os.getenv("HF_HUB_OFFLINE", "") == "1" or os.getenv("TRANSFORMERS_OFFLINE", "") == "1"


def _load_marianmt(model_id: Optional[str] = None) -> Optional[Tuple["MarianTokenizer", "MarianMTModel"]]:
    """Nạp từng mô hình một lần và ghi nhớ lỗi tải trong vòng đời tiến trình."""
    resolved_id = model_id or translation_model_id("vi")
    with _mt_lock:
        if resolved_id in _mt_models:
            return _mt_models[resolved_id]
        try:
            from transformers import MarianMTModel, MarianTokenizer

            kwargs = {"local_files_only": True} if _offline_env() else {}
            tokenizer = MarianTokenizer.from_pretrained(resolved_id, **kwargs)
            model = MarianMTModel.from_pretrained(resolved_id, **kwargs)
            model.eval()
            try:
                import torch  # noqa: F401  (giữ nguyên hành vi: thiếu torch -> bỏ qua .to)

                model.to("cpu")
            except Exception:
                pass
            _mt_models[resolved_id] = (tokenizer, model)
            logger.info(f"[*] Đã nạp model dịch {resolved_id} (CPU)")
        except Exception as e:
            _mt_models[resolved_id] = None
            logger.warning(f"Dịch offline không khả dụng ({e}); fallback query gốc")
        return _mt_models[resolved_id]


def _marian_translate(
    text: str, timeout: float, language: Literal["vi", "ja"] = "vi",
) -> Optional[str]:
    model_id = translation_model_id(language)
    loaded = _load_marianmt() if language == "vi" and model_id == DEFAULT_MT_MODEL else _load_marianmt(model_id)
    if not loaded:
        return None
    tokenizer, model = loaded
    try:
        import torch

        batch = tokenizer([text], return_tensors="pt", padding=True, truncation=True)
        with torch.no_grad():
            with ThreadPoolExecutor(max_workers=1) as pool:
                future = pool.submit(model.generate, **batch)
                generated = future.result(timeout=timeout)
        out = tokenizer.batch_decode(generated, skip_special_tokens=True)
        result = _normalize(out[0]) if out else ""
        return result or None
    except (FutureTimeoutError, TimeoutError):
        logger.warning("Dịch offline timeout; fallback query gốc")
        return None
    except Exception as e:
        logger.warning(f"Dịch offline lỗi ({e}); fallback query gốc")
        return None


def reset_marianmt_for_tests() -> None:
    """Xóa bộ nhớ đệm mô hình MarianMT (chỉ dùng cho unit test)."""
    with _mt_lock:
        _mt_models.clear()


# ---- Google Cloud Translation adapter (mặc định TẮT) ----

def _google_translate(text: str, timeout: float, source: Literal["vi", "ja"] = "vi") -> Optional[str]:
    """Dịch qua Google Cloud Translation. Thiếu key -> None (không gọi mạng)."""
    import urllib.parse
    import urllib.request

    api_key = os.getenv("GOOGLE_TRANSLATE_API_KEY", "").strip()
    if not api_key:
        logger.info("QUERY_TRANSLATION=google nhưng thiếu GOOGLE_TRANSLATE_API_KEY; fallback query gốc")
        return None
    try:
        payload = urllib.parse.urlencode({
            "q": text, "source": source, "target": "en",
            "format": "text", "key": api_key,
        }).encode("utf-8")
        req = urllib.request.Request(
            "https://translation.googleapis.com/language/translate/v2",
            data=payload, method="POST",
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        translated = body["data"]["translations"][0]["translatedText"]
        return _normalize(translated) or None
    except Exception as e:
        logger.warning(f"Dịch Google lỗi ({e}); fallback query gốc")
        return None


# ---- Entry point chính (cached) ----

def _cache_size() -> int:
    try:
        return max(1, int(os.getenv("QUERY_TRANSLATION_CACHE_SIZE", DEFAULT_CACHE_SIZE)))
    except ValueError:
        return DEFAULT_CACHE_SIZE


def _translate_japanese(normalized: str, mode: str) -> QueryTranslation:
    """Glossary trước; chỉ phần Nhật còn sót mới qua MT. Không bao giờ raise."""
    parts, changed = apply_ja_glossary(normalized)
    pending = [i for i, (p, done) in enumerate(parts) if not done and _JA_SCRIPT_RE.search(p)]
    if changed and not pending:
        glossed = _join_parts(parts)
        if glossed:
            return QueryTranslation(normalized, glossed, "ja", "glossary")
    if not pending:
        return QueryTranslation(normalized, normalized, "ja", "fallback")
    timeout = translation_timeout()
    if mode == "google":
        result = _google_translate(normalized, timeout, "ja")
        if result and not _JA_SCRIPT_RE.search(result):
            return QueryTranslation(normalized, result, "ja", "google")
    else:
        resolved = list(parts)
        ok = True
        for i in pending:
            # Không khớp glossary: MT nhận nguyên query (khớp phân phối huấn luyện).
            source = _ja_norm(normalized) if not changed else parts[i][0]
            out = _marian_translate(source, timeout, "ja")
            if out and not _JA_SCRIPT_RE.search(out):
                resolved[i] = (out, True)
            else:
                ok = False
        if ok:
            return QueryTranslation(normalized, _join_parts(resolved), "ja", "offline")
    # Lỗi/timeout: giữ phần glossary đã dịch (kèm đoạn Nhật chưa dịch), không có thì query gốc.
    if changed:
        return QueryTranslation(normalized, _join_parts(parts), "ja", "fallback")
    return QueryTranslation(normalized, normalized, "ja", "fallback")


@lru_cache(maxsize=DEFAULT_CACHE_SIZE)
def _translate_cached(normalized: str, mode: str) -> QueryTranslation:
    lang = detect_query_language(normalized)
    if mode == "off" or lang == "en":
        return QueryTranslation(
            original_query=normalized, translated_query=normalized,
            query_language=lang, engine="off" if mode == "off" else "passthrough",
        )
    if lang == "ja":
        return _translate_japanese(normalized, mode)
    # 1. Glossary trước: nếu kết quả đã hoàn toàn tiếng Anh thì dùng luôn.
    #    (MarianMT huấn luyện trên câu Việt đầy đủ; cho nó ăn text EN+VI trộn
    #    làm hỏng cả token Anh sẵn có, vd "sneakers" -> "soneers".)
    glossed, _ = apply_glossary(normalized)
    if not _has_vietnamese_remainder(glossed):
        return QueryTranslation(normalized, glossed, "vi", "glossary")
    # 2. Còn sót tiếng Việt -> dịch QUERY GỐC đầy đủ bằng MT
    #    (khớp phân phối huấn luyện), chỉ nhận khi đầu ra hết tiếng Việt.
    if mode == "google":
        timeout = translation_timeout()
        result = _google_translate(normalized, timeout)
        if result and not _has_vietnamese_remainder(result):
            return QueryTranslation(normalized, result, "vi", "google")
        return QueryTranslation(normalized, glossed, "vi", "fallback")
    # offline (mặc định): lỗi/timeout/MT vẫn còn Việt -> glossary, không 500.
    result = _marian_translate(normalized, translation_timeout())
    if result and not _has_vietnamese_remainder(result):
        return QueryTranslation(normalized, result, "vi", "offline")
    return QueryTranslation(normalized, glossed, "vi", "fallback")


def translate_query(query: str) -> QueryTranslation:
    """Dịch query sang tiếng Anh cho CLIP. Không bao giờ raise (fallback query gốc)."""
    try:
        normalized = _normalize(query)
        if not normalized:
            return QueryTranslation(query or "", query or "", "en", "passthrough")
        return _translate_cached(normalized, translation_mode())
    except Exception as e:
        logger.warning(f"translate_query lỗi không lường trước ({e}); fallback query gốc")
        clean = _normalize(query)
        return QueryTranslation(clean, clean, "en", "fallback")


def translate_for_search(query: str, enabled: bool = True) -> str:
    """Text tiếng Anh dùng để encode CLIP (service layer gọi hàm này)."""
    if not enabled:
        return _normalize(query)
    return translate_query(query).translated_query
