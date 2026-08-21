"""
Visual explanation of a model decision.

Tries Grad-CAM over the last convolutional block when available (custom CNN),
otherwise falls back to a forensic residual map. The ViT-based HuggingFace
model does not have conv layers to hook into, so it always uses the forensic
fallback - which still gives the reviewer something visual to check.
"""
from __future__ import annotations

import base64
import io

import cv2
import numpy as np
from PIL import Image

from .model import TORCH_AVAILABLE

if TORCH_AVAILABLE:
    import torch


def _colourise(heat: np.ndarray, rgb: np.ndarray, alpha: float = 0.45) -> np.ndarray:
    """Overlay a 0..1 heat map on the image."""
    h, w = rgb.shape[:2]
    heat = cv2.resize(heat.astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
    heat = np.clip(heat, 0, 1)
    coloured = cv2.applyColorMap((heat * 255).astype(np.uint8), cv2.COLORMAP_INFERNO)
    coloured = cv2.cvtColor(coloured, cv2.COLOR_BGR2RGB)
    return np.clip(rgb.astype(np.float32) * (1 - alpha) + coloured.astype(np.float32) * alpha,
                   0, 255).astype(np.uint8)


def to_data_uri(rgb: np.ndarray, max_side: int = 320, quality: int = 82) -> str:
    """PNG/JPEG data URI, small enough to embed directly in the API response."""
    h, w = rgb.shape[:2]
    if max(h, w) > max_side:
        scale = max_side / max(h, w)
        rgb = cv2.resize(rgb, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    buf = io.BytesIO()
    Image.fromarray(rgb).save(buf, "JPEG", quality=quality)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def gradcam(model, rgb: np.ndarray) -> np.ndarray | None:
    """
    Grad-CAM heat map in [0, 1], or None when unavailable.

    Works with custom CNN models that have a layer4 attribute (e.g. DeepfakeNet).
    Returns None for ViT or other architectures without standard conv blocks,
    falling back to the forensic heatmap in explain().
    """
    if model is None or not TORCH_AVAILABLE:
        return None
    try:
        net = model.net
        if not hasattr(net, "layer4"):
            return None

        activations: dict[str, "torch.Tensor"] = {}

        def hook(_m, _inp, out):
            activations["value"] = out
            out.retain_grad()

        handle = net.layer4.register_forward_hook(hook)
        try:
            with torch.enable_grad():
                import PIL.Image
                img = PIL.Image.fromarray(rgb)
                inputs = model.processor(images=img, return_tensors="pt")
                inputs = {k: v.requires_grad_(True) for k, v in inputs.items()}
                outputs = net(**inputs)
                logits = outputs.logits
                net.zero_grad(set_to_none=True)
                logits.sum().backward()

                acts = activations.get("value")
                if acts is None or acts.grad is None:
                    return None
                weights = acts.grad.mean(dim=(2, 3), keepdim=True)
                cam = torch.relu((weights * acts).sum(dim=1)).squeeze(0)
                cam = cam.detach().cpu().numpy()
        finally:
            handle.remove()

        if cam.max() <= cam.min():
            return None
        return (cam - cam.min()) / (cam.max() - cam.min())
    except Exception:  # noqa: BLE001 - explanation is best-effort
        return None


def forensic_heatmap(rgb: np.ndarray) -> np.ndarray:
    """
    Fallback map: local recompression error.

    Highlights regions whose compression history differs from their
    surroundings - the same measurement behind the ELA signal, shown spatially.
    """
    buf = io.BytesIO()
    Image.fromarray(rgb).save(buf, "JPEG", quality=90)
    buf.seek(0)
    recompressed = np.array(Image.open(buf).convert("RGB")).astype(np.int16)
    diff = np.abs(rgb.astype(np.int16) - recompressed).max(axis=2).astype(np.float32)
    diff = cv2.GaussianBlur(diff, (0, 0), 3)
    if diff.max() <= diff.min():
        return np.zeros(diff.shape, np.float32)
    return (diff - diff.min()) / (diff.max() - diff.min())


def explain(model, rgb: np.ndarray) -> dict:
    """Return an overlay data URI plus which method produced it."""
    cam = gradcam(model, rgb)
    if cam is not None:
        return {
            "method": "grad-cam",
            "description": "Regions that most increased the model's manipulated score.",
            "overlay": to_data_uri(_colourise(cam, rgb)),
        }
    heat = forensic_heatmap(rgb)
    return {
        "method": "compression-residual",
        "description": "Regions whose recompression error differs from their surroundings.",
        "overlay": to_data_uri(_colourise(heat, rgb)),
    }
