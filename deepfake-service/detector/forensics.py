"""
Classical image-forensics signals.

This is the deterministic half of the detector, and it is the direct analogue of
the rule engine in the code scanner: each signal is a specific, explainable
measurement with a threshold you can defend, rather than a number out of a
network. They run on CPU in milliseconds and they work whether or not a trained
model is available.

Every function returns a score in [0, 1] where higher means "more consistent
with manipulation", plus the raw measurements behind it so the report can show
its working.
"""
from __future__ import annotations

import io
from dataclasses import dataclass, field, asdict
from typing import Any

import cv2
import numpy as np
from PIL import Image
from scipy import fftpack


@dataclass
class Signal:
    key: str
    title: str
    score: float            # 0..1, higher = more suspicious
    weight: float           # relative contribution to the forensic subtotal
    detail: str             # one line a human can read
    measurements: dict[str, Any] = field(default_factory=dict)

    def as_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["score"] = round(float(self.score), 4)
        d["measurements"] = {
            k: (round(float(v), 5) if isinstance(v, (int, float, np.floating)) else v)
            for k, v in self.measurements.items()
        }
        return d


def _to_gray(bgr: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY).astype(np.float64)


def _norm(value: float, lo: float, hi: float) -> float:
    """Map a raw measurement onto 0..1 with clamping."""
    if hi <= lo:
        return 0.0
    return float(np.clip((value - lo) / (hi - lo), 0.0, 1.0))


# --------------------------------------------------------------------------- ELA
def error_level_analysis(bgr: np.ndarray, quality: int = 90) -> Signal:
    """
    Error Level Analysis.

    Re-encode the image at a known JPEG quality and measure how far each region
    moves. A region that was pasted in from a differently-compressed source, or
    synthesised and never JPEG'd, settles at a different error level from its
    surroundings, so the *spread* of the error map matters more than its mean.
    """
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    buf = io.BytesIO()
    Image.fromarray(rgb).save(buf, "JPEG", quality=quality)
    buf.seek(0)
    recompressed = np.array(Image.open(buf).convert("RGB")).astype(np.int16)

    diff = np.abs(rgb.astype(np.int16) - recompressed).max(axis=2).astype(np.float64)

    # Block-wise statistics: manipulation shows up as a few blocks whose error
    # level sits far from the rest of the image.
    h, w = diff.shape
    bs = 16
    blocks = [
        diff[y:y + bs, x:x + bs].mean()
        for y in range(0, h - bs + 1, bs)
        for x in range(0, w - bs + 1, bs)
    ]
    blocks = np.array(blocks) if blocks else np.array([diff.mean()])

    mean = float(blocks.mean())
    std = float(blocks.std())
    # Dispersion relative to the mean: high means inconsistent compression history.
    dispersion = std / (mean + 1e-6)
    p99 = float(np.percentile(blocks, 99))
    outlier_ratio = float((blocks > mean + 3 * std).mean()) if std > 0 else 0.0

    score = 0.65 * _norm(dispersion, 0.35, 1.5) + 0.35 * _norm(outlier_ratio, 0.0, 0.05)

    return Signal(
        key="ela",
        title="Error level analysis",
        score=score,
        weight=1.0,
        detail=(
            f"Recompression error varies by {dispersion:.2f}x its mean across the image; "
            f"{outlier_ratio * 100:.1f}% of blocks sit far outside the distribution."
        ),
        measurements={
            "block_error_mean": mean,
            "block_error_std": std,
            "dispersion": dispersion,
            "p99_block_error": p99,
            "outlier_block_ratio": outlier_ratio,
        },
    )


# ------------------------------------------------------------- frequency domain
def spectral_artifacts(bgr: np.ndarray) -> Signal:
    """
    Frequency-domain check for generator fingerprints.

    Transposed-convolution upsampling - the standard way GANs and many diffusion
    decoders build resolution - leaves a periodic grid in the spectrum. It shows
    up as regularly spaced peaks in the high-frequency band that natural images
    and camera noise do not produce.
    """
    gray = _to_gray(bgr)
    gray = cv2.resize(gray, (256, 256), interpolation=cv2.INTER_AREA)

    # Window to stop the image border creating its own cross in the spectrum.
    win = np.outer(np.hanning(256), np.hanning(256))
    spec = np.abs(fftpack.fftshift(fftpack.fft2(gray * win)))
    log_spec = np.log1p(spec)

    c = 128
    yy, xx = np.mgrid[0:256, 0:256]
    radius = np.sqrt((yy - c) ** 2 + (xx - c) ** 2)

    # Radial profile: average energy at each frequency radius.
    prof = np.array([
        log_spec[(radius >= r) & (radius < r + 1)].mean()
        for r in range(1, 120)
    ])

    high = prof[70:]
    # A smooth natural spectrum falls off monotonically. Peaks riding on top of
    # the falloff are the upsampling signature, so measure the residual after
    # removing a smooth trend.
    trend = np.convolve(high, np.ones(9) / 9, mode="same")
    residual = high - trend
    peakiness = float(residual.std() / (np.abs(high).mean() + 1e-6))

    # Energy ratio between the far tail and the mid band. Synthesised images are
    # frequently over-smooth in the tail, or spiked, but rarely natural.
    mid = float(prof[20:60].mean())
    tail = float(prof[95:].mean())
    tail_ratio = tail / (mid + 1e-6)

    score = 0.6 * _norm(peakiness, 0.012, 0.075) + 0.4 * _norm(abs(tail_ratio - 0.62), 0.05, 0.35)

    return Signal(
        key="spectral",
        title="Spectral upsampling artifacts",
        score=score,
        weight=1.0,
        detail=(
            f"High-frequency peakiness {peakiness:.4f} above the smooth trend; "
            f"tail/mid energy ratio {tail_ratio:.2f}."
        ),
        measurements={
            "hf_peakiness": peakiness,
            "tail_mid_ratio": tail_ratio,
            "mid_band_energy": mid,
            "tail_band_energy": tail,
        },
    )


