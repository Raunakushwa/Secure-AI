# SecurAI Analyzer - Project Presentation Guide

## 🎯 Project Overview

**SecurAI Analyzer** is an **artifact risk platform**. You submit an artifact —
source code, a URL, or an image or video — a pluggable analyzer examines it, and
you get back a calibrated risk score, itemised evidence, a stored history and an
exportable report.

Two analyzers, addressing two different attack surfaces:

| | Machine-facing | Human-facing |
|---|---|---|
| **Attack** | injection, misconfiguration, leaked secrets | synthetic media used for fraud and impersonation |
| **Analyzer** | 37-rule engine + classifier | CNN + 6 forensic signals |
| **Evidence** | line number, CWE, OWASP category, fix | frame timeline, Grad-CAM overlay, signal readings |

**The thesis is the architecture, not either detector.** Both analyzers are built
the same way — deterministic rules fused with a learned model, combined into one
explainable score — and the platform demonstrates that the same design holds
across two completely different media.

### Key Features
- 🔍 **Three input modes**: URL, source code, or media upload (image/video)
- 🎭 **Deepfake detection**: CNN + classical image forensics, with Grad-CAM
  overlays and a per-frame timeline for video
- 🤖 **ML-Powered Detection**: Uses trained Random Forest model for vulnerability prediction
- 📊 **Risk Scoring**: Combines static analysis findings with ML predictions
- 📄 **PDF Report Generation**: Downloadable security reports
- 🔐 **User Authentication**: JWT-based secure authentication
- 📈 **Dashboard Analytics**: Visual threat heatmaps and statistics

---

## 🏗️ Architecture

The project follows a **microservices architecture** with three main components:

```
                  ┌─────────────────┐
                  │  React Client   │  :3000
                  └────────┬────────┘
                           │ REST
                  ┌────────▼────────┐
                  │  Node / Express │  :5000
                  │   rule engine   │
                  └──┬───────┬────┬─┘
          ┌──────────┘       │    └────────────┐
          ▼                  ▼                 ▼
    ┌───────────┐   ┌────────────────┐  ┌──────────────────┐
    │  MongoDB  │   │  ML service    │  │ Deepfake service │
    │           │   │  Flask  :5001  │  │ Flask+torch :5002│
    └───────────┘   └────────────────┘  └──────────────────┘
                     code classifier     CNN + forensics
                     < 50 ms             0.2 s image / ~2 s video
```

**Why the deepfake service is separate.** Torch plus OpenCV is a couple of
gigabytes of dependencies, and a video takes seconds to minutes while the text
service answers in under 50 ms. Sharing a process would mean one video upload
blocking every code scan. This is the point where "microservices architecture"
stops being a diagram and becomes a decision that can be defended.

### Component Breakdown

1. **Frontend (React + Vite)**
   - Modern UI with cyberpunk aesthetic
   - Real-time scan results visualization
   - Dashboard with threat heatmaps
   - Mock data fallback for offline preview

2. **Backend (Node.js + Express)**
   - RESTful API endpoints
   - JWT authentication
   - Static code analysis engine
   - Risk score computation
   - PDF report generation
   - MongoDB for data persistence

3. **ML Service (Python Flask)**
   - Trained Random Forest classifier
   - Vulnerability probability prediction
   - Feature extraction from code
   - Rule-based fallback if model unavailable

---

## 🤖 ML Model Integration - Deep Dive

### How the Model Works

The ML model is a **Random Forest Classifier** trained on synthetic vulnerability patterns. Here's the complete flow:

#### 1. **Model Training** (`ml-service/train.py`)

```python
Features Extracted:
- Code length
- Suspicious pattern count (SQLi, XSS, eval, etc.)
- Dangerous character ratio
- SQL keyword presence
- HTML/script tag presence
```

**Training Process:**
- Generates 124 synthetic samples (62 vulnerable, 62 safe)
- Uses Random Forest with 100 estimators
- Saves model as `vulnerability_model.pkl`

> **Known limitation.** Four of the model's five features are counts of the
> same patterns the rule engine already matches, so the model cannot detect
> anything the rules miss. Measured behaviour: it scores a correctly
> parameterised query at 0.87 while missing command injection (0.03), path
> traversal (0.01), unsafe deserialisation (0.06) and SSRF (0.03). It
> contributes 15% of the final risk score and the rule engine contributes the
> rest. Treat it as a demonstration of the hybrid architecture, not as a
> working vulnerability detector.

