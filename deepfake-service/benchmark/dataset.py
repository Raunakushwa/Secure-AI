"""
Access to the evaluation dataset.

Source: JamieWithofs/Deepfake-and-real-images on Hugging Face (open, ungated),
which is a repackaging of the 140k Real and Fake Faces set. 256x256 JPEG face
crops, labelled Fake=0 / Real=1.

Note on labels: this module flips them so that 1 means "manipulated", which is
the convention the detector scores on - higher is more suspicious.
"""
from __future__ import annotations

import io
import os
from dataclasses import dataclass

import numpy as np
import pyarrow.parquet as pq
from PIL import Image

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
TEST_PARQUET = os.path.join(DATA_DIR, "test.parquet")
VAL_PARQUET = os.path.join(DATA_DIR, "validation.parquet")
# The train split is sharded *by class* - shard 0 is entirely Fake and shard 2
# entirely Real - so a balanced training set has to read more than one file.
# Loading only shard 0 yields a single-class dataset and a meaningless model.
TRAIN_PARQUETS = [
    os.path.join(DATA_DIR, "train.parquet"),
    os.path.join(DATA_DIR, "train_b.parquet"),
    os.path.join(DATA_DIR, "train_c.parquet"),
]
TRAIN_PARQUET = TRAIN_PARQUETS[0]


class SampleStore:
    """
    Copy-on-write-safe container for a loaded dataset.

    Holding samples as a Python list of objects looks harmless but is fatal
    here: when a DataLoader forks its workers, CPython touches the refcount
    header of every object the worker walks, which dirties the page and forces
    the kernel to copy it. A 490 MB list becomes several GB across six workers
    and the OOM killer takes the run - which is exactly what happened at epoch 4
    on a 7.5 GB machine.

    Storing the JPEG bytes in one contiguous buffer with numpy offset and label
    arrays reduces the whole dataset to a handful of Python objects, so forked
    workers genuinely share the pages instead of copying them.
    """

    __slots__ = ("blob", "offsets", "labels")

    def __init__(self, blob: bytes, offsets: np.ndarray, labels: np.ndarray):
        self.blob = blob
        self.offsets = offsets
        self.labels = labels

    @classmethod
    def from_samples(cls, samples: list["Sample"]) -> "SampleStore":
        offsets = np.zeros(len(samples) + 1, dtype=np.int64)
        for i, s in enumerate(samples):
            offsets[i + 1] = offsets[i] + len(s.raw)
        blob = b"".join(s.raw for s in samples)
        labels = np.fromiter((s.label for s in samples), dtype=np.int8, count=len(samples))
        return cls(blob, offsets, labels)

    def __len__(self) -> int:
        return len(self.labels)

    def raw(self, i: int) -> bytes:
        return self.blob[self.offsets[i]:self.offsets[i + 1]]

    def label(self, i: int) -> int:
        return int(self.labels[i])

    @property
    def nbytes(self) -> int:
        return len(self.blob) + self.offsets.nbytes + self.labels.nbytes


@dataclass
class Sample:
    raw: bytes          # original file bytes, so metadata signals can run
    label: int          # 1 = manipulated, 0 = authentic
    path: str

    def image_rgb(self) -> np.ndarray:
        return np.array(Image.open(io.BytesIO(self.raw)).convert("RGB"))


def shard_classes(path: str) -> set[int]:
    """Which detector-convention labels a shard contains, read from labels only."""
    f = pq.ParquetFile(path)
    labels = np.concatenate([
        np.asarray(b.column("label").to_pylist())
        for b in f.iter_batches(batch_size=8192, columns=["label"])
    ])
    return set((labels == 0).astype(int).tolist())


def load_many(paths: list[str], limit: int | None = None, seed: int = 0) -> list[Sample]:
    """
    Draw a balanced set across several shards.

    The train split is sharded *by class* - shard 0 is entirely Fake, shard 2
    entirely Real - so this reads each shard's labels first (cheap, no image
    bytes) and then pulls only the number of rows it actually needs from the
    shards holding each class. Loading the full limit from every shard and
    trimming afterwards would work too, but at this dataset's size it would hold
    several hundred megabytes of JPEG bytes in memory for no reason.
    """
    available = []
    for p in paths:
        if not os.path.exists(p):
            continue
        try:
            pq.ParquetFile(p)
            available.append(p)
        except Exception as exc:  # noqa: BLE001
            print(f"  [dataset] skipping {os.path.basename(p)}: {exc}")
    if not available:
        raise FileNotFoundError(
            f"No readable parquet shard among: {paths}. Run download_data.py to fetch them."
        )

    by_class: dict[int, list[str]] = {0: [], 1: []}
    for p in available:
        for cls in shard_classes(p):
            by_class[cls].append(p)

    if not by_class[0] or not by_class[1]:
        raise ValueError(
            "The available shards contain only one class. "
            f"manipulated shards={len(by_class[1])} authentic shards={len(by_class[0])}"
        )

    rng = np.random.default_rng(seed)
    out: list[Sample] = []
    for cls, shards in by_class.items():
        need = None if limit is None else max(1, limit // 2)
        per_shard = None if need is None else -(-need // len(shards))
        pool: list[Sample] = []
        for i, p in enumerate(shards):
            pool.extend(load(p, limit=per_shard, seed=seed + i, only_label=cls))
        rng.shuffle(pool)
        out.extend(pool if need is None else pool[:need])

    rng.shuffle(out)
    return out


def load(parquet_path: str, limit: int | None = None, seed: int = 0,
         balanced: bool = True, only_label: int | None = None) -> list[Sample]:
    """
    Read samples from a parquet shard.

    Reads every row group's labels first so the subset can be drawn uniformly
    across the file rather than taking the first N rows, which would be ordered
    by class and give a degenerate sample.
    """
    f = pq.ParquetFile(parquet_path)
    total = f.metadata.num_rows

    labels = np.concatenate([
        np.asarray(b.column("label").to_pylist())
        for b in f.iter_batches(batch_size=8192, columns=["label"])
    ])
    # HF label 0=Fake, 1=Real -> detector convention 1=manipulated
    manipulated = (labels == 0).astype(int)

    rng = np.random.default_rng(seed)
    if only_label is not None:
        # Draw only rows of one class. Needed because the train split is sharded
        # by class and the middle shard is mixed - sampling uniformly and then
        # filtering would silently return fewer rows than asked for.
        candidates = np.flatnonzero(manipulated == only_label)
        if limit is None or limit >= len(candidates):
            wanted = candidates
        else:
            wanted = np.sort(rng.permutation(candidates)[:limit])
    elif limit is None or limit >= total:
        wanted = np.arange(total)
    elif balanced and manipulated.min() != manipulated.max():
        per_class = limit // 2
        pos = rng.permutation(np.flatnonzero(manipulated == 1))[:per_class]
        neg = rng.permutation(np.flatnonzero(manipulated == 0))[:per_class]
        wanted = np.sort(np.concatenate([pos, neg]))
    else:
        wanted = np.sort(rng.permutation(total)[:limit])

    wanted_set = set(wanted.tolist())
    out: list[Sample] = []
    offset = 0
    for batch in f.iter_batches(batch_size=512):
        n = batch.num_rows
        idx = [i for i in range(n) if (offset + i) in wanted_set]
        if idx:
            images = batch.column("image").to_pylist()
            labs = batch.column("label").to_pylist()
            for i in idx:
                out.append(Sample(
                    raw=images[i]["bytes"],
                    label=1 if labs[i] == 0 else 0,
                    path=images[i].get("path", f"row{offset + i}"),
                ))
        offset += n
        if len(out) >= len(wanted):
            break
    return out
