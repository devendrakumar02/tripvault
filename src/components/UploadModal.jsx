import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ImagePlus,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { ALLOWED_IMAGE_TYPES, compressImage } from '../lib/compressImage.js';
import { uploadAlbumPhoto } from '../lib/supabase.js';

export default function UploadModal({ albumId, albumName, userName, onClose, onUploaded }) {
  const inputRef = useRef(null);
  const itemsRef = useRef([]);

  const [items, setItems] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [warning, setWarning] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [uploadError, setUploadError] = useState('');

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  function addFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const valid = [];
    let skipped = 0;

    files.forEach((file) => {
      if (ALLOWED_IMAGE_TYPES.includes(file.type)) {
        valid.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          file,
          previewUrl: URL.createObjectURL(file),
        });
      } else {
        skipped += 1;
      }
    });

    if (skipped > 0) {
      setWarning(
        `Skipped ${skipped} unsupported file${skipped === 1 ? '' : 's'}. Only JPEG, PNG, and WebP images are allowed.`
      );
    } else {
      setWarning('');
    }

    if (valid.length > 0) {
      setUploadError('');
      setItems((prev) => [...prev, ...valid]);
    }
  }

  function handleRemoveItem(id) {
    if (isUploading) return;
    setItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  }

  function handleClose() {
    if (isUploading) return;
    onClose?.();
  }

  function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    if (isUploading) return;
    addFiles(event.dataTransfer.files);
  }

  async function handleUploadAll() {
    if (items.length === 0 || isUploading) return;

    setIsUploading(true);
    setUploadError('');
    setWarning('');
    setProgress({ done: 0, total: items.length });

    const failed = [];
    let uploadedCount = 0;

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      try {
        const compressed = await compressImage(item.file, {
          maxWidth: 1600,
          quality: 0.8,
        });
        const photo = await uploadAlbumPhoto({
          blob: compressed,
          albumId,
          uploadedBy: userName,
        });
        URL.revokeObjectURL(item.previewUrl);
        uploadedCount += 1;
        onUploaded?.(photo);
      } catch (err) {
        failed.push({ item, reason: err?.message || 'Upload failed' });
      } finally {
        setProgress({ done: i + 1, total: items.length });
      }
    }

    setIsUploading(false);

    if (failed.length === 0) {
      setItems([]);
      onClose?.(uploadedCount);
      return;
    }

    setItems(failed.map((entry) => entry.item));
    setUploadError(
      `${failed.length} of ${uploadedCount + failed.length} photo${failed.length === 1 ? '' : 's'} failed to upload (${failed[0].reason}).`
    );
  }

  const percent = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-0 sm:p-gutter-lg bg-scrim/40 backdrop-blur-[1px]"
    >
      <div className="bg-surface border border-outline-variant rounded-t-xl sm:rounded-lg w-full max-w-lg shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <header className="px-gutter-xl py-4 border-b border-outline-variant flex items-start justify-between gap-3">
          <div>
            <h2
              id="upload-modal-title"
              className="font-headline text-headline-md text-on-surface"
            >
              Upload Photos
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              Add photos to {albumName}. Auto-compressed for faster uploads.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isUploading}
            aria-label="Close upload dialog"
            className="inline-flex items-center justify-center w-9 h-9 rounded-md text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface transition-colors duration-state-change disabled:opacity-50"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        <div className="p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-lg overflow-y-auto">
          <div
            role="button"
            tabIndex={0}
            onClick={() => !isUploading && inputRef.current?.click()}
            onKeyDown={(event) => {
              if (!isUploading && (event.key === 'Enter' || event.key === ' ')) {
                event.preventDefault();
                inputRef.current?.click();
              }
            }}
            onDragOver={(event) => {
              event.preventDefault();
              if (!isUploading) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`border border-dashed rounded-lg p-gutter-xl flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              isDragging
                ? 'bg-primary-tint border-primary'
                : 'bg-surface-container-low border-outline hover:bg-primary-tint hover:border-primary'
            } ${isUploading ? 'opacity-60 cursor-not-allowed' : ''}`}
          >
            <ImagePlus className="w-7 h-7 text-primary" aria-hidden="true" />
            <p className="font-title text-title-md text-on-surface">Select from Gallery</p>
            <p className="font-body text-body-sm text-on-surface-variant">
              Tap to choose multiple JPEG, PNG, or WebP photos
            </p>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={isUploading}
              onChange={(event) => {
                addFiles(event.target.files);
                event.target.value = '';
              }}
              className="hidden"
            />
          </div>

          {warning && (
            <div className="flex items-start gap-2 rounded-md bg-surface-container border border-outline-variant px-3.5 py-2.5 text-on-surface-variant">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden="true" />
              <p className="font-body text-body-sm">{warning}</p>
            </div>
          )}

          {uploadError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md bg-error-container border border-error/20 px-3.5 py-2.5 text-on-error-container"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-error" aria-hidden="true" />
              <p className="font-body text-body-sm">{uploadError}</p>
            </div>
          )}

          {items.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm text-on-surface">
                  Selected ({items.length})
                </span>
                <span className="font-body text-body-sm text-on-surface-variant">
                  Resized to max 1600px JPEG
                </span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-gutter-sm">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="relative aspect-square rounded-md overflow-hidden border border-outline-variant bg-surface-container-low"
                  >
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item.id)}
                      disabled={isUploading}
                      aria-label={`Remove ${item.file.name}`}
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-inverse-surface/80 text-inverse-on-surface flex items-center justify-center hover:bg-inverse-surface transition-colors disabled:opacity-40"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isUploading && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between font-label text-label-sm text-on-surface-variant">
                <span>
                  Compressing &amp; uploading {progress.done} of {progress.total}...
                </span>
                <span className="font-mono text-primary">{percent}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-surface-container overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-150"
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <footer className="px-gutter-xl py-4 border-t border-outline-variant flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleClose}
            disabled={isUploading}
            className="min-h-[44px] px-4 py-2 rounded-md bg-surface border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low transition-colors duration-state-change disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleUploadAll}
            disabled={items.length === 0 || isUploading}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container transition-colors duration-state-change disabled:opacity-55 disabled:cursor-not-allowed"
          >
            {isUploading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {isUploading
                ? 'Uploading...'
                : `Upload${items.length > 0 ? ` (${items.length})` : ''}`}
            </span>
          </button>
        </footer>
      </div>
    </div>
  );
}
