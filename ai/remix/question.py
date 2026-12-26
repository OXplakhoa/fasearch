"""Câu khách nói -> điều khách muốn đổi, ví dụ "áo này màu đen, tay dài" -> {"color": "black", "sleeve": "long"}.

Model ngôn ngữ nhỏ đoán trước; các luật chữ bên dưới sửa những chỗ model không thể biết,
như "ngắn hơn" với quần dài nghĩa là quần short.
"""

import re
import unicodedata
from pathlib import Path

from remix.vocabulary import (
    COLOR_WORDS,
    COLOR_WORDS_JA,
    KIND_WORDS,
    SHADES,
    UNDERSTOOD_EN,
    UNDERSTOOD_JA,
    UNDERSTOOD_VI,
)

Wish = dict[str, str]

TOPS = {"t-shirt", "polo", "shirt", "sweater", "hoodie", "jacket", "blazer"}
MIN_CONFIDENCE = 0.5

LIGHT_COLORS = re.compile(r"light colou?r|màu sáng|明るい")
LONGER = re.compile(r"dài hơn|mắt cá|longer|ロング")
SHORTER = re.compile(r"短い|ngắn hơn|shorter")
HIGH_TOP = re.compile(r"ハイカット|cổ cao|high.?top")
LIGHT_SHADE = re.compile(r"\b(light|pale)\b|nhạt|薄|淡|ライト")
DARK_SHADE = re.compile(r"\bdark\b|đậm|sẫm|濃|ダーク")
LEATHER = re.compile(
    r"(sang|bằng|chất|vải|loại|kiểu|đồ|áo|quần|váy|túi|giày) da\b(?! (beo|báo|người|trời|cam))|^da\b|\bdạng da\b"
)
SLEEVE_WORDS = re.compile(r"tay (áo )?(dài|ngắn)|(dài|ngắn) tay|(long|short)[- ]sleeved?")
LONG_DRESS = re.compile(r"\bdài\b|\blong\b|\bmaxi\b")
SHORT_DRESS = re.compile(r"\bngắn\b|\bshort\b|\bmini\b")
LONG_TROUSERS = re.compile(r"dài|\blong|trouser|ロング|長|スラックス", re.I)

JAPANESE = re.compile("[\u3040-\u30ff\u4e00-\u9fff]")


def _any_word(words: list[str]) -> str:
    return "|".join(re.escape(word.lower()) for word in sorted(words, key=len, reverse=True))


_NAMES = [word for group in (KIND_WORDS, COLOR_WORDS, COLOR_WORDS_JA) for words in group.values() for word in words.split("|")]
_NAMES_JA = re.compile(_any_word([word for word in _NAMES if JAPANESE.search(word)]))
_UNDERSTOOD_JA = re.compile(UNDERSTOOD_JA)
_UNDERSTOOD = [
    re.compile(rf"(?<!\w)({words})(?!\w)")
    for words in (_any_word([word for word in _NAMES if not JAPANESE.search(word)]), UNDERSTOOD_VI, UNDERSTOOD_EN)
]


class LanguageModel:
    """multilingual-e5-small đã dạy thêm: mỗi thuộc tính (màu, tay áo, độ dài...) có một đầu ra riêng."""

    def __init__(self, path: Path) -> None:
        import torch
        from transformers import AutoConfig, AutoModel, AutoTokenizer

        self._torch = torch
        saved = torch.load(path, map_location="cpu", weights_only=True)
        weights = {name: value.float() for name, value in saved["sd"].items()}
        self.choices = saved["slots"]
        self.tokenizer = AutoTokenizer.from_pretrained(saved["base"])
        self.encoder = AutoModel.from_config(AutoConfig.from_pretrained(saved["base"])).eval()
        self.encoder.load_state_dict({name[2:]: v for name, v in weights.items() if name.startswith("e.")})
        self.heads = {slot: (weights[f"h.{slot}.weight"], weights[f"h.{slot}.bias"]) for slot in self.choices}
        # Bảng từ vựng chiếm gần hết bộ nhớ: giữ ở nửa độ chính xác, tính ở độ chính xác đầy đủ.
        words = self.encoder.embeddings.word_embeddings
        words.weight.data = words.weight.data.half()
        words.register_forward_hook(lambda module, inputs, output: output.float())

    def __call__(self, sentence: str) -> Wish:
        torch = self._torch
        with torch.no_grad():
            tokens = self.tokenizer("query: " + sentence, return_tensors="pt", truncation=True, max_length=48)
            hidden = self.encoder(**tokens).last_hidden_state[0]
            pooled = torch.cat([hidden.mean(0), hidden.max(0).values])
            wish = {}
            for slot, (weight, bias) in self.heads.items():
                scores = (weight @ pooled + bias).softmax(0)
                best = int(scores.argmax())
                # Lựa chọn 0 của mọi thuộc tính nghĩa là "khách không nhắc tới".
                if best and scores[best] >= MIN_CONFIDENCE:
                    wish[slot] = self.choices[slot][best]
        return wish