#### 2. **Scan Flow with ML Integration**

```
User submits code/URL
        │
        ▼
┌───────────────────────┐
│  Backend receives     │
│  scan request         │
└───────────┬───────────┘
            │
            ▼
┌───────────────────────┐
│  1. Static Analysis   │  ← Rule-based detection
│  (staticAnalyzer.ts)  │     - SQL Injection patterns
│                       │     - XSS sinks
│                       │     - RCE functions
│                       │     - Hardcoded secrets
└───────────┬───────────┘
            │
            ▼
┌───────────────────────┐
│  2. ML Prediction      │  ← AI-powered detection
│  (mlClient.ts)         │
│  POST /predict         │
│  → Python Flask       │
│  → Feature extraction │
│  → Model prediction   │
│  → Returns probability│
└───────────┬───────────┘
            │
            ▼
┌───────────────────────┐
│  3. Risk Score Calc   │  ← Hybrid scoring
│  (riskScoring.ts)     │
│  - Static issues:     │
│    High: +25          │
│    Medium: +15        │
│    Low: +5            │
│  - ML score (0-1):    │
│    × 20 = ML impact   │
│  - Final: min(100)    │
└───────────┬───────────┘
            │
            ▼
┌───────────────────────┐
│  4. ML Flag Check     │  ← Smart detection
│  If ML > 0.8 but     │
│  no static issues:    │
│  Add "ML_FLAG" issue  │
└───────────┬───────────┘
            │
            ▼
┌───────────────────────┐
│  5. Save to MongoDB   │
│  Return results       │
└───────────────────────┘
```

#### 3. **ML Service API** (`ml-service/app.py`)

**Endpoint:** `POST /predict`

**Request:**
```json
{
  "code": "SELECT * FROM users WHERE id=" + userInput
}
```

**Response:**
```json
{
  "probability_vulnerable": 0.92,
  "features": {
    "length": 45,
    "suspicious_patterns": 2,
    "dangerous_char_ratio": 0.15
  }
}
```

**Feature Extraction Logic:**
1. **Code Length**: Total characters
2. **Pattern Matching**: Counts regex matches for:
   - `eval()`, `exec()`
   - SQL keywords (SELECT, INSERT, etc.)
   - XSS sinks (innerHTML, document.write)
   - String concatenation operators
   - Hardcoded credentials
3. **Character Analysis**: Ratio of dangerous chars (`<`, `>`, `"`, `'`, etc.)
4. **Keyword Detection**: Binary flags for SQL/HTML presence

#### 4. **Hybrid Risk Scoring**

The system combines both approaches:

```typescript
// Static Analysis Score (max 80)
baseScore = sum(issue.severity * weight)

// ML Impact (max 20)
mlImpact = mlScore * 20

// Final Score (0-100)
riskScore = min(100, baseScore + mlImpact)
```

**Why Hybrid?**
- **Static Analysis**: Catches known patterns (fast, deterministic)
- **ML Model**: Detects novel/obfuscated threats (adaptive, learns patterns)
- **Combined**: Best of both worlds - accuracy + coverage

---

## 🔄 Request Flow Example

### Example: Scanning SQL Injection Code

**1. User Input:**
```javascript
const user = req.query.id;
db.query("SELECT * FROM users WHERE id=" + user);
```

**2. Static Analysis Detects:**
```json
{
  "type": "SQLi",
  "severity": "High",
  "description": "Potential SQL Injection: Concatenated query detected."
}
```

**3. ML Service Predicts:**
```json
{
  "probability_vulnerable": 0.95
}
```

**4. Risk Score Calculation:**
- Static: High issue = +25 points
- ML: 0.95 × 20 = +19 points
- **Final Score: 44** (but if multiple issues, can reach 100)

**5. Result Returned:**
```json
{
  "_id": "...",
  "target": "Snippet",
  "riskScore": 95,
  "mlScore": 0.95,
  "issues": [
    {
      "type": "SQLi",
      "severity": "High",
      "description": "...",
      "recommendation": "Use parameterized queries"
    }
  ]
}
```

---

## 🛠️ Setup Process

### Prerequisites
- Node.js (v18+)
- Python (v3.8+)
- MongoDB (local or Atlas)

### Installation Steps

