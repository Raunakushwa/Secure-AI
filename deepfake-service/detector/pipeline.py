"""
Analysis pipeline: bytes in, verdict out.

    ingest -> sample frames -> detect faces -> model score
                            -> forensic signals -> fuse -> explain

The fusion step is the point of the whole design. The model is accurate but
opaque; the forensic signals are weak but explainable and need no training. They
are combined the same way the code scanner combines rules with its classifier,
and the split is reported so a reader can see which half drove the verdict.
"""
from __future__ import annotations

import io
import os
import tempfile
import time
from dataclasses import dataclass, field
from typing import Any

import cv2
import numpy as np
from PIL import Image

from . import forensics
from .explain import explain
from .faces import detect as detect_faces
from .preprocess import model_region
from .model import load_model

# How much of the final score each half contributes when both are available.
#
# This was 0.75/0.25 on the assumption that blending helps. It does not - it was
# measured, and the measurement disagreed. On the validation split the forensic
# aggregate sits at AUC 0.522 (chance), and sweeping the forensic weight from
# 0.00 to 0.50 lowers fused AUC monotonically, 0.9876 -> 0.9779. Averaging a
# chance-level signal into an accurate one only adds noise.
#
# So the forensic half no longer contributes to the *score*. It is still run,
# still reported as evidence a reviewer can check by hand, and can still
# escalate a verdict on its own through FORENSIC_OVERRIDE below - which is where
# it actually earns its place, since a signal that is uninformative on average
# can still be decisive when it fires.
#
# Reproduce with: .venv/bin/python benchmark/tune_fusion.py
MODEL_WEIGHT = float(os.environ.get("MODEL_WEIGHT", "1.0"))
FORENSIC_WEIGHT = float(os.environ.get("FORENSIC_WEIGHT", "0.0"))

# A forensic signal at or above this score, from a signal that is decisive
# rather than statistical, raises the floor of the final probability.
FORENSIC_OVERRIDE = 0.9
DECISIVE_SIGNALS = {"metadata"}

MAX_VIDEO_FRAMES = int(os.environ.get("MAX_VIDEO_FRAMES", "32"))
MAX_HEATMAPS = 4


@dataclass
class FrameResult:
    index: int
    timestamp: float
    model_score: float | None
    forensic_score: float
    combined: float
    faces_found: int


@dataclass
class Analysis:
    media_type: str
    verdict: str
    score: float                      # 0..100, higher = more likely manipulated
    probability: float                # 0..1 fused
    confidence: str
    model_available: bool
    model_score: float | None
    forensic_score: float
    signals: list[dict[str, Any]]
    frames: list[FrameResult] = field(default_factory=list)
    heatmaps: list[dict[str, Any]] = field(default_factory=list)
    faces_detected: int = 0
    meta: dict[str, Any] = field(default_factory=dict)

    def as_dict(self) -> dict[str, Any]:
        return {
            "mediaType": self.media_type,
            "verdict": self.verdict,
            "score": round(self.score, 1),
            "probability": round(self.probability, 4),
            "confidence": self.confidence,
            "modelAvailable": self.model_available,
            "modelScore": None if self.model_score is None else round(self.model_score, 4),
            "forensicScore": round(self.forensic_score, 4),
            "signals": self.signals,
            "frames": [
                {
                    "index": f.index,
                    "timestamp": round(f.timestamp, 3),
                    "modelScore": None if f.model_score is None else round(f.model_score, 4),
                    "forensicScore": round(f.forensic_score, 4),
                    "score": round(f.combined, 4),
                    "facesFound": f.faces_found,
                }
                for f in self.frames
            ],
            "heatmaps": self.heatmaps,
            "facesDetected": self.faces_detected,
            "meta": self.meta,
        }


def _verdict(prob: float, model_available: bool) -> tuple[str, str]:
    """
    Map a probability onto words.

    The wording is deliberately hedged. A detector output is an indicator for
    human review, never proof, and the UI copy has to say so.

    The CommunityForensics model (CVPR 2025) outputs a sigmoid probability
    [0,1] where higher = more likely fake. Thresholds are set conservatively
    because even the best detector has ~25% error rate on modern generators.
    """
    if not model_available:
        if prob >= 0.65:
            return "Inconclusive - forensic anomalies present", "Low"
        return "Inconclusive - no trained model available", "Low"
    if prob >= 0.70:
        return "Likely manipulated", "High"
    if prob >= 0.45:
        return "Possibly manipulated", "Medium"
    if prob >= 0.25:
        return "Inconclusive", "Low"
    if prob >= 0.10:
        return "Likely authentic", "Medium"
    return "Likely authentic", "High"


def _score_region(model, rgb: np.ndarray, raw: bytes | None) -> tuple[float | None, float, list]:
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    signals = forensics.run_all(bgr, raw)
    forensic = forensics.aggregate(signals)
    model_score = model.predict(rgb) if model is not None else None
    return model_score, forensic, signals


def _fuse(model_score: float | None, forensic: float, signals: list | None = None) -> float:
    """
    Combine the two halves.

    Without a model there is nothing but the forensic aggregate, and the verdict
    wording downgrades to inconclusive to match.
    """
    if model_score is None:
        return forensic

    fused = MODEL_WEIGHT * model_score + FORENSIC_WEIGHT * forensic

    # A decisive forensic hit - generation-tool metadata left in the file, say -
    # is stronger evidence than the model's opinion, so it sets a floor rather
    # than being averaged away.
    if signals:
        for sig in signals:
            if sig.key in DECISIVE_SIGNALS and sig.score >= FORENSIC_OVERRIDE:
                fused = max(fused, sig.score)
    return min(1.0, fused)


