"""
Fetch the evaluation dataset.

    .venv/bin/python download_data.py

Source: JamieWithofs/Deepfake-and-real-images on Hugging Face - open, ungated, a
repackaging of the 140k Real and Fake Faces set (StyleGAN-generated faces versus
Flickr photographs), as 256x256 JPEG crops.

Note the train split is sharded *by class*: shard 0 is entirely Fake and shard 2
entirely Real, so a balanced training set needs more than one shard. Shard 1 is
mixed. About 1.5 GB in total.
"""
from __future__ import annotations

import os
import sys
import urllib.request

BASE = "https://huggingface.co/datasets/JamieWithofs/Deepfake-and-real-images/resolve/main/data"
ROOT = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(ROOT, "data")
MODEL_DIR = os.path.join(ROOT, "models")

# YuNet face detector, ~230 KB. OpenCV 5 removed the Haar cascade API and no
# longer ships the XML files, so this is fetched rather than bundled. Without it
# the service still runs, scoring whole frames instead of face crops.
FACE_MODEL = (
    "face_detection_yunet_2023mar.onnx",
    "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/"
    "face_detection_yunet_2023mar.onnx",
)

FILES = {
    "test.parquet": "test-00000-of-00001.parquet",
    "validation.parquet": "validation-00000-of-00001.parquet",
    "train.parquet": "train-00000-of-00003.parquet",     # Fake
    "train_b.parquet": "train-00002-of-00003.parquet",   # Real
    "train_c.parquet": "train-00001-of-00003.parquet",   # mixed
}


def fetch(local: str, remote: str, directory: str = DATA_DIR, min_bytes: int = 1_000_000) -> None:
    dest = os.path.join(directory, local)
    if os.path.exists(dest) and os.path.getsize(dest) > min_bytes:
        print(f"  {local}: already present ({os.path.getsize(dest) / 1e6:.0f} MB)")
        return
    url = remote if remote.startswith("http") else f"{BASE}/{remote}"
    print(f"  {local}: downloading ...", flush=True)
    tmp = dest + ".part"
    urllib.request.urlretrieve(url, tmp)
    os.replace(tmp, dest)   # never leave a half-written file that looks complete
    print(f"  {local}: done ({os.path.getsize(dest) / 1e6:.0f} MB)")


if __name__ == "__main__":
    os.makedirs(DATA_DIR, exist_ok=True)
    os.makedirs(MODEL_DIR, exist_ok=True)

    print("face detector:")
    fetch(FACE_MODEL[0], FACE_MODEL[1], directory=MODEL_DIR, min_bytes=100_000)

    print("dataset:")
    only = sys.argv[1:] or list(FILES)
    for local in only:
        if local not in FILES:
            print(f"unknown file {local}; choose from {list(FILES)}")
            raise SystemExit(2)
        fetch(local, FILES[local])
    print("\nready. train with:  .venv/bin/python train.py")
