"""Unit test dịch query tiếng Việt và tiếng Nhật sang tiếng Anh cho CLIP.

Chạy từ thư mục `ai/`:  python -m pytest test/unit/test_query_translation.py -v
Không cần Docker/GPU/tải model: MarianMT không có sẵn trong môi trường test
-> phải fallback glossary/gốc, không bao giờ 500.
"""

import pytest

import src.services.query_translation as qt
from src.services.query_translation import (
    QueryTranslation,
    apply_glossary,
    detect_query_language,
    translate_for_search,
    translate_query,
)


@pytest.fixture(autouse=True)
def _clean_cache(monkeypatch):
    """Mỗi test chạy với QUERY_TRANSLATION=offline và cache sạch."""
    monkeypatch.setenv("QUERY_TRANSLATION", "offline")
    monkeypatch.delenv("GOOGLE_TRANSLATE_API_KEY", raising=False)
    qt._translate_cached.cache_clear()
    qt.reset_marianmt_for_tests()
    yield
    qt._translate_cached.cache_clear()
    qt.reset_marianmt_for_tests()


# ---- 1. Phát hiện ngôn ngữ ----

@pytest.mark.parametrize("query", [
    "áo thun đen", "Quần jean xanh", "váy dự tiệc", "GIÀY THỂ THAO TRẮNG",
    "đầm", "mũ lưỡi trai",
])
def test_diacritics_detected_as_vietnamese(query):
    assert detect_query_language(query) == "vi"


@pytest.mark.parametrize("query", [
    "ao thun", "quan jean", "giay the thao", "vay dam", "mau den", "ao khoac",
])
def test_ascii_vietnamese_tokens_detected_as_vietnamese(query):
    assert detect_query_language(query) == "vi"


@pytest.mark.parametrize("query", [
    "blue shirt", "red dress", "black sneakers", "summer jacket", "cap",
])
def test_english_detected_as_english(query):
    assert detect_query_language(query) == "en"


# ---- 2. Glossary thời trang (pre-pass) ----

@pytest.mark.parametrize("query,expected", [
    ("áo thun đen", "t-shirt black"),
    ("ao thun den", "t-shirt black"),
    ("Quần jean xanh", "jeans blue"),
    ("váy trắng dự tiệc", "skirt white party"),
    ("giày thể thao", "sneakers"),
    ("mũ lưỡi trai đỏ", "cap red"),
])
def test_glossary_translates_fashion_terms(query, expected):
    out, changed = apply_glossary(query)
    assert changed is True
    assert out == expected


def test_glossary_longest_alias_wins():
    # "váy liền" -> dress, không phải "váy" -> skirt
    out, _ = apply_glossary("váy liền đen")
    assert out == "dress black"


def test_glossary_english_untouched_by_translate():
    # Glossary CHỈ áp dụng cho query Việt: "red cap" giữ nguyên
    # (alias "cap"/"cặp" nghĩa là bag, không được phá query Anh).
    result = translate_query("red cap")
    assert result.query_language == "en"
    assert result.translated_query == "red cap"


# ---- 3. translate_query end-to-end (offline env test -> fallback glossary) ----

def test_vietnamese_query_uses_glossary_without_mt_model():
    result = translate_query("áo thun đen")
    assert isinstance(result, QueryTranslation)
    assert result.query_language == "vi"
    assert result.original_query == "áo thun đen"
    # Glossary phủ hết -> dùng luôn, không cần model MarianMT, không 500
    assert result.translated_query == "t-shirt black"
    assert result.engine == "glossary"


def test_english_query_passthrough():
    result = translate_query("blue dress")
    assert result.query_language == "en"
    assert result.translated_query == "blue dress"
    assert result.engine == "passthrough"


def test_blank_query_never_raises():
    for query in ("", "   "):
        result = translate_query(query)
        assert result.translated_query == (query or "")


def test_translate_for_search_never_raises():
    assert translate_for_search("áo sơ mi trắng") != ""
    assert translate_for_search("blue shirt") == "blue shirt"


# ---- 4. Cờ env + fallback ----

def test_mode_off_returns_original(monkeypatch):
    monkeypatch.setenv("QUERY_TRANSLATION", "off")
    result = translate_query("áo thun đen")
    assert result.translated_query == "áo thun đen"
    assert result.engine == "off"


