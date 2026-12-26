"""Engine Remix: hiểu câu, xếp hạng và dịch vụ HTTP. Dùng kho hàng giả, không tải model."""

import json
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlencode

import numpy as np
import pytest

from remix.features import Photo, Shop, build_table
from remix.question import has_other_words, refine
from remix.ranker import NEAR_MINIMUM, Ranker, Trees

RANKER_FILE = Path(__file__).resolve().parents[2] / "remix" / "ranker.npz"


@pytest.mark.parametrize(
    "guess, sentence, photo_kind, wish",
    [
        ({}, "áo này màu đen", "t-shirt", {"color": "black"}),
        ({}, "赤いのがいい", "dress", {"color": "red"}),
        ({"kind": "shirt", "color": "white"}, "this shirt in white", "polo", {"color": "white"}),
        ({"kind": "jacket"}, "màu đỏ", "hoodie", {"color": "red"}),
        ({}, "quần này ngắn hơn", "jeans", {"kind": "shorts", "material": "denim"}),
        ({"sleeve": "long"}, "tay dài", "dress", {"sleeve": "long"}),
        ({}, "đầm đen dài", "dress", {"color": "black", "length": "longer"}),
        ({}, "đổi sang da", "jacket", {"material": "leather"}),
        ({"color": "blue"}, "xanh navy", "polo", {"color": "blue", "exact": "navy"}),
        ({"color": "red", "not_color": "red"}, "đỏ", "bag", {"color": "red"}),
        ({"kind": "pants"}, "quần màu đen", "shorts", {"color": "black"}),
    ],
)
def test_refine_settles_what_the_language_model_cannot_know(guess, sentence, photo_kind, wish):
    assert refine(guess, sentence, photo_kind) == wish


def test_refine_does_not_change_the_guess():
    guess = {"kind": "jacket"}
    refine(guess, "màu đỏ", "hoodie")
    assert guess == {"kind": "jacket"}


@pytest.mark.parametrize(
    "sentence, expected",
    [
        ("áo này màu đen", False),
        ("tối hơn một chút", False),
        ("nón này màu be", False),
        ("the same item with long sleeves", False),
        ("this hat in blue", False),
        ("もっと明るい色", False),
        ("có hình con mèo", True),
        ("with ruffles", True),
        ("リボン付き", True),
    ],
)
def test_words_outside_the_lists_are_noticed(sentence, expected):
    assert has_other_words(sentence) is expected


def _vectors(rng, count):
    return rng.normal(size=(count, 4, 768)).astype("float32")


TEE = {"subtype": "t-shirt", "sleeve": "short", "neck": "crew", "fabric": "cotton jersey", "pattern": "plain", "fit": "regular"}


@pytest.fixture
def shop():
    """6 áo thun đen, 6 áo thun đỏ, 1 đôi giày; vector gần như nhau để màu là khác biệt chính."""
    ids = [f"black{n}" for n in range(6)] + [f"red{n}" for n in range(6)] + ["shoe"]
    colors = ["black"] * 6 + ["red"] * 6 + ["black"]
    kinds = {item: "shoes" if item == "shoe" else "t-shirt" for item in ids}
    tags = {item: {**TEE, "color": color} for item, color in zip(ids, colors)}
    attributes = {item: {"color": {color: 0.95}} for item, color in zip(ids, colors)}
    rng = np.random.default_rng(0)
    shared = _vectors(rng, 1)
    full, cut, base = (shared + 0.3 * _vectors(rng, len(ids)) for _ in range(3))
    return Shop(ids, kinds, tags, attributes, full, cut, base)


@pytest.fixture
def photo(shop):
    red = shop.ids.index("red0")
    tags = {name: (value, 0.9) for name, value in {**TEE, "color": "red"}.items()}
    return Photo("t-shirt", shop.full[red], shop.cut[red], shop.base[red], tags, {"red": 0.95})


@pytest.fixture
def ranker(shop):
    return Ranker(Trees(RANKER_FILE), shop)


