"""Mô tả mỗi cặp (ảnh khách, món của shop) bằng một hàng số để model xếp hạng cân nhắc.

Lúc dạy và lúc chạy dùng chung bảng này, nên thứ tự cột là một phần của `ranker.npz`:
thêm, bớt hay đổi chỗ cột thì phải dạy lại.
"""

from collections.abc import Callable, Collection, Mapping, Sequence
from dataclasses import dataclass

import numpy as np

from remix.question import Wish

TAG_NAMES = ("subtype", "sleeve", "neck", "fit", "length", "made_for", "fabric", "pattern", "color")

SIMILAR_SUBTYPES = [
    {"t-shirt", "fitted baby tee"},
    {"t-shirt", "sports jersey"},
    {"tank top", "sleeveless sports or muscle top"},
    {"tank top", "camisole", "halter top"},
    {"camisole", "halter top", "corset or tube top", "off-shoulder or cold-shoulder top"},
    {"blouse", "button-up shirt"},
    {"sweater pullover", "knit vest"},
    {"sweatshirt", "long-sleeve tee"},
    {"t-shirt", "long-sleeve tee"},
    {"sweatshirt", "sweater pullover"},
    {"hoodie pullover", "hoodie with zip"},
    {"hoodie with zip", "windbreaker or shell jacket"},
    {"bomber or varsity jacket", "windbreaker or shell jacket"},
    {"denim jacket", "overshirt"},
    {"coat or trench", "blazer or suit jacket"},
    {"low canvas or skate sneaker", "court or retro leather sneaker"},
    {"low canvas or skate sneaker", "slip-on sneaker"},
    {"running or chunky sneaker", "slip-on sneaker"},
    {"baseball cap", "trucker cap", "five-panel or camp cap"},
    {"crossbody or messenger bag", "sling or waist bag"},
    {"shoulder handbag", "tote bag"},
    {"baggy or wide jeans", "wide casual trousers"},
    {"tailored trousers", "wide casual trousers"},
    {"casual shorts", "sports shorts"},
    {"casual shorts", "denim shorts"},
    {"mini skirt", "skort"},
]
SLEEVE_LEVEL = {"none": 0, "thin straps": 0, "short": 1, "elbow or three-quarter": 2, "long": 3}
LENGTH_LEVEL = {"cropped": 0, "regular": 1, "long": 2}
FIT_LEVEL = {"tight": 0, "regular": 1, "oversized or loose": 2}
# Với đầm và chân váy, kiểu dáng nói về độ dài rõ hơn nhãn "length".
SUBTYPE_LENGTH_LEVEL = {
    "short fitted dress": 0,
    "short loose or flared dress": 0,
    "mini skirt": 0,
    "skort": 0,
    "long fitted dress": 2,
    "long loose or flared dress": 2,
    "midi or long skirt": 2,
    "ao dai or traditional tunic": 2,
}
COLOR_FAMILIES = {
    "black": {"black", "charcoal"},
    "grey": {"grey", "charcoal", "silver"},
    "white": {"white", "cream"},
    "beige": {"beige", "cream"},
    "blue": {"blue", "navy", "light blue"},
    "green": {"green", "olive", "light green"},
    "red": {"red", "burgundy"},
    "pink": {"pink"},
    "purple": {"purple"},
    "yellow": {"yellow"},
    "orange": {"orange"},
    "brown": {"brown"},
}
# Màu sáng tới đâu: 0 là đen, 1 là trắng.
LIGHTNESS = {
    "black": 0.0,
    "navy": 0.15,
    "charcoal": 0.2,
    "burgundy": 0.3,
    "brown": 0.35,
    "olive": 0.4,
    "blue": 0.4,
    "purple": 0.4,
    "red": 0.45,
    "green": 0.45,
    "grey": 0.5,
    "orange": 0.6,
    "silver": 0.7,
    "pink": 0.75,
    "beige": 0.8,
    "yellow": 0.8,
    "light blue": 0.8,
    "light green": 0.8,
    "cream": 0.95,
    "white": 1.0,
}
SHADE_TAGS = ("navy", "olive", "light blue", "burgundy")  # sắc độ có nhãn riêng trong shop
EVERYDAY_FABRICS = {
    "cotton jersey",
    "fine or ribbed knit",
    "woven cotton or linen",
    "nylon or polyester shell",
    "canvas",
    "tweed or wool",
    "fleece",
    "sports mesh",
    "other",
    "satin or silk",
}
SIMILAR_FABRICS = [
    {"fur", "fleece"},
    {"chunky knit", "fine or ribbed knit", "tweed or wool"},
    {"suede", "leather"},
]
WANTED_PATTERNS = {
    "plain": {"plain", "small logo or text"},
    "graphic": {"large graphic or text", "all-over print"},
    "stripe": {"stripes"},
    "check": {"checks"},
    "floral": {"floral"},
}
PRINTED = {"large graphic or text", "all-over print", "floral", "camouflage"}
WANTED_FABRICS = {"leather": {"leather"}, "denim": {"denim"}}

