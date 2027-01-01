'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import type { GetSecretMetaResponse, GetSecretResponse } from '@whisper/core';
import {
  base58ToUint8,
  decryptPayload,
  deriveKeyFromPassword,
  type WhisperPayload,
} from '@whisper/crypto';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useCallback, useEffect, useEffectEvent, useState } from 'react';
import { toast } from 'sonner';
import { DecryptingText } from '@/components/cipher-text';
import { CopyButton } from '@/components/copy-button';
import { ApiError, deleteSecret, getSecret, getSecretMeta } from '@/lib/api';
import { fakeCipher, prefersReducedMotion } from '@/lib/cipher';
import { describeTimeLeft } from '@/lib/time-left';

type FilePayload = Extract<WhisperPayload, { type: 'file' }>;

const isGone = (error: unknown) =>
  error instanceof ApiError && error.status === 404;

/** Reads the key from the link, or returns null if it's missing or cut off. */
function readUrlKey(): Uint8Array | null {
  try {
    const key = base58ToUint8(window.location.hash.slice(1));
    return key.length === 32 ? key : null;
  } catch {
    return null;
  }
}

function toBlob(file: FilePayload) {
  return new Blob([new Uint8Array(file.data)], { type: file.mimeType });
}

function describeViews({ maxViews, viewCount }: GetSecretMetaResponse) {
  if (!maxViews) return '';
  if (maxViews === 1) return 'You can open it once. ';
  const left = maxViews - viewCount;
  return left === 1
    ? 'It can be opened one more time. '
    : `It can be opened ${left} more times. `;
}

/** A screen with a message and a way out. */
function Notice({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <main className="page gap-6">
      <h1 className="page-title">{title}</h1>
      <p className="text-dim">{children}</p>
      <div className="mt-auto flex flex-col sm:mt-2">
        {action ?? (
          <Link href="/" className="btn">
            Write a secret
          </Link>
        )}
      </div>
    </main>
  );
}

function Key({ children }: { children: string }) {
  return (
    <kbd className="ml-3 hidden font-mono pointer-fine:inline">{children}</kbd>
  );
}

function GoneNotice() {
  return (
    <Notice title="This secret is gone">
      It was already opened, or it expired. Whisper keeps no copy, so ask the
      sender for a new link.
    </Notice>
  );
}

function FileView({ file }: { file: FilePayload }) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file.mimeType.startsWith('image/')) return;
    const url = URL.createObjectURL(toBlob(file));
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <div className="flex flex-col gap-4">
      <p className="wrap-anywhere">
        {file.name}{' '}
        <span className="whitespace-nowrap text-dim">
          {(file.data.length / 1024).toFixed(1)} KB
        </span>
      </p>
      {imageUrl && (
        <img
          src={imageUrl}
          alt={file.name}
          className="max-h-[60vh] max-w-full self-start object-contain"
        />
      )}
    </div>
  );
}

