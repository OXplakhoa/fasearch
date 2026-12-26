"""Phần đọc chữ của FashionSigLIP: cả câu tiếng Anh thành một vector so được với vector ảnh của món."""

import numpy as np
import torch
import torch.nn.functional as F
from huggingface_hub import hf_hub_download

from remix.photo import BASE_MODEL, halve


class SentenceReader:
    def __init__(self) -> None:
        import open_clip
        from open_clip.transformer import TextTransformer
        from safetensors import safe_open

        prefix = "text."
        with safe_open(hf_hub_download(BASE_MODEL, "open_clip_model.safetensors"), "pt") as saved:
            weights = {name[len(prefix) :]: saved.get_tensor(name) for name in saved.keys() if name.startswith(prefix)}
        config = open_clip.get_model_config(f"hf-hub:{BASE_MODEL}")["text_cfg"]
        with torch.device("meta"):
            self.encoder = TextTransformer(
                context_length=config["context_length"],
                vocab_size=config["vocab_size"],
                width=config["width"],
                heads=config["heads"],
                layers=config["layers"],
                output_dim=config["width"],
                no_causal_mask=config["no_causal_mask"],
                pool_type=config["pool_type"],
                proj_bias=config["proj_bias"],
                norm_layer=lambda width: torch.nn.LayerNorm(width, **config["norm_kwargs"]),
            )
        self.encoder.load_state_dict({name: value.float() for name, value in weights.items()}, assign=True)
        self.encoder.eval()
        # open_clip lấy kiểu số của khối đầu tiên làm kiểu tính toán, nên khối đó giữ nguyên.
        for block in self.encoder.transformer.resblocks[1:]:
            halve(block.mlp)
        self.tokenizer = open_clip.get_tokenizer(f"hf-hub:{BASE_MODEL}")

    @torch.no_grad()
    def __call__(self, sentence: str) -> np.ndarray:
        return F.normalize(self.encoder(self.tokenizer([sentence])).float(), dim=-1)[0].numpy()
