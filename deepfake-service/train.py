"""
Train the deepfake detector.

    .venv/bin/python train.py --train-samples 20000 --epochs 6

Splitting discipline
--------------------
Train, validation and test come from three physically separate files - the
dataset's own splits. Nothing is divided randomly across them, so no image can
appear on two sides of the evaluation.

This matters more than it sounds. The project's original code model reported
100% accuracy because its test set contained near-duplicates of its training
rows, and the identical mistake is the default outcome in deepfake work: split
video frames randomly and frames of the *same face* land in train and test,
producing an AUC that collapses on anything new.

Validation is used for early stopping and for choosing the operating threshold.
The test shard is read exactly once, at the end, with that threshold already
fixed - never tuned to flatter the result.
"""
from __future__ import annotations

import argparse
import gc
import io
import os
import sys
import time

from concurrent.futures import ProcessPoolExecutor

import numpy as np
import torch
import torch.nn as nn
from PIL import Image
from torch.utils.data import Dataset, DataLoader

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from benchmark.dataset import (load, load_many, SampleStore,  # noqa: E402
                               TRAIN_PARQUETS, VAL_PARQUET, TEST_PARQUET)
from benchmark.metrics import summarise, render  # noqa: E402
from detector.model import DeepfakeNet, INPUT_SIZE, MEAN, STD, MODEL_PATH  # noqa: E402
from detector.preprocess import crop_to_jpeg  # noqa: E402

import cv2  # noqa: E402

# OpenCV keeps an internal thread pool. Forking a process that has those threads
# live deadlocks the child, and a DataLoader worker is exactly that fork: an
# earlier run sat for 2.5 hours with the parent spinning at 18% CPU and every
# worker asleep, waiting on batches that would never arrive. One thread per
# worker is also simply correct here - the parallelism is the workers, not the
# threads inside them.
cv2.setNumThreads(0)


def _init_worker(_worker_id: int) -> None:
    cv2.setNumThreads(0)
    torch.set_num_threads(1)


class FaceDataset(Dataset):
    """Reads from a SampleStore so forked workers share memory rather than copy it."""

    def __init__(self, store: SampleStore, train: bool):
        self.store = store
        self.train = train

    def __len__(self) -> int:
        return len(self.store)

    def __getitem__(self, i):
        img = np.array(Image.open(io.BytesIO(self.store.raw(i))).convert("RGB"))

        if self.train:
            # Augmentations chosen to match what real uploads suffer: platforms
            # re-encode, rescale and mirror. A detector that only works on
            # pristine files is not a detector.
            if np.random.rand() < 0.5:
                img = img[:, ::-1]
            if np.random.rand() < 0.4:
                q = int(np.random.randint(45, 96))
                ok, enc = cv2.imencode(".jpg", cv2.cvtColor(img, cv2.COLOR_RGB2BGR),
                                       [int(cv2.IMWRITE_JPEG_QUALITY), q])
                if ok:
                    img = cv2.cvtColor(cv2.imdecode(enc, cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)
            if np.random.rand() < 0.3:
                f = float(np.random.uniform(0.6, 1.0))
                h, w = img.shape[:2]
                small = cv2.resize(img, (max(32, int(w * f)), max(32, int(h * f))), interpolation=cv2.INTER_AREA)
                img = cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)
            if np.random.rand() < 0.3:
                img = np.clip(img.astype(np.float32) * np.random.uniform(0.85, 1.15), 0, 255).astype(np.uint8)

        img = cv2.resize(np.ascontiguousarray(img), (INPUT_SIZE, INPUT_SIZE), interpolation=cv2.INTER_AREA)
        arr = (img.astype(np.float32) / 255.0 - MEAN) / STD
        return torch.from_numpy(arr.transpose(2, 0, 1)), torch.tensor(float(self.store.label(i)))


@torch.no_grad()
def evaluate(net, loader, device) -> tuple[np.ndarray, np.ndarray]:
    net.eval()
    ys, ps = [], []
    for x, y in loader:
        x = x.to(device, non_blocking=True)
        ps.append(torch.sigmoid(net(x)).float().cpu().numpy())
        ys.append(y.numpy())
    return np.concatenate(ys), np.concatenate(ps)