def test_table_matches_the_columns_the_ranker_was_taught_with(shop, photo):
    rows, table, names = build_table(shop, photo, {"color": "black"})
    trees = Trees(RANKER_FILE)
    assert table.shape == (12, len(names)) and len(set(names)) == len(names)
    assert trees.feature.max() < len(names)
    assert "shoe" not in [shop.ids[row] for row in rows]


def test_asked_color_comes_first(ranker, photo):
    order = [item for item, _ in ranker.rank(photo, {"color": "black"})]
    assert all(item.startswith("black") for item in order[:6])


def test_unmentioned_color_stays_like_the_photo(ranker, photo):
    order = [item for item, _ in ranker.rank(photo, {"fit": "looser"})]
    assert all(item.startswith("red") for item in order[:6])


@pytest.mark.parametrize("name", ["color", "shade"])
def test_darker_and_lighter_pull_items_apart(ranker, photo, name):
    darker, lighter = (dict(ranker.rank(photo, {name: way})) for way in ("dark", "light"))
    assert darker["black1"] > lighter["black1"]
    assert darker["red1"] == pytest.approx(lighter["red1"])  # đỏ như trong ảnh: không sáng hơn, không tối hơn


def test_sentence_lifts_the_item_it_describes(ranker, shop, photo):
    before = [item for item, _ in ranker.rank(photo, {})]
    described = before[-1]
    sentence = shop.base[shop.ids.index(described), 0] - shop.base[shop.ids.index(before[0]), 0]
    after = [item for item, _ in ranker.rank(photo, {}, sentence / np.linalg.norm(sentence))]
    assert after.index(described) < before.index(described)


def test_nothing_is_called_exact_when_some_words_are_not_understood(ranker, shop, photo):
    exact, near = ranker.search(photo, {"color": "black"}, shop.base[0, 0])
    assert exact == [] and len(near) >= NEAR_MINIMUM


def test_groups_never_overlap_and_are_not_empty(ranker, photo):
    exact, near = ranker.search(photo, {"color": "purple"})
    assert not set(exact) & set(near)
    assert len(exact) + len(near) >= NEAR_MINIMUM


def test_no_item_of_that_kind_gives_empty_groups(ranker, photo):
    assert ranker.search(photo, {"kind": "bag"}) == ([], [])


@pytest.fixture
def service():
    pytest.importorskip("huggingface_hub")
    from remix.server import Busy, make_handler

    class FakeRemix:
        error: Exception | None = None
        calls: list = []

        def search(self, data, question, kind, english):
            if self.error:
                raise self.error
            self.calls.append((data, question, kind, english))
            return {"kind": "hat", "kinds": ["hat"], "exact": ["1"], "near": []}

    remix = FakeRemix()
    remix.calls = []
    server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(remix))
    threading.Thread(target=server.serve_forever, daemon=True).start()

    def post(body=b"photo", **params):
        url = f"http://127.0.0.1:{server.server_port}/remix?{urlencode(params)}"
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=body, method="POST"), timeout=5) as reply:
                return reply.status, json.load(reply)
        except urllib.error.HTTPError as error:
            return error.code, json.load(error)

    post.remix, post.busy = remix, Busy
    yield post
    server.shutdown()
    server.server_close()


def test_service_passes_photo_question_and_kind(service):
    status, body = service(b"photo", q="màu đen", en="black", kind="hat")
    assert status == 200 and body["exact"] == ["1"]
    assert service.remix.calls == [(b"photo", "màu đen", "hat", "black")]


@pytest.mark.parametrize("body, params", [(b"", {"q": "đen"}), (b"x", {}), (b"x", {"q": "đen", "kind": "car"})])
def test_service_refuses_bad_requests(service, body, params):
    assert service(body, **params)[0] == 400
    assert service.remix.calls == []


def test_service_reports_unreadable_photo_busy_and_failure(service):
    for error, status in [(OSError(), 400), (service.busy(), 503), (RuntimeError(), 500)]:
        service.remix.error = error
        assert service(q="đen")[0] == status