# ------------------------------------------------------------- sensor noise
def noise_residual(bgr: np.ndarray) -> Signal:
    """
    Sensor-noise consistency.

    A real camera sensor stamps a roughly uniform noise floor across the frame.
    A spliced or synthesised region carries different noise statistics - usually
    much cleaner - so the variance of the local noise level across the image is
    a manipulation cue even when the seam is invisible.
    """
    gray = _to_gray(bgr)

    # High-pass residual: what the denoiser throws away.
    denoised = cv2.medianBlur(gray.astype(np.float32), 3).astype(np.float64)
    residual = gray - denoised

    h, w = residual.shape
    bs = 32
    levels = [
        residual[y:y + bs, x:x + bs].std()
        for y in range(0, h - bs + 1, bs)
        for x in range(0, w - bs + 1, bs)
    ]
    levels = np.array(levels) if levels else np.array([residual.std()])

    mean_level = float(levels.mean())
    cv_level = float(levels.std() / (mean_level + 1e-6))
    quiet_ratio = float((levels < 0.35 * mean_level).mean())

    score = 0.55 * _norm(cv_level, 0.45, 1.6) + 0.45 * _norm(quiet_ratio, 0.02, 0.30)

    return Signal(
        key="noise",
        title="Sensor noise consistency",
        score=score,
        weight=1.0,
        detail=(
            f"Local noise level varies by {cv_level:.2f}x across the frame; "
            f"{quiet_ratio * 100:.1f}% of blocks are abnormally clean."
        ),
        measurements={
            "noise_level_mean": mean_level,
            "noise_level_cv": cv_level,
            "abnormally_clean_block_ratio": quiet_ratio,
        },
    )


