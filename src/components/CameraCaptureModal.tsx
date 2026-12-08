'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Loader2, RefreshCw, Upload, X } from 'lucide-react';
import { compressVisitPhoto, type CompressedImageResult } from '@/lib/client/imageCompress';

interface CameraCaptureModalProps {
  open: boolean;
  title: string;
  facingMode: 'user' | 'environment';
  onClose: () => void;
  onCapture: (result: CompressedImageResult) => void;
  onFallbackFilePicker: () => void;
}

export function CameraCaptureModal({
  open,
  title,
  facingMode,
  onClose,
  onCapture,
  onFallbackFilePicker,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [currentFacing, setCurrentFacing] = useState<'user' | 'environment'>(facingMode);
  const [starting, setStarting] = useState(true);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!open) {
      stopStream();
      return;
    }

    let cancelled = false;

    async function startCamera() {
      stopStream();

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        if (!cancelled) {
          setError('Live camera preview is not supported in this browser. Use Upload / Device Camera below.');
          setStarting(false);
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: currentFacing },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error && err.name === 'NotAllowedError'
              ? 'Camera permission was denied. Allow camera access or use Upload / Device Camera.'
              : 'Could not open camera on this device. Use Upload / Device Camera below.';
          setError(msg);
        }
      } finally {
        if (!cancelled) setStarting(false);
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [currentFacing, open, stopStream]);

  async function handleTakeSnapshot() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    setCapturing(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const rawBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Capture failed'))),
          'image/jpeg',
          0.92
        );
      });

      const compressed = await compressVisitPhoto(rawBlob);
      stopStream();
      onCapture(compressed);
      onClose();
    } catch {
      setError('Failed to capture image. Please try again.');
    } finally {
      setCapturing(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-xl">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-bold text-slate-900 text-sm">{title}</h2>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Close camera"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="bg-black relative aspect-[4/3] flex items-center justify-center overflow-hidden">
          {starting && (
            <div className="text-white text-xs flex items-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin" /> Opening camera…
            </div>
          )}

          {error ? (
            <div className="p-5 text-center text-white text-xs space-y-3">
              <p className="text-amber-300 font-medium">{error}</p>
            </div>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover ${starting ? 'hidden' : 'block'}`}
            />
          )}
        </div>

        <div className="p-4 space-y-2.5 bg-white">
          {!error && (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={starting || capturing}
                onClick={handleTakeSnapshot}
                className="flex-1 py-3 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2"
              >
                {capturing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
                {capturing ? 'Capturing…' : 'Capture Photo'}
              </button>
              <button
                type="button"
                disabled={starting || capturing}
                onClick={() => {
                  setStarting(true);
                  setError(null);
                  setCurrentFacing((prev) => (prev === 'user' ? 'environment' : 'user'));
                }}
                className="px-3.5 py-3 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold flex items-center gap-1"
                title="Switch camera"
              >
                <RefreshCw className="w-4 h-4" /> Flip
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
              onFallbackFilePicker();
            }}
            className="w-full py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50"
          >
            <Upload className="w-3.5 h-3.5" />
            Choose File / Device Camera App
          </button>
        </div>
      </div>
    </div>
  );
}
