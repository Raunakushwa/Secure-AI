"""
The single source of truth for what region the model sees.

Training and serving must apply *identical* preprocessing. They did not, and it
produced a system that benchmarked at 0.976 AUC yet called real photographs
manipulated with 0.997 confidence:

    training fed the model whole 256x256 images
    the service fed it a YuNet face crop with a 28% margin

Same weights, different input distribution, silently wrong answers. Nothing in
the metrics could catch it, because the benchmark shared the training pipeline's
preprocessing rather than the service's.

Every path - train.py, benchmark/*, detector/pipeline.py - now calls
`model_region()`. If the rule changes, it changes in one place for all of them.
"""
from __future__ import annotations

import io

import numpy as np
from PIL import Image

from .faces import detect


def model_region(rgb: np.ndarray) -> tuple[np.ndarray, bool]:
    """
    Return the pixels the model should score, and whether a face was found.

    Cropping to the detected face is what lets the detector work on an ordinary
    photograph, where the face is a small part of a large scene, rather than
    only on pre-cropped dataset images. Falling back to the whole frame keeps a
    result available when detection fails.
    """
    faces = detect(rgb, max_faces=1)
    if faces:
        return faces[0].crop, True
    return rgb, False


def model_region_from_bytes(raw: bytes) -> tuple[np.ndarray, bool]:
    rgb = np.array(Image.open(io.BytesIO(raw)).convert("RGB"))
    return model_region(rgb)


def crop_to_jpeg(raw: bytes, quality: int = 88, max_side: int = 160) -> bytes:
    """
    Decode, take the model region, shrink, re-encode.

    Used to pre-compute the training set once instead of running face detection
    inside every DataLoader worker on every epoch.

    The cap at 160px is deliberate: the model consumes 128x128, and the training
    augmentation only ever scales *down* from there, so anything larger is
    decoded and thrown away every epoch. Storing crops at full resolution and
    quality 95 pushed the in-memory training set to 548 MB and the run was
    OOM-killed on this 7.5 GB machine before epoch 1.
    """
    region, _ = model_region_from_bytes(raw)
    img = Image.fromarray(region)
    if max(img.size) > max_side:
        scale = max_side / max(img.size)
        img = img.resize((max(1, int(img.width * scale)), max(1, int(img.height * scale))),
                         Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=quality)
    return buf.getvalue()
