# Deepfake detection service

Media authenticity analysis for SecurAI. Runs on **:5002**, separate from the
code-analysis ML service on :5001 — torch plus OpenCV is a couple of gigabytes of
dependencies and a video takes seconds to minutes, while the text service answers
in under 50 ms. Sharing a process would mean one video upload blocking every code
scan.

## The design

Deliberately the same shape as the code scanner: **deterministic signals fused
with a learned model**, so both halves can be inspected and the report can show
which one drove the verdict.

```
bytes ─▶ sniff type ─▶ sample frames ─▶ model region ─┬─▶ ViT ───────────▶ score
        (magic bytes)   (video: 32,     (YuNet crop,  │
                         uniform)        else frame)  ├─▶ 6 forensic signals
                                                       │      └─ evidence + decisive override
                                                       └─▶ compression-residual overlay
```

### The learned half — `detector/model.py`

Uses **CommunityForensics** (`buildborderless/CommunityForensics-DeepfakeDet-ViT`),
a ViT-Small (384×384, CLIP-normalized) trained on **2.7M samples across 4,803
generators**. Presented at CVPR 2025 in *Community Forensics: Using Thousands of
Generators to Train Fake Image Detectors* (Park & Owens, University of Michigan).

The model is loaded from HuggingFace at startup via `transformers` — no local
checkpoint training required. A single forward pass produces a logit; sigmoid
converts it to a fake probability in [0, 1].

**Why this model:** The previous custom CNN (`DeepfakeNet`) and the popular
`dima806/deepfake_vs_real_image_detection` model were both trained on limited
generator sets and suffered from concept drift — modern AI generators (Flux,
Midjourney v7, DALL-E 3, Stable Diffusion XL) produced images they classified
as real. CommunityForensics was specifically designed to generalise across
thousands of generators, achieving the top mean accuracy (75%) in recent
benchmark studies of open-source detectors.

The model is **pluggable and optional**. When transformers or torch is unavailable
the service scores from forensics alone and every verdict is reported as
inconclusive — the same degradation contract the API uses when the ML service is
unreachable. Set `DEEPFAKE_HF_MODEL` to swap in a different HuggingFace model.

### Preprocessing

The CommunityForensics model uses CLIP-standard preprocessing:
- Shortest edge resized to 440 (aspect ratio preserved)
- Center crop to 384×384
- CLIP normalization (mean: `[0.4815, 0.4578, 0.4082]`, std: `[0.2686, 0.2613, 0.2758]`)

### Verdict thresholds

Because even the best detector has ~25% error rate on modern generators, the
verdict thresholds are set conservatively:

| Fake probability | Verdict | Confidence |
|---|---|---|
| ≥ 0.70 | Likely manipulated | High |
| ≥ 0.45 | Possibly manipulated | Medium |
| ≥ 0.25 | Inconclusive | Low |
| < 0.25 | Likely authentic | Medium–High |

### The forensic half — `detector/forensics.py`

Six deterministic measurements, each explainable on its own and none needing
training:

| Signal | What it measures |
|---|---|
| `ela` | Error level analysis — whether every region shares one compression history |
| `spectral` | Periodic peaks left in the FFT by transposed-convolution upsampling |
| `noise` | Whether the sensor noise floor is uniform across the frame |
| `blending` | Closed contrast seams left when a face is composited over another |
| `jpeg_grid` | Alignment of the 8×8 quantisation grid, which resampling disturbs |
| `metadata` | Missing camera EXIF, or generator names left in the file |

**These collapse under uniform re-encoding.** Classical forensics depend on
artefacts that any platform destroys on upload — which is what happens to every
file people actually share. The forensic half contributes **no weight in the
score**, but remains visible as checkable evidence, and decisive signals
(metadata naming a generation tool) can override the model outright
(`FORENSIC_OVERRIDE`).

## Setup

```bash
python -m venv .venv
# CPU-only:
.venv/bin/pip install -r requirements.txt
# or with CUDA (much faster; ~3 GB of wheels, and set TMPDIR if /tmp is a small tmpfs):
TMPDIR=$HOME/.pip-tmp .venv/bin/pip install --index-url https://download.pytorch.org/whl/cu126 torch torchvision
.venv/bin/pip install -r requirements.txt
.venv/bin/python app.py                            # :5002
```

The HuggingFace model is downloaded automatically on first startup (~86 MB).
Set `HF_TOKEN` in `.env` to avoid rate-limit warnings on unauthenticated
requests.

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `DEEPFAKE_HF_MODEL` | `buildborderless/CommunityForensics-DeepfakeDet-ViT` | HuggingFace model ID |
| `HF_TOKEN` | — | HuggingFace API token (optional, increases rate limits) |
| `MODEL_WEIGHT` | `1.0` | Weight of the model score in fusion |
| `FORENSIC_WEIGHT` | `0.0` | Weight of the forensic score in fusion |
| `MAX_VIDEO_FRAMES` | `32` | Maximum frames sampled from a video |
| `MAX_UPLOAD_BYTES` | `67108864` | Upload ceiling in bytes (64 MB) |

## API

| Endpoint | Purpose |
|---|---|
| `GET /health` | Liveness plus what the model knows about itself |
| `GET /signals` | Documentation of each forensic signal, for the UI |
| `POST /analyze` | multipart `file`, or JSON `{"data": "<base64>"}` |

Media type is determined from **magic bytes, never the filename or the declared
content type** — both are attacker-controlled.

```bash
curl -F "file=@face.jpg" http://localhost:5002/analyze
```

## Limits and ethics

- A detector output is an **indicator for human review, never proof**. The UI
  says so on every report and the wording of every verdict is hedged.
- A false accusation is far more damaging than a missed fake. The thresholds
  lean toward "inconclusive" accordingly.
- Even the best open-source detectors achieve ~75% mean accuracy across diverse
  generators. Modern commercial generators (Flux Dev, Firefly v4, Midjourney v7)
  defeat most detectors. This is an active research problem with no universal
  solution yet.
- Uploads are held **in memory only** and never written to disk by the API. Only
  derived data is stored: scores, signal readings, and heat-map overlays.
- Face detectors and deepfake datasets both underperform on darker skin tones and
  underrepresented demographics. Any deployment needs a per-group error
  breakdown.
- Do not upload media of other people without their consent.