def test_unknown_mode_falls_back_to_offline(monkeypatch):
    monkeypatch.setenv("QUERY_TRANSLATION", "something-else")
    assert qt.translation_mode() == "offline"


def test_mt_failure_falls_back_to_glossary(monkeypatch):
    monkeypatch.setattr(qt, "_load_marianmt", lambda: False)
    # "da" còn sót sau glossary -> thử MT trên query gốc -> lỗi -> glossary
    result = translate_query("túi xách da")
    assert result.translated_query == "handbag da"
    assert result.engine == "fallback"


def test_partial_glossary_uses_mt_on_original_query(monkeypatch):
    # MT nhận query GỐC đầy đủ (khớp phân phối huấn luyện), không ăn text trộn.
    seen = {}

    def fake_mt(text, timeout):
        seen["text"] = text
        return "leather handbag"

    monkeypatch.setattr(qt, "_marian_translate", fake_mt)
    result = translate_query("túi xách da")
    assert seen["text"] == "túi xách da"
    assert result.translated_query == "leather handbag"
    assert result.engine == "offline"


def test_mt_output_still_vietnamese_falls_back_to_glossary(monkeypatch):
    monkeypatch.setattr(qt, "_marian_translate", lambda text, timeout: "túi xách da")
    result = translate_query("túi xách da")
    assert result.translated_query == "handbag da"
    assert result.engine == "fallback"


def test_glossary_english_output_tokens_not_mistaken_for_vietnamese():
    # "ao" trong "ao dai dress" do glossary sinh ra, không phải tiếng Việt còn sót.
    result = translate_query("áo dài đỏ")
    assert result.translated_query == "ao dai dress red"
    assert result.engine == "glossary"


def test_google_mode_without_key_never_calls_network(monkeypatch):
    monkeypatch.setenv("QUERY_TRANSLATION", "google")
    monkeypatch.delenv("GOOGLE_TRANSLATE_API_KEY", raising=False)
    # "da" còn sót -> thử Google (thiếu key, không gọi mạng) -> glossary
    result = translate_query("túi xách da")
    assert result.translated_query == "handbag da"
    assert result.engine == "fallback"


def test_translate_query_never_raises_on_internal_error(monkeypatch):
    monkeypatch.setattr(qt, "detect_query_language", lambda q: (_ for _ in ()).throw(RuntimeError("boom")))
    result = translate_query("áo thun")
    assert result.original_query == "áo thun"
    assert result.engine == "fallback"


def test_lru_cache_returns_consistent_results():
    first = translate_query("quần jean xanh")
    second = translate_query("  quần jean   xanh ")
    assert first.translated_query == second.translated_query == "jeans blue"
    assert qt._translate_cached.cache_info().hits >= 1


# ---- 5. Hợp đồng API: field non-breaking, BE cũ vẫn chạy ----

def test_text_search_response_has_translation_fields(client, seeded):
    res = client.post("/api/search/text", json={"query": "áo sơ mi", "limit": 5})
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    data = body["data"]
    assert data["query_language"] == "vi"
    assert isinstance(data["translated_query"], str) and data["translated_query"]
    # Hợp đồng BE giữ nguyên: product_id, metadata, envelope
    assert data["total"] == 3
    for item in data["results"]:
        assert set(item) >= {"id", "score", "image_path", "file_name", "catalog", "product_id", "metadata"}


def test_english_search_response_passthrough(client, seeded):
    res = client.post("/api/search/text", json={"query": "blue shirt", "limit": 5})
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["query_language"] == "en"
    assert data["translated_query"] == "blue shirt"


