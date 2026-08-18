"""Forensics-only baseline on the held-out test split."""
from __future__ import annotations

import sys, os, time
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import cv2
import numpy as np
from concurrent.futures import ProcessPoolExecutor

from benchmark.dataset import load, TEST_PARQUET
from benchmark.metrics import summarise, render
from detector import forensics


def score_one(sample) -> tuple[float, dict[str, float]]:
    rgb = sample.image_rgb()
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    sigs = forensics.run_all(bgr, sample.raw)
    return forensics.aggregate(sigs), {s.key: s.score for s in sigs}


def _work(sample):
    s, per = score_one(sample)
    return sample.label, s, per


if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 1200
    print(f"loading {n} balanced samples from the held-out test split ...")
    samples = load(TEST_PARQUET, limit=n, seed=7)
    print(f"loaded {len(samples)}  ({sum(s.label for s in samples)} manipulated)\n")

    t0 = time.time()
    with ProcessPoolExecutor(max_workers=8) as ex:
        results = list(ex.map(_work, samples, chunksize=16))
    dt = time.time() - t0

    y = np.array([r[0] for r in results])
    scores = np.array([r[1] for r in results])
    print(render("FORENSICS ONLY - held-out test split",
                 summarise(y, scores),
                 "deterministic signals, no trained model"))
    print(f"\n  {dt:.1f}s for {len(samples)} images  ({dt / len(samples) * 1000:.0f} ms/image)\n")

    # Per-signal discrimination, so weak signals can be identified rather than
    # left silently dragging the aggregate down.
    keys = list(results[0][2].keys())
    print("  per-signal AUC (0.5 = no information):")
    for k in keys:
        col = np.array([r[2][k] for r in results])
        m = summarise(y, col)
        print(f"    {k:<12} AUC {m['auc_roc']:.4f}   mean(real) {col[y==0].mean():.3f}  mean(fake) {col[y==1].mean():.3f}")
