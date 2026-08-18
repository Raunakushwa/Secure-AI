"""Evaluation metrics, reported the way the audit asked for."""
from __future__ import annotations

import numpy as np
from sklearn.metrics import roc_auc_score, average_precision_score, confusion_matrix


def summarise(y_true: np.ndarray, scores: np.ndarray, threshold: float | None = None) -> dict:
    """
    AUC-ROC and PR-AUC are threshold free, so they come first.

    The operating threshold is then chosen on the data being summarised only
    when none is supplied - in a real evaluation it is fitted on validation and
    passed in here, never picked to flatter the test set.
    """
    y_true = np.asarray(y_true)
    scores = np.asarray(scores, dtype=float)

    auc = float(roc_auc_score(y_true, scores)) if len(set(y_true.tolist())) > 1 else float("nan")
    pr_auc = float(average_precision_score(y_true, scores))

    chosen, fitted = threshold, False
    if chosen is None:
        chosen, best = 0.5, -1.0
        for t in np.unique(np.round(scores, 3)):
            pred = (scores >= t).astype(int)
            tp = int(((pred == 1) & (y_true == 1)).sum())
            fp = int(((pred == 1) & (y_true == 0)).sum())
            fn = int(((pred == 0) & (y_true == 1)).sum())
            f1 = 2 * tp / max(2 * tp + fp + fn, 1)
            if f1 > best:
                best, chosen = f1, float(t)
        fitted = True

    pred = (scores >= chosen).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_true, pred, labels=[0, 1]).ravel()
    precision = tp / max(tp + fp, 1)
    recall = tp / max(tp + fn, 1)

    return {
        "n": int(len(y_true)),
        "n_manipulated": int((y_true == 1).sum()),
        "auc_roc": auc,
        "pr_auc": pr_auc,
        "threshold": float(chosen),
        "threshold_fitted_here": fitted,
        "accuracy": float((pred == y_true).mean()),
        "precision": float(precision),
        "recall": float(recall),
        "f1": float(2 * precision * recall / max(precision + recall, 1e-9)),
        "confusion": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
    }


def render(name: str, m: dict, note: str = "") -> str:
    c = m["confusion"]
    return "\n".join([
        "=" * 68,
        f"  {name}",
        f"  {note}" if note else "",
        "=" * 68,
        f"  samples            {m['n']}  ({m['n_manipulated']} manipulated)",
        f"  AUC-ROC            {m['auc_roc']:.4f}",
        f"  PR-AUC             {m['pr_auc']:.4f}",
        "  " + "-" * 64,
        f"  threshold          {m['threshold']:.3f}" + ("  (fitted on this set)" if m["threshold_fitted_here"] else "  (from validation)"),
        f"  accuracy           {m['accuracy'] * 100:.2f}%",
        f"  precision          {m['precision'] * 100:.2f}%",
        f"  recall             {m['recall'] * 100:.2f}%",
        f"  F1                 {m['f1'] * 100:.2f}%",
        f"  confusion          TN {c['tn']}   FP {c['fp']}   FN {c['fn']}   TP {c['tp']}",
        "=" * 68,
    ])
