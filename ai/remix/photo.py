"""Đọc ảnh khách: tìm món đồ trong ảnh, đoán loại, màu, kiểu dáng và tính vector. Không ghi ảnh ra đĩa."""

import io
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from huggingface_hub import hf_hub_download
from PIL import Image, ImageOps

from remix.features import TAG_NAMES, Photo

CLOTH_FINDER = "mattmdjaga/segformer_b2_clothes"
BASE_MODEL = "Marqo/marqo-fashionSigLIP"
MAX_SIDE = 700
MAX_PIXELS = 50_000_000

# Mã vùng của CLOTH_FINDER
SKIN_AND_HAIR = [2, 11, 12, 13, 14, 15]
UPPER_BODY = [4, 7]
CLOTH_FOR_KIND = {
    "pants": [6, 5],
    "jeans": [6, 5],
    "shorts": [6, 5],
    "skirt": [5],
    "dress": [7, 4, 5],
    "shoes": [9, 10],
    "bag": [16],
    "hat": [1],
}
SMALL_ITEMS = {"shoes", "bag", "hat"}  # cắt theo khung chữ nhật, không xóa nền
MIN_COLOR_PROBABILITY = 0.05
MIN_KIND_PROBABILITY = 0.03


class PhotoTooLarge(ValueError):
    pass


@dataclass
class Reading:
    photo: Photo
    kinds: list[str]  # các loại món có thể, chắc nhất đứng đầu


def _halve(model: torch.nn.Module) -> torch.nn.Module:
    """Giữ trọng số ở nửa độ chính xác, tính ở độ chính xác đầy đủ: bớt nửa bộ nhớ, kết quả gần như không đổi."""

    def full_precision(layer: torch.nn.Linear):
        return lambda x: F.linear(x, layer.weight.float(), layer.bias)

    for layer in model.modules():
        if isinstance(layer, torch.nn.Linear):
            layer.weight.data = layer.weight.data.half()
            layer.forward = full_precision(layer)
    return model


def _load_encoder(weights: dict[str, torch.Tensor]) -> torch.nn.Module:
    import timm

    with torch.device("meta"):
        encoder = timm.create_model("vit_base_patch16_siglip_224", num_classes=0)
    encoder.load_state_dict({name: value.float() for name, value in weights.items()}, assign=True)
    return _halve(encoder.eval())


