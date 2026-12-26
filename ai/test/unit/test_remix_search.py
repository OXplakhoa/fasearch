"""Tìm bằng ảnh kèm câu nói: Remix trả lời khi bật, mọi lỗi của Remix đều quay về CLIP."""

import http.client
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

import pytest

from conftest import make_image_bytes
from src.core.config import settings

ANSWER = {"kind": "shirt", "kinds": ["shirt", "jacket"], "exact": ["807", "806"], "near": ["900"]}


@pytest.fixture
def remix(monkeypatch):
    """Dịch vụ Remix giả trên cổng ngẫu nhiên; đổi `state` để giả lập lỗi."""
    state = {"status": 200, "body": json.dumps(ANSWER).encode(), "calls": []}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            photo = self.rfile.read(int(self.headers["Content-Length"]))
            state["calls"].append((parse_qs(urlparse(self.path).query), photo))
            self.send_response(state["status"])
            self.end_headers()
            self.wfile.write(state["body"])

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setattr("src.services.remix_client.translate_for_search", lambda query: "black shirt")
    monkeypatch.setattr(settings.remix, "url", f"http://127.0.0.1:{server.server_port}")
    yield state
    server.shutdown()
    server.server_close()


def _post(client, **form):
    return client.post(
        "/api/search/multimodal",
        files={"file": ("a.png", make_image_bytes(), "image/png")},
        data={"query": "áo này màu đen", "limit": "24", **form},
    )


def test_remix_results_keep_order_groups_and_photo_kind(client, seeded, remix):
    data = _post(client).json()["data"]
    assert [(i["product_id"], i["match"]) for i in data["results"]] == [("807", "EXACT"), ("806", "EXACT"), ("900", "NEAR")]
    scores = [i["score"] for i in data["results"]]
    assert scores == sorted(scores, reverse=True) and len(set(scores)) == 3
    assert data["photo_kind"] == "shirt" and data["photo_kinds"] == ["shirt", "jacket"]
    params, photo = remix["calls"][0]
    assert params == {"q": ["áo này màu đen"], "en": ["black shirt"]} and photo == make_image_bytes()


def test_customer_kind_is_forwarded_and_limit_applies(client, seeded, remix):
    data = _post(client, photo_kind="Jacket", limit="2").json()["data"]
    assert data["total"] == 2
    assert remix["calls"][0][0]["kind"] == ["jacket"]


def test_unknown_kind_is_400_and_never_reaches_remix(client, seeded, remix):
    assert _post(client, photo_kind="../x").status_code == 400
    assert remix["calls"] == []


@pytest.mark.parametrize("status, body", [
    (500, b"{}"),
    (200, b"not json"),
    (200, b'{"exact": ["1"]}'),
    (200, b'[]'),
    (200, json.dumps({**ANSWER, "exact": [], "near": []}).encode()),
])
def test_any_remix_failure_falls_back_to_clip(client, seeded, remix, status, body):
    remix.update(status=status, body=body)
    response = _post(client)
    assert response.status_code == 200
    data = response.json()["data"]
    assert {"806", "807"} <= {i["product_id"] for i in data["results"]}
    assert all(i["match"] is None for i in data["results"]) and data["photo_kind"] is None


def test_remix_down_falls_back_to_clip(client, seeded, monkeypatch):
    monkeypatch.setattr(settings.remix, "url", "http://127.0.0.1:9")
    data = _post(client).json()["data"]
    assert data["results"] and data["results"][0]["match"] is None


def test_dropped_connection_falls_back_to_clip(client, seeded, monkeypatch):
    def drop(*args, **kwargs):
        raise http.client.IncompleteRead(b"")

    monkeypatch.setattr(settings.remix, "url", "http://127.0.0.1:9")
    monkeypatch.setattr("src.services.remix_client.urllib.request.urlopen", drop)
    assert _post(client).json()["data"]["results"]


def test_remix_is_off_by_default(client, seeded):
    assert settings.remix.url == ""
    assert _post(client).json()["data"]["photo_kind"] is None
