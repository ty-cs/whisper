'use client';

import { useMutation } from '@tanstack/react-query';
import {
  deriveKeyFromPassword,
  encryptPayload,
  generateKey,
  uint8ToBase58,
  type WhisperPayload,
} from '@whisper/crypto';
import { QRCodeSVG } from 'qrcode.react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { EncryptingText } from '@/components/cipher-text';
import { CopyButton } from '@/components/copy-button';
import { createSecret, deleteSecret } from '@/lib/api';
import { prefersReducedMotion } from '@/lib/cipher';

// Files are base64-encoded twice (envelope, then ciphertext), which adds 78%.
// 2.4 MB is the most that fits Vercel's default 4.5 MB request body limit.
const MAX_FILE_MB = 2.4;
const MAX_TEXT_KB = 700;
// Long enough to see the text turn into cipher.
const MIN_ENCRYPTING_MS = 700;

// 0 means no limit.
const VIEWS = [
  { value: 1, label: 'once', name: 'Once', flag: ' --burn' },
  { value: 5, label: '5x', name: '5 times', flag: ' --max-views 5' },
  { value: 10, label: '10x', name: '10 times', flag: ' --max-views 10' },
  { value: 0, label: 'no limit', name: 'No limit', flag: '' },
];

const LIFETIMES = [
  { value: '5m', label: '5m', name: '5 minutes' },
  { value: '1h', label: '1h', name: '1 hour' },
  { value: '24h', label: '24h', name: '24 hours' },
  { value: '7d', label: '7d', name: '7 days' },
  { value: '30d', label: '30d', name: '30 days' },
];

interface Created {
  id: string;
  /** The link up to the key, and the key with its leading #. */
  address: string;
  key: string;
}

function Choices<T extends string | number>({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: { value: T; label: string; name: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled: boolean;
}) {
  return (
    <fieldset className="flex items-center" disabled={disabled}>
      <legend className="float-left w-26 shrink-0 text-dim">{label}</legend>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-label={option.name}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className="group h-12 cursor-pointer pr-5 text-dim hover:text-foreground aria-pressed:text-foreground">
          <span className="border-b border-transparent py-[3px] group-aria-pressed:border-foreground">
            {option.label}
          </span>
        </button>
      ))}
    </fieldset>
  );
}