def _strip_accents(text: str) -> str:
    plain = text.lower().replace("đ", "d")
    return "".join(c for c in unicodedata.normalize("NFD", plain) if not unicodedata.combining(c))


def _named_colors(sentence: str) -> list[str]:
    lower = sentence.lower()
    if LIGHT_COLORS.search(lower):
        return []
    found = [color for color, words in COLOR_WORDS.items() if re.search(rf"(?<!\w)({words})(?!\w)", lower)]
    return found + [color for color, words in COLOR_WORDS_JA.items() if re.search(words, sentence)]


def _names_kind(sentence: str, kind: str) -> bool:
    plain = _strip_accents(sentence)
    return any(_strip_accents(word) in plain for word in KIND_WORDS[kind].split("|"))


def has_other_words(sentence: str) -> bool:
    """Câu còn chữ nào ngoài màu, tay áo, độ dài, loại món... không, ví dụ "có hình con mèo"."""
    rest = _NAMES_JA.sub(" ", sentence.lower())
    if JAPANESE.search(rest):
        rest = _UNDERSTOOD_JA.sub(" ", rest)
    for words in _UNDERSTOOD:
        rest = words.sub(" ", rest)
    return bool(re.search(r"\w", rest))


def refine(guess: Wish, sentence: str, photo_kind: str) -> Wish:
    """Sửa kết quả của model ngôn ngữ theo chữ trong câu và loại món trong ảnh."""
    wish = dict(guess)
    lower = sentence.lower()

    # Chỉ đổi sang loại món khác khi khách thật sự gọi tên nó.
    if "kind" in wish and not _names_kind(sentence, wish["kind"]):
        del wish["kind"]

    colors = _named_colors(sentence)
    if "color" not in wish and len(colors) == 1 and colors[0] != wish.get("not_color"):
        wish["color"] = colors[0]
    if wish.get("color") not in (None, "light", "dark"):
        if LIGHT_SHADE.search(lower):
            wish["shade"] = "light"
        elif DARK_SHADE.search(lower):
            wish["shade"] = "dark"

    if "length" not in wish:
        if LONGER.search(lower):
            wish["length"] = "longer"
        elif SHORTER.search(lower):
            wish["length"] = "shorter"
    if HIGH_TOP.search(lower):
        wish["top"] = "high top"

    # "Áo"/"shirt" là áo nói chung, "quần" là quần nói chung, "váy" có thể là chân váy.
    kind = wish.get("kind")
    if (
        (kind == "shirt" and photo_kind in TOPS)
        or (kind == "pants" and photo_kind in ("jeans", "pants"))
        or (kind == "dress" and photo_kind == "skirt")
    ):
        del wish["kind"]

    if wish.get("color") and wish["color"] == wish.get("not_color"):
        del wish["not_color"]

    if (
        wish.get("length") == "shorter"
        and photo_kind in ("jeans", "pants")
        and wish.get("kind") in (None, "pants", "jeans")
    ):
        del wish["length"]
        wish["kind"] = "shorts"
        if photo_kind == "jeans":
            wish["material"] = "denim"

    if not wish.get("material") and LEATHER.search(lower):
        wish["material"] = "leather"
    if wish.get("color"):
        for shade, words in SHADES.items():
            if re.search(words, lower):
                wish["exact"] = shade

    if not wish.get("length") and photo_kind in ("dress", "skirt"):
        # "Đầm đen dài" nói về đầm; "tay dài" thì không.
        without_sleeves = SLEEVE_WORDS.sub("", lower)
        if LONG_DRESS.search(without_sleeves):
            wish["length"] = "longer"
        elif SHORT_DRESS.search(without_sleeves):
            wish["length"] = "shorter"
    if photo_kind == "jeans" and re.search(r"\bwash\b", lower):
        wish["material"] = "denim"

    if (
        photo_kind == "shorts"
        and wish.get("kind") == "pants"
        and wish.get("length") != "longer"
        and not LONG_TROUSERS.search(sentence)
    ):
        del wish["kind"]
    return wish
