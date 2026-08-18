"""
Face detection and cropping.

Uses YuNet, the small DNN face detector from the OpenCV Zoo. It is ~230 KB, runs
in a few milliseconds on CPU, and is markedly more reliable at angles and small
scales than the Haar cascade this originally used - OpenCV 5 removed the cascade
API and stopped shipping the XML files, so the cascade is not an option anyway.

Detection degrades rather than fails. If the model file is missing the pipeline
scores the whole frame instead of a face crop, and says so in the report; "no
face found" is a reportable outcome, not an error.

Swapping in RetinaFace or MediaPipe is a one-function change: return the same
list of Face objects and nothing downstream cares.
"""
from __future__ import annotations

import os
from dataclasses import dataclass

import cv2
import numpy as np

MODEL_PATH = os.environ.get(
    "FACE_MODEL_PATH",
    os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "models", "face_detection_yunet_2023mar.onnx",
    ),
)

SCORE_THRESHOLD = 0.6
NMS_THRESHOLD = 0.3

# How much context to keep around the detected box. Blend seams and hairline
# artifacts sit just outside a tight face crop, so a margin genuinely helps.
MARGIN = 0.28

_detector: "cv2.FaceDetectorYN | None" = None
_tried = False


@dataclass
class Face:
    x: int
    y: int
    w: int
    h: int
    confidence: float
    crop: np.ndarray  # RGB

    @property
    def box(self) -> dict[str, int]:
        return {"x": self.x, "y": self.y, "w": self.w, "h": self.h}

    @property
    def area(self) -> int:
        return self.w * self.h


def _get_detector():
    global _detector, _tried
    if _detector is not None:
        return _detector
    if _tried:
        return None
    _tried = True

    if not os.path.exists(MODEL_PATH):
        print(f"[faces] no detector at {MODEL_PATH} - scoring whole frames. "
              "Run download_data.py to fetch it.")
        return None
    try:
        _detector = cv2.FaceDetectorYN.create(
            MODEL_PATH, "", (320, 320), SCORE_THRESHOLD, NMS_THRESHOLD, 5000
        )
        return _detector
    except Exception as exc:  # noqa: BLE001
        print(f"[faces] could not load the detector: {exc} - scoring whole frames")
        return None


def detector_available() -> bool:
    return _get_detector() is not None


def detect(rgb: np.ndarray, max_faces: int = 4) -> list[Face]:
    """Detect faces and return them largest-first, cropped with a margin."""
    det = _get_detector()
    if det is None:
        return []

    h, w = rgb.shape[:2]
    if h < 20 or w < 20:
        return []

    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    det.setInputSize((w, h))
    try:
        _, raw = det.detect(bgr)
    except Exception:  # noqa: BLE001
        return []
    if raw is None:
        return []

    faces: list[Face] = []
    for row in raw:
        x, y, fw, fh = (float(v) for v in row[:4])
        score = float(row[-1])
        mx, my = fw * MARGIN, fh * MARGIN
        x0, y0 = max(0, int(x - mx)), max(0, int(y - my))
        x1, y1 = min(w, int(x + fw + mx)), min(h, int(y + fh + my))
        if x1 - x0 < 8 or y1 - y0 < 8:
            continue
        crop = rgb[y0:y1, x0:x1]
        if crop.size == 0:
            continue
        faces.append(Face(x0, y0, x1 - x0, y1 - y0, score, crop))

    faces.sort(key=lambda f: f.area, reverse=True)
    return faces[:max_faces]


def largest_face_or_frame(rgb: np.ndarray) -> tuple[np.ndarray, Face | None]:
    """
    The region the model should score.

    Falls back to the whole frame when no face is detected, so a synthesised
    landscape - or a face the detector missed - still gets a score rather than
    an error.
    """
    faces = detect(rgb, max_faces=1)
    if faces:
        return faces[0].crop, faces[0]
    return rgb, None