# ------------------------------------------------------------------- images
def analyse_image(raw: bytes) -> Analysis:
    t0 = time.time()
    model = load_model()

    # A file that decodes badly is the caller's problem, not a server fault, so
    # this raises ValueError and the API turns it into a 422 rather than a 500.
    try:
        rgb = np.array(Image.open(io.BytesIO(raw)).convert("RGB"))
    except Exception as exc:  # noqa: BLE001
        raise ValueError(
            f"The image could not be decoded ({exc}). It may be truncated or corrupt."
        ) from exc

    if rgb.ndim != 3 or rgb.shape[0] < 16 or rgb.shape[1] < 16:
        raise ValueError("The image is too small to analyse (minimum 16x16).")
    faces = detect_faces(rgb, max_faces=MAX_HEATMAPS)
    # Identical rule to training - see detector/preprocess.py
    region, _found = model_region(rgb)

    model_score, forensic, signals = _score_region(model, region, raw)
    prob = _fuse(model_score, forensic, signals)
    verdict, confidence = _verdict(prob, model is not None)

    heatmaps = []
    for i, face in enumerate(faces[:MAX_HEATMAPS]):
        ex = explain(model, face.crop)
        ex.update({"label": f"Face {i + 1}", "box": face.box,
                   "score": round(model.predict(face.crop), 4) if model else None})
        heatmaps.append(ex)
    if not heatmaps:
        ex = explain(model, rgb)
        ex.update({"label": "Whole frame", "box": None,
                   "score": None if model_score is None else round(model_score, 4)})
        heatmaps.append(ex)

    return Analysis(
        media_type="image",
        verdict=verdict,
        score=prob * 100,
        probability=prob,
        confidence=confidence,
        model_available=model is not None,
        model_score=model_score,
        forensic_score=forensic,
        signals=[s.as_dict() for s in signals],
        heatmaps=heatmaps,
        faces_detected=len(faces),
        meta={
            "width": int(rgb.shape[1]),
            "height": int(rgb.shape[0]),
            "bytes": len(raw),
            "analysedRegion": "largest detected face" if faces else "whole frame (no face detected)",
            "elapsedMs": int((time.time() - t0) * 1000),
        },
    )


# ------------------------------------------------------------------- video
def analyse_video(raw: bytes, suffix: str = ".mp4", progress=None) -> Analysis:
    """
    Sample frames uniformly, score each, aggregate.

    Uniform sampling rather than the first N frames: manipulation is often
    confined to a few shots, and taking only the opening second would miss it.
    """
    t0 = time.time()
    model = load_model()

    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(raw)
        path = tmp.name

    try:
        cap = cv2.VideoCapture(path)
        if not cap.isOpened():
            raise ValueError("The video could not be decoded. Supported containers: mp4, mov, webm, avi.")

        total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 25.0)
        if total <= 0:
            total = 1
        picks = np.unique(np.linspace(0, max(total - 1, 0), min(MAX_VIDEO_FRAMES, total)).astype(int))

        frames: list[FrameResult] = []
        best: tuple[float, np.ndarray] | None = None
        all_signals: list[list] = []
        total_faces = 0

        for n, idx in enumerate(picks):
            cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
            ok, frame_bgr = cap.read()
            if not ok:
                continue
            rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
            region, found = model_region(rgb)
            faces_here = 1 if found else 0
            total_faces += faces_here

            model_score, forensic, signals = _score_region(model, region, None)
            combined = _fuse(model_score, forensic, signals)
            all_signals.append(signals)

            frames.append(FrameResult(
                index=int(idx),
                timestamp=float(idx) / fps if fps > 0 else 0.0,
                model_score=model_score,
                forensic_score=forensic,
                combined=combined,
                faces_found=faces_here,
            ))
            if best is None or combined > best[0]:
                best = (combined, region)
            if progress:
                progress((n + 1) / len(picks))

        cap.release()
        if not frames:
            raise ValueError("No frames could be read from the video.")

        scores = np.array([f.combined for f in frames])
        # Aggregate with a high percentile rather than the mean: a convincing
        # fake with three bad frames should not be averaged back to innocent,
        # but a single outlier should not convict either.
        prob = float(np.percentile(scores, 80))
        model_scores = [f.model_score for f in frames if f.model_score is not None]
        forensic_mean = float(np.mean([f.forensic_score for f in frames]))

        verdict, confidence = _verdict(prob, model is not None)

        heatmaps = []
        if best is not None:
            ex = explain(model, best[1])
            ex.update({"label": "Most suspicious frame", "box": None, "score": round(best[0], 4)})
            heatmaps.append(ex)

        # Report the signal set from the most suspicious frame - that is the one
        # a reviewer will want to see the working for.
        peak_idx = int(np.argmax(scores))
        return Analysis(
            media_type="video",
            verdict=verdict,
            score=prob * 100,
            probability=prob,
            confidence=confidence,
            model_available=model is not None,
            model_score=float(np.mean(model_scores)) if model_scores else None,
            forensic_score=forensic_mean,
            signals=[s.as_dict() for s in all_signals[peak_idx]],
            frames=frames,
            heatmaps=heatmaps,
            faces_detected=total_faces,
            meta={
                "totalFrames": total,
                "fps": round(fps, 2),
                "durationSeconds": round(total / fps, 2) if fps > 0 else None,
                "framesSampled": len(frames),
                "framesWithFace": total_faces,
                "peakFrame": frames[peak_idx].index,
                "bytes": len(raw),
                "elapsedMs": int((time.time() - t0) * 1000),
            },
        )
    finally:
        try:
            os.unlink(path)
        except OSError:
            pass