export default function Home() {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [maxViews, setMaxViews] = useState(1);
  const [expiresIn, setExpiresIn] = useState('24h');
  const [password, setPassword] = useState('');
  const [inputError, setInputError] = useState('');
  const [created, setCreated] = useState<Created | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const views = VIEWS.find((v) => v.value === maxViews) ?? VIEWS[0];
  const lifetime = LIFETIMES.find((l) => l.value === expiresIn) ?? LIFETIMES[2];

  const createMutation = useMutation({
    mutationFn: async (): Promise<Created> => {
      const minWait = new Promise((resolve) =>
        setTimeout(
          resolve,
          file || prefersReducedMotion() ? 0 : MIN_ENCRYPTING_MS,
        ),
      );

      const urlKey = generateKey();
      const encryptionKey = password
        ? await deriveKeyFromPassword(password, urlKey)
        : urlKey;

      const payload: WhisperPayload = file
        ? {
            type: 'file',
            name: file.name,
            mimeType: file.type || 'application/octet-stream',
            data: new Uint8Array(await file.arrayBuffer()),
          }
        : { type: 'text', text };

      const { ciphertext, iv } = await encryptPayload(payload, encryptionKey);
      const { id } = await createSecret({
        ciphertext,
        iv,
        expiresIn,
        burnAfterReading: maxViews === 1,
        maxViews,
        hasPassword: !!password,
      });
      await minWait;

      return {
        id,
        address: `${window.location.origin}/s/${id}`,
        key: `#${uint8ToBase58(urlKey)}`,
      };
    },
    onSuccess: setCreated,
  });

  const startOver = () => {
    setCreated(null);
    setText('');
    setFile(null);
    setPassword('');
    createMutation.reset();
  };

  const deleteMutation = useMutation({
    mutationFn: deleteSecret,
    onSuccess: () => {
      toast('Secret deleted');
      startOver();
    },
    onError: () => toast("Couldn't delete it. It may already be gone."),
  });

  if (created) {
    const url = created.address + created.key;
    const deletion = maxViews
      ? `Deleted after ${maxViews} ${maxViews === 1 ? 'view' : 'views'}, or in ${lifetime.name}.`
      : `Deleted in ${lifetime.name}.`;

    return (
      <main className="page gap-8">
        <h1 className="page-title">Your link is ready</h1>
        <p data-testid="share-url" className="wrap-anywhere">
          <span className="text-dim">{created.address}</span>
          {created.key}
        </p>
        <p className="text-dim">
          The bright part is the key. It never reaches the server.
        </p>
        <div className="flex gap-2">
          <CopyButton text={url} label="Copy link" />
          {typeof navigator.share === 'function' && (
            <button
              type="button"
              className="btn-quiet flex-1"
              // Rejects when the person closes the share sheet.
              onClick={() => navigator.share({ url }).catch(() => {})}>
              Share
            </button>
          )}
        </div>
        <div className="self-start bg-[#fafafa] p-3">
          <QRCodeSVG
            value={url}
            title="QR code for the link"
            level="M"
            bgColor="#fafafa"
            fgColor="#09090b"
            className="size-33 sm:size-49"
          />
        </div>
        <div>
          <p className="text-dim">{deletion}</p>
          {password && (
            <p className="mt-3 text-dim">
              Send the password in a different message.
            </p>
          )}
          <div className="mt-3 flex gap-8">
            <button type="button" className="text-action" onClick={startOver}>
              New secret
            </button>
            <button
              type="button"
              className="text-action text-danger"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate(created.id)}>
              Delete
            </button>
          </div>
        </div>
      </main>
    );
  }

  const isPending = createMutation.isPending;
  const canSubmit = !isPending && (file !== null || text.trim() !== '');

  const chooseFile = (chosen: File | undefined) => {
    if (!chosen) return;
    if (chosen.size > MAX_FILE_MB * 1024 * 1024) {
      setInputError(`That file is too big. The limit is ${MAX_FILE_MB} MB.`);
      return;
    }
    setInputError('');
    setFile(chosen);
  };

  const submit = () => {
    if (!canSubmit) return;
    if (!file && new Blob([text]).size > MAX_TEXT_KB * 1024) {
      setInputError(`That text is too long. The limit is ${MAX_TEXT_KB} KB.`);
      return;
    }
    setInputError('');
    createMutation.mutate();
  };

  const error =
    inputError ||
    (createMutation.isError &&
      `Couldn't create the link. ${createMutation.error.message}`);

  return (
    <main className="page">
      <form
        className="flex flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit();
        }}>
        <h1 className="page-title">Share a secret that deletes itself</h1>

        <section
          aria-label="Secret"
          className={`mt-10 flex min-h-50 flex-1 flex-col sm:min-h-60 sm:flex-none ${isDragging ? 'outline outline-dashed outline-offset-8 outline-dim' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (!isPending) chooseFile(e.dataTransfer.files[0]);
          }}>
          <div className="flex flex-1">
            <span aria-hidden="true" className="w-6 shrink-0">
              &gt;
            </span>
            {file ? (
              <p className="min-w-0 flex-1 wrap-anywhere">
                {file.name}{' '}
                <span className="whitespace-nowrap text-dim">
                  {(file.size / 1024).toFixed(1)} KB
                </span>
              </p>
            ) : isPending ? (
              <p className="min-w-0 flex-1 whitespace-pre-wrap wrap-anywhere">
                <EncryptingText text={text} />
              </p>
            ) : (
              <textarea
                id="text"
                aria-label="Your secret"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setInputError('');
                }}
                placeholder="Type or paste your secret"
                className="min-w-0 flex-1 resize-none p-0 outline-none placeholder:text-dim"
              />
            )}
          </div>
          <input
            id="file-input"
            ref={fileInputRef}
            type="file"
            aria-label="File"
            className="hidden"
            onChange={(e) => {
              chooseFile(e.target.files?.[0]);
              // Lets the same file be chosen again after it's removed.
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className="text-action self-start"
            disabled={isPending}
            onClick={() =>
              file ? setFile(null) : fileInputRef.current?.click()
            }>
            {file ? 'Remove file' : 'Attach a file'}
          </button>
        </section>

        <div className="py-4 sm:py-6">
          <Choices
            label="Opens"
            options={VIEWS}
            value={maxViews}
            onChange={setMaxViews}
            disabled={isPending}
          />
          <Choices
            label="Expires"
            options={LIFETIMES}
            value={expiresIn}
            onChange={setExpiresIn}
            disabled={isPending}
          />
          <div className="flex items-center">
            <label htmlFor="password" className="w-26 shrink-0 text-dim">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="none"
              disabled={isPending}
              className="field"
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="mb-4 text-danger">
            {error}
          </p>
        )}
        <button type="submit" className="btn" disabled={!canSubmit}>
          {isPending ? 'Encrypting' : 'Encrypt and get link'}
        </button>

        <p className="mt-8 hidden text-dim sm:block">
          <span className="sr-only">The same in your terminal: </span>
          <code>
            $ whisper create{views.flag} --expires {expiresIn}
            {password && ' --password ***'}
          </code>
        </p>
      </form>
    </main>
  );
}