1. **Frontend Setup**
   ```bash
   npm install
   ```

2. **Backend Setup**
   ```bash
   cd server
   npm install
   ```

3. **ML Service Setup**
   ```bash
   cd ml-service
   pip install -r requirements.txt
   python train.py  # Train model
   ```

4. **Environment Variables**
   - `MONGO_URI`: MongoDB connection string
   - `JWT_SECRET`: Secret for token signing
   - `ML_SERVICE_URL`: http://localhost:5001

### Running the Application

**Terminal 1 - ML Service:**
```bash
cd ml-service
python app.py  # Port 5001
```

**Terminal 2 - Backend:**
```bash
cd server
npm run dev  # Port 5000
```

**Terminal 3 - Frontend:**
```bash
npm run dev  # Port 3000
```

---

## 📊 Key Metrics & Statistics

### Model Performance
- **Algorithm**: Random Forest Classifier
- **Training Samples**: 124 (balanced)
- **Features**: 5 per sample
- **Accuracy**: not meaningfully measurable. The 124 samples are generated from
  ~24 hand-written strings plus 100 near-duplicates, so a random split puts
  near-copies of every training row in the test set. The reported 100% is data
  leakage, not performance. See `server/src/benchmark/` for how the static
  analyzer is evaluated properly, with a held-out set.
- **Inference Time**: <50ms per prediction

### Detection Capabilities

37 rules, each carrying a CWE and OWASP Top 10 reference:

- SQL injection — concatenation, template literals, f-strings, %-formatting, .format()
- NoSQL injection, command injection, unsafe deserialisation
- Path traversal, SSRF, open redirect
- XSS — innerHTML, insertAdjacentHTML, document.write, jQuery .html(),
  dangerouslySetInnerHTML, v-html, reflected response writes
- Hardcoded secrets — entropy-checked, plus AWS/GitHub/Slack/Google/GitLab formats
- Weak crypto, JWT alg:none, disabled TLS verification, debug mode, open CORS
- ML-flagged suspicious patterns (when the model fires and no rule matches)

Measured on a held-out set of 50 cases written after the rules: **100% recall,
100% precision**. Run `npm run bench` in `server/` to reproduce.

### Risk Score Range
- **0-30**: Low Risk
- **31-60**: Medium Risk
- **61-80**: High Risk
- **81-100**: Critical Risk

---

## 🎤 Presentation Talking Points

### 1. **Problem Statement**
- Web applications face constant security threats
- Traditional static analysis misses novel attack patterns
- Need for intelligent, adaptive security scanning

### 2. **Solution Approach**
- **Hybrid Detection**: Combines rule-based + ML-based analysis
- **Real-time Scanning**: Instant vulnerability detection
- **Comprehensive Reports**: Detailed findings with recommendations

### 3. **ML Integration Highlights**
- **Feature Engineering**: Extracts meaningful patterns from code
- **Model Training**: Trained on diverse vulnerability samples
- **Real-time Inference**: Fast predictions (<50ms)
- **Fallback Mechanism**: Rule-based backup if ML unavailable

### 4. **Technical Innovation**
- **Microservices Architecture**: Scalable, maintainable
- **Hybrid Scoring**: Combines deterministic + probabilistic approaches
- **Smart Flagging**: ML can flag issues missed by static rules

### 5. **Future Enhancements**
- Expand training dataset with real-world vulnerabilities
- Add more vulnerability types (CSRF, SSRF, etc.)
- Implement model retraining pipeline
- Add code fix suggestions using LLMs

---

## 🔍 Demo Flow

1. **Login** → Use demo credentials
2. **Dashboard** → View existing scans and statistics
3. **New Scan** → Choose URL or Code mode
4. **Submit** → Watch terminal animation
5. **Results** → View risk score, ML probability, and issues
6. **Report** → Download PDF report

---

## 💡 Key Takeaways

1. **ML enhances security**: Catches patterns static analysis misses
2. **Hybrid approach**: Best of both worlds (speed + intelligence)
3. **Defensive engineering**: ownership checks on every route, SSRF guards,
   output escaping, size limits, and a benchmark that gates changes to the
   rule engine
4. **Scalable architecture**: Microservices can scale independently
5. **User-friendly**: Modern UI with real-time feedback

---

## 📝 Code References

### ML Integration Points