# Khách đưa món này thì những loại nào cùng nhóm được xem xét.
KIND_GROUPS = [
    {"t-shirt", "shirt", "polo", "sweater"},
    {"sweater", "hoodie", "jacket", "blazer"},
    {"pants", "jeans"},
    {"pants", "shorts"},
    {"jeans", "shorts"},
    {"skirt", "shorts"},
    {"dress", "skirt"},
]
TOP_KINDS = KIND_GROUPS[0] | KIND_GROUPS[1]
KIND_COLUMNS = ("dress", "shoes", "bag", "hat", "t-shirt", "jacket", "skirt")

# Khách đã nói rõ thuộc tính nào thì không so thuộc tính đó với ảnh nữa.
WISH_FOR_TAG = {
    "color": "color",
    "sleeve": "sleeve",
    "length": "length",
    "pattern": "pattern",
    "fabric": "material",
    "fit": "fit",
    "neck": "hood",
}


@dataclass
class Photo:
    """Những gì đọc được từ ảnh khách. Mỗi mảng 4 x 768: cả ảnh, nửa trên, nửa dưới, giữa ảnh."""

    kind: str
    full: np.ndarray
    cut: np.ndarray
    base: np.ndarray
    tags: dict[str, tuple[str, float]]  # nhãn -> (giá trị, độ chắc)
    colors: dict[str, float]  # màu -> xác suất


def lightness(colors: Mapping[str, float], color_tag: str | None) -> float:
    """Trung bình giữa các màu nhìn thấy và nhãn màu; không biết gì thì 0.5."""
    found = []
    seen = sum(colors.get(color, 0.0) for color in COLOR_FAMILIES)
    if seen > 0.05:
        found.append(sum(colors.get(color, 0.0) * LIGHTNESS[color] for color in COLOR_FAMILIES) / seen)
    if color_tag in LIGHTNESS:
        found.append(LIGHTNESS[color_tag])
    return sum(found) / len(found) if found else 0.5


def _unit(vectors: np.ndarray) -> np.ndarray:
    vectors = np.asarray(vectors, "float32")
    return vectors / np.maximum(np.linalg.norm(vectors, axis=-1, keepdims=True), 1e-6)


class Shop:
    """Mọi điều đã biết về hàng của shop: loại, nhãn, màu và ba bộ vector n x 4 x 768."""

    def __init__(
        self,
        ids: Sequence[str],
        kinds: Mapping[str, str],
        tags: Mapping[str, Mapping[str, object]],
        attributes: Mapping[str, Mapping[str, Mapping[str, float]]],
        full: np.ndarray,
        cut: np.ndarray,
        base: np.ndarray,
    ) -> None:
        self.ids = list(ids)
        self.kinds = np.array([kinds.get(item, "other") for item in self.ids])
        item_tags = [tags.get(item, {}) for item in self.ids]
        self.tags = {name: np.array([str(t.get(name, "")) for t in item_tags]) for name in TAG_NAMES}
        self.several_colors = np.array([bool(t.get("several_colours_shown")) for t in item_tags], "float32")
        colors = [attributes.get(item, {}).get("color") or {} for item in self.ids]
        self.colors = {c: np.array([found.get(c, 0.0) for found in colors], "float32") for c in COLOR_FAMILIES}
        pairs = zip(colors, self.tags["color"])
        self.lightness = np.array([lightness(found, tag) for found, tag in pairs], "float32")
        self.full, self.cut, self.base = _unit(full), _unit(cut), _unit(base)