def crop_all(samples, workers: int):
    """
    Replace each sample's bytes with its model region.

    Training on the same crop the service will send is the whole point; the
    mismatch between the two is what produced confidently wrong verdicts on real
    photographs despite a 0.976 AUC benchmark.
    """
    if not samples:
        return samples
    t0 = time.time()
    with ProcessPoolExecutor(max_workers=workers) as ex:
        cropped = list(ex.map(crop_to_jpeg, [s.raw for s in samples], chunksize=64))
    for s, raw in zip(samples, cropped):
        s.raw = raw
    print(f"  face-cropped {len(samples)} images in {time.time() - t0:.0f}s", flush=True)
    return samples


def save_checkpoint(state: dict, meta: dict) -> None:
    """Write atomically so a crash mid-write cannot leave a corrupt file."""
    tmp = MODEL_PATH + ".tmp"
    torch.save({"state_dict": state, "meta": meta}, tmp)
    os.replace(tmp, MODEL_PATH)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--train-samples", type=int, default=20000)
    ap.add_argument("--val-samples", type=int, default=2000)
    ap.add_argument("--test-samples", type=int, default=4000)
    ap.add_argument("--epochs", type=int, default=6)
    ap.add_argument("--batch-size", type=int, default=64)
    ap.add_argument("--lr", type=float, default=3e-4)
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--device", default="auto", choices=["auto", "cuda", "cpu"])
    ap.add_argument("--crop-workers", type=int, default=8)
    ap.add_argument("--resume", action="store_true",
                    help="continue from the last per-epoch checkpoint if one exists")
    args = ap.parse_args()

    torch.manual_seed(0)
    np.random.seed(0)

    if args.device == "auto":
        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    else:
        device = torch.device(args.device)
    if device.type == "cuda":
        name = torch.cuda.get_device_name(0)
        vram = torch.cuda.get_device_properties(0).total_memory / 1e9
        print(f"device: {device} - {name}, {vram:.1f} GB")
        torch.backends.cudnn.benchmark = True
    else:
        print(f"device: {device} ({torch.get_num_threads()} threads)")

    # Three physically separate files: the dataset's own train / validation /
    # test splits. Nothing is randomly divided across them, so no image can
    # appear on two sides of the evaluation.
    print("loading train shards ...")
    train_samples = load_many(TRAIN_PARQUETS, limit=args.train_samples, seed=1)
    print("loading validation shard ...")
    val_samples = load(VAL_PARQUET, limit=args.val_samples, seed=2)
    print(f"  train {len(train_samples)} ({sum(s.label for s in train_samples)} manipulated)"
          f"   val {len(val_samples)} ({sum(s.label for s in val_samples)} manipulated)")
    if len(set(s.label for s in train_samples)) < 2:
        raise SystemExit("Training set is single-class - check that both train shards are present.")

    # Apply the *serving* preprocessing to the training data, once, in parallel.
    # Running it here rather than in __getitem__ keeps it off the per-epoch path.
    train_samples = crop_all(train_samples, args.crop_workers)
    val_samples = crop_all(val_samples, args.crop_workers)

    train_store = SampleStore.from_samples(train_samples)
    val_store = SampleStore.from_samples(val_samples)
    n_train = len(train_store)
    del train_samples, val_samples
    gc.collect()
    print(f"  packed into {(train_store.nbytes + val_store.nbytes) / 1e6:.0f} MB of shared buffers")

    pin = device.type == "cuda"
    loader_kw = dict(num_workers=args.workers, pin_memory=pin)
    if args.workers > 0:
        loader_kw.update(worker_init_fn=_init_worker, persistent_workers=True,
                         prefetch_factor=2, timeout=180)

    train_loader = DataLoader(FaceDataset(train_store, True), batch_size=args.batch_size,
                              shuffle=True, drop_last=True, **loader_kw)
    val_loader = DataLoader(FaceDataset(val_store, False), batch_size=args.batch_size,
                            shuffle=False, **loader_kw)

    net = DeepfakeNet().to(device)
    n_params = sum(p.numel() for p in net.parameters() if p.requires_grad)
    print(f"  model parameters: {n_params:,}")

    opt = torch.optim.AdamW([p for p in net.parameters() if p.requires_grad],
                            lr=args.lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(
        opt, max_lr=args.lr * 4, epochs=args.epochs, steps_per_epoch=len(train_loader))
    loss_fn = nn.BCEWithLogitsLoss()

    best_auc, best_state, best_threshold = -1.0, None, 0.5
    for epoch in range(1, args.epochs + 1):
        net.train()
        t0, running, seen = time.time(), 0.0, 0
        for step, (x, y) in enumerate(train_loader, 1):
            x = x.to(device, non_blocking=True)
            y = y.to(device, non_blocking=True)
            opt.zero_grad(set_to_none=True)
            loss = loss_fn(net(x), y)
            loss.backward()
            opt.step()
            sched.step()
            running += loss.item() * len(y)
            seen += len(y)
            if step % 50 == 0:
                print(f"    epoch {epoch} step {step}/{len(train_loader)}  loss {running / seen:.4f}",
                      flush=True)

        y_val, p_val = evaluate(net, val_loader, device)
        m = summarise(y_val, p_val)
        print(f"  epoch {epoch}  train_loss {running / seen:.4f}  "
              f"val_auc {m['auc_roc']:.4f}  val_acc {m['accuracy'] * 100:.2f}%  "
              f"({time.time() - t0:.0f}s)", flush=True)

        if m["auc_roc"] > best_auc:
            best_auc = m["auc_roc"]
            best_threshold = m["threshold"]
            best_state = {k: v.detach().cpu().clone() for k, v in net.state_dict().items()}

            # Write the checkpoint as soon as it improves, not at the very end.
            # An earlier run was killed by a reboot at epoch 5 of 8 and lost
            # everything, because the only save happened after the final epoch.
            save_checkpoint(best_state, {
                "val_auc": round(best_auc, 4),
                "threshold": round(best_threshold, 4),
                "epoch": epoch,
                "epochs_planned": args.epochs,
                "complete": False,
                "input_size": INPUT_SIZE,
                "train_samples": n_train,
                "parameters": n_params,
                "device": device.type,
                "dataset": "JamieWithofs/Deepfake-and-real-images (140k Real and Fake Faces)",
                "architecture": "DeepfakeNet - residual CNN with fixed high-pass stem",
                "preprocessing": "detector.preprocess.model_region (YuNet face crop, whole frame if none)",
            })
            print(f"    checkpoint saved (val_auc {best_auc:.4f}, epoch {epoch})", flush=True)

    assert best_state is not None
    net.load_state_dict(best_state)

    # The test shard is read exactly once, here, with the threshold already
    # fixed from validation.
    print("\nloading held-out test shard ...")
    test_samples = load(TEST_PARQUET, limit=args.test_samples, seed=7)
    test_loader = DataLoader(
        FaceDataset(SampleStore.from_samples(crop_all(test_samples, args.crop_workers)), False),
        batch_size=args.batch_size, shuffle=False, **loader_kw)
    y_test, p_test = evaluate(net, test_loader, device)
    test_metrics = summarise(y_test, p_test, threshold=best_threshold)
    print()
    print(render("HELD-OUT TEST SPLIT", test_metrics,
                 "separate shard; threshold fixed on validation, not fitted here"))

    save_checkpoint({k: v.detach().cpu() for k, v in net.state_dict().items()}, {
            "val_auc": round(best_auc, 4),
            "threshold": round(best_threshold, 4),
            "test_auc": round(test_metrics["auc_roc"], 4),
            "test_accuracy": round(test_metrics["accuracy"], 4),
            "input_size": INPUT_SIZE,
            "train_samples": n_train,
            "parameters": n_params,
            "dataset": "JamieWithofs/Deepfake-and-real-images (140k Real and Fake Faces)",
            "architecture": "DeepfakeNet - residual CNN with fixed high-pass stem",
            "preprocessing": "detector.preprocess.model_region (YuNet face crop, whole frame if none)",
            "complete": True,
            "device": device.type,
    })
    print(f"\nsaved {MODEL_PATH}")


if __name__ == "__main__":
    main()
