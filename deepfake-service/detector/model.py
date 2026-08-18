"""
The learned half of the detector.

Deliberately pluggable. `load_model()` returns None when no checkpoint or no
torch is present, and the pipeline scores from forensics alone in that case -
the same degradation contract the code scanner uses when the ML service is
unreachable. A missing model degrades the result; it never breaks the request.

Architecture note: this is a small residual CNN trained from scratch rather than
a fine-tuned ImageNet backbone. On a CPU-only machine with ~2 GB of usable RAM,
a compact model trained on face crops at 128x128 converges in minutes, whereas
fine-tuning EfficientNet or Xception would take hours per epoch. The audit's
recommendation of EfficientNet-B0 on FaceForensics++ still stands for a GPU;
this is the version that actually runs here.
"""
from __future__ import annotations

import os
from typing import Any

import numpy as np

MODEL_PATH = os.environ.get(
    "DEEPFAKE_MODEL_PATH",
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "deepfake_model.pt"),
)
INPUT_SIZE = 128

try:
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
    TORCH_AVAILABLE = True
except ImportError:  # pragma: no cover - exercised only on installs without torch
    TORCH_AVAILABLE = False
    torch = None  # type: ignore
    nn = object  # type: ignore


if TORCH_AVAILABLE:

    class ResidualBlock(nn.Module):
        def __init__(self, cin: int, cout: int, stride: int = 1):
            super().__init__()
            self.conv1 = nn.Conv2d(cin, cout, 3, stride, 1, bias=False)
            self.bn1 = nn.BatchNorm2d(cout)
            self.conv2 = nn.Conv2d(cout, cout, 3, 1, 1, bias=False)
            self.bn2 = nn.BatchNorm2d(cout)
            self.skip = (
                nn.Sequential(nn.Conv2d(cin, cout, 1, stride, bias=False), nn.BatchNorm2d(cout))
                if stride != 1 or cin != cout
                else nn.Identity()
            )

        def forward(self, x):
            out = F.relu(self.bn1(self.conv1(x)))
            out = self.bn2(self.conv2(out))
            return F.relu(out + self.skip(x))

    class DeepfakeNet(nn.Module):
        """
        Compact residual CNN, ~1.1M trainable parameters.

        The first layer is a fixed high-pass filter bank rather than a learned
        one. Manipulation traces live in the residual domain - the texture the
        generator got subtly wrong - not in image content. Forcing the network
        to start from a high-pass view stops it latching onto face identity or
        background, which is the usual way these models overfit.
        """

        def __init__(self):
            super().__init__()
            self.highpass = nn.Conv2d(3, 3, 3, padding=1, bias=False, groups=3)
            kernel = torch.tensor(
                [[-1.0, -1.0, -1.0], [-1.0, 8.0, -1.0], [-1.0, -1.0, -1.0]]
            ) / 8.0
            with torch.no_grad():
                self.highpass.weight.copy_(kernel.view(1, 1, 3, 3).repeat(3, 1, 1, 1))
            self.highpass.weight.requires_grad_(False)

            self.stem = nn.Sequential(
                nn.Conv2d(6, 32, 3, 1, 1, bias=False), nn.BatchNorm2d(32), nn.ReLU(inplace=True)
            )
            self.layer1 = ResidualBlock(32, 48, stride=2)    # 64
            self.layer2 = ResidualBlock(48, 96, stride=2)    # 32
            self.layer3 = ResidualBlock(96, 144, stride=2)   # 16
            self.layer4 = ResidualBlock(144, 192, stride=2)  # 8
            self.head = nn.Linear(192, 1)
            self.dropout = nn.Dropout(0.3)

        def features(self, x):
            # Give the network both the raw image and its high-pass residual.
            x = torch.cat([x, self.highpass(x)], dim=1)
            x = self.stem(x)
            x = self.layer1(x)
            x = self.layer2(x)
            x = self.layer3(x)
            return self.layer4(x)

        def forward(self, x):
            f = self.features(x)
            pooled = F.adaptive_avg_pool2d(f, 1).flatten(1)
            return self.head(self.dropout(pooled)).squeeze(1)


MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def preprocess(rgb: np.ndarray) -> "torch.Tensor":
    """RGB uint8 HxWx3 -> normalised 1x3xSxS tensor."""
    import cv2

    img = cv2.resize(rgb, (INPUT_SIZE, INPUT_SIZE), interpolation=cv2.INTER_AREA)
    arr = (img.astype(np.float32) / 255.0 - MEAN) / STD
    return torch.from_numpy(arr.transpose(2, 0, 1)).unsqueeze(0)


class LoadedModel:
    def __init__(self, net: Any, meta: dict):
        self.net = net
        self.meta = meta

    @property
    def threshold(self) -> float:
        return float(self.meta.get("threshold", 0.5))

    def predict(self, rgb: np.ndarray) -> float:
        """Probability that the image is manipulated."""
        with torch.no_grad():
            logit = self.net(preprocess(rgb))
            return float(torch.sigmoid(logit).item())

    def predict_batch(self, rgbs: list[np.ndarray]) -> list[float]:
        if not rgbs:
            return []
        with torch.no_grad():
            batch = torch.cat([preprocess(r) for r in rgbs], dim=0)
            return torch.sigmoid(self.net(batch)).tolist()


_cache: LoadedModel | None = None
_tried = False
_failure: str | None = None


def load_model(path: str = MODEL_PATH) -> LoadedModel | None:
    """Load the checkpoint once. Returns None if unavailable, never raises."""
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
    if not os.path.exists(path):
        _failure = f"no checkpoint at {path}"
        print(f"[model] {_failure} - scoring from forensic signals only")
        return None

    try:
        blob = torch.load(path, map_location="cpu", weights_only=False)
        net = DeepfakeNet()
        net.load_state_dict(blob["state_dict"])
        net.eval()
        torch.set_grad_enabled(False)
        _cache = LoadedModel(net, blob.get("meta", {}))
        print(f"[model] loaded {path} (val AUC {blob.get('meta', {}).get('val_auc', '?')})")
        return _cache
    except Exception as exc:  # noqa: BLE001
        _failure = f"checkpoint at {path} could not be loaded: {exc}"
        print(f"[model] {_failure} - forensics only")
        return None


def model_info() -> dict:
    m = load_model()
    if m is None:
        return {"available": False, "reason": _failure or "unavailable"}
    return {"available": True, "input_size": INPUT_SIZE, **m.meta}