def _to_square(image: Image.Image) -> np.ndarray:
    side = max(image.size)
    canvas = Image.new("RGB", (side, side), image.getpixel((2, 2)))
    canvas.paste(image, ((side - image.width) // 2, (side - image.height) // 2))
    return np.asarray(canvas.resize((224, 224), Image.BICUBIC))


def _encode(encoder: torch.nn.Module, images: list[Image.Image]) -> torch.Tensor:
    """Mỗi ảnh cho 4 vector: cả ảnh, nửa trên, nửa dưới, giữa ảnh."""
    pixels = torch.from_numpy(np.stack([_to_square(image) for image in images]))
    tokens = encoder.forward_features(pixels.permute(0, 3, 1, 2).float() / 127.5 - 1)
    whole = encoder.forward_head(tokens)
    grid = tokens[:, -196:].reshape(len(images), 14, 14, -1)
    parts = [grid[:, :7], grid[:, 7:], grid[:, 3:11, 3:11]]
    return torch.stack([whole, *[part.mean((1, 2)) for part in parts]], 1)


def _border_difference(pixels: np.ndarray, border: list[np.ndarray]) -> np.ndarray:
    """Mỗi điểm ảnh khác màu nền (đo ở viền ảnh) bao nhiêu."""
    background = np.median(np.concatenate([edge.reshape(-1, 3) for edge in border]), 0)
    return np.abs(pixels - background).max(-1)


def _color_histogram(image: Image.Image) -> np.ndarray:
    image = image.copy()
    image.thumbnail((128, 128))
    lab = np.asarray(image.convert("LAB"), dtype="int16").copy()
    lab[..., 1:] = (lab[..., 1:] + 128) % 256
    height, width, _ = lab.shape
    item = _border_difference(lab, [lab[:4], lab[:, :3], lab[:, -3:]]) > 10
    center = np.zeros((height, width), bool)
    center[int(height * 0.15) : int(height * 0.85), int(width * 0.22) : int(width * 0.78)] = True
    core = item & center
    if core.sum() <= 0.12 * center.sum():
        core = center

    def histogram(points: np.ndarray) -> np.ndarray:
        light = np.clip(points[:, 0] * 6 // 256, 0, 5)
        a, b = (np.clip((points[:, axis] - 78) * 7 // 100, 0, 6) for axis in (1, 2))
        bins = (light * 49 + a * 7 + b).astype(int)
        return np.sqrt(np.bincount(bins, minlength=294) / max(1, len(points)))

    parts = [histogram(lab[core]), histogram(lab[center]), np.median(lab[core], 0) / 255]
    return np.concatenate(parts).astype("float32")


def _open(data: bytes) -> Image.Image:
    image = Image.open(io.BytesIO(data))
    if image.width * image.height > MAX_PIXELS:
        raise PhotoTooLarge(f"{image.width}x{image.height}")
    image = ImageOps.exif_transpose(image).convert("RGBA")
    white = Image.new("RGBA", image.size, "white")
    white.alpha_composite(image)
    image = white.convert("RGB")
    image.thumbnail((MAX_SIDE, MAX_SIDE))
    return image


class PhotoReader:
    def __init__(self, data_dir: Path) -> None:
        from safetensors import safe_open
        from transformers import AutoModelForSemanticSegmentation, SegformerImageProcessor

        self.processor = SegformerImageProcessor.from_pretrained(CLOTH_FINDER)
        self.cloth_finder = AutoModelForSemanticSegmentation.from_pretrained(CLOTH_FINDER).eval()
        prefix = "visual.trunk."
        with safe_open(hf_hub_download(BASE_MODEL, "open_clip_model.safetensors"), "pt") as saved:
            base = {name[len(prefix) :]: saved.get_tensor(name) for name in saved.keys() if name.startswith(prefix)}
        self.base_encoder = _load_encoder(base)
        del base
        # Cùng kiến trúc với bản gốc, đã dạy thêm để nhận ra "cùng món, khác một chi tiết".
        taught = torch.load(data_dir / "photo-encoder.pt", map_location="cpu", weights_only=True, mmap=True)
        self.taught_encoder = _load_encoder(taught["eye"])
        self.heads = dict(np.load(data_dir / "photo-heads.npz"))
        self.color_head = dict(np.load(data_dir / "color-head.npz"))

    def _choose(self, head: str, x: torch.Tensor) -> tuple[np.ndarray, np.ndarray]:
        """(các giá trị, xác suất của từng giá trị)."""
        weight, bias = (torch.from_numpy(self.heads[f"{head}.{part}"]).float() for part in "wb")
        return self.heads[f"{head}.v"], F.linear(x, weight, bias).softmax(-1).numpy()

    def _colors(self, vectors: torch.Tensor, image: Image.Image) -> dict[str, float]:
        head = {name: value if name == "names" else torch.from_numpy(value) for name, value in self.color_head.items()}
        x = F.normalize(vectors.float(), dim=-1).flatten()[None]
        x = F.layer_norm(x, (x.shape[1],), head["norm_weight"], head["norm_bias"])
        histogram = (_color_histogram(image) - self.color_head["mean"]) / self.color_head["std"]
        x = torch.cat([x, torch.from_numpy(histogram.astype("float32"))[None]], 1)
        x = F.gelu(F.linear(x, head["hidden_weight"], head["hidden_bias"]))
        scores = F.linear(x, head["out_weight"], head["out_bias"]).softmax(1)[0]
        return {
            str(name): round(float(score), 3)
            for name, score in zip(head["names"], scores)
            if score >= MIN_COLOR_PROBABILITY
        }

    @torch.no_grad()
    def read(self, data: bytes, chosen_kind: str | None = None) -> Reading:
        """Loại món do máy đoán, trừ khi khách đã chọn."""
        image = _open(data)
        pixels = np.asarray(image)
        inputs = self.processor(images=image, return_tensors="pt")["pixel_values"]
        regions = self.cloth_finder(pixel_values=inputs).logits
        regions = F.interpolate(regions, pixels.shape[:2], mode="bilinear").argmax(1)[0].numpy()
        person = float(np.isin(regions, SKIN_AND_HAIR).mean())

        first_look = F.normalize(_encode(self.taught_encoder, [image])[0], dim=-1)
        kinds, chances = self._choose("kind", first_look.flatten() * 4)
        chances = chances.copy()
        if person > 0.02:
            # Có người mặc: loại món nào không thấy vải trong ảnh thì khó là món khách hỏi.
            for n, name in enumerate(kinds):
                visible = np.isin(regions, CLOTH_FOR_KIND.get(name, UPPER_BODY)).mean()
                if visible < (0.004 if name in SMALL_ITEMS else 0.02):
                    chances[n] *= 0.02
        chances /= chances.sum()
        kind = chosen_kind if chosen_kind in kinds else str(kinds[chances.argmax()])

        full, cut = self._crop(image, pixels, regions, kind, person)
        images = [full] if cut is None else [full, cut]
        base = _encode(self.base_encoder, images)
        taught = F.normalize(_encode(self.taught_encoder, images), dim=-1)
        kind_flags = 2 * torch.tensor([float(name == kind) for name in kinds])
        x = torch.cat([taught[-1].flatten(), taught[0].flatten(), kind_flags]) * 4
        tags = {}
        for name in TAG_NAMES:
            values, scores = self._choose(f"tag.{name}", x)
            tags[name] = (str(values[scores.argmax()]), round(float(scores.max()), 3))

        photo = Photo(
            kind=kind,
            full=taught[0].numpy(),
            cut=taught[-1].numpy(),
            base=base[-1].float().numpy(),
            tags=tags,
            colors=self._colors(base[-1], images[-1]),
        )
        likely = [str(kinds[n]) for n in np.argsort(-chances)[:4] if round(float(chances[n]), 3) >= MIN_KIND_PROBABILITY]
        return Reading(photo, likely)

    @staticmethod
    def _crop(
        image: Image.Image, pixels: np.ndarray, regions: np.ndarray, kind: str, person: float
    ) -> tuple[Image.Image, Image.Image | None]:
        """(ảnh để nhìn tổng thể, ảnh chỉ còn món đồ nếu tách được)."""
        if kind == "other":
            return image, None
        item = np.isin(regions, CLOTH_FOR_KIND.get(kind, UPPER_BODY))
        share = float(item.mean())
        if kind in SMALL_ITEMS:
            if person <= 0.02 or share < 0.004:
                return image, None
            y, x = np.where(item)
            margin = int(0.12 * max(np.ptp(y), np.ptp(x))) + 8
            box = (
                max(0, x.min() - margin),
                max(0, y.min() - margin),
                min(image.width, x.max() + margin),
                min(image.height, y.max() + margin),
            )
            return image.crop(box), None

        cloth = regions > 0
        if person < 0.01:
            # Ảnh sản phẩm trên nền trơn: nếu tách thiếu nhiều vải thì giữ nguyên cả ảnh.
            edges = [pixels[:4], pixels[:, :4], pixels[:, -4:]]
            foreground = _border_difference(pixels.astype(int), edges) > 25
            torn = (cloth & foreground).sum() < 0.75 * foreground.sum()
            if torn or share < 0.6 * cloth.mean():
                return image, image
        if share < 0.03:
            return image, image
        mask = cloth if person < 0.01 else item
        y, x = np.where(mask)
        only_item = pixels.copy()
        only_item[~mask] = 245
        rows = slice(max(0, y.min() - 12), y.max() + 12)
        columns = slice(max(0, x.min() - 12), x.max() + 12)
        return image, Image.fromarray(only_item[rows, columns])