def test_multimodal_response_has_translation_fields(client, seeded):
    from conftest import make_image_bytes

    res = client.post(
        "/api/search/multimodal",
        files={"file": ("a.png", make_image_bytes(), "image/png")},
        data={"query": "màu xanh", "limit": "5", "text_weight": "0.5"},
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["query_language"] == "vi"
    assert "blue" in data["translated_query"]


def test_vietnamese_search_service_uses_english_for_clip(client, seeded, fake_processor):
    """Service phải encode bản dịch (FakeProcessor hash text -> seed khác)."""
    from src.services.search_service import SearchService

    SearchService().search_by_text("áo thun đen", limit=3)
    assert fake_processor.calls and fake_processor.calls[-1]["has_text"] is True
    # Bản dịch "t-shirt black" khác hẳn query gốc -> CLIP nhận text Anh
    assert translate_for_search("áo thun đen") == "t-shirt black"


def test_search_still_400_on_blank_query_despite_translation(client, seeded):
    res = client.post("/api/search/text", json={"query": "   ", "limit": 5})
    assert res.status_code == 400


@pytest.mark.parametrize("query", ["しろい", "シャツ", "黒靴", "ﾃﾞﾆﾑ", "Áo Nike のシャツ", "𠮷田"])
def test_japanese_script_takes_precedence_over_vietnamese_tokens(query: str) -> None:
    assert detect_query_language(query) == "ja"


def test_japanese_translation_uses_separate_model_and_normalized_cache(monkeypatch) -> None:
    calls = []

    def fake_mt(text: str, timeout: float, language: str = "vi") -> str:
        calls.append((text, language))
        return "white shirt" if language == "ja" else "leather handbag"

    monkeypatch.setattr(qt, "_marian_translate", fake_mt)
    japanese = translate_query("  謎の   道具 ")
    assert japanese == QueryTranslation("謎の 道具", "white shirt", "ja", "offline")
    assert translate_query("謎の 道具") == japanese
    assert translate_query("túi xách da").translated_query == "leather handbag"
    assert calls == [("謎の 道具", "ja"), ("túi xách da", "vi")]


@pytest.mark.parametrize("output", [None, "", "white シャツ"])
def test_japanese_translation_falls_back_to_original(monkeypatch, output: str | None) -> None:
    monkeypatch.setattr(qt, "_marian_translate", lambda text, timeout, language="vi": output)
    assert translate_query("謎の道具") == QueryTranslation("謎の道具", "謎の道具", "ja", "fallback")


def test_off_mode_preserves_japanese_and_its_language(monkeypatch) -> None:
    monkeypatch.setenv("QUERY_TRANSLATION", "off")
    assert translate_query("白いシャツ") == QueryTranslation("白いシャツ", "白いシャツ", "ja", "off")


def test_japanese_model_env_override_and_search_endpoint(monkeypatch, client, seeded) -> None:
    monkeypatch.setenv("QUERY_TRANSLATION_JA_MODEL", "/tmp/custom-ja-en")
    assert qt.translation_model_id("ja") == "/tmp/custom-ja-en"
    assert qt.translation_model_id("vi") == qt.DEFAULT_MT_MODEL

    monkeypatch.setattr(qt, "_marian_translate", lambda text, timeout, language="vi": "black jacket")
    res = client.post("/api/search/text", json={"query": "謎の道具", "limit": 5})
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["query_language"] == "ja"
    assert data["translated_query"] == "black jacket"

    res = client.post("/api/search/text", json={"query": "黒いジャケット", "limit": 5})
    assert res.json()["data"]["translated_query"] == "black jacket"


def test_marian_translate_dispatches_model_by_language(monkeypatch) -> None:
    import sys
    import types

    loaded_calls = []

    class _FakeTokenizer:
        def __call__(self, texts, return_tensors=None, padding=None, truncation=None):
            return {"input_ids": [[1, 2]]}

        def batch_decode(self, generated, skip_special_tokens=True):
            return ["white shirt"]

    class _FakeModel:
        def generate(self, **batch):
            return [[3, 4]]

    def fake_load(model_id=None):
        loaded_calls.append(model_id)
        return _FakeTokenizer(), _FakeModel()

    fake_torch = types.ModuleType("torch")

    class _NoGrad:
        def __enter__(self):
            return None

        def __exit__(self, *args):
            return False

    fake_torch.no_grad = lambda: _NoGrad()
    monkeypatch.setitem(sys.modules, "torch", fake_torch)
    monkeypatch.setattr(qt, "_load_marianmt", fake_load)

    assert qt._marian_translate("白いシャツ", 5.0, "ja") == "white shirt"
    assert qt._marian_translate("áo thun", 5.0, "vi") == "white shirt"
    assert loaded_calls == [qt.DEFAULT_JA_MT_MODEL, None]


def test_load_marianmt_memoizes_failures_per_model_id(monkeypatch) -> None:
    import sys
    import types

    attempts = []

    class _FakeTok:
        @classmethod
        def from_pretrained(cls, model_id, **kwargs):
            attempts.append(("tok", model_id, kwargs))
            if model_id == qt.DEFAULT_JA_MT_MODEL:
                raise OSError("missing ja model")
            return cls()

    class _FakeMod:
        @classmethod
        def from_pretrained(cls, model_id, **kwargs):
            attempts.append(("mod", model_id, kwargs))
            return cls()

        def eval(self):
            return self

        def to(self, device):
            return self

    fake_transformers = types.ModuleType("transformers")
    fake_transformers.MarianTokenizer = _FakeTok
    fake_transformers.MarianMTModel = _FakeMod
    monkeypatch.setitem(sys.modules, "transformers", fake_transformers)
    monkeypatch.setenv("HF_HUB_OFFLINE", "1")

    assert qt._load_marianmt(qt.DEFAULT_JA_MT_MODEL) is None
    assert qt._load_marianmt(qt.DEFAULT_JA_MT_MODEL) is None
    vi_loaded = qt._load_marianmt()
    assert vi_loaded is not None
    assert qt._load_marianmt() is vi_loaded
    assert attempts == [
        ("tok", qt.DEFAULT_JA_MT_MODEL, {"local_files_only": True}),
        ("tok", qt.DEFAULT_MT_MODEL, {"local_files_only": True}),
        ("mod", qt.DEFAULT_MT_MODEL, {"local_files_only": True}),
    ]


def test_japanese_google_mode_fallback_and_source_payload(monkeypatch) -> None:
    import io
    import json
    import urllib.parse
    import urllib.request

    monkeypatch.setenv("QUERY_TRANSLATION", "google")
    monkeypatch.delenv("GOOGLE_TRANSLATE_API_KEY", raising=False)

    def fail_urlopen(*args, **kwargs):
        raise AssertionError("network must not be called without API key")

    monkeypatch.setattr(urllib.request, "urlopen", fail_urlopen)
    assert translate_query("謎の道具") == QueryTranslation("謎の道具", "謎の道具", "ja", "fallback")

    qt._translate_cached.cache_clear()
    monkeypatch.setenv("GOOGLE_TRANSLATE_API_KEY", "test-key")
    seen = {}

    class _FakeResp:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return json.dumps({"data": {"translations": [{"translatedText": "white shirt"}]}}).encode("utf-8")

    def fake_urlopen(req, timeout=None):
        seen["url"] = req.full_url
        seen["form"] = urllib.parse.parse_qs(req.data.decode("utf-8"))
        seen["timeout"] = timeout
        return _FakeResp()

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    res = translate_query("謎の道具")
    assert res == QueryTranslation("謎の道具", "white shirt", "ja", "google")
    assert seen["form"]["source"] == ["ja"]
    assert seen["form"]["target"] == ["en"]
    assert seen["form"]["q"] == ["謎の道具"]


def test_multimodal_search_translates_japanese_query(monkeypatch, client, seeded) -> None:
    from conftest import make_image_bytes

    monkeypatch.setattr(qt, "_marian_translate", lambda text, timeout, language="vi": "white shirt")
    res = client.post(
        "/api/search/multimodal",
        files={"file": ("a.png", make_image_bytes(), "image/png")},
        data={"query": "謎の道具", "limit": "5", "text_weight": "0.5"},
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["query_language"] == "ja"
    assert data["translated_query"] == "white shirt"


# ---- 5. Glossary tiếng Nhật (chạy trước MT; MT một mình dịch sai katakana thời trang) ----

@pytest.fixture
def no_mt(monkeypatch):
    """Glossary phải đủ sức: nếu MT bị gọi thì test fail."""
    def boom(*args, **kwargs):
        raise AssertionError("MT must not run when the glossary covers the query")

    monkeypatch.setattr(qt, "_marian_translate", boom)


@pytest.mark.parametrize("query,expected", [
    # Những ca MT một mình dịch sai
    ("黒いパーカー", "black hoodie"),
    ("トレーナー", "sweatshirt"),
    ("ジーパン", "jeans"),
    ("ストライプシャツ", "striped shirt"),
    ("ニット帽", "beanie"),
    ("ベージュのチノパン", "beige chinos"),
    ("厚底サンダル", "platform sandals"),
    ("花柄のワンピース", "floral dress"),
    # Ca MT dịch tốt vẫn phải đúng
    ("白いスニーカー", "white sneakers"),
    ("メンズ ダウンジャケット", "men down jacket"),
    ("オーバーサイズのTシャツ", "oversized t-shirt"),
    # Loại đơn, giới tính + loại, màu + loại, họa tiết + loại
    ("ワンピース", "dress"),
    ("ジーンズ", "jeans"),
    ("メンズ ジャケット", "men jacket"),
    ("レディース バッグ", "women bag"),
    ("レディース 赤いバッグ", "women red bag"),
    ("デニムジャケット", "denim jacket"),
    ("チノパン ベージュ", "chinos beige"),
    ("黒い革のブーツ", "black leather boots"),
    # Truy vấn trộn Nhật + Latin
    ("黒いパーカー メンズ", "black hoodie men"),
    ("zara ワンピース", "zara dress"),
    ("白いTシャツ オーバーサイズ", "white t-shirt oversized"),
    ("Nike スニーカー", "Nike sneakers"),
    # Trợ từ, ngoặc, dấu câu, full-width/half-width
    ("「黒い」パーカーと白いシャツ", "black hoodie white shirt"),
    ("おしゃれな黒いバッグ、おすすめ", "stylish black bag"),
    ("ＴシャツとＧパン", "t-shirt jeans"),
    ("ｽﾆｰｶｰ", "sneakers"),
])
def test_japanese_glossary_translates_without_mt(no_mt, query, expected):
    result = translate_query(query)
    assert result.query_language == "ja"
    assert result.translated_query == expected
    assert result.engine == "glossary"
    assert result.original_query == " ".join(query.split())


def test_japanese_glossary_longest_match_first():
    parts, changed = qt.apply_ja_glossary("ニット帽")
    assert changed and parts == [("beanie", True)]
    parts, _ = qt.apply_ja_glossary("ダウンジャケット")
    assert parts == [("down jacket", True)]
    parts, _ = qt.apply_ja_glossary("赤ちゃん服")
    assert parts[0] == ("baby", True)


def test_japanese_partial_glossary_sends_only_remainder_to_mt(monkeypatch):
    seen = []

    def fake_mt(text, timeout, language="vi"):
        seen.append((text, language))
        return "waterproof"

    monkeypatch.setattr(qt, "_marian_translate", fake_mt)
    result = translate_query("謎の素材の黒いパーカー")
    assert seen == [("謎の素材", "ja")]
    assert result.translated_query == "waterproof black hoodie"
    assert result.engine == "offline"
    assert result.query_language == "ja"


def test_japanese_mt_failure_keeps_glossary_part(monkeypatch):
    monkeypatch.setattr(qt, "_marian_translate", lambda text, timeout, language="vi": None)
    result = translate_query("謎の素材の黒いパーカー")
    assert result.engine == "fallback"
    assert result.translated_query == "謎の素材 black hoodie"


def test_japanese_filler_only_query_falls_back_to_original(no_mt):
    result = translate_query("人気")
    assert result.translated_query == "人気"
    assert result.engine == "fallback"


def test_japanese_glossary_is_cached(monkeypatch):
    first = translate_query("黒いパーカー")
    monkeypatch.setattr(qt, "apply_ja_glossary", lambda text: (_ for _ in ()).throw(AssertionError("cache miss")))
    assert translate_query("黒いパーカー") is first


def test_japanese_search_endpoint_uses_glossary(no_mt, client, seeded):
    res = client.post("/api/search/text", json={"query": "花柄のワンピース", "limit": 5})
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["query_language"] == "ja"
    assert data["translated_query"] == "floral dress"


def test_japanese_glossary_file_size_and_shape():
    import json

    with open(qt.JA_GLOSSARY_PATH, encoding="utf-8") as f:
        entries = json.load(f)["entries"]
    assert 250 <= len(entries) <= 350
    aliases = [a.lower() for e in entries for a in e["ja"]]
    assert len(aliases) == len(set(aliases))