function download(file: FilePayload) {
  const url = URL.createObjectURL(toBlob(file));
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export default function ViewSecretPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();

  const [password, setPassword] = useState('');
  const [declined, setDeclined] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [cipher] = useState(() => fakeCipher(330));
  // Fetching uses up a view, so the ciphertext is kept for another try at the
  // password.
  const [fetched, setFetched] = useState<GetSecretResponse | null>(null);

  const meta = useQuery({
    queryKey: ['secret-meta', id],
    queryFn: () => getSecretMeta(id),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

  const openMutation = useMutation({
    mutationFn: async () => {
      const urlKey = readUrlKey();
      if (!urlKey) throw new Error('The link has no key.');
      const secret = fetched ?? (await getSecret(id));
      setFetched(secret);
      const payload = await decryptPayload(
        { ciphertext: secret.ciphertext, iv: secret.iv },
        secret.hasPassword
          ? await deriveKeyFromPassword(password, urlKey)
          : urlKey,
      );
      return { secret, payload };
    },
    onSuccess: ({ payload }) => {
      if (payload.type === 'file' || prefersReducedMotion()) setRevealed(true);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteSecret(id),
    onSuccess: () => {
      toast('Secret deleted');
      router.push('/');
    },
    onError: () => toast("Couldn't delete it. It may already be gone."),
  });

  // Keeps the time left current.
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const needsPassword = !!meta.data?.hasPassword;
  const opened = openMutation.data;
  const canOpen =
    !!meta.data &&
    !opened &&
    !openMutation.isPending &&
    (!needsPassword || password !== '');

  const onShortcut = useEffectEvent((e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.target instanceof HTMLInputElement) return;
    if (!canOpen || needsPassword || !readUrlKey()) return;
    if (e.key === 'y') openMutation.mutate();
    if (e.key === 'n' && !fetched) setDeclined(true);
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onShortcut(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const finishReveal = useCallback(() => setRevealed(true), []);

  if (meta.isPending) {
    return (
      <main className="page">
        <p role="status" className="text-dim">
          Looking for the secret
        </p>
      </main>
    );
  }

  if (opened) {
    const { secret, payload } = opened;
    const timeLeft = describeTimeLeft(secret.expiresAt);
    const isDeleted =
      secret.burnAfterReading ||
      (secret.maxViews > 0 && secret.viewCount >= secret.maxViews) ||
      !timeLeft;

    return (
      <main className="page gap-6">
        <h1 aria-live="polite" className="page-title">
          {!revealed ? 'Opening' : isDeleted ? 'Opened and deleted' : 'Opened'}
        </h1>
        {payload.type === 'file' ? (
          <FileView file={payload} />
        ) : (
          <div className="min-h-30 whitespace-pre-wrap wrap-anywhere">
            {revealed ? (
              <p data-testid="secret-text">{payload.text}</p>
            ) : (
              <DecryptingText text={payload.text} onDone={finishReveal} />
            )}
          </div>
        )}
        {revealed && (
          <div className="mt-auto flex flex-col gap-5 sm:mt-0">
            <p className="text-dim">
              {isDeleted
                ? 'This is the only copy left. Save it before you close this page.'
                : `The link still works. It expires in ${timeLeft}.`}
            </p>
            {payload.type === 'file' ? (
              <button
                type="button"
                className="btn"
                onClick={() => download(payload)}>
                Download
              </button>
            ) : (
              <div className="flex">
                <CopyButton text={payload.text} label="Copy" />
              </div>
            )}
            <div className="flex gap-8">
              <Link href="/" className="text-action">
                Send a secret back
              </Link>
              {!isDeleted && (
                <button
                  type="button"
                  className="text-action text-danger"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate()}>
                  Delete it now
                </button>
              )}
            </div>
          </div>
        )}
      </main>
    );
  }

  // Once the ciphertext is here, it can be unlocked whatever the server says.
  // Reconnecting asks the server again, for example.
  const metaError = fetched ? null : meta.error;
  if (metaError && !isGone(metaError)) {
    return (
      <Notice
        title="Couldn't reach Whisper"
        action={
          <button type="button" className="btn" onClick={() => meta.refetch()}>
            Try again
          </button>
        }>
        The secret hasn&apos;t been opened. Check your connection and try again.
      </Notice>
    );
  }

  // The secret can expire, or be opened by someone else, while we ask.
  const timeLeft = meta.data && describeTimeLeft(meta.data.expiresAt);
  if (
    !meta.data ||
    metaError ||
    isGone(openMutation.error) ||
    (!timeLeft && !fetched && !openMutation.isPending)
  ) {
    return <GoneNotice />;
  }

  if (!readUrlKey()) {
    return (
      <Notice title="This link is incomplete">
        The part after the # is missing or cut off, and the secret can&apos;t be
        opened without it. Nothing was opened, so ask the sender for the whole
        link.
      </Notice>
    );
  }

  const decryptFailed =
    openMutation.isError && openMutation.error.name === 'OperationError';
  if (decryptFailed && !needsPassword) {
    return (
      <Notice title="Couldn't decrypt this secret">
        The key in the link doesn&apos;t match. Ask the sender for a new link.
      </Notice>
    );
  }

  return (
    <main className="page gap-6">
      <h1 aria-live="polite" className="page-title">
        {openMutation.isPending ? 'Opening' : 'A secret for you'}
      </h1>
      <p
        aria-hidden="true"
        className="h-30 overflow-hidden wrap-anywhere text-faint">
        {cipher}
      </p>
      <form
        className="mt-auto flex flex-col gap-5 sm:mt-0"
        onSubmit={(e) => {
          e.preventDefault();
          if (canOpen) openMutation.mutate();
        }}>
        {openMutation.isError ? (
          <p role="alert" className="text-danger">
            {decryptFailed
              ? 'Wrong password. Keep this page open and try again.'
              : "Couldn't open it. Check your connection and try again."}
          </p>
        ) : (
          <p aria-live="polite" className="text-dim">
            {fetched
              ? 'Keep this page open until the secret is unlocked.'
              : declined
                ? 'Not opened. The link still works until it expires.'
                : `${describeViews(meta.data)}It expires in ${timeLeft}.`}
          </p>
        )}
        {needsPassword && (
          <div className="flex items-center border-b border-line">
            <label htmlFor="password" className="w-26 shrink-0 text-dim">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="off"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (openMutation.isError) openMutation.reset();
              }}
              disabled={openMutation.isPending}
              className="field"
            />
          </div>
        )}
        <div className="flex gap-2">
          <button type="submit" className="btn flex-[2]" disabled={!canOpen}>
            Open it
            {!needsPassword && <Key>y</Key>}
          </button>
          {!fetched && (
            <button
              type="button"
              className="btn-quiet flex-1"
              disabled={openMutation.isPending}
              onClick={() => setDeclined(true)}>
              Not yet
              {!needsPassword && <Key>n</Key>}
            </button>
          )}
        </div>
      </form>
    </main>
  );
}
