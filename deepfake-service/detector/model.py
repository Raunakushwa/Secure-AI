"""
The learned half of the detector.

Uses CommunityForensics (CVPR 2025) — a ViT-Small trained on 2.7M samples
across 4,803 generators for detecting AI-generated images. The model outputs
a single logit; sigmoid converts it to a fake probability in [0, 1].

Deliberately pluggable. `load_model()` returns None when transformers/torch is
not available, and the pipeline scores from forensics alone in that case.
A missing model degrades the result; it never breaks the request.
"""
from __future__ import annotations

import os
from typing import Any

import numpy as np

HF_MODEL_ID = os.environ.get(
    "DEEPFAKE_HF_MODEL",
    "buildborderless/CommunityForensics-DeepfakeDet-ViT",
)

try:
    import torch
    TORCH_AVAILABLE = True
except ImportError:
    TORCH_AVAILABLE = False
    torch = None  # type: ignore

try:
    from transformers import AutoImageProcessor, AutoModelForImageClassification
    TRANSFORMERS_AVAILABLE = True
except ImportError:
    TRANSFORMERS_AVAILABLE = False
    AutoImageProcessor = None  # type: ignore
    AutoModelForImageClassification = None  # type: ignore


class LoadedModel:
    def __init__(self, processor: Any, net: Any, meta: dict):
        self.processor = processor
        self.net = net
        self.meta = meta
        self._device = next(net.parameters()).device

    @property
    def threshold(self) -> float:
        return float(self.meta.get("threshold", 0.5))

    def _to_device(self, inputs: dict) -> dict:
        return {k: v.to(self._device) if hasattr(v, "to") else v for k, v in inputs.items()}

    def predict(self, rgb: np.ndarray) -> float:
        """Probability that the image is fake/AI-generated (0=real, 1=fake)."""
        import PIL.Image

        img = PIL.Image.fromarray(rgb)
        inputs = self._to_device(self.processor(images=img, return_tensors="pt"))
        with torch.no_grad():
            outputs = self.net(**inputs)
            # Single logit → sigmoid → fake probability
            return float(torch.sigmoid(outputs.logits).item())

    def predict_batch(self, rgbs: list[np.ndarray]) -> list[float]:
        if not rgbs:
            return []
        import PIL.Image

        images = [PIL.Image.fromarray(r) for r in rgbs]
        inputs = self._to_device(self.processor(images=images, return_tensors="pt"))
        with torch.no_grad():
            outputs = self.net(**inputs)
            return torch.sigmoid(outputs.logits).squeeze(-1).tolist()


_cache: LoadedModel | None = None
_tried = False
_failure: str | None = None


def load_model(model_id: str = HF_MODEL_ID) -> LoadedModel | None:
    """Load the HuggingFace model once. Returns None if unavailable, never raises."""
    global _cache, _tried, _failure
    if _cache is not None:
        return _cache
    if _tried:
        return None
    _tried = True

    if not TORCH_AVAILABLE:
        _failure = "torch is not installed"
        print(f"[model] {_failure} - scoring from forensic signals only")
        return None
    if not TRANSFORMERS_AVAILABLE:
        _failure = "transformers is not installed"
        print(f"[model] {_failure} - scoring from forensic signals only")
        return None

    try:
        print(f"[model] loading HuggingFace model: {model_id} ...")
        processor = AutoImageProcessor.from_pretrained(model_id)
        net = AutoModelForImageClassification.from_pretrained(
            model_id, device_map="auto"
        )
        net.eval()
        torch.set_grad_enabled(False)

        meta = {
            "model_id": model_id,
            "model_name": "CommunityForensics (CVPR 2025)",
            "trained_on": "2.7M samples across 4,803 generators",
            "architecture": "ViT-Small (384x384, CLIP-normalized)",
            "output": "single logit → sigmoid → fake probability",
        }
        _cache = LoadedModel(processor, net, meta)
        print(f"[model] loaded {model_id}")
        return _cache
    except Exception as exc:  # noqa: BLE001
        _failure = f"model {model_id} could not be loaded: {exc}"
        print(f"[model] {_failure} - forensics only")
        return None


def model_info() -> dict:
    m = load_model()
    if m is None:
        return {"available": False, "reason": _failure or "unavailable"}
    return {"available": True, **m.meta}
