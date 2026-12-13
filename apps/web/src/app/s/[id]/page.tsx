'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import type { GetSecretResponse } from '@whisper/core';
import {
  base58ToUint8,
  decryptPayload,
  deriveKeyFromPassword,
  type WhisperPayload,
} from '@whisper/crypto';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { deleteSecret, getSecret } from '@/lib/api';
import { EXPIRED_SENTINEL, formatTimeLeft } from '@/lib/format-time-left';

export default function ViewSecretPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const id = resolvedParams.id;
  const router = useRouter();

  const [decryptedPayload, setDecryptedPayload] =
    useState<WhisperPayload | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [decryptionError, setDecryptionError] = useState('');
  const [timeLeft, setTimeLeft] = useState('');

  // 0. Read the decryption key from the URL fragment once, then strip it from
  // the address bar so it doesn't linger in the tab's URL, session history or
  // restored tabs. null = not read yet, '' = no key in the URL.
  const [urlKey, setUrlKey] = useState<string | null>(null);
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (hash) {
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search,
      );
    }
    // Keep a key read on an earlier run (React Strict Mode runs effects twice).
    setUrlKey((prev) => prev || hash);
  }, []);

  // 1. Fetch the encrypted payload — only once we have a key, so a link
  // without one (or a reload after the key was stripped) never uses up a view.
  const {
    data: payload,
    status,
    error: fetchError,
  } = useQuery({
    queryKey: ['secret', id],
    queryFn: () => getSecret(id),
    enabled: !!urlKey,
    retry: false, // Don't retry 404s for destroyed secrets
  });

  // 2. Delete Mutation
  const deleteMutation = useMutation({
    mutationFn: () => deleteSecret(id),
    onSuccess: () => {
      toast.success('SECRET_DESTROYED');
      router.push('/');
    },
    onError: () => {
      toast.error('FAILED_TO_DESTROY');
      router.push('/');
    },
  });

  const [isDecrypting, setIsDecrypting] = useState(false);
  const hasAutoDecrypted = useRef(false);

  // 3. Decrypt Handler
  const handleDecrypt = useCallback(
    async (payloadData: GetSecretResponse, pass: string) => {
      setIsDecrypting(true);
      setDecryptionError('');
      try {
        if (!urlKey) throw new Error('Encryption key not found in URL.');

        const urlKeyBytes = base58ToUint8(urlKey);
        let finalKey = urlKeyBytes;

        if (payloadData.hasPassword) {
          if (!pass) throw new Error('Password is required.');
          finalKey = await deriveKeyFromPassword(pass, urlKeyBytes);
        }

        const result = await decryptPayload(
          { ciphertext: payloadData.ciphertext, iv: payloadData.iv },
          finalKey,
        );
        setDecryptedPayload(result);
      } catch (err) {
        console.error('[onError] Decryption error:', err);
        const message = err instanceof Error ? err.message : '';
        const name = err instanceof Error ? err.name : '';
        const isAuthError =
          name === 'OperationError' ||
          message.includes('password') ||
          message.includes('key');

        if (isAuthError) {
          setDecryptionError(
            'Decryption failed. Incorrect password or invalid key.',
          );
        } else {
          setDecryptionError('Decryption failed.');
        }
      } finally {
        setIsDecrypting(false);
      }
    },
    [urlKey],
  );

  // Auto-decrypt if no password is required
  useEffect(() => {
    if (payload && !payload.hasPassword && !hasAutoDecrypted.current) {
      hasAutoDecrypted.current = true;
      handleDecrypt(payload, '');
    }
  }, [payload, handleDecrypt]);

  useEffect(() => {
    if (!payload?.expiresAt) return;
    const expiresAt = payload.expiresAt;
    setTimeLeft(formatTimeLeft(expiresAt));
    const interval = setInterval(() => {
      const newTimeLeft = formatTimeLeft(expiresAt);
      setTimeLeft(newTimeLeft);
      if (newTimeLeft === EXPIRED_SENTINEL) {
        clearInterval(interval);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [payload?.expiresAt]);

  // Create object URL for image preview and revoke on cleanup (Fix 1)
  useEffect(() => {
    if (
      decryptedPayload?.type === 'file' &&
      decryptedPayload.mimeType.startsWith('image/')
    ) {
      const blob = new Blob(
        [
          decryptedPayload.data.buffer.slice(
            decryptedPayload.data.byteOffset,
            decryptedPayload.data.byteOffset + decryptedPayload.data.byteLength,
          ) as ArrayBuffer,
        ],
        {
          type: decryptedPayload.mimeType,
        },
      );
      const url = URL.createObjectURL(blob);
      setImageUrl(url);
      return () => {
        URL.revokeObjectURL(url);
      };
    }
    setImageUrl(null);
  }, [decryptedPayload]);

  if (urlKey === '') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center animate-fade-in w-full max-w-xl mx-auto font-mono">
        <div className="w-full text-center space-y-6 flex flex-col items-center px-4">
          <div className="w-16 h-16 flex items-center justify-center mb-2">
            <span className="text-red-500 font-bold text-4xl">!</span>
          </div>
          <h2 className="text-xl font-bold tracking-widest uppercase text-red-500">
            FATAL: DECRYPTION FAILED
          </h2>
          <p className="text-[var(--muted-fg)] text-sm max-w-sm uppercase">
            Decryption key not found in the URL. The key is removed from the
            address bar once the page opens, so reloading won&apos;t work — open
            the original link again.
          </p>
          <Link href="/" className="term-btn w-full mt-4">
            &gt; RETURN_TO_BASE
          </Link>
        </div>
      </div>
    );
  }

  if (status === 'pending') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center animate-fade-in font-mono">
        <div className="flex flex-col items-center gap-6 px-4">
          <span className="w-8 h-8 border-2 border-[var(--foreground)] border-t-[var(--background)] rounded-full animate-spin"></span>
          <h2 className="text-sm font-bold tracking-widest uppercase text-[var(--foreground)] flex items-center gap-2">
            <span className="animate-blink">&gt;</span> DECRYPTING_VAULT...
          </h2>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center animate-fade-in w-full max-w-xl mx-auto font-mono">
        <div className="w-full text-center space-y-6 flex flex-col items-center px-4">
          <div className="w-16 h-16 flex items-center justify-center mb-2">
            <span className="text-red-500 font-bold text-4xl">!</span>
          </div>
          <h2 className="text-xl font-bold tracking-widest uppercase text-red-500">
            FATAL: ACCESS DENIED
          </h2>
          <p className="text-[var(--muted-fg)] text-sm max-w-sm uppercase">
            {fetchError?.message || 'Secret not found or destroyed.'}
          </p>
          <Link href="/" className="term-btn w-full mt-4">
            &gt; RETURN_TO_BASE
          </Link>
        </div>
      </div>
    );
  }

  // status === 'success': payload is guaranteed defined

  if (decryptedPayload) {
    const isDestroyed =
      payload.burnAfterReading ||
      (payload.maxViews > 0 && payload.viewCount >= payload.maxViews) ||
      timeLeft === EXPIRED_SENTINEL;

    const handleDownload = (fp: Extract<WhisperPayload, { type: 'file' }>) => {
      const blob = new Blob(
        [
          fp.data.buffer.slice(
            fp.data.byteOffset,
            fp.data.byteOffset + fp.data.byteLength,
          ) as ArrayBuffer,
        ],
        {
          type: fp.mimeType,
        },
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fp.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    };

    return (
      <div className="flex-1 flex flex-col animate-fade-in w-full font-mono">
        <div className="w-full flex-1 flex flex-col relative space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--muted)] pb-4 animate-fade-in-up delay-300">
            <h2 className="text-sm font-bold tracking-widest uppercase text-[var(--foreground)] flex items-center gap-2">
              <span className="animate-blink">&gt;</span> DECRYPTED
            </h2>
            <div className="flex items-center gap-2 pr-2 sm:pr-0">
              {isDestroyed ? (
                <span className="px-3 py-1 bg-[var(--background)] border border-red-500 text-red-500 text-[10px] font-bold tracking-widest uppercase animate-blink">
                  DESTROYED
                </span>
              ) : timeLeft ? (
                <span className="px-3 py-1 bg-[var(--background)] border border-[var(--muted)] text-[var(--muted-fg)] text-[10px] font-bold tracking-widest uppercase">
                  TTL: {timeLeft}
                </span>
              ) : null}
            </div>
          </div>

          {decryptedPayload.type === 'text' ? (
            <textarea
              readOnly
              value={decryptedPayload.text}
              className="w-full bg-transparent border border-[var(--border)] outline-none p-6 flex-1 min-h-[350px] resize-none leading-relaxed text-[var(--foreground)] text-sm sm:text-base animate-fade-in-up delay-400"
            />
          ) : decryptedPayload.mimeType.startsWith('image/') ? (
            <div className="border border-[var(--border)] animate-fade-in-up delay-400">
              <div className="bg-[var(--muted)]/20 px-4 py-2.5 border-b border-[var(--border)] text-[10px] font-bold tracking-widest text-[var(--muted-fg)] uppercase">
                [ FILE: {decryptedPayload.name} ·{' '}
                {(decryptedPayload.data.length / 1024).toFixed(1)} KB ·{' '}
                {decryptedPayload.mimeType} ]
              </div>
              <div className="flex items-center justify-center p-6">
                {imageUrl && (
                  <img
                    src={imageUrl}
                    alt={decryptedPayload.name}
                    className="max-w-full max-h-[60vh] object-contain"
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="border border-[var(--border)] animate-fade-in-up delay-400">
              <div className="bg-[var(--muted)]/20 px-4 py-2.5 border-b border-[var(--border)] text-[10px] font-bold tracking-widest text-[var(--muted-fg)] uppercase">
                [ FILE: {decryptedPayload.name} ·{' '}
                {(decryptedPayload.data.length / 1024).toFixed(1)} KB ·{' '}
                {decryptedPayload.mimeType} ]
              </div>
              <div className="flex flex-col items-center justify-center gap-3 p-12">
                <span className="text-4xl opacity-30">📄</span>
                <p className="text-sm font-bold text-[var(--foreground)]">
                  {decryptedPayload.name}
                </p>
                <p className="text-[10px] text-[var(--muted-fg)] uppercase tracking-wide">
                  {(decryptedPayload.data.length / 1024).toFixed(1)} KB ·{' '}
                  {decryptedPayload.mimeType}
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row justify-end gap-4 pt-4 border-t border-[var(--muted)] animate-fade-in-up delay-500">
            {decryptedPayload.type === 'text' ? (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(decryptedPayload.text);
                  toast.success('COPIED_TO_CLIPBOARD');
                }}
                className="term-btn w-full sm:w-auto text-sm py-3 px-6 flex items-center justify-center gap-2 group/btn">
                <span className="group-hover/btn:translate-x-1 transition-transform">
                  -&gt;
                </span>{' '}
                COPY_CONTENTS
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleDownload(decryptedPayload)}
                className="term-btn w-full sm:w-auto text-sm py-3 px-6 flex items-center justify-center gap-2 group/btn">
                <span className="group-hover/btn:translate-x-1 transition-transform">
                  -&gt;
                </span>{' '}
                DOWNLOAD_FILE
              </button>
            )}

            {isDestroyed ? (
              <Link
                href="/"
                className="term-btn w-full sm:w-auto text-sm py-3 px-6 text-center flex items-center justify-center gap-2 group/btn">
                <span className="group-hover/btn:translate-x-1 transition-transform">
                  -&gt;
                </span>{' '}
                RETURN_TO_BASE
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => deleteMutation.mutate()}
                disabled={deleteMutation.isPending}
                className="term-btn w-full sm:w-auto text-sm py-3 px-6 text-center !text-red-500 !border-red-500 hover:!bg-red-500 hover:!text-[#050505] flex items-center justify-center gap-2 group/btn disabled:opacity-50 disabled:cursor-not-allowed">
                <span className="group-hover/btn:translate-x-1 transition-transform">
                  -&gt;
                </span>{' '}
                {deleteMutation.isPending
                  ? 'DESTROYING...'
                  : 'DESTROY_AND_LEAVE'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (payload.hasPassword) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center animate-fade-in w-full max-w-md mx-auto font-mono">
        <div className="w-full space-y-8 flex flex-col items-center text-center px-4">
          <div className="w-16 h-16 flex items-center justify-center mb-2 border border-[var(--border)] rounded-none">
            <span className="text-xl text-[var(--foreground)]">🔒</span>
          </div>
          <h2 className="text-xl font-bold tracking-widest uppercase text-[var(--foreground)]">
            SECURE_VAULT_FOUND
          </h2>
          <p className="text-[var(--muted-fg)] text-xs uppercase block tracking-widest">
            SECONDARY PASSPHRASE REQUIRED.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleDecrypt(payload, password);
            }}
            className="space-y-6 w-full mt-4">
            <input
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (decryptionError) setDecryptionError('');
              }}
              className="term-input text-center text-xl tracking-widest border border-[var(--muted)] hover:border-[var(--foreground)] focus:border-[var(--foreground)] py-3 px-4 w-full appearance-none outline-none"
              placeholder="********"
              disabled={isDecrypting}
            />

            {!!decryptionError && (
              <div className="p-3 border border-red-500 text-red-500 text-sm font-medium animate-fade-in uppercase tracking-widest">
                FATAL: {decryptionError}
              </div>
            )}

            <button
              type="submit"
              className="term-btn-primary w-full flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed group transition-all duration-100 ease-in-out active:scale-[0.99]"
              disabled={isDecrypting || !password}>
              {isDecrypting ? (
                <span className="animate-blink">DECRYPTING...</span>
              ) : (
                <>
                  <span className="group-hover:translate-x-1 transition-transform">
                    -&gt;
                  </span>{' '}
                  UNLOCK_VAULT
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (decryptionError) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center animate-fade-in w-full max-w-xl mx-auto font-mono">
        <div className="w-full text-center space-y-6 flex flex-col items-center px-4">
          <div className="w-16 h-16 flex items-center justify-center mb-2">
            <span className="text-red-500 font-bold text-4xl">!</span>
          </div>
          <h2 className="text-xl font-bold tracking-widest uppercase text-red-500">
            FATAL: DECRYPTION FAILED
          </h2>
          <p className="text-[var(--muted-fg)] text-sm max-w-sm uppercase">
            {decryptionError}
          </p>
          <Link href="/" className="term-btn w-full mt-4">
            &gt; RETURN_TO_BASE
          </Link>
        </div>
      </div>
    );
  }

  // Auto-decryption in progress (no password required)
  return (
    <div className="flex-1 flex flex-col items-center justify-center animate-fade-in font-mono">
      <div className="flex flex-col items-center gap-6 px-4">
        <span className="w-8 h-8 border-2 border-[var(--foreground)] border-t-[var(--background)] rounded-full animate-spin"></span>
        <h2 className="text-sm font-bold tracking-widest uppercase text-[var(--foreground)] flex items-center gap-2">
          <span className="animate-blink">&gt;</span> DECRYPTING_VAULT...
        </h2>
      </div>
    </div>
  );
}
