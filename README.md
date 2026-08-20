# SecurAI

An artifact risk platform. Submit **source code**, a **URL**, or an **image or
video**; a pluggable analyzer examines it and returns a calibrated risk score,
itemised evidence, and an exportable report.

Two analyzers, addressing two different attack surfaces:

| | Machine-facing | Human-facing |
|---|---|---|
| **Attack** | injection, misconfiguration, leaked secrets | synthetic media used for fraud and impersonation |
| **Analyzer** | 37-rule engine + classifier | CNN + 6 forensic signals |
| **Evidence** | line number, CWE, OWASP category, fix | frame timeline, Grad-CAM overlay, signal readings |

Both are built the same way — deterministic rules fused with a learned model,
combined into one explainable score — and the platform shows that the same
architecture holds across two completely different media.

---

## Quick start

```bash
git clone git@github.com:Raunakushwa/Secure-AI.git
cd Secure-AI
./start
```

`./start` installs every dependency, starts all five services, waits until they
are actually answering, and opens the site at **http://localhost:3000**.
Re-running it is cheap — each step skips work already done.

Register with any email and an 8+ character password. There is no seeded demo
account.

### Commands

| | |
|---|---|
| `./start` | install what is missing, start everything, open the site |
| `./start status` | what is up, what is not |
| `./start stop` | shut everything down |
| `./start logs` | tail every service log |
| `./start doctor` | check prerequisites and explain anything missing |
| `./start train` | train the media model (~1.5 GB download) |
| `./start bench` | run the analyzer and detector benchmarks |
| `./start reset` | remove installed dependencies |

On first run it symlinks itself into `~/.local/bin`, so `start` works from any
directory afterwards.

**Prerequisites:** Node 18+, Python 3.9+. A database is optional — the script
uses a local `mongod` if present, else Docker, else downloads a self-contained
one. It reports which it chose and whether your data will persist.

---

## Architecture

```
                  ┌─────────────────┐
                  │  React client   │  :3000   Vite · Tailwind · IBM Plex
                  └────────┬────────┘
                           │ REST
                  ┌────────▼────────┐
                  │  Node / Express │  :5000   rule engine, auth, PDF export
                  └──┬───────┬────┬─┘
          ┌──────────┘       │    └────────────┐
          ▼                  ▼                 ▼
    ┌───────────┐   ┌────────────────┐  ┌──────────────────┐
    │  MongoDB  │   │  code model    │  │   media model    │
    │           │   │  Flask  :5001  │  │ Flask+torch :5002│
    └───────────┘   └────────────────┘  └──────────────────┘
                     < 50 ms             0.2 s image / ~2 s video
```

The media service is deliberately separate: torch plus OpenCV is gigabytes of
dependencies and a video takes seconds to minutes, while the text service
answers in under 50 ms. Sharing a process would mean one upload blocking every
code scan.

---

## Code and URL analysis

Rules live in `server/src/services/analyzer/rules.ts` **as data** — id, CWE,
OWASP category, severity, confidence, pattern, remediation. The engine in
`analyzer/engine.ts` scans line by line, falls back to a short multi-line window
for wrapped statements, resolves the true line of each match, suppresses matches
wrapped in a known sanitiser, and applies a Shannon-entropy check before calling
a string a credential.

**37 rules** across SQL injection (five interpolation forms), NoSQL injection,
command injection, unsafe deserialisation, path traversal, SSRF, open redirect,
seven XSS sinks, hardcoded secrets, weak crypto, JWT misuse, disabled TLS
verification, and common misconfigurations.

### Measured

```bash
cd server
npm run bench          # development + held-out sets
npm run selfscan       # run the analyzer over this repository
```

| Set | Cases | Recall | Precision |
|---|---|---|---|
| Development (rules written against it) | 55 | 100% | 100% |
| **Held-out (written after the rules)** | **50** | **100%** | **100%** |

Only the held-out figure means anything, and even that shares an author with the
rules. The third check is `npm run selfscan`, which runs the engine over this
repository's own ~2,800 lines of real code: **12 findings at 4.3 per KLOC**,
including the Flask `debug=True` and open `cors()` that the original audit found
by hand.

---

## Media authenticity

See [deepfake-service/README.md](./deepfake-service/README.md) for the full
pipeline, model, evaluation protocol and ethics notes.

```
bytes ─▶ sniff type ─▶ sample frames ─▶ model region ─┬─▶ CNN ──────▶ score
        (magic bytes)   (video: 32,     (YuNet crop,  │
                         uniform)        else frame)  ├─▶ 6 forensic signals
                                                      │     └─ evidence + override
                                                      └─▶ Grad-CAM overlay
```

The trained model (4.5 MB) is **committed to this repository**, so a clone scans
media immediately. `./start train` reproduces it from scratch — it is not a
prerequisite. Without the weights the service does not guess: it labels every
verdict inconclusive, draws an empty dial, and says on the report that forensics
alone are near chance.

### Results — held-out test split

| | AUC-ROC | Accuracy | Precision | Recall |
|---|---|---|---|---|
| Forensics only | 0.578 | 52.8% | 51.5% | 96.0% |
| **Model (what the service returns)** | **0.948** | **87.9%** | **85.3%** | **91.6%** |

Robustness — the same test set laundered the way a platform would:

