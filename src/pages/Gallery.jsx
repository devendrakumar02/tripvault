import { useCallback, useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import {
  AlertCircle,
  Camera,
  Check,
  Copy,
  Download,
  FolderArchive,
  Images,
  Loader2,
  LogOut,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { isSupabaseConfigured, STORAGE_BUCKET, supabase } from '../lib/supabase.js';
import CameraModal from '../components/CameraModal.jsx';
import UploadModal from '../components/UploadModal.jsx';

function sanitizeFileSegment(value, fallback = 'trip') {
  const cleaned = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

function getFileExtension(photo, blob) {
  const fromPath = photo?.storage_path?.split('.').pop()?.toLowerCase();
  if (fromPath && ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(fromPath)) {
    return fromPath === 'jpeg' ? 'jpg' : fromPath;
  }

  const mime = blob?.type?.toLowerCase();
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

function buildPhotoFilename(photo, index, blob) {
  const padded = String(index + 1).padStart(3, '0');
  const uploader = sanitizeFileSegment(photo.uploaded_by, 'guest');
  const shortId = String(photo.id || '').slice(0, 6) || 'photo';
  const ext = getFileExtension(photo, blob);
  return `${padded}-${uploader}-${shortId}.${ext}`;
}

export default function Gallery({ session, onExit }) {
  const [photos, setPhotos] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isUploadOpen, setIsUploadOpen] = useState(false);

  const [copiedCode, setCopiedCode] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const [downloadingId, setDownloadingId] = useState(null);
  const [isZipping, setIsZipping] = useState(false);
  const [zipProgress, setZipProgress] = useState({ done: 0, total: 0 });

  const [photoToDelete, setPhotoToDelete] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const showToast = useCallback((message, tone = 'default') => {
    setToast({ message, tone });
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const fetchPhotos = useCallback(
    async ({ silent = false } = {}) => {
      if (!isSupabaseConfigured || !supabase) {
        setError(
          'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file.'
        );
        setIsLoading(false);
        return;
      }

      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError('');

      try {
        const { data, error: queryError } = await supabase
          .from('photos')
          .select('id, album_id, image_url, storage_path, uploaded_by, created_at')
          .eq('album_id', session.albumId)
          .order('created_at', { ascending: false });

        if (queryError) {
          throw queryError;
        }

        setPhotos(data || []);
      } catch (err) {
        setError(err?.message || 'Could not load photos right now. Please try again.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [session.albumId]
  );

  // Initial load
  useEffect(() => {
    fetchPhotos();
  }, [fetchPhotos]);

  // Realtime subscription for INSERT and DELETE on photos for this album
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !session.albumId) return undefined;

    const channel = supabase
      .channel(`tripvault-photos-${session.albumId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'photos',
          filter: `album_id=eq.${session.albumId}`,
        },
        (payload) => {
          const newPhoto = payload.new;
          if (!newPhoto?.id) return;
          setPhotos((prev) => {
            if (prev.some((item) => item.id === newPhoto.id)) return prev;
            return [newPhoto, ...prev];
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'photos',
          filter: `album_id=eq.${session.albumId}`,
        },
        (payload) => {
          const deletedId = payload.old?.id;
          if (!deletedId) return;
          setPhotos((prev) => prev.filter((item) => item.id !== deletedId));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session.albumId]);

  async function handleCopyCode() {
    if (!session.secretCode) return;
    try {
      await navigator.clipboard.writeText(session.secretCode);
      setCopiedCode(true);
      showToast(`Copied secret code ${session.secretCode}`);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      showToast('Could not copy code. Please copy it manually.', 'error');
    }
  }

  async function handleDownloadSingle(photo, index) {
    if (!photo?.image_url) return;
    setDownloadingId(photo.id);
    try {
      const response = await fetch(photo.image_url);
      if (!response.ok) {
        throw new Error('Failed to download image.');
      }
      const blob = await response.blob();
      saveAs(blob, buildPhotoFilename(photo, index, blob));
      showToast('Photo downloaded');
    } catch {
      window.open(photo.image_url, '_blank', 'noopener,noreferrer');
      showToast('Opened photo in a new tab for download');
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleDownloadAllZip() {
    if (photos.length === 0 || isZipping) return;

    setIsZipping(true);
    setZipProgress({ done: 0, total: photos.length });

    try {
      const zip = new JSZip();
      let successCount = 0;

      for (let i = 0; i < photos.length; i += 1) {
        const photo = photos[i];
        try {
          const response = await fetch(photo.image_url);
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }
          const blob = await response.blob();
          zip.file(buildPhotoFilename(photo, i, blob), blob);
          successCount += 1;
        } catch {
          // Continue exporting remaining photos if one fails
        } finally {
          setZipProgress({ done: i + 1, total: photos.length });
        }
      }

      if (successCount === 0) {
        throw new Error('Could not fetch any photos to zip. Check your connection.');
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const archiveName = `${sanitizeFileSegment(session.albumName, 'tripvault')}-tripvault.zip`;
      saveAs(zipBlob, archiveName);

      if (successCount < photos.length) {
        showToast(
          `Downloaded ${successCount} of ${photos.length} photos (${photos.length - successCount} skipped)`
        );
      } else {
        showToast(`Downloaded ${successCount} photos as ZIP`);
      }
    } catch (err) {
      showToast(err?.message || 'Failed to create ZIP download.', 'error');
    } finally {
      setIsZipping(false);
      setZipProgress({ done: 0, total: 0 });
    }
  }

  async function handleConfirmDelete() {
    if (!photoToDelete || !supabase) return;

    const target = photoToDelete;
    setDeletingId(target.id);

    try {
      // 1. Delete image file from Supabase Storage (trip-photos bucket)
      if (target.storage_path) {
        const { error: storageError } = await supabase.storage
          .from(STORAGE_BUCKET)
          .remove([target.storage_path]);

        if (storageError) {
          throw storageError;
        }
      }

      // 2. Delete metadata row from photos table
      const { error: dbError } = await supabase
        .from('photos')
        .delete()
        .eq('id', target.id);

      if (dbError) {
        throw dbError;
      }

      setPhotos((prev) => prev.filter((item) => item.id !== target.id));
      setPhotoToDelete(null);
      showToast('Photo deleted');
    } catch (err) {
      showToast(err?.message || 'Could not delete photo. Please try again.', 'error');
    } finally {
      setDeletingId(null);
    }
  }

  const handlePhotoUploaded = useCallback((photo) => {
    if (!photo?.id) return;
    setPhotos((prev) => {
      if (prev.some((item) => item.id === photo.id)) return prev;
      return [photo, ...prev];
    });
  }, []);

  function handleCameraClick() {
    setIsCameraOpen(true);
  }

  function handleUploadClick() {
    setIsUploadOpen(true);
  }

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      {/* Sticky Header */}
      <header className="sticky top-0 z-20 bg-surface/95 backdrop-blur border-b border-outline-variant">
        <div className="w-full max-w-6xl mx-auto px-gutter-lg py-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          {/* Album title & code */}
          <div className="flex items-center justify-between gap-3 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-md bg-primary flex items-center justify-center text-on-primary shrink-0">
                <Images className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h1 className="font-headline text-headline-md text-on-surface truncate">
                    {session.albumName}
                  </h1>
                  <span className="shrink-0 font-mono text-label-sm text-on-surface-variant bg-surface-container-low border border-outline-variant px-2 py-0.5 rounded-full">
                    {photos.length} {photos.length === 1 ? 'photo' : 'photos'}
                  </span>
                </div>
                <p className="font-label text-label-sm text-on-surface-variant truncate">
                  Viewing as {session.userName}
                </p>
              </div>
            </div>

            {session.secretCode && (
              <button
                type="button"
                onClick={handleCopyCode}
                title="Copy secret code"
                aria-label={`Copy secret code ${session.secretCode}`}
                className="md:hidden inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-sm bg-primary-tint border border-outline-variant text-primary font-mono text-mono-code hover:bg-secondary-container transition-colors duration-state-change shrink-0"
              >
                <span>{session.secretCode}</span>
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            )}
          </div>

          {/* Header actions */}
          <div className="flex items-center gap-2 flex-wrap">
            {session.secretCode && (
              <button
                type="button"
                onClick={handleCopyCode}
                title="Copy secret code"
                aria-label={`Copy secret code ${session.secretCode}`}
                className="hidden md:inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-sm bg-primary-tint border border-outline-variant text-primary font-mono text-mono-code hover:bg-secondary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 transition-colors duration-state-change"
              >
                <span>{session.secretCode}</span>
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => fetchPhotos({ silent: true })}
              disabled={isRefreshing || isLoading}
              aria-label="Refresh album"
              title="Refresh photos"
              className="inline-flex items-center justify-center w-10 h-10 rounded-md bg-surface border border-outline-variant text-on-surface hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 active:scale-[0.96] transition-colors transition-transform duration-state-change disabled:opacity-60"
            >
              <RefreshCw
                className={`w-[18px] h-[18px] ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={handleDownloadAllZip}
              disabled={photos.length === 0 || isZipping}
              className="flex-1 md:flex-initial inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 rounded-md bg-surface border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 active:scale-[0.98] transition-colors transition-transform duration-state-change disabled:opacity-55 disabled:cursor-not-allowed disabled:active:scale-100"
            >
              {isZipping ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <FolderArchive className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {isZipping
                  ? `Zipping ${zipProgress.done}/${zipProgress.total}...`
                  : 'Download All (ZIP)'}
              </span>
            </button>

            <button
              type="button"
              onClick={onExit}
              aria-label="Exit album"
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-md bg-surface border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 active:scale-[0.98] transition-colors transition-transform duration-state-change"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Exit</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Photo Grid Area */}
      <main className="w-full max-w-6xl mx-auto px-gutter-lg pt-gutter-xl pb-28 flex-1">
        {error && (
          <div
            role="alert"
            className="mb-gutter-lg flex flex-wrap items-center justify-between gap-3 rounded-md bg-error-container border border-error/20 px-4 py-3 text-on-error-container"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-error" aria-hidden="true" />
              <p className="font-body text-body-sm">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => fetchPhotos()}
              className="min-h-[36px] px-3 rounded-sm bg-surface border border-outline-variant text-on-surface font-label text-label-sm hover:bg-surface-container-low"
            >
              Retry
            </button>
          </div>
        )}

        {isLoading ? (
          <div
            aria-label="Loading photos"
            className="grid grid-cols-2 md:grid-cols-4 gap-gutter-md md:gap-gutter-lg"
          >
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-surface border border-outline-variant rounded-lg overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-surface-container" />
                <div className="p-3 flex items-center justify-between gap-2">
                  <div className="h-3.5 w-16 rounded bg-surface-container-high" />
                  <div className="flex items-center gap-1.5">
                    <div className="h-7 w-7 rounded-sm bg-surface-container" />
                    <div className="h-7 w-7 rounded-sm bg-surface-container" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : photos.length === 0 ? (
          <section className="max-w-md mx-auto my-12 bg-surface-container-low border border-outline-variant rounded-lg p-gutter-xl text-center flex flex-col items-center gap-3">
            <div className="w-12 h-12 rounded-md bg-primary-tint border border-outline-variant flex items-center justify-center text-primary">
              <Images className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="font-headline text-headline-md text-on-surface">
              No photos yet
            </h2>
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              Snap a live photo or upload from your gallery to start filling{' '}
              <strong className="text-on-surface">{session.albumName}</strong>.
            </p>
          </section>
        ) : (
          <section
            aria-label="Shared album photos"
            className="grid grid-cols-2 md:grid-cols-4 gap-gutter-md md:gap-gutter-lg"
          >
            {photos.map((photo, index) => (
              <article
                key={photo.id}
                className="bg-surface border border-outline-variant rounded-lg overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-surface-container-low overflow-hidden">
                  <img
                    src={photo.image_url}
                    alt={`Photo uploaded by ${photo.uploaded_by}`}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-3 flex items-center justify-between gap-2">
                  <p className="font-label text-label-sm text-on-surface-variant truncate">
                    By {photo.uploaded_by}
                  </p>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDownloadSingle(photo, index)}
                      disabled={downloadingId === photo.id}
                      aria-label={`Download photo by ${photo.uploaded_by}`}
                      title="Download photo"
                      className="p-1.5 rounded-sm text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change disabled:opacity-50"
                    >
                      {downloadingId === photo.id ? (
                        <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
                      ) : (
                        <Download className="w-[18px] h-[18px]" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhotoToDelete(photo)}
                      disabled={deletingId === photo.id}
                      aria-label={`Delete photo by ${photo.uploaded_by}`}
                      title="Delete photo"
                      className="p-1.5 rounded-sm text-on-surface-variant hover:bg-error-container hover:text-on-error-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error transition-colors duration-state-change disabled:opacity-50"
                    >
                      <Trash2 className="w-[18px] h-[18px]" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </section>
        )}
      </main>

      {/* Sticky Bottom Action Bar */}
      <div className="fixed bottom-0 inset-x-0 z-20 bg-surface/95 backdrop-blur border-t border-outline-variant shadow-[0_-8px_24px_rgba(27,27,36,0.08)]">
        <div className="w-full max-w-6xl mx-auto px-gutter-lg py-3 flex items-center justify-center gap-gutter-md">
          <button
            type="button"
            onClick={handleCameraClick}
            className="flex-1 sm:flex-initial sm:min-w-[180px] inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 active:scale-[0.98] transition-colors transition-transform duration-state-change ease-state-change"
          >
            <Camera className="w-5 h-5" aria-hidden="true" />
            <span>Open Camera</span>
          </button>
          <button
            type="button"
            onClick={handleUploadClick}
            className="flex-1 sm:flex-initial sm:min-w-[180px] inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-md bg-surface border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 active:scale-[0.98] transition-colors transition-transform duration-state-change ease-state-change"
          >
            <Upload className="w-5 h-5" aria-hidden="true" />
            <span>Upload Photos</span>
          </button>
        </div>
      </div>

      {/* Delete Confirmation Dialog */}
      {photoToDelete && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-photo-title"
          aria-describedby="delete-photo-body"
          className="fixed inset-0 z-40 flex items-center justify-center p-gutter-lg bg-scrim/40 backdrop-blur-[1px]"
        >
          <div className="bg-surface border border-outline-variant rounded-lg p-gutter-xl w-full max-w-sm shadow-xl flex flex-col gap-gutter-lg">
            <header className="flex flex-col gap-1.5">
              <h2
                id="delete-photo-title"
                className="font-headline text-headline-md text-on-surface"
              >
                Delete photo?
              </h2>
              <p
                id="delete-photo-body"
                className="font-body text-body-md text-on-surface-variant"
              >
                This photo uploaded by{' '}
                <strong className="text-on-surface">{photoToDelete.uploaded_by}</strong>{' '}
                will be removed from {session.albumName} for everyone.
              </p>
            </header>

            <footer className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPhotoToDelete(null)}
                disabled={Boolean(deletingId)}
                className="min-h-[44px] px-4 py-2 rounded-md bg-surface border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low transition-colors duration-state-change disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={Boolean(deletingId)}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-md bg-error text-on-error font-label text-label-lg hover:opacity-90 transition-opacity duration-state-change disabled:opacity-60"
              >
                {deletingId && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                )}
                <span>{deletingId ? 'Deleting...' : 'Delete'}</span>
              </button>
            </footer>
          </div>
        </div>
      )}

      {isCameraOpen && (
        <CameraModal
          albumId={session.albumId}
          userName={session.userName}
          onClose={() => setIsCameraOpen(false)}
          onUploaded={(photo) => {
            handlePhotoUploaded(photo);
            showToast('Photo uploaded');
          }}
        />
      )}

      {isUploadOpen && (
        <UploadModal
          albumId={session.albumId}
          albumName={session.albumName}
          userName={session.userName}
          onClose={(uploadedCount) => {
            setIsUploadOpen(false);
            if (typeof uploadedCount === 'number' && uploadedCount > 0) {
              showToast(
                `Uploaded ${uploadedCount} ${uploadedCount === 1 ? 'photo' : 'photos'}`
              );
            }
          }}
          onUploaded={handlePhotoUploaded}
        />
      )}

      {/* Subtle Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`fixed top-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2 font-label text-label-sm ${
            toast.tone === 'error'
              ? 'bg-error text-on-error'
              : 'bg-inverse-surface text-inverse-on-surface'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
