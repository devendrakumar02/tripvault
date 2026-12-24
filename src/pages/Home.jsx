import { useState } from 'react';
import {
  AlertCircle,
  ImagePlus,
  Images,
  KeyRound,
  Loader2,
} from 'lucide-react';
import {
  generateSecretCode,
  hashSecretCode,
  normalizeSecretCode,
  saveSession,
} from '../lib/crypto.js';
import { isSupabaseConfigured, supabase } from '../lib/supabase.js';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CODE_RETRIES = 3;

function InlineAlert({ message }) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md bg-error-container border border-error/20 px-3.5 py-2.5 text-on-error-container"
    >
      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-error" aria-hidden="true" />
      <p className="font-body text-body-sm">{message}</p>
    </div>
  );
}

export default function Home({ onEnterAlbum }) {
  // Create Album state
  const [tripName, setTripName] = useState('');
  const [creatorName, setCreatorName] = useState('');
  const [createErrors, setCreateErrors] = useState({});
  const [createError, setCreateError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Join Album state
  const [secretCode, setSecretCode] = useState('');
  const [joinerName, setJoinerName] = useState('');
  const [joinErrors, setJoinErrors] = useState({});
  const [joinError, setJoinError] = useState('');
  const [isJoining, setIsJoining] = useState(false);

  async function handleCreateAlbum(event) {
    event.preventDefault();
    setCreateError('');

    const trimmedTrip = tripName.trim();
    const trimmedName = creatorName.trim();
    const nextErrors = {};

    if (!trimmedTrip) {
      nextErrors.tripName = 'Enter a name for your trip.';
    } else if (trimmedTrip.length > 80) {
      nextErrors.tripName = 'Trip name must be 80 characters or fewer.';
    }

    if (!trimmedName) {
      nextErrors.creatorName = 'Enter your name so friends know who uploaded photos.';
    } else if (trimmedName.length > 50) {
      nextErrors.creatorName = 'Your name must be 50 characters or fewer.';
    }

    setCreateErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    if (!isSupabaseConfigured || !supabase) {
      setCreateError(
        'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file.'
      );
      return;
    }

    setIsCreating(true);
    try {
      const expiresAt = new Date(Date.now() + THIRTY_DAYS_MS).toISOString();
      let createdAlbum = null;
      let generatedCode = '';

      for (let attempt = 0; attempt < MAX_CODE_RETRIES; attempt += 1) {
        const candidateCode = generateSecretCode(8);
        const codeHash = await hashSecretCode(candidateCode);

        const { data, error } = await supabase
          .from('albums')
          .insert({
            name: trimmedTrip,
            code_hash: codeHash,
            expires_at: expiresAt,
          })
          .select('id, name')
          .single();

        if (!error && data) {
          createdAlbum = data;
          generatedCode = candidateCode;
          break;
        }

        // Retry only on rare unique-constraint collision on code_hash
        if (error?.code !== '23505') {
          throw error;
        }
      }

      if (!createdAlbum) {
        throw new Error('Could not generate a unique secret code. Please try again.');
      }

      const session = saveSession({
        albumId: createdAlbum.id,
        albumName: createdAlbum.name,
        userName: trimmedName,
        secretCode: generatedCode,
      });

      onEnterAlbum?.(session);
    } catch (err) {
      setCreateError(
        err?.message || 'Something went wrong while creating the album. Please try again.'
      );
    } finally {
      setIsCreating(false);
    }
  }

  async function handleJoinAlbum(event) {
    event.preventDefault();
    setJoinError('');

    const normalizedCode = normalizeSecretCode(secretCode);
    const trimmedName = joinerName.trim();
    const nextErrors = {};

    if (!normalizedCode) {
      nextErrors.secretCode = 'Enter the 8-character secret code.';
    } else if (normalizedCode.length !== 8 || !/^[A-Z0-9]+$/.test(normalizedCode)) {
      nextErrors.secretCode = 'Secret code must be 8 letters or numbers.';
    }

    if (!trimmedName) {
      nextErrors.joinerName = 'Enter your name so friends know who uploaded photos.';
    } else if (trimmedName.length > 50) {
      nextErrors.joinerName = 'Your name must be 50 characters or fewer.';
    }

    setJoinErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    if (!isSupabaseConfigured || !supabase) {
      setJoinError(
        'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file.'
      );
      return;
    }

    setIsJoining(true);
    try {
      const codeHash = await hashSecretCode(normalizedCode);

      const { data: album, error } = await supabase
        .from('albums')
        .select('id, name, expires_at')
        .eq('code_hash', codeHash)
        .maybeSingle();

      if (error) {
        throw error;
      }

      if (!album) {
        setJoinError('No album matched that secret code. Double-check and try again.');
        return;
      }

      if (album.expires_at && new Date(album.expires_at).getTime() <= Date.now()) {
        setJoinError('This album has expired and is no longer available.');
        return;
      }

      const session = saveSession({
        albumId: album.id,
        albumName: album.name,
        userName: trimmedName,
        secretCode: normalizedCode,
      });

      onEnterAlbum?.(session);
    } catch (err) {
      setJoinError(
        err?.message || 'Unable to verify the secret code right now. Please try again.'
      );
    } finally {
      setIsJoining(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col justify-between bg-surface">
      <main className="w-full max-w-4xl mx-auto px-gutter-lg py-section md:py-12 flex flex-col gap-gutter-xl">
        {/* Minimal Top Header */}
        <header className="flex flex-col items-center text-center gap-gutter-sm pt-2">
          <div className="inline-flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-md bg-primary flex items-center justify-center text-on-primary">
              <Images className="w-[22px] h-[22px]" aria-hidden="true" />
            </div>
            <h1 className="font-headline text-display-lg-mobile md:text-display-lg text-on-surface tracking-tight">
              TripVault
            </h1>
          </div>
          <p className="font-body text-body-md text-on-surface-variant text-pretty max-w-md">
            Private trip photos shared with a secret code.
          </p>
        </header>

        {!isSupabaseConfigured && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-md bg-surface-container border border-outline-variant px-4 py-3 text-on-surface-variant"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden="true" />
            <p className="font-body text-body-sm">
              Supabase environment variables are not set. Copy{' '}
              <code className="font-mono text-mono-code text-primary">.env.example</code> to{' '}
              <code className="font-mono text-mono-code text-primary">.env</code> and add your project credentials before creating or joining an album.
            </p>
          </div>
        )}

        {/* Two Distinct Entry Cards */}
        <section
          aria-label="Album entry options"
          className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg md:gap-gutter-xl items-stretch"
        >
          {/* Card A: Create Trip Album */}
          <article className="bg-surface-container-low border border-outline-variant rounded-lg p-gutter-xl flex flex-col justify-between gap-gutter-xl h-full">
            <div className="flex flex-col gap-gutter-lg">
              <header className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-md bg-primary-tint border border-outline-variant flex items-center justify-center text-primary shrink-0">
                  <ImagePlus className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="flex flex-col gap-1">
                  <h2 className="font-headline text-headline-md text-on-surface">
                    Create Trip Album
                  </h2>
                  <p className="font-body text-body-sm text-on-surface-variant text-balance">
                    Start a new shared album and get an instant secret code.
                  </p>
                </div>
              </header>

              <form
                id="create-album-form"
                onSubmit={handleCreateAlbum}
                noValidate
                className="flex flex-col gap-gutter-lg"
              >
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-lg text-on-surface">Trip Name</span>
                  <input
                    id="create-trip-name"
                    type="text"
                    value={tripName}
                    onChange={(event) => {
                      setTripName(event.target.value);
                      if (createErrors.tripName) {
                        setCreateErrors((prev) => ({ ...prev, tripName: '' }));
                      }
                    }}
                    placeholder="e.g., Ooty Trip"
                    disabled={isCreating}
                    autoComplete="off"
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-md bg-surface border text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change disabled:opacity-60 ${
                      createErrors.tripName ? 'border-error' : 'border-outline-variant'
                    }`}
                  />
                  {createErrors.tripName && (
                    <span className="font-body text-body-sm text-error">
                      {createErrors.tripName}
                    </span>
                  )}
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-lg text-on-surface">Your Name</span>
                  <input
                    id="create-your-name"
                    type="text"
                    value={creatorName}
                    onChange={(event) => {
                      setCreatorName(event.target.value);
                      if (createErrors.creatorName) {
                        setCreateErrors((prev) => ({ ...prev, creatorName: '' }));
                      }
                    }}
                    placeholder="e.g., Arun"
                    disabled={isCreating}
                    autoComplete="given-name"
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-md bg-surface border text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change disabled:opacity-60 ${
                      createErrors.creatorName ? 'border-error' : 'border-outline-variant'
                    }`}
                  />
                  {createErrors.creatorName && (
                    <span className="font-body text-body-sm text-error">
                      {createErrors.creatorName}
                    </span>
                  )}
                </label>

                <InlineAlert message={createError} />
              </form>
            </div>

            <footer>
              <button
                type="submit"
                form="create-album-form"
                disabled={isCreating}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 active:scale-[0.98] transition-colors transition-transform duration-state-change ease-state-change disabled:opacity-70 disabled:cursor-not-allowed disabled:active:scale-100"
              >
                {isCreating && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                )}
                <span>{isCreating ? 'Creating Album...' : 'Create Album'}</span>
              </button>
            </footer>
          </article>

          {/* Card B: Join with Secret Code */}
          <article className="bg-surface border border-outline-variant rounded-lg p-gutter-xl flex flex-col justify-between gap-gutter-xl h-full">
            <div className="flex flex-col gap-gutter-lg">
              <header className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-md bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary shrink-0">
                  <KeyRound className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="flex flex-col gap-1">
                  <h2 className="font-headline text-headline-md text-on-surface">
                    Join with Secret Code
                  </h2>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Enter the code shared by your group to view and add photos.
                  </p>
                </div>
              </header>

              <form
                id="join-album-form"
                onSubmit={handleJoinAlbum}
                noValidate
                className="flex flex-col gap-gutter-lg"
              >
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-lg text-on-surface">Secret Code</span>
                  <div className="relative flex items-center">
                    <KeyRound
                      className="w-[18px] h-[18px] text-on-surface-variant absolute left-3.5 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="join-secret-code"
                      type="text"
                      value={secretCode}
                      onChange={(event) => {
                        setSecretCode(event.target.value.toUpperCase());
                        if (joinErrors.secretCode) {
                          setJoinErrors((prev) => ({ ...prev, secretCode: '' }));
                        }
                      }}
                      placeholder="e.g., OOTY4829"
                      maxLength={8}
                      disabled={isJoining}
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      className={`w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-md bg-surface border font-mono text-mono-code uppercase text-on-surface placeholder:font-body placeholder:normal-case placeholder:text-body-md placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change disabled:opacity-60 ${
                        joinErrors.secretCode ? 'border-error' : 'border-outline-variant'
                      }`}
                    />
                  </div>
                  {joinErrors.secretCode && (
                    <span className="font-body text-body-sm text-error">
                      {joinErrors.secretCode}
                    </span>
                  )}
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-lg text-on-surface">Your Name</span>
                  <input
                    id="join-your-name"
                    type="text"
                    value={joinerName}
                    onChange={(event) => {
                      setJoinerName(event.target.value);
                      if (joinErrors.joinerName) {
                        setJoinErrors((prev) => ({ ...prev, joinerName: '' }));
                      }
                    }}
                    placeholder="e.g., Priya"
                    disabled={isJoining}
                    autoComplete="given-name"
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-md bg-surface border text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change disabled:opacity-60 ${
                      joinErrors.joinerName ? 'border-error' : 'border-outline-variant'
                    }`}
                  />
                  {joinErrors.joinerName && (
                    <span className="font-body text-body-sm text-error">
                      {joinErrors.joinerName}
                    </span>
                  )}
                </label>

                <InlineAlert message={joinError} />
              </form>
            </div>

            <footer>
              <button
                type="submit"
                form="join-album-form"
                disabled={isJoining}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-md bg-surface border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 active:scale-[0.98] transition-colors transition-transform duration-state-change ease-state-change disabled:opacity-70 disabled:cursor-not-allowed disabled:active:scale-100"
              >
                {isJoining && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                )}
                <span>{isJoining ? 'Joining Album...' : 'Join Album'}</span>
              </button>
            </footer>
          </article>
        </section>
      </main>

      <footer className="w-full max-w-4xl mx-auto px-gutter-lg pb-gutter-xl text-center">
        <p className="font-body text-body-sm text-on-surface-variant">
          No account or password needed. Photos stay private to anyone with the code.
        </p>
      </footer>
    </div>
  );
}
