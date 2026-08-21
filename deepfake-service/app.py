"""
Deepfake detection service.

Runs on :5002, separate from the code-analysis ML service on :5001. The split is
deliberate: torch plus OpenCV is a couple of gigabytes of dependencies and a
video takes seconds to minutes, while the text service answers in under 50 ms.
Sharing a process would mean one video upload blocking every code scan.

Endpoints
    GET  /health          liveness plus what the model knows about itself
    POST /analyze         multipart file upload, or JSON {"data": "<base64>"}
    GET  /signals         documentation of every forensic signal
"""
from __future__ import annotations

import base64
import binascii
import os
import traceback

from dotenv import load_dotenv
load_dotenv()

from flask import Flask, jsonify, request
from flask_cors import CORS

from detector.model import model_info
from detector.pipeline import analyse_image, analyse_video
from detector import forensics

MAX_UPLOAD_BYTES = int(os.environ.get("MAX_UPLOAD_BYTES", 64 * 1024 * 1024))

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_BYTES
# Only the API server calls this; it is not a public endpoint.
CORS(app, origins=os.environ.get("CORS_ORIGINS", "http://localhost:5000").split(","))

IMAGE_MAGIC = {
    b"\xff\xd8\xff": ("image", ".jpg"),
    b"\x89PNG\r\n\x1a\n": ("image", ".png"),
    b"BM": ("image", ".bmp"),
    b"GIF87a": ("image", ".gif"),
    b"GIF89a": ("image", ".gif"),
}


def sniff(raw: bytes) -> tuple[str, str]:
    """
    Determine the media type from content, never from the filename.

    A caller-supplied extension is attacker-controlled; the magic bytes are not.
    """
    for magic, kind in IMAGE_MAGIC.items():
        if raw.startswith(magic):
            return kind
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "image", ".webp"
    if raw[4:8] == b"ftyp":
        brand = raw[8:12]
        return "video", ".mov" if brand in (b"qt  ",) else ".mp4"
    if raw[:4] == b"\x1a\x45\xdf\xa3":
        return "video", ".webm"
    if raw[:4] == b"RIFF" and raw[8:12] == b"AVI ":
        return "video", ".avi"
    raise ValueError(
        "Unsupported file type. Send a JPEG, PNG, WebP, BMP or GIF image, "
        "or an MP4, MOV, WebM or AVI video."
    )


def read_payload() -> bytes:
    if request.files:
        f = next(iter(request.files.values()))
        return f.read()
    body = request.get_json(silent=True) or {}
    data = body.get("data")
    if not data:
        raise ValueError("Send a file as multipart form-data, or JSON with a base64 'data' field.")
    try:
        return base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError(f"The base64 payload could not be decoded: {exc}") from exc


@app.route("/health", methods=["GET"])
def health():
    info = model_info()
    return jsonify({
        "status": "ok",
        "service": "deepfake-detection",
        "model": info,
        "forensicSignals": 6,
        "maxUploadBytes": MAX_UPLOAD_BYTES,
    })


@app.route("/signals", methods=["GET"])
def signals():
    """What each forensic signal measures - used by the UI to explain a report."""
    return jsonify({
        "signals": [
            {"key": "ela", "title": "Error level analysis",
             "measures": "Whether every region shares one compression history."},
            {"key": "spectral", "title": "Spectral upsampling artifacts",
             "measures": "Periodic peaks left in the frequency spectrum by transposed-convolution upsampling."},
            {"key": "noise", "title": "Sensor noise consistency",
             "measures": "Whether the camera noise floor is uniform across the frame."},
            {"key": "blending", "title": "Blend boundary",
             "measures": "Closed contrast seams left when a face is composited over another."},
            {"key": "jpeg_grid", "title": "JPEG grid consistency",
             "measures": "Alignment of the 8x8 quantisation grid, which resampling disturbs."},
            {"key": "metadata", "title": "Container and EXIF metadata",
             "measures": "Missing camera EXIF, or tool names left behind by generators."},
        ],
        "limitation": (
            "These signals are erased by uniform re-encoding. Any file that has passed "
            "through a platform that resizes and recompresses will show little forensic "
            "signal regardless of authenticity, which is why the learned model carries "
            "most of the weight."
        ),
    })


@app.route("/analyze", methods=["POST"])
def analyze():
    try:
        raw = read_payload()
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if not raw:
        return jsonify({"error": "The uploaded file was empty."}), 400
    if len(raw) > MAX_UPLOAD_BYTES:
        return jsonify({"error": f"File exceeds the {MAX_UPLOAD_BYTES // (1024 * 1024)} MB limit."}), 413

    try:
        kind, suffix = sniff(raw)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 415

    try:
        analysis = analyse_video(raw, suffix) if kind == "video" else analyse_image(raw)
        return jsonify(analysis.as_dict())
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 422
    except Exception as exc:  # noqa: BLE001
        traceback.print_exc()
        return jsonify({"error": f"Analysis failed: {exc}"}), 500


@app.errorhandler(413)
def too_large(_e):
    return jsonify({"error": f"File exceeds the {MAX_UPLOAD_BYTES // (1024 * 1024)} MB limit."}), 413


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5002))
    host = os.environ.get("HOST", "127.0.0.1")
    debug = os.environ.get("FLASK_DEBUG", "").lower() in ("1", "true", "yes")
    if debug:
        print("WARNING: debug mode is on. Never do this on a reachable interface.")
    print(f"[deepfake] model: {model_info()}")
    app.run(host=host, port=port, debug=debug, threaded=True)