def _share_group(a: str, b: str, groups: list[set[str]]) -> bool:
    return any(a in group and b in group for group in groups)


def _level_closeness(levels: dict[str, int]) -> Callable[[str, str], float]:
    return lambda a, b: max(0.0, 1 - abs(levels.get(a, 1) - levels.get(b, 1)) / 2)


def _subtype_closeness(a: str, b: str) -> float:
    return 1.0 if a == b else 0.6 if _share_group(a, b, SIMILAR_SUBTYPES) else 0.0


def _fabric_closeness(a: str, b: str) -> float:
    if a == b:
        return 1.0
    everyday = a in EVERYDAY_FABRICS and b in EVERYDAY_FABRICS
    return 0.6 if "other" in (a, b) or everyday or _share_group(a, b, SIMILAR_FABRICS) else 0.0


def _pattern_closeness(a: str, b: str) -> float:
    if a == b:
        return 1.0
    if {a, b} <= WANTED_PATTERNS["plain"]:
        return 0.8
    return 0.5 if {a, b} <= PRINTED else 0.0


def _color_closeness(a: str, b: str) -> float:
    return 1.0 if a == b else 0.7 if _share_group(a, b, list(COLOR_FAMILIES.values())) else 0.0


CLOSENESS: dict[str, Callable[[str, str], float]] = {
    "subtype": _subtype_closeness,
    "sleeve": _level_closeness(SLEEVE_LEVEL),
    "neck": lambda a, b: float(a == b),
    "fit": _level_closeness(FIT_LEVEL),
    "length": _level_closeness(LENGTH_LEVEL),
    "made_for": lambda a, b: 1.0 if a == b else 0.6 if "unisex" in (a, b) else 0.0,
    "fabric": _fabric_closeness,
    "pattern": _pattern_closeness,
    "color": _color_closeness,
}


def _length_level(subtype: str, length: str) -> int:
    return SUBTYPE_LENGTH_LEVEL.get(subtype, LENGTH_LEVEL.get(length, 1))


def _is_hooded(neck: str, subtype: str) -> bool:
    return neck == "hood" or "hoodie" in subtype


def _related_kinds(kind: str) -> set[str]:
    return {kind}.union(*[group for group in KIND_GROUPS if kind in group])


class _Table:
    """Gom từng cột có tên; một con số sẽ được chép cho mọi hàng."""

    def __init__(self, rows: int) -> None:
        self.rows = rows
        self.names: list[str] = []
        self.columns: list[np.ndarray] = []

    def add(self, name: str, values: np.ndarray | float) -> None:
        self.names.append(name)
        self.columns.append(np.broadcast_to(np.asarray(values, "float32"), (self.rows,)))