| Condition | AUC |
|---|---|
| original | 0.948 |
| JPEG q=75 / q=50 / q=30 | 0.949 / 0.937 / 0.943 |
| downscale 50% | 0.949 |
| downscale 50% + JPEG q=50 | 0.938 |

Roughly one point of AUC across the whole range. A detector that only worked on
pristine files would be useless for the situation it exists for.

---

## Three findings worth reading

**Classical forensics collapse on laundered media.** The six forensic signals
score **AUC 0.52 — chance** — on the held-out set, because both classes were
resized to 256×256 and re-saved with the *identical* JPEG quantisation table and
no EXIF. The metadata signal scores exactly 0.500: no information at all. That is
what happens to every file people actually share.

**Measure fusion weights, do not assume them.** The design originally blended
0.75 model / 0.25 forensics on the assumption that combining two views helps.
Swept on the validation split, AUC falls monotonically as forensic weight rises
(0.9846 → 0.9775). Forensics now carry **no weight in the score**, remain visible
as checkable evidence, and can still override the model outright when a
*decisive* signal fires — metadata naming a generation tool. Reproduce with
`deepfake-service/benchmark/tune_fusion.py`.

**A benchmark that does not mirror production can certify a broken product.** At
one point the system benchmarked at 0.976 AUC while calling real photographs
manipulated with 0.997 confidence. Training fed the model whole images; the
service fed it a face crop. No metric could catch it, because the benchmark
shared the *training* pipeline's preprocessing rather than the service's. One
shared function (`detector/preprocess.py`) now governs training, benchmark and
serving.

All three echo the original audit finding — the project's first code model
reported 100% accuracy because its test set contained near-duplicates of its
training rows. **Assumptions that go unmeasured are where the failures hide.**

---

## Evaluation discipline

Train, validation and test come from **three physically separate files** — the
dataset's own splits. Nothing is divided randomly across them, so no image can
appear on two sides of the evaluation. Split video frames randomly instead and
frames of the *same face* land in train and test, producing an AUC that looks
excellent and collapses on anything new.

Validation chooses the operating threshold and drives early stopping. The test
shard is read **once**, at the end, with that threshold already fixed.

---

## Manual setup

`./start` does all of this. It is written out for reference.

```bash
npm install                                    # frontend
cd server && npm install && cd ..              # API

cd ml-service && python -m venv .venv \
  && .venv/bin/pip install -r requirements.txt \
  && .venv/bin/python train.py && cd ..        # code model

cd deepfake-service && python -m venv .venv \
  && .venv/bin/pip install -r requirements.txt \
  && .venv/bin/python download_data.py && cd ..
```

`server/.env`:

```env
SERVER_PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/securai
JWT_SECRET=<a long random string>
ML_SERVICE_URL=http://localhost:5001
DEEPFAKE_SERVICE_URL=http://localhost:5002
CORS_ORIGIN=http://localhost:3000
```

`JWT_SECRET` is required in production and the server refuses to start without
it. `./start` generates a random one per clone.

### Running on a small machine

Every failure during development was the machinery around the model, not the
model. On a 7.5 GB laptop, four things bite:

- **Copy-on-write in DataLoader workers** — a Python list of samples means each
  forked worker dirties every object's refcount header. `SampleStore` keeps the
  dataset as one contiguous buffer plus two numpy arrays.
- **Oversized cached crops** — the model eats 128×128 and augmentation only
  scales down, so crops are stored at 160px / q88.
- **OpenCV threads across `fork`** — cv2 keeps a thread pool, and forking with it
  live deadlocks the child. `cv2.setNumThreads(0)` plus a `worker_init_fn`, and a
  `timeout` on the DataLoader so a hang raises instead of waiting forever.
- **Checkpoints written only at the end** — a reboot at epoch 5 of 8 threw away
  an entire run. The checkpoint is now written atomically whenever validation
  improves.

`./start` also points pip's `TMPDIR` inside the repo, because `/tmp` is often a
tmpfs too small to unpack torch.

---

## Demo mode

To preview the interface with no backend, set `VITE_USE_MOCKS=true` in a root
`.env`. The app then shows fabricated data behind a visible banner. It is off by
default: without it a failed request surfaces as an error rather than being
silently replaced with fake data.

---

## Security

The API enforces ownership on every scan route including PDF export. URL scans
resolve the target and refuse private, loopback, link-local and CGNAT addresses,
with no redirects and a size and time cap. All user input rendered into PDFs is
escaped. Media type is determined from magic bytes, never the filename or the
declared content type. Uploaded media is held in memory and never written to
disk — only derived scores and heat maps are stored. Both Python services bind to
localhost with debug off by default.

---

## Limits and ethics

- A detector output is an **indicator for human review, never proof**. Every
  verdict is hedged and every report says so.
- A false accusation is far more damaging than a missed fake. Thresholds lean
  toward "inconclusive" deliberately.
- The media dataset is **fully synthesised faces, not face swaps**. A high score
  says the model separates StyleGAN output from photographs; it says nothing
  about face-swap deepfakes, wild video compression, or generators newer than the
  training data. The honest next step is cross-dataset evaluation on Celeb-DF or
  FaceForensics++, where published detectors routinely fall to 65–75% AUC.
- Face detectors and deepfake datasets both underperform on darker skin tones and
  underrepresented demographics. Any deployment needs a per-group error
  breakdown, which this dataset lacks the labels to produce.
- Do not upload media of other people without their consent.
