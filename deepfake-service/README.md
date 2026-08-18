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
bytes ─▶ sniff type ─▶ sample frames ─▶ model region ─┬─▶ CNN ───────────▶ score
        (magic bytes)   (video: 32,     (YuNet crop,  │
                         uniform)        else frame)  ├─▶ 6 forensic signals
                                                      │      └─ evidence + decisive override
                                                      └─▶ Grad-CAM overlay
```

### One preprocessing rule, shared by everything

`detector/preprocess.py::model_region()` decides what pixels the model sees, and
**training, the benchmark and the service all call it**. That is not tidiness -
it is the fix for a bug that produced a system benchmarking at 0.976 AUC while
calling real photographs manipulated with 0.997 confidence:

| input to the model | real_3 | real_4 |
|---|---|---|
| whole image (what training used) | 0.000 ✅ | 0.011 ✅ |
| face crop (what the service used) | 0.997 ❌ | 1.000 ❌ |

Same weights, different input distribution. Nothing in the metrics could catch
it, because the benchmark shared the *training* pipeline's preprocessing instead
of the service's - so it measured a system nobody ran. If you take one thing
from this service, take that: a benchmark that does not mirror production can
certify a broken product.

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

**These collapse under uniform re-encoding.** Measured on the held-out test set
they score **AUC 0.52 — essentially chance** — because both classes were resized
to 256×256 and re-saved with the *identical* JPEG quantisation table, and neither
carries EXIF. The metadata signal scores exactly 0.500: no information at all.

That is not a bug, and it is the most useful thing this service demonstrates.
Classical forensics depend on artefacts that any platform destroys on upload —
which is what happens to every file people actually share.

**So the forensic half contributes nothing to the score.** The original design
blended 0.75 model / 0.25 forensics on the assumption that combining helps. It
was measured instead, and the measurement disagreed: sweeping the forensic
weight on the *validation* split lowers AUC monotonically.

| forensic weight | 0.00 | 0.10 | 0.25 | 0.50 |
|---|---|---|---|---|
| fused AUC | **0.9876** | 0.9851 | 0.9830 | 0.9779 |

Averaging a chance-level signal into an accurate one only adds noise, so the
weight is now 0. Reproduce with `benchmark/tune_fusion.py`.

The signals are still computed and still shown, for two reasons. They are the
half a reviewer can check by hand. And a signal that is uninformative *on
average* can still be decisive when it fires: if metadata names a generation
tool, that outranks the model's opinion and raises the score floor directly
(`FORENSIC_OVERRIDE`). Statistical signals cannot override; only decisive ones.

### The learned half — `detector/model.py`

`DeepfakeNet`, a compact residual CNN (~1.1M parameters) trained from scratch at
128×128. Its first layer is a **fixed high-pass filter bank**, not a learned one:
manipulation traces live in the residual domain — the texture the generator got
subtly wrong — not in image content. Forcing the network to start from a
high-pass view stops it latching onto face identity or background, which is the
usual way these models overfit.

Fine-tuning EfficientNet-B0 or Xception on FaceForensics++ is the standard
baseline and remains the better option given more VRAM. This model was sized to
train from scratch on a 4 GB laptop GPU: ~100 s per epoch on an RTX 2050, about
20 minutes end to end, against ~90 minutes for the same run on CPU.

The model is **pluggable and optional**. With no checkpoint the service scores
from forensics alone and every verdict is reported as inconclusive — the same
degradation contract the API uses when the ML service is unreachable.

## Setup

```bash
python -m venv .venv
# CPU-only:
.venv/bin/pip install -r requirements.txt
# or with CUDA (much faster; ~3 GB of wheels, and set TMPDIR if /tmp is a small tmpfs):
TMPDIR=$HOME/.pip-tmp .venv/bin/pip install --index-url https://download.pytorch.org/whl/cu126 torch torchvision
.venv/bin/pip install -r requirements.txt
.venv/bin/python download_data.py                  # ~1.5 GB dataset + face detector
.venv/bin/python train.py                          # ~20 min on a 4 GB GPU, ~90 min on CPU
.venv/bin/python app.py                            # :5002
```

`download_data.py` also fetches the **YuNet** face detector (230 KB). OpenCV 5
removed the Haar cascade API and no longer ships the XML files, so the detector
is downloaded rather than bundled. Without it the service still runs, scoring
whole frames instead of face crops.

## Evaluation

```bash
.venv/bin/python benchmark/run.py 2000        # forensics vs model vs fused, plus robustness
.venv/bin/python benchmark/tune_fusion.py     # fit the fusion weight on validation
.venv/bin/python benchmark/eval_forensics.py  # forensics only, with per-signal AUC
```

### Splitting discipline

Train, validation and test come from **three physically separate files** — the
dataset's own splits. Nothing is divided randomly across them, so no image can
appear on two sides of the evaluation.

This is the single easiest thing to get wrong. Split video frames randomly and
frames of the *same face* land in train and test, producing an AUC that looks
excellent and collapses on anything new. It is the same mistake that made the
project's original code model report 100% accuracy.

Validation is used for early stopping and for choosing the operating threshold.
The test shard is read **once**, at the end, with that threshold already fixed.

### Dataset

`JamieWithofs/Deepfake-and-real-images` on Hugging Face — open and ungated, a
repackaging of the 140k Real and Fake Faces set: StyleGAN-generated faces versus
Flickr photographs, as 256×256 JPEG crops.

Note the train split is sharded **by class** — shard 0 is entirely Fake, shard 2
entirely Real, shard 1 mixed — so a balanced training set needs more than one
shard. `benchmark/dataset.py` reads each shard's labels first and pulls only what
it needs from each.

### What these numbers do and do not show

This dataset is **fully synthesised faces, not face swaps**. A high score here
says the model separates StyleGAN output from photographs; it does *not*
establish performance on the face-swap deepfakes people usually mean, on video
compression in the wild, or on generators released after the training data.

The honest next step is cross-dataset evaluation — train here, test on Celeb-DF
or FaceForensics++ — where published detectors routinely fall from ~95% to
65–75% AUC. Both require signing an access form; request them early.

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

## Running this on a small machine

Every failure during development was the machinery around the model, not the
model. On a 7.5 GB laptop, four things bite in order:

- **Copy-on-write in DataLoader workers.** Holding samples as a Python list
  means each forked worker dirties every object's refcount header and the kernel
  copies the page. `SampleStore` keeps the whole dataset as one contiguous
  buffer plus two numpy arrays - 3 Python objects instead of 40,000.
- **Oversized cached crops.** The model eats 128x128 and augmentation only
  scales down, so crops are stored at 160px / q88. At full resolution the
  training set was 548 MB; capped it is 262 MB.
- **OpenCV threads across `fork`.** cv2 keeps a thread pool, and forking with it
  live deadlocks the child - a run once sat for 2.5 hours with the parent
  spinning and every worker asleep. `cv2.setNumThreads(0)` plus a
  `worker_init_fn`, and a `timeout` on the DataLoader so a hang raises instead
  of waiting forever.
- **Checkpoints written only at the end.** A reboot at epoch 5 of 8 threw away
  the entire run. The checkpoint is now written atomically every time validation
  improves.

## Limits and ethics

- A detector output is an **indicator for human review, never proof**. The UI
  says so on every report and the wording of every verdict is hedged.
- A false accusation is far more damaging than a missed fake. The thresholds
  lean toward "inconclusive" accordingly.
- Uploads are held **in memory only** and never written to disk by the API. Only
  derived data is stored: scores, signal readings, and heat-map overlays.
- Face detectors and deepfake datasets both underperform on darker skin tones and
  underrepresented demographics. Any deployment needs a per-group error
  breakdown, which this dataset does not carry the labels to produce.
- Do not upload media of other people without their consent.
