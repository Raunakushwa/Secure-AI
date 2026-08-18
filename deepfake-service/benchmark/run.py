"""
Head-to-head evaluation on the held-out test split.

    .venv/bin/python benchmark/run.py [n_samples]

Scores every sample three ways so the contribution of each half is visible
rather than assumed:

    forensics only   deterministic signals, no training
    model only       the trained CNN
    fused            0.75 * model + 0.25 * forensics, what the service returns

Also reports robustness: the same test set re-encoded and downscaled the way a
messaging app or social platform would, because a detector that only works on
pristine files is not a detector.
"""
from __future__ import annotations

import io
import os
import sys
import time

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from benchmark.dataset import load, TEST_PARQUET  # noqa: E402
from benchmark.metrics import summarise, render  # noqa: E402
from detector import forensics  # noqa: E402
from detector.model import load_model  # noqa: E402
from detector.preprocess import model_region  # noqa: E402
from detector.pipeline import MODEL_WEIGHT, FORENSIC_WEIGHT  # noqa: E402


def degrade(rgb: np.ndarray, jpeg_quality: int | None, scale: float | None) -> np.ndarray:
    """Apply platform-style laundering."""
    out = rgb
    if scale and scale != 1.0:
        h, w = out.shape[:2]
        small = cv2.resize(out, (max(16, int(w * scale)), max(16, int(h * scale))),
                           interpolation=cv2.INTER_AREA)
        out = cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)
    if jpeg_quality:
        buf = io.BytesIO()
        Image.fromarray(out).save(buf, "JPEG", quality=jpeg_quality)
        buf.seek(0)
        out = np.array(Image.open(buf).convert("RGB"))
    return out


def score_set(samples, model, jpeg_quality=None, scale=None):
    forensic_scores, model_scores, labels = [], [], []
    for s in samples:
        rgb = s.image_rgb()
        if jpeg_quality or scale:
            rgb = degrade(rgb, jpeg_quality, scale)
            raw = None                      # metadata is meaningless after re-encoding
        else:
            raw = s.raw
        # Same preprocessing the service applies, so the benchmark measures the
        # system that actually runs rather than a parallel one.
        region, _ = model_region(rgb)
        bgr = cv2.cvtColor(region, cv2.COLOR_RGB2BGR)
        forensic_scores.append(forensics.aggregate(forensics.run_all(bgr, raw)))
        model_scores.append(model.predict(region) if model else 0.0)
        labels.append(s.label)
    return (np.array(labels), np.array(forensic_scores), np.array(model_scores))


def main() -> None:
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 2000
    model = load_model()

    print(f"loading {n} balanced samples from the held-out test split ...")
    samples = load(TEST_PARQUET, limit=n, seed=7)
    print(f"loaded {len(samples)} ({sum(s.label for s in samples)} manipulated)")
    print(f"model: {'loaded' if model else 'NOT AVAILABLE - forensics only'}\n")

    t0 = time.time()
    y, forensic, model_s = score_set(samples, model)
    fused = MODEL_WEIGHT * model_s + FORENSIC_WEIGHT * forensic if model else forensic
    elapsed = time.time() - t0

    threshold = model.threshold if model else None

    print(render("FORENSICS ONLY", summarise(y, forensic),
                 "deterministic signals, no training"))
    if model:
        print()
        print(render("MODEL ONLY", summarise(y, model_s, threshold=threshold),
                     "threshold fixed on validation"))
        print()
        print(render("FUSED (what the service returns)",
                     summarise(y, fused, threshold=threshold),
                     f"{MODEL_WEIGHT:.2f} x model + {FORENSIC_WEIGHT:.2f} x forensics"))

    print(f"\n  {elapsed:.1f}s for {len(samples)} images ({elapsed / len(samples) * 1000:.0f} ms each)\n")

    # ------------------------------------------------------------ robustness
    if model:
        print("=" * 68)
        print("  ROBUSTNESS - the same test set, laundered")
        print("=" * 68)
        print(f"  {'condition':<34}{'model AUC':>12}{'fused AUC':>12}")
        print("  " + "-" * 64)
        print(f"  {'original':<34}{summarise(y, model_s)['auc_roc']:>12.4f}"
              f"{summarise(y, fused)['auc_roc']:>12.4f}")
        for label, q, sc in [
            ("JPEG q=75", 75, None),
            ("JPEG q=50", 50, None),
            ("JPEG q=30", 30, None),
            ("downscale 50%", None, 0.5),
            ("downscale 50% + JPEG q=50", 50, 0.5),
        ]:
            yy, ff, mm = score_set(samples, model, jpeg_quality=q, scale=sc)
            ffused = MODEL_WEIGHT * mm + FORENSIC_WEIGHT * ff
            print(f"  {label:<34}{summarise(yy, mm)['auc_roc']:>12.4f}"
                  f"{summarise(yy, ffused)['auc_roc']:>12.4f}")
        print("=" * 68)
        print("  Real uploads are compressed. A detector that only holds up on")
        print("  pristine files would be useless in the situation it exists for.\n")


if __name__ == "__main__":
    main()
