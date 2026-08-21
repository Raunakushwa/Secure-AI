# SecurAI

An artifact risk platform. Submit **source code**, a **URL**, or an **image or
video**; a pluggable analyzer examines it and returns a calibrated risk score,
itemised evidence, and an exportable report.

Two analyzers, addressing two different attack surfaces:

| | Machine-facing | Human-facing |
|---|---|---|
| **Attack** | injection, misconfiguration, leaked secrets | synthetic media used for fraud and impersonation |
| **Analyzer** | 37-rule engine + classifier | ViT + 6 forensic signals |
| **Evidence** | line number, CWE, OWASP category, fix | frame timeline, compression overlay, signal readings |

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
| `./start train` | retrain the media model from scratch (optional) |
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
bytes ─▶ sniff type ─▶ sample frames ─▶ model region ─┬─▶ ViT ──────▶ score
        (magic bytes)   (video: 32,     (YuNet crop,  │
                         uniform)        else frame)  ├─▶ 6 forensic signals
                                                       │     └─ evidence + override
                                                       └─▶ compression-residual overlay
```

The service uses **CommunityForensics** (`buildborderless/CommunityForensics-DeepfakeDet-ViT`),
a ViT-Small trained on 2.7M samples across 4,803 generators (CVPR 2025). No
local training is required — the model is downloaded from HuggingFace at startup.
It covers GANs, diffusion models, and commercial generators (Stable Diffusion,
Midjourney, DALL-E, Flux, StyleGAN, ProGAN, and many more).

---

## Key design decisions

**Classical forensics collapse on laundered media.** The six forensic signals
score **AUC 0.52 — chance** on platform-re-encoded images, because both classes
arrive resized, re-compressed, and stripped of EXIF. That is what happens to
every file people actually share. The forensic signals remain useful as
checkable evidence, not as a score input.

**Measure fusion weights, do not assume them.** Sweeping the forensic weight on
the validation split lowers AUC monotonically. Forensics now carry **no weight
in the score**, but a decisive signal (metadata naming a generation tool) can
override the model outright via `FORENSIC_OVERRIDE`.

**Generalisation is the hard problem.** Open-source detectors achieving 95%+ AUC
on their training distribution routinely drop to 65–75% on held-out generators,
and to 18–30% on the newest commercial generators (Flux, Midjourney v7, DALL-E 3).
CommunityForensics (CVPR 2025) was chosen specifically for its broad coverage
across 4,803 generators, but the benchmark literature confirms there is no
universal winner yet.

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
  && .venv/bin/python app.py                   # media model (downloads from HuggingFace)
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
- The CommunityForensics model was trained on 4,803 generators and achieves ~75%
  mean accuracy across diverse benchmarks — the best available open-source result.
  However, modern commercial generators (Flux, Midjourney v7, DALL-E 3) still
  defeat most detectors at 18–30% accuracy. This is an active research problem
  with no universal solution.
- Face detectors and deepfake datasets both underperform on darker skin tones and
  underrepresented demographics. Any deployment needs a per-group error
  breakdown.
- Do not upload media of other people without their consent.
