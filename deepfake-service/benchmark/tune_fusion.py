"""
Choose the forensic fusion weight on the validation split.

The first benchmark showed the 0.75/0.25 blend scoring *below* the model alone
(0.9678 vs 0.9758 AUC): on this dataset the forensic signals sit at chance, so
averaging them in only adds noise. The weight has to be fitted, not assumed -
and fitted on validation, never on the test shard it will be reported against.
"""
from __future__ import annotations

import os
import sys

import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from benchmark.dataset import load, VAL_PARQUET  # noqa: E402
from benchmark.metrics import summarise  # noqa: E402
from detector import forensics  # noqa: E402
from detector.model import load_model  # noqa: E402
from detector.preprocess import model_region  # noqa: E402

n = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
model = load_model()
if model is None:
    raise SystemExit("no model checkpoint - train first")

print(f"loading {n} balanced samples from the VALIDATION split ...")
samples = load(VAL_PARQUET, limit=n, seed=11)
print(f"loaded {len(samples)}\n")

y, f_scores, m_scores = [], [], []
for s in samples:
    region, _ = model_region(s.image_rgb())
    bgr = cv2.cvtColor(region, cv2.COLOR_RGB2BGR)
    f_scores.append(forensics.aggregate(forensics.run_all(bgr, s.raw)))
    m_scores.append(model.predict(region))
    y.append(s.label)

y = np.array(y); f_scores = np.array(f_scores); m_scores = np.array(m_scores)

print(f"  model only     AUC {summarise(y, m_scores)['auc_roc']:.4f}")
print(f"  forensics only AUC {summarise(y, f_scores)['auc_roc']:.4f}")
print()
print("  forensic weight sweep (validation):")
print(f"  {'w_forensic':>11}{'AUC':>10}")
print("  " + "-" * 21)
best_w, best_auc = 0.0, -1.0
for w in np.arange(0.0, 0.55, 0.05):
    fused = (1 - w) * m_scores + w * f_scores
    auc = summarise(y, fused)["auc_roc"]
    mark = ""
    if auc > best_auc:
        best_auc, best_w, mark = auc, float(w), "  <-- best"
    print(f"  {w:>11.2f}{auc:>10.4f}{mark}")

print()
print(f"  best forensic weight on validation: {best_w:.2f}  (AUC {best_auc:.4f})")
print(f"  -> MODEL_WEIGHT = {1 - best_w:.2f}, FORENSIC_WEIGHT = {best_w:.2f}")
