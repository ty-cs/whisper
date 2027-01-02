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
import { use, useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { DecryptingText } from '@/components/cipher-text';
import { CopyButton } from '@/components/copy-button';
import { EncryptedCard, Spinner } from '@/components/encrypted-card';
import { Facts } from '@/components/facts';
import { Icon } from '@/components/icon';
import { Notice } from '@/components/notice';
import { PasswordField } from '@/components/password-field';
import { ApiError, deleteSecret, getSecret, getSecretMeta } from '@/lib/api';
import { prefersReducedMotion } from '@/lib/cipher';
import { focusOnMount } from '@/lib/focus';
import { describeTimeLeft } from '@/lib/time-left';
import { pulseWall } from '@/lib/wall';

// When to say that looking for the secret is taking long.
const SLOW_MS = 5000;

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
  if (!maxViews) return 'No limit';
  const left = maxViews - viewCount;
  return left === 1 ? 'Once' : `${left} times`;
}

function GoneNotice() {
  return (
    <Notice
      title="This secret is gone"
      icon="trash"
      status="Deleted"
      isErased
      lead="It was already opened, or it expired.">
      Whisper keeps no copy. Ask the sender for a new link.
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

  if (!imageUrl) {
    return (
      <p className="flex items-center gap-3 p-4 wrap-anywhere">
        <Icon name="file" className="size-6 text-dim" />
        {file.name}
      </p>
    );
  }
  return (
    <img
      src={imageUrl}
      alt={file.name}
      className="mx-auto max-h-[45vh] max-w-full object-contain p-4"
    />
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
  const [revealed, setRevealed] = useState(false);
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
      pulseWall();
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

  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);

  // Keeps the time left current.
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const isOpening = openMutation.isPending;
  // The secret was used up, but the password was wrong.
  const isRetrying = fetched !== null && !isOpening;
  const needsPassword = !!meta.data?.hasPassword;
  const opened = openMutation.data;
  const canOpen =
    !!meta.data &&
    !opened &&
    !openMutation.isPending &&
    (!needsPassword || password !== '');

  const finishReveal = useCallback(() => setRevealed(true), []);

  if (meta.isPending) {
    return (
      <main className="page">
        <div>
          <h1 className="page-title">Looking for your secret</h1>
          <p className="page-lead">
            {isSlow
              ? 'This is taking longer than usual. Your connection may be slow.'
              : 'Nothing is opened yet.'}
          </p>
        </div>
        <EncryptedCard status="Checking the link" isBusy>
          <Facts opens={null} expires={null} password={null} />
        </EncryptedCard>
        <button type="button" className="btn" disabled>
          <Icon name="eye" />
          Open it
        </button>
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
      <main key="opened" className="page page-enter">
        <h1 ref={focusOnMount} tabIndex={-1} className="page-title">
          Here’s your secret
        </h1>
        <p className="flex gap-3">
          <Icon
            name={isDeleted ? 'trash' : 'link'}
            className="mt-0.5 size-5 text-accent"
          />
          <span>
            {isDeleted ? 'Deleted from the server.' : 'The link still works.'}{' '}
            <span className="text-dim">
              {isDeleted
                ? 'This is the only copy left, so save it before you close this page.'
                : `It expires in ${timeLeft}.`}
            </span>
          </span>
        </p>
        <div className="card">
          <div className="card-bar border-b">
            <span className="min-w-0 truncate">
              {payload.type === 'file' ? payload.name : 'Text'}
            </span>
            <span className="whitespace-nowrap">
              {payload.type === 'file'
                ? `${(payload.data.length / 1024).toFixed(1)} KB`
                : `${payload.text.length.toLocaleString('en')} ${payload.text.length === 1 ? 'character' : 'characters'}`}
            </span>
          </div>
          {payload.type === 'file' ? (
            <FileView file={payload} />
          ) : (
            <div className="min-h-36 p-4 whitespace-pre-wrap wrap-anywhere">
              {revealed ? (
                <p data-testid="secret-text">{payload.text}</p>
              ) : (
                <DecryptingText text={payload.text} onDone={finishReveal} />
              )}
            </div>
          )}
        </div>
        {payload.type === 'file' ? (
          <button
            type="button"
            className="btn"
            onClick={() => download(payload)}>
            <Icon name="download" />
            Download
          </button>
        ) : (
          <div className="flex">
            <CopyButton text={payload.text} label="Copy" />
          </div>
        )}
        <div className="flex gap-8">
          <Link href="/" className="text-action">
            <Icon name="back" />
            Send a secret back
          </Link>
          {!isDeleted && (
            <button
              type="button"
              className="text-action text-danger"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}>
              <Icon name="trash" />
              Delete
            </button>
          )}
        </div>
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
        icon="offline"
        status="No connection"
        lead="The secret hasn’t been opened."
        action={
          <button type="button" className="btn" onClick={() => meta.refetch()}>
            Try again
          </button>
        }>
        Check your connection and try again.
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
      <Notice
        title="This link is incomplete"
        icon="link"
        status="No key"
        lead="The part after the # is missing or cut off.">
        The secret can’t be opened without it. Nothing was opened, so ask the
        sender for the whole link.
      </Notice>
    );
  }

  const decryptFailed =
    openMutation.isError && openMutation.error.name === 'OperationError';
  if (decryptFailed && !needsPassword) {
    return (
      <Notice
        title="Couldn't decrypt this secret"
        icon="lock"
        status="Still encrypted"
        lead="The key in the link doesn’t match.">
        Ask the sender for a new link.
      </Notice>
    );
  }

  return (
    <main className="page">
      <div>
        <h1 className="page-title">Someone sent you a secret</h1>
        <p className="page-lead">
          {isRetrying
            ? 'Keep this page open until the secret is unlocked.'
            : 'It stays closed until you open it.'}
        </p>
      </div>
      <EncryptedCard
        status={
          !isOpening
            ? 'Encrypted'
            : fetched
              ? 'Decrypting'
              : 'Getting the secret'
        }
        isBusy={isOpening}
        isShort={needsPassword}>
        {!isRetrying && (
          <Facts
            opens={describeViews(meta.data)}
            expires={timeLeft ?? 'Now'}
            password={needsPassword ? 'Needed' : 'None'}
          />
        )}
      </EncryptedCard>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (canOpen) openMutation.mutate();
        }}>
        {needsPassword && (
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <label htmlFor="lock" className="setting-label">
              Password
            </label>
            <PasswordField
              value={password}
              onChange={(value) => {
                setPassword(value);
                if (openMutation.isError) openMutation.reset();
              }}
              placeholder="Ask the sender"
              disabled={openMutation.isPending}
            />
          </div>
        )}
        {openMutation.isError && (
          <p role="alert" className="text-danger">
            {decryptFailed
              ? 'Wrong password. Keep this page open and try again.'
              : "Couldn't open it. Check your connection and try again."}
          </p>
        )}
        <button type="submit" className="btn" disabled={!canOpen}>
          {isOpening ? <Spinner /> : <Icon name="eye" />}
          {isOpening ? 'Opening' : 'Open it'}
        </button>
        {!isRetrying && (
          <p className="text-center text-sm text-balance text-dim">
            {meta.data.maxViews === 1 && (
              <span className="inline-block">You can open it once.</span>
            )}{' '}
            <span className="inline-block">
              Not ready? Just close this page.
            </span>
          </p>
        )}
      </form>
    </main>
  );
}
