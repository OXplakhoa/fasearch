"""Dịch vụ Remix, chỉ AI service trên cùng máy gọi tới (biến REMIX_URL).

POST /remix?q=<câu nói>&en=<câu nói bằng tiếng Anh, tùy chọn>&kind=<loại món, tùy chọn>, thân là ảnh
  -> {"kind", "kinds", "exact": [mã sản phẩm], "near": [mã sản phẩm]}
GET /health
"""

import ctypes
import gc
import hashlib
import json
import logging
import os
import threading
import time
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

import torch
from PIL import Image, UnidentifiedImageError

from remix.photo import PhotoReader, PhotoTooLarge, Reading
from remix.question import LanguageModel, has_other_words, refine
from remix.ranker import Ranker, Trees, load_shop
from remix.sentence import SentenceReader
from remix.vocabulary import KIND_WORDS

logger = logging.getLogger("remix")

HERE = Path(__file__).resolve().parent
KINDS = {*KIND_WORDS, "other"}
MAX_PHOTO_BYTES = 10_000_000
MAX_QUESTION = 200
REMEMBERED_PHOTOS = 8  # hỏi lại cùng một ảnh thì khỏi đọc lại; chỉ giữ trong bộ nhớ
MAX_WAIT_SECONDS = 15  # bên gọi bỏ cuộc sau 18 giây, xếp hàng lâu hơn là vô ích


class Busy(Exception):
    pass


def release_memory() -> None:
    gc.collect()
    ctypes.CDLL("libc.so.6").malloc_trim(0)


class Remix:
    def __init__(self, data_dir: Path) -> None:
        self.language = LanguageModel(data_dir / "language.pt")
        self.ranker = Ranker(Trees(HERE / "ranker.npz"), load_shop(data_dir / "shop-items.npz"))
        self.reader = PhotoReader(data_dir)
        self.sentence_reader = SentenceReader()
        self.readings: OrderedDict[tuple[str, str | None], Reading] = OrderedDict()
        self.lock = threading.Lock()  # mỗi lần một ảnh, để không vượt bộ nhớ
        release_memory()

    def _read(self, data: bytes, kind: str | None) -> Reading:
        key = (hashlib.sha256(data).hexdigest(), kind)
        if key not in self.readings:
            self.readings[key] = self.reader.read(data, kind)
            release_memory()
            while len(self.readings) > REMEMBERED_PHOTOS:
                self.readings.popitem(last=False)
        self.readings.move_to_end(key)
        return self.readings[key]

    def search(self, data: bytes, question: str, kind: str | None, english: str | None = None) -> dict[str, Any]:
        if not self.lock.acquire(timeout=MAX_WAIT_SECONDS):
            raise Busy
        try:
            reading = self._read(data, kind)
            wish = refine(self.language(question), question, reading.photo.kind)
            sentence = self.sentence_reader(english or question) if has_other_words(question) else None
            exact, near = self.ranker.search(reading.photo, wish, sentence)
        finally:
            self.lock.release()
        return {"kind": reading.photo.kind, "kinds": reading.kinds, "exact": exact, "near": near}


def make_handler(remix: Remix) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        timeout = 20

        def log_message(self, *args: object) -> None:
            pass

        def _reply(self, body: dict[str, Any], status: int = 200) -> None:
            encoded = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(encoded)))
            self.end_headers()
            self.wfile.write(encoded)

        def do_GET(self) -> None:
            if self.path == "/health":
                self._reply({"ok": True, "items": len(remix.ranker.shop.ids)})
            else:
                self._reply({"error": "not found"}, 404)

        def do_POST(self) -> None:
            url = urlparse(self.path)
            if url.path != "/remix":
                return self._reply({"error": "not found"}, 404)
            params = {name: values[0].strip() for name, values in parse_qs(url.query).items()}
            question = params.get("q", "")[:MAX_QUESTION]
            kind = params.get("kind") or None
            english = params.get("en", "")[:MAX_QUESTION] or None
            length = self.headers.get("Content-Length", "")
            size = int(length) if length.isdecimal() else 0
            if not question or not 0 < size <= MAX_PHOTO_BYTES or (kind and kind not in KINDS):
                return self._reply({"error": "bad request"}, 400)
            data = self.rfile.read(size)
            started = time.monotonic()
            try:
                answer = remix.search(data, question, kind, english)
            except Busy:
                return self._reply({"error": "busy"}, 503)
            except (UnidentifiedImageError, Image.DecompressionBombError, PhotoTooLarge, OSError, SyntaxError):
                return self._reply({"error": "unreadable photo"}, 400)
            except Exception:
                logger.exception("search failed")
                return self._reply({"error": "failed"}, 500)
            seconds = time.monotonic() - started
            logger.info("%d exact, %d near, %.1fs", len(answer["exact"]), len(answer["near"]), seconds)
            self._reply(answer)

    return Handler


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    torch.set_num_threads(int(os.getenv("REMIX_THREADS", "2")))
    torch.set_num_interop_threads(1)
    remix = Remix(Path(os.environ["REMIX_DATA_DIR"]))
    server = ThreadingHTTPServer(("127.0.0.1", int(os.getenv("REMIX_PORT", "8791"))), make_handler(remix))
    logger.info("ready, %d items", len(remix.ranker.shop.ids))
    server.serve_forever()


if __name__ == "__main__":
    main()