def build_table(shop: Shop, photo: Photo, wish: Wish) -> tuple[np.ndarray, np.ndarray, list[str]]:
    """(vị trí các món có thể trả lời, bảng số, tên cột)."""
    kind = wish.get("kind") or photo.kind
    if kind == "shirt" and photo.kind in TOP_KINDS:
        kind = photo.kind  # "shirt" là áo nói chung
    rows = np.where(np.isin(shop.kinds, list(_related_kinds(kind))))[0]
    if not len(rows):
        return rows, np.empty((0, 0), "float32"), []

    table = _Table(len(rows))
    tags = {name: values[rows] for name, values in shop.tags.items()}
    photo_tag = {name: value for name, (value, _) in photo.tags.items()}

    def one_of(name: str, wanted: Collection[str] | None) -> np.ndarray | float:
        return np.isin(tags[name], list(wanted)) if wanted else np.nan

    # Độ giống ảnh
    standings = []
    for name, items, own in (
        ("base", shop.base, photo.base),
        ("cut", shop.cut, photo.cut),
        ("full", shop.full, photo.full),
    ):
        likeness = np.einsum("npd,pd->np", items[rows], _unit(own))
        for part in range(1 if name == "full" else 4):
            table.add(f"{name}{part}", likeness[:, part])
        whole = likeness[:, 0]
        standing = (whole - whole.mean()) / (whole.std() + 1e-6)
        standings.append(standing)
        table.add(f"{name}_z", standing)
        table.add(f"{name}_gap", whole.max() - whole)
    table.add("sim_z", sum(standings) / 3)
    table.add("kind_same", shop.kinds[rows] == kind)
    table.add("kind_photo", shop.kinds[rows] == photo.kind)
    table.add("same", float(kind == photo.kind))

    # Những gì khách không nhắc tới thì nên giữ như trong ảnh
    for name in TAG_NAMES:
        own_value, sureness = photo.tags.get(name) or (None, 0.0)
        closeness: np.ndarray | float = np.nan
        if not wish.get(WISH_FOR_TAG.get(name, "")):
            values, position = np.unique(tags[name], return_inverse=True)
            compare = CLOSENESS[name]
            closeness = np.array([compare(own_value, v) if own_value and v else np.nan for v in values])[position]
        table.add(f"{name}_near", closeness)
        table.add(f"{name}_near_sure", (closeness - 0.5) * sureness)
        table.add(f"{name}_sure", sureness)

    # Màu khách muốn
    color = wish.get("color")
    family = COLOR_FAMILIES.get(color or "")
    shade = wish.get("exact")
    table.add("ask_color", float(bool(family)))
    table.add("color_ok", one_of("color", family))
    table.add("color_exact", tags["color"] == (shade if shade in SHADE_TAGS else color) if family else np.nan)
    table.add("color_p", shop.colors[color][rows] if family else np.nan)
    own_colors = np.array([photo.colors.get(c, 0.0) for c in COLOR_FAMILIES])
    item_colors = np.stack([shop.colors[c][rows] for c in COLOR_FAMILIES], 1)
    table.add("color_overlap", np.nan if family or color in ("light", "dark") else (item_colors * own_colors).sum(1))
    table.add("multi_shown", shop.several_colors[rows])
    table.add("multi_tag", tags["color"] == "multicolour")
    unwanted = wish.get("not_color")
    table.add("not_color", one_of("color", COLOR_FAMILIES.get(unwanted or "")))

    # Tay áo, độ dài, họa tiết, chất liệu, mũ
    sleeve = wish.get("sleeve")
    sleeve_levels = np.array([SLEEVE_LEVEL.get(value, np.nan) for value in tags["sleeve"]], "float32")
    table.add("sleeve_ask", 1 - np.abs(sleeve_levels - SLEEVE_LEVEL[sleeve]) / 3 if sleeve else np.nan)
    own_length = _length_level(photo_tag.get("subtype", ""), photo_tag.get("length", ""))
    lengths = np.array([_length_level(s, v) for s, v in zip(tags["subtype"], tags["length"])], "float32")
    direction = {"longer": 1, "shorter": -1}.get(wish.get("length", ""), np.nan)
    table.add("length_ask", (lengths - own_length) * direction)
    table.add("length_pic", np.nan)  # cột để dành lúc dạy, chưa có dữ liệu
    table.add("pattern_ask", one_of("pattern", WANTED_PATTERNS.get(wish.get("pattern", ""))))
    table.add("fabric_ask", one_of("fabric", WANTED_FABRICS.get(wish.get("material", ""))))
    own_hood = _is_hooded(photo_tag.get("neck", ""), photo_tag.get("subtype", ""))
    wants_hood = {"yes": True, "no": False}.get(wish.get("hood", ""), own_hood)
    hoods = np.array([_is_hooded(n, s) for n, s in zip(tags["neck"], tags["subtype"])], "float32")
    table.add("hood", np.abs(hoods - float(wants_hood)))

    for name in KIND_COLUMNS:
        table.add(f"is_{name}", float(kind == name))
    table.add("n_ask", float(len(wish)))
    return rows, np.stack(table.columns, 1), table.names