# ------------------------------------------------------------- blending seams
def blending_boundary(bgr: np.ndarray) -> Signal:
    """
    Blend-boundary detection.

    A swapped face is composited with a feathered mask. That leaves a closed
    contour where local contrast changes without a corresponding edge in the
    luminance structure - visible as elongated ridges in the gradient of the
    local standard deviation.
    """
    gray = _to_gray(bgr).astype(np.float32)
    gray = cv2.resize(gray, (256, 256), interpolation=cv2.INTER_AREA)

    mean = cv2.blur(gray, (9, 9))
    sq = cv2.blur(gray * gray, (9, 9))
    local_std = np.sqrt(np.maximum(sq - mean * mean, 0))

    gx = cv2.Sobel(local_std, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(local_std, cv2.CV_32F, 0, 1, ksize=3)
    grad = np.sqrt(gx * gx + gy * gy)

    thr = float(np.percentile(grad, 99))
    ridge = (grad > thr).astype(np.uint8)
    ridge = cv2.morphologyEx(ridge, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))

    contours, _ = cv2.findContours(ridge, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    longest = max((cv2.arcLength(c, False) for c in contours), default=0.0)
    # Normalise by image perimeter so it is resolution independent.
    seam_extent = float(longest / (4 * 256))
    ridge_density = float(ridge.mean())

    score = 0.7 * _norm(seam_extent, 0.10, 0.85) + 0.3 * _norm(ridge_density, 0.008, 0.03)

    return Signal(
        key="blending",
        title="Blend boundary",
        score=score,
        weight=0.9,
        detail=(
            f"Longest continuous contrast seam spans {seam_extent:.2f} of the frame perimeter."
        ),
        measurements={
            "seam_extent": seam_extent,
            "ridge_density": ridge_density,
            "contour_count": len(contours),
        },
    )


# ------------------------------------------------------------- JPEG structure
def jpeg_grid_consistency(bgr: np.ndarray) -> Signal:
    """
    JPEG 8x8 grid alignment.

    JPEG quantises in 8x8 blocks, leaving faint discontinuities on that grid. If
    a region has been resampled, rotated or pasted, its grid no longer aligns
    with the host image's, weakening or doubling the pattern.
    """
    gray = _to_gray(bgr)
    h, w = gray.shape
    h, w = (h // 8) * 8, (w // 8) * 8
    if h < 16 or w < 16:
        return Signal("jpeg_grid", "JPEG grid consistency", 0.0, 0.6,
                      "Image too small to assess.", {})
    gray = gray[:h, :w]

    dh = np.abs(np.diff(gray, axis=1))
    dv = np.abs(np.diff(gray, axis=0))

    # Energy on the block boundary columns/rows versus everywhere else.
    cols = np.arange(dh.shape[1])
    rows = np.arange(dv.shape[0])
    on_h = dh[:, (cols % 8) == 7].mean()
    off_h = dh[:, (cols % 8) != 7].mean()
    on_v = dv[(rows % 8) == 7, :].mean()
    off_v = dv[(rows % 8) != 7, :].mean()

    strength = float(((on_h / (off_h + 1e-6)) + (on_v / (off_v + 1e-6))) / 2)
    # 1.0 means no grid at all (never JPEG'd, or resampled away). Well above 1.0
    # means a clean single-compression history. Both extremes are informative.
    score = _norm(abs(strength - 1.06), 0.02, 0.30)

    return Signal(
        key="jpeg_grid",
        title="JPEG grid consistency",
        score=score,
        weight=0.7,
        detail=f"Block-boundary energy is {strength:.3f}x the interior; expected near 1.06 for a single compression.",
        measurements={
            "grid_strength": strength,
            "horizontal_ratio": float(on_h / (off_h + 1e-6)),
            "vertical_ratio": float(on_v / (off_v + 1e-6)),
        },
    )


# ------------------------------------------------------------------- metadata
KNOWN_GENERATOR_HINTS = (
    "stable diffusion", "midjourney", "dall-e", "dalle", "firefly", "gan",
    "faceswap", "deepfacelab", "roop", "inswapper", "comfyui", "automatic1111",
    "novelai", "imagen", "flux",
)


def metadata_check(raw_bytes: bytes) -> Signal:
    """
    Container and EXIF inspection.

    The cheapest signal and often the most decisive: generated images usually
    carry no camera EXIF at all, and generation tools frequently stamp their own
    name into the metadata.
    """
    findings: list[str] = []
    has_exif = False
    generator = None
    camera = None

    try:
        img = Image.open(io.BytesIO(raw_bytes))
        exif = img.getexif()
        if exif:
            has_exif = True
            make = exif.get(271)
            model = exif.get(272)
            software = exif.get(305)
            if make or model:
                camera = " ".join(str(x) for x in (make, model) if x).strip()
            if software:
                findings.append(f"Software tag: {software}")
                low = str(software).lower()
                for hint in KNOWN_GENERATOR_HINTS:
                    if hint in low:
                        generator = str(software)
        # PNG text chunks are where diffusion tools store prompts.
        for key, value in (getattr(img, "text", {}) or {}).items():
            blob = f"{key}: {value}".lower()
            for hint in KNOWN_GENERATOR_HINTS:
                if hint in blob:
                    generator = f"{key} chunk names {hint}"
                    break
            if key.lower() in ("parameters", "prompt", "workflow"):
                generator = generator or f"generation parameters embedded in '{key}' chunk"
    except Exception as exc:  # noqa: BLE001 - metadata is best-effort
        findings.append(f"Could not parse metadata: {exc}")

    if generator:
        score = 0.95
        detail = f"Metadata names a generation tool - {generator}."
    elif not has_exif:
        score = 0.55
        detail = "No EXIF present. Common for generated images, but also for anything re-saved or stripped by a platform."
    elif camera:
        score = 0.10
        detail = f"Camera EXIF present ({camera})."
    else:
        score = 0.35
        detail = "EXIF present but no camera identification."

    return Signal(
        key="metadata",
        title="Container and EXIF metadata",
        score=score,
        weight=0.8,
        detail=detail,
        measurements={
            "has_exif": has_exif,
            "camera": camera,
            "generator_hint": generator,
            "notes": findings,
        },
    )


# --------------------------------------------------------------------- runner
def run_all(bgr: np.ndarray, raw_bytes: bytes | None = None) -> list[Signal]:
    """Run every forensic signal over one image."""
    signals = [
        error_level_analysis(bgr),
        spectral_artifacts(bgr),
        noise_residual(bgr),
        blending_boundary(bgr),
        jpeg_grid_consistency(bgr),
    ]
    if raw_bytes is not None:
        signals.append(metadata_check(raw_bytes))
    return signals


def aggregate(signals: list[Signal]) -> float:
    """Weighted mean of the signal scores, in [0, 1]."""
    if not signals:
        return 0.0
    total_w = sum(s.weight for s in signals)
    if total_w <= 0:
        return 0.0
    return float(sum(s.score * s.weight for s in signals) / total_w)