**Backend → ML Service:**
```12:14:server/src/services/mlClient.ts
export const getVulnerabilityProbability = async (code: string): Promise<number> => {
  try {
    const response = await axios.post(`${ML_SERVICE_URL}/predict`, { code });
```

**Scan Processing:**
```29:36:server/src/routes/scan.ts
    // 1. Static Analysis
    const issues = analyze(contentToScan);

    // 2. ML Prediction
    const mlScore = await getVulnerabilityProbability(contentToScan);

    // 3. Compute Score
    const riskScore = computeRiskScore(issues, mlScore);
```

**Risk Score Calculation:**
```3:21:server/src/services/riskScoring.ts
export const computeRiskScore = (issues: IIssue[], mlScore: number): number => {
  let baseScore = 0;

  issues.forEach(issue => {
    switch (issue.severity) {
      case 'High': baseScore += 25; break;
      case 'Medium': baseScore += 15; break;
      case 'Low': baseScore += 5; break;
    }
  });

  // Cap heuristic score at 80 so ML can push it to 100
  baseScore = Math.min(80, baseScore);

  // Combine with ML Score (0-1). If ML says high prob, boost score significantly
  const mlImpact = mlScore * 20; 

  // Final sum
  return Math.min(100, Math.round(baseScore + mlImpact));
};
```

---

## 🎭 Deepfake detection — talking points

**The pipeline.** Sniff the media type from magic bytes (never the filename) →
sample 32 frames uniformly for video → take the model region (YuNet face crop,
whole frame if no face) → score with the CNN → run six forensic signals as
evidence → Grad-CAM overlay.

**The finding worth leading with.** The classical forensic signals score
**AUC 0.52 on the held-out set — essentially chance.** Both classes were resized
to 256×256 and re-saved with the *identical* JPEG quantisation table, and neither
carries EXIF, so the metadata signal scores exactly 0.500: no information at all.
Uniform re-encoding erases compression history, sensor noise and the JPEG grid —
which is exactly what every platform does to every upload. That is a result, not
a bug.

**And we acted on it.** The design originally blended 0.75 model / 0.25
forensics, on the assumption that combining two views helps. We measured the
weight on the validation split instead of assuming it, and the assumption was
wrong — AUC falls monotonically as the forensic weight rises:

| forensic weight | 0.00 | 0.10 | 0.25 | 0.50 |
|---|---|---|---|---|
| fused AUC | **0.9876** | 0.9851 | 0.9830 | 0.9779 |

So forensics now contribute nothing to the *score*, while remaining visible as
evidence a human can check — and a *decisive* signal (metadata naming a
generation tool) can still override the model outright. A signal that is
uninformative on average can still be conclusive when it fires.

**The bug worth talking about.** At one point the system benchmarked at 0.976
AUC while calling real photographs manipulated with 0.997 confidence. Training
fed the model whole images; the service fed it a face crop. Same weights,
different input distribution — and no metric could catch it, because the
benchmark shared the training pipeline's preprocessing rather than the
service's. One shared function (`detector/preprocess.py`) now governs training,
benchmark and serving. **A benchmark that does not mirror production can certify
a broken product.**

**Evaluation discipline.** Train, validation and test are three physically
separate files. The test shard is read once, at the end, with the threshold
already fixed on validation. Split frames randomly instead and frames of the same
face land on both sides — the same leakage that made the original code model
report 100% accuracy.

**What the numbers do not show.** This dataset is fully synthesised faces, not
face swaps. A high score says the model separates StyleGAN output from
photographs; it says nothing about face-swap deepfakes, wild video compression,
or generators newer than the training data. The honest next step is
cross-dataset evaluation on Celeb-DF or FaceForensics++, where published
detectors routinely fall from ~95% to 65–75% AUC.

**Ethics.** Uploads are held in memory and never written to disk. Every verdict
is hedged and every report says a detector output is an indicator for human
review, never proof. A false accusation is far more damaging than a missed fake,
and the thresholds lean toward "inconclusive" accordingly.

## 🎯 Conclusion

SecurAI Analyzer demonstrates how **Machine Learning can enhance traditional security tools** by:
- Detecting novel attack patterns
- Providing probabilistic risk assessment
- Complementing rule-based detection
- Enabling adaptive security analysis

The hybrid approach ensures both **accuracy** (static rules) and **coverage** (ML predictions), making it a robust solution for modern web security challenges.


