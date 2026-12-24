import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Loader2,
  RefreshCw,
  RotateCcw,
  SwitchCamera,
  Upload,
  X,
} from 'lucide-react';
import { compressImage } from '../lib/compressImage.js';
import { uploadAlbumPhoto } from '../lib/supabase.js';

function getCameraErrorMessage(err) {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return 'Camera access requires HTTPS or localhost. Open TripVault on a secure URL to capture photos.';
  }
  switch (err?.name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'Camera permission was denied. Allow camera access in your browser settings and try again.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'No camera was found on this device. You can still add photos with Upload Photos.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'The camera is already in use by another app. Close it and retry.';
    default:
      return err?.message || 'Unable to open the camera. Please try again.';
  }
}

export default function CameraModal({ albumId, userName, onClose, onUploaded }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const snapshotUrlRef = useRef(null);

  const [facingMode, setFacingMode] = useState('environment');
  const [cameraError, setCameraError] = useState('');
  const [isStarting, setIsStarting] = useState(true);
  const [snapshotBlob, setSnapshotBlob] = useState(null);
  const [snapshotUrl, setSnapshotUrl] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearSnapshot = useCallback(() => {
    if (snapshotUrlRef.current) {
      URL.revokeObjectURL(snapshotUrlRef.current);
      snapshotUrlRef.current = null;
    }
    setSnapshotUrl('');
    setSnapshotBlob(null);
  }, []);

  const startCamera = useCallback(
    async (mode) => {
      stopStream();
      setIsStarting(true);
      setCameraError('');
      setUploadError('');

      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(getCameraErrorMessage());
        setIsStarting(false);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        setCameraError(getCameraErrorMessage(err));
      } finally {
        setIsStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!snapshotUrl) {
      startCamera(facingMode);
    }
    return () => stopStream();
  }, [facingMode, snapshotUrl, startCamera, stopStream]);

  useEffect(() => {
    return () => {
      stopStream();
      if (snapshotUrlRef.current) {
        URL.revokeObjectURL(snapshotUrlRef.current);
      }
    };
  }, [stopStream]);

  function handleClose() {
    if (isUploading) return;
    stopStream();
    clearSnapshot();
    onClose?.();
  }

  function handleToggleCamera() {
    if (isStarting || isUploading) return;
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  }

  function handleCapture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setUploadError('Could not capture snapshot. Please try again.');
          return;
        }
        clearSnapshot();
        const url = URL.createObjectURL(blob);
        snapshotUrlRef.current = url;
        setSnapshotBlob(blob);
        setSnapshotUrl(url);
        stopStream();
      },
      'image/jpeg',
      0.92
    );
  }

  function handleRetake() {
    if (isUploading) return;
    setUploadError('');
    clearSnapshot();
  }

  async function handleUpload() {
    if (!snapshotBlob || isUploading) return;
    setIsUploading(true);
    setUploadError('');

    try {
      const compressed = await compressImage(snapshotBlob, {
        maxWidth: 1600,
        quality: 0.8,
      });
      const photo = await uploadAlbumPhoto({
        blob: compressed,
        albumId,
        uploadedBy: userName,
      });
      onUploaded?.(photo);
      clearSnapshot();
      onClose?.();
    } catch (err) {
      setUploadError(err?.message || 'Upload failed. Please try again.');
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-0 sm:p-gutter-lg bg-scrim/40 backdrop-blur-[1px]"
    >
      <div className="bg-surface border border-outline-variant rounded-t-xl sm:rounded-lg w-full max-w-lg shadow-xl overflow-hidden flex flex-col max-h-[92vh]">
        <header className="px-gutter-xl py-4 border-b border-outline-variant flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-md bg-primary-tint border border-outline-variant flex items-center justify-center text-primary">
              <Camera className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="camera-modal-title"
                className="font-headline text-headline-md text-on-surface"
              >
                Live Camera
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                {snapshotUrl ? 'Preview snapshot before uploading.' : 'Snap a photo to share instantly.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isUploading}
            aria-label="Close camera"
            className="inline-flex items-center justify-center w-9 h-9 rounded-md text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface transition-colors duration-state-change disabled:opacity-50"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        <div className="p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-lg overflow-y-auto">
          <div className="relative aspect-[4/3] w-full rounded-lg overflow-hidden bg-surface-container-low border border-outline-variant flex items-center justify-center">
            {snapshotUrl ? (
              <img
                src={snapshotUrl}
                alt="Captured snapshot preview"
                className="w-full h-full object-cover"
              />
            ) : cameraError ? (
              <div className="p-gutter-xl text-center flex flex-col items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-error-container flex items-center justify-center text-error">
                  <AlertCircle className="w-5 h-5" aria-hidden="true" />
                </div>
                <p className="font-body text-body-sm text-on-surface max-w-xs">
                  {cameraError}
                </p>
                <button
                  type="button"
                  onClick={() => startCamera(facingMode)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-md bg-surface border border-outline-variant text-on-surface font-label text-label-sm hover:bg-surface-container-low"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  <span>Retry Camera</span>
                </button>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                />
                {isStarting && (
                  <div className="absolute inset-0 bg-surface-container-low/90 flex flex-col items-center justify-center gap-2 text-on-surface-variant">
                    <Loader2 className="w-6 h-6 animate-spin text-primary" aria-hidden="true" />
                    <span className="font-label text-label-sm">Starting camera...</span>
                  </div>
                )}
              </>
            )}
          </div>

          {uploadError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md bg-error-container border border-error/20 px-3.5 py-2.5 text-on-error-container"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-error" aria-hidden="true" />
              <p className="font-body text-body-sm">{uploadError}</p>
            </div>
          )}

          {snapshotUrl ? (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleRetake}
                disabled={isUploading}
                className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-md bg-surface border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low transition-colors duration-state-change disabled:opacity-60"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Retake</span>
              </button>
              <button
                type="button"
                onClick={handleUpload}
                disabled={isUploading}
                className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container transition-colors duration-state-change disabled:opacity-70"
              >
                {isUploading ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{isUploading ? 'Uploading...' : 'Upload Photo'}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={handleToggleCamera}
                disabled={isStarting || Boolean(cameraError)}
                aria-label="Switch front or rear camera"
                className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-md bg-surface border border-outline-variant text-on-surface font-label text-label-sm hover:bg-surface-container-low transition-colors duration-state-change disabled:opacity-50"
              >
                <SwitchCamera className="w-4 h-4" aria-hidden="true" />
                <span>{facingMode === 'environment' ? 'Rear' : 'Front'}</span>
              </button>

              <button
                type="button"
                onClick={handleCapture}
                disabled={isStarting || Boolean(cameraError)}
                aria-label="Take photo"
                className="w-16 h-16 rounded-full border-4 border-primary p-1 bg-surface hover:bg-primary-tint active:scale-[0.95] transition-transform duration-state-change disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span className="block w-full h-full rounded-full bg-primary" />
              </button>

              <button
                type="button"
                onClick={handleClose}
                className="min-h-[44px] px-3.5 rounded-md bg-surface border border-outline-variant text-on-surface font-label text-label-sm hover:bg-surface-container-low transition-colors duration-state-change"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
