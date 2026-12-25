"""Xếp hạng hàng của shop theo (ảnh khách, điều muốn đổi) bằng model cây đã học."""

import json
from pathlib import Path

import numpy as np

from remix.features import Photo, Shop, build_table
from remix.question import Wish

LIKENESS_WEIGHT = 0.15  # cộng thêm độ giống ảnh vào điểm đã học
EXACT_SCORE = 0.70  # từ đây trở lên là "đúng ý"
NEAR_SCORE = 0.50  # dưới mức này gần như không có món nào đúng
NEAR_MINIMUM = 5  # luôn giữ ít nhất chừng này món để kết quả không trống
MAX_RESULTS = 20


class Trees:
    """Cây quyết định viết ra thành mảng, chạy chỉ cần numpy."""

    def __init__(self, path: Path) -> None:
        saved = np.load(path)
        self.base = float(saved["base"])
        self.models = int(saved["models"])
        self.roots = saved["off"]
        self.feature, self.threshold = saved["feat"], saved["thr"]
        self.left, self.right = saved["left"], saved["right"]
        self.missing_left, self.value = saved["miss"], saved["val"]

    def predict(self, table: np.ndarray) -> np.ndarray:
        rows = np.arange(len(table))
        total = np.zeros(len(table))
        for root in self.roots:
            node = np.full(len(table), root)
            while True:
                feature = self.feature[node]
                inner = feature >= 0
                if not inner.any():
                    break
                x = table[rows, np.maximum(feature, 0)]
                go_left = np.where(np.isnan(x), self.missing_left[node], x <= self.threshold[node])
                node = np.where(inner, root + np.where(go_left, self.left[node], self.right[node]), node)
            total += self.value[node]
        return self.base + total / self.models


def load_shop(path: Path) -> Shop:
    saved = np.load(path)
    facts = json.loads(str(saved["facts"]))
    ids = [str(item) for item in saved["ids"]]
    return Shop(ids, facts["kinds"], facts["tags"], facts["attrs"], saved["full"], saved["cut"], saved["base"])


class Ranker:
    def __init__(self, trees: Trees, shop: Shop) -> None:
        self.trees = trees
        self.shop = shop

    def rank(self, photo: Photo, wish: Wish) -> list[tuple[str, float]]:
        """(mã sản phẩm, điểm), tốt nhất đứng đầu."""
        rows, table, names = build_table(self.shop, photo, wish)
        if not len(rows):
            return []
        likeness = np.clip(np.nan_to_num(table[:, names.index("sim_z")]), -3, 3)
        scores = self.trees.predict(table.astype("float64")) + LIKENESS_WEIGHT * likeness
        order = np.argsort(-scores, kind="stable")
        return [(self.shop.ids[rows[n]], float(scores[n])) for n in order]

    def search(self, photo: Photo, wish: Wish) -> tuple[list[str], list[str]]:
        """(đúng ý, gần giống)."""
        ranked = self.rank(photo, wish)[:MAX_RESULTS]
        exact = [item for item, score in ranked if score >= EXACT_SCORE]
        near = [
            item
            for position, (item, score) in enumerate(ranked)
            if score < EXACT_SCORE and (score >= NEAR_SCORE or position < NEAR_MINIMUM)
        ]
        return exact, near
