import React, { useRef, useState } from 'react';
import { UploadCloud, FileVideo, FileImage, X, AlertCircle, Loader2, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { createMediaScan, ApiError } from '../services/api';

const ACCEPT =
  'image/jpeg,image/png,image/webp,image/bmp,image/gif,video/mp4,video/quicktime,video/webm,video/x-msvideo';
const MAX_MB = 64;

const humanSize = (b: number) =>
  b > 1024 * 1024 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`;

const MediaScanForm: React.FC<{ onScanComplete: () => void }> = ({ onScanComplete }) => {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState('');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const choose = (f: File | null) => {
    setError('');
    if (!f) return;
    if (f.size > MAX_MB * 1024 * 1024) {
      setError(`That file is ${humanSize(f.size)}. The limit is ${MAX_MB} MB.`);
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const clear = () => {
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview(null);
    setProgress(0);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError('');
    setPhase('Uploading');
    try {
      const scan = await createMediaScan(file, (p) => {
        setProgress(p);
        if (p >= 100) setPhase(isVideo ? 'Sampling frames and scoring' : 'Detecting faces and scoring');
      });
      onScanComplete();
      navigate(`/scans/${scan._id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The file could not be analysed.');
      setBusy(false);
      setPhase('');
    }
  };

  const isVideo = file?.type.startsWith('video');

  if (busy) {
    return (
      <div className="p-5">
        <div className="rounded-md border border-line bg-inset p-5" aria-live="polite" aria-busy="true">
          <div className="flex items-center gap-2.5 mb-4">
            <Loader2 className="w-4 h-4 animate-spin text-ink-2" strokeWidth={2} />
            <p className="text-sm text-ink">{phase}…</p>
            {progress < 100 && <span className="num text-2xs text-ink-3 ml-auto">{progress}%</span>}
          </div>

          {progress < 100 ? (
            <div className="h-1 rounded-full bg-line overflow-hidden">
              <div
                className="h-full bg-ink-2 rounded-full transition-[width] duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          ) : (
            <div className="h-1 sweep-track rounded-full" />
          )}

          <p className="mt-4 text-2xs text-ink-3 leading-relaxed">
            {isVideo
              ? 'Sampling up to 32 frames, detecting a face in each and scoring it. Around a second per second of footage.'
              : 'Detecting the face, scoring the crop, then running six forensic signals.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="p-5">
      {!file ? (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            choose(e.dataTransfer.files?.[0] ?? null);
          }}
          className={`flex flex-col items-center justify-center gap-3 rounded-md border border-dashed
                      py-12 px-6 cursor-pointer transition-colors ${
                        dragging
                          ? 'border-ink-3 bg-raised'
                          : 'border-line hover:border-line-strong hover:bg-raised/40'
                      }`}
        >
          <UploadCloud className="w-7 h-7 text-ink-3" strokeWidth={1.5} />
          <p className="text-sm text-ink-2">
            Drop a file here, or <span className="text-ink underline underline-offset-4">browse</span>
          </p>
          <p className="text-2xs text-ink-3 text-center max-w-sm leading-relaxed">
            JPEG, PNG, WebP, BMP, GIF · MP4, MOV, WebM, AVI · up to {MAX_MB} MB.
            Held in memory and never written to disk.
          </p>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            onChange={(e) => choose(e.target.files?.[0] ?? null)}
          />
        </label>
      ) : (
        <div className="rounded-md border border-line overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-raised border-b border-line">
            <div className="flex items-center gap-2.5 min-w-0">
              {isVideo ? (
                <FileVideo className="w-4 h-4 text-ink-3 shrink-0" strokeWidth={1.75} />
              ) : (
                <FileImage className="w-4 h-4 text-ink-3 shrink-0" strokeWidth={1.75} />
              )}
              <p className="text-sm text-ink truncate">{file.name}</p>
              <span className="num text-2xs text-ink-3 shrink-0">{humanSize(file.size)}</span>
            </div>
            <button type="button" onClick={clear} className="btn-quiet" aria-label="Remove file">
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
          <div className="bg-inset grid place-items-center max-h-72 overflow-hidden">
            {preview &&
              (isVideo ? (
                <video src={preview} controls className="max-h-72" />
              ) : (
                <img src={preview} alt="" className="max-h-72 object-contain" />
              ))}
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-crit">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" strokeWidth={1.75} />
          {error}
        </p>
      )}

      <div className="flex items-center justify-between gap-4 mt-4">
        <p className="text-2xs text-ink-3 max-w-sm leading-relaxed">
          A result is an indicator for review, never proof. Do not upload media of
          other people without their consent.
        </p>
        <button type="submit" disabled={!file} className="btn-primary group">
          Analyse
          <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" strokeWidth={2} />
        </button>
      </div>
    </form>
  );
};

export default MediaScanForm;
