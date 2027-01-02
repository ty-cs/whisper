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
import { AmountInput, Choices, Setting } from '@/components/choices';
import { EncryptingText } from '@/components/cipher-text';
import { CopyButton } from '@/components/copy-button';
import { Facts } from '@/components/facts';
import { Icon } from '@/components/icon';
import { PasswordField } from '@/components/password-field';
import { createSecret, deleteSecret } from '@/lib/api';
import { prefersReducedMotion } from '@/lib/cipher';
import { focusOnMount } from '@/lib/focus';
import {
  isValidExpiry,
  isValidOpens,
  nameExpiry,
  nameOpens,
  UNITS,
  type Unit,
} from '@/lib/limits';
import { pulseWall } from '@/lib/wall';

// Files are base64-encoded twice (envelope, then ciphertext), which adds 78%.
// 2.4 MB is the most that fits Vercel's default 4.5 MB request body limit.
const MAX_FILE_MB = 2.4;
const MAX_TEXT_KB = 700;
// Long enough to see the text turn into cipher.
const MIN_ENCRYPTING_MS = 700;

// 0 means no limit.
const OPENS = [
  { value: 1, label: 'Once' },
  { value: 5, label: '5×' },
  { value: 10, label: '10×' },
  { value: 0, label: 'No limit' },
].map((option) => ({ ...option, name: nameOpens(option.value) }));

const EXPIRIES = ['5m', '1h', '24h', '7d', '30d'].map((value) => ({
  value,
  label: value,
  name: nameExpiry(value),
}));

interface Created {
  id: string;
  /** The link up to the key, and the key with its leading #. */
  address: string;
  key: string;
}

function Tab({
  isSelected,
  ...props
}: { isSelected: boolean } & React.ComponentProps<'button'>) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      className="-mb-px min-h-11 cursor-pointer border-b border-transparent px-4 text-dim hover:text-foreground disabled:cursor-not-allowed aria-pressed:border-accent aria-pressed:text-accent"
      {...props}
    />
  );
}

const formatSize = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

export default function Home() {
  const [mode, setMode] = useState<'text' | 'file'>('text');
  const [text, setText] = useState('');
  const [chosenFile, setChosenFile] = useState<File | null>(null);
  const file = mode === 'file' ? chosenFile : null;
  const [isDragging, setIsDragging] = useState(false);
  const [presetOpens, setPresetOpens] = useState(1);
  const [presetExpiry, setPresetExpiry] = useState('24h');
  // These stay null until the custom choice is picked.
  const [customOpens, setCustomOpens] = useState<string | null>(null);
  const [customExpiry, setCustomExpiry] = useState<string | null>(null);
  const [expiryUnit, setExpiryUnit] = useState<Unit>('d');
  const [password, setPassword] = useState('');
  const [inputError, setInputError] = useState('');
  const [created, setCreated] = useState<Created | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const areOpensValid = customOpens === null || isValidOpens(customOpens);
  const isExpiryValid =
    customExpiry === null || isValidExpiry(customExpiry, expiryUnit);
  const maxViews = customOpens === null ? presetOpens : Number(customOpens);
  const expiresIn =
    customExpiry === null
      ? presetExpiry
      : `${Number(customExpiry)}${expiryUnit}`;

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
    onSuccess: (result) => {
      pulseWall();
      setCreated(result);
    },
  });

  const startOver = () => {
    setCreated(null);
    setMode('text');
    setText('');
    setChosenFile(null);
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
    return (
      <main key="created" className="page page-enter">
        <div>
          <h1 ref={focusOnMount} tabIndex={-1} className="page-title">
            Your link is ready
          </h1>
          <p className="page-lead">
            {maxViews === 1
              ? 'Send it to one person. It stops working after they open it.'
              : maxViews
                ? `It can be opened ${nameOpens(maxViews)}, then it’s deleted.`
                : 'It works until it expires.'}
          </p>
        </div>
        <div className="card">
          <div className="flex flex-col sm:flex-row">
            <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-5">
              <p data-testid="share-url" className="break-all select-all">
                <span className="text-dim">{created.address}</span>
                <span className="text-accent">{created.key}</span>
              </p>
              <p className="mt-2 mb-4 text-sm text-balance text-dim">
                The bright part is the key. The server never gets it.
              </p>
              <div className="mt-auto flex gap-2">
                <CopyButton text={url} label="Copy link" />
                {typeof navigator.share === 'function' && (
                  <button
                    type="button"
                    aria-label="Share"
                    className="flex size-14 cursor-pointer items-center justify-center border border-line hover:border-accent"
                    // Rejects when the person closes the share sheet.
                    onClick={() => navigator.share({ url }).catch(() => {})}>
                    <Icon name="share" />
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-4 border-t border-line p-4 sm:w-1/3 sm:flex-col sm:gap-3 sm:border-t-0 sm:border-l sm:p-5">
              <div className="bg-foreground p-3">
                <QRCodeSVG
                  value={url}
                  title="QR code for the link"
                  level="M"
                  bgColor="#f1f1f3"
                  fgColor="#08080a"
                  className="size-33 sm:size-40"
                />
              </div>
              <p className="text-dim sm:text-sm">Scan with a phone</p>
            </div>
          </div>
          <Facts
            opens={nameOpens(maxViews)}
            expires={nameExpiry(expiresIn)}
            password={password ? 'Needed' : 'None'}
          />
        </div>
        {password && (
          <p className="text-dim">Send the password in a different message.</p>
        )}
        <div className="flex gap-8">
          <button type="button" className="text-action" onClick={startOver}>
            <Icon name="plus" />
            New secret
          </button>
          <button
            type="button"
            className="text-action text-danger"
            disabled={deleteMutation.isPending}
            onClick={() => deleteMutation.mutate(created.id)}>
            <Icon name="trash" />
            Delete
          </button>
        </div>
      </main>
    );
  }

  const isPending = createMutation.isPending;
  const canSubmit =
    !isPending &&
    areOpensValid &&
    isExpiryValid &&
    (mode === 'file' ? file !== null : text.trim() !== '');

  const opensFlag =
    maxViews === 0
      ? ''
      : maxViews === 1
        ? ' --burn'
        : ` --max-views ${maxViews}`;

  const changeMode = (next: typeof mode) => {
    setInputError('');
    setMode(next);
  };

  const chooseFile = (chosen: File | undefined) => {
    if (!chosen) return;
    setMode('file');
    if (chosen.size > MAX_FILE_MB * 1024 * 1024) {
      setInputError(`That file is too big. The limit is ${MAX_FILE_MB} MB.`);
      return;
    }
    setInputError('');
    setChosenFile(chosen);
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
    <main key="write" className="page page-enter">
      <div>
        <h1 className="page-title">Share a secret that deletes itself</h1>
        <p className="page-lead hidden sm:block">
          It’s encrypted in your browser. Only the link can open it.
        </p>
      </div>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit();
        }}>
        <section
          aria-label="Secret"
          className="card"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            // Moving onto something inside the card isn't leaving it.
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setIsDragging(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (!isPending) chooseFile(e.dataTransfer.files[0]);
          }}>
          <div className="flex border-b border-line">
            <Tab
              isSelected={mode === 'text'}
              disabled={isPending}
              onClick={() => changeMode('text')}>
              Text
            </Tab>
            <Tab
              isSelected={mode === 'file'}
              disabled={isPending}
              onClick={() => changeMode('file')}>
              File
            </Tab>
          </div>
          <div className="relative flex h-32 sm:h-[clamp(8.5rem,100vh-42rem,16rem)]">
            {isDragging && (
              <p className="pointer-events-none absolute inset-0 flex items-center justify-center gap-3 bg-control text-accent">
                <Icon name="file" />
                Drop it here
              </p>
            )}
            {mode === 'file' ? (
              file ? (
                <div className="flex min-w-0 flex-1 items-center gap-3 px-4">
                  <Icon name="file" className="size-6 text-dim" />
                  <p className="min-w-0 flex-1 truncate">{file.name}</p>
                  <button
                    type="button"
                    className="text-action"
                    disabled={isPending}
                    onClick={() => setChosenFile(null)}>
                    Remove
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="m-3 flex flex-1 cursor-pointer items-center justify-center gap-3 border border-dashed border-faint hover:border-accent"
                  onClick={() => fileInputRef.current?.click()}>
                  <Icon name="file" />
                  <span className="sm:hidden">Choose a file</span>
                  <span className="hidden sm:inline">
                    Drop a file here, or choose one
                  </span>
                </button>
              )
            ) : isPending ? (
              <p className="min-w-0 flex-1 overflow-hidden px-4 py-3.5 whitespace-pre-wrap wrap-anywhere">
                <EncryptingText text={text} />
              </p>
            ) : (
              <textarea
                id="text"
                autoComplete="off"
                aria-label="Your secret"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setInputError('');
                }}
                placeholder="Type or paste your secret"
                className="min-w-0 flex-1 resize-none px-4 py-3.5 caret-accent outline-none placeholder:text-dim"
              />
            )}
          </div>
          <div className="card-bar border-t">
            <span>
              {mode === 'text'
                ? `${text.length.toLocaleString('en')} ${text.length === 1 ? 'character' : 'characters'}`
                : file
                  ? formatSize(file.size)
                  : 'No file yet'}
            </span>
            <span>
              Up to{' '}
              {mode === 'text' ? `${MAX_TEXT_KB} KB` : `${MAX_FILE_MB} MB`}
            </span>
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
        </section>

        <div className="flex flex-col gap-2.5 sm:gap-2">
          <Choices
            label="Opens"
            options={OPENS}
            value={presetOpens}
            onChange={(value) => {
              setPresetOpens(value);
              setCustomOpens(null);
            }}
            isCustom={customOpens !== null}
            onCustom={() => setCustomOpens('3')}
            custom={
              <>
                <AmountInput
                  label="Number of opens"
                  value={customOpens ?? ''}
                  onChange={setCustomOpens}
                  isValid={areOpensValid}
                />
                <span aria-hidden="true" className="text-sm sm:text-base">
                  {Number(customOpens) === 1 ? 'time' : 'times'}
                </span>
              </>
            }
            disabled={isPending}
          />
          <Choices
            label="Expires"
            options={EXPIRIES}
            value={presetExpiry}
            onChange={(value) => {
              setPresetExpiry(value);
              setCustomExpiry(null);
            }}
            isCustom={customExpiry !== null}
            onCustom={() => setCustomExpiry('3')}
            custom={
              <>
                <AmountInput
                  label="Time until it expires"
                  value={customExpiry ?? ''}
                  onChange={setCustomExpiry}
                  isValid={isExpiryValid}
                />
                <select
                  aria-label="Unit of time"
                  value={expiryUnit}
                  onChange={(e) => setExpiryUnit(e.target.value as Unit)}
                  className="min-h-10 cursor-pointer bg-accent focus-visible:outline-background">
                  {Object.entries(UNITS).map(([unit, { label }]) => (
                    <option key={unit} value={unit}>
                      {label}
                    </option>
                  ))}
                </select>
              </>
            }
            disabled={isPending}
          />
          <Setting
            label={
              <label htmlFor="lock" className="setting-label">
                Password
              </label>
            }>
            <PasswordField
              value={password}
              onChange={setPassword}
              placeholder="Optional"
              disabled={isPending}
            />
          </Setting>
        </div>

        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <div>
          <button type="submit" className="btn w-full" disabled={!canSubmit}>
            <Icon name="lock" />
            {isPending ? 'Encrypting' : 'Encrypt and get link'}
          </button>
          <p
            id="limits"
            aria-live="polite"
            className="mt-2.5 text-center text-sm text-balance text-dim">
            {!areOpensValid ? (
              <span className="text-danger">
                Choose from 1 to 10,000 opens.
              </span>
            ) : !isExpiryValid ? (
              <span className="text-danger">
                Choose an expiry from 5 minutes to 30 days.
              </span>
            ) : (
              <>
                <span className="inline-block">
                  {maxViews === 0
                    ? 'Opens any number of times.'
                    : `Opens ${nameOpens(maxViews).toLowerCase()}, then it’s deleted.`}
                </span>{' '}
                <span className="inline-block">
                  Expires in {nameExpiry(expiresIn)}.
                </span>
              </>
            )}
          </p>
        </div>

        <p
          className={`hidden gap-4 text-sm text-dim sm:flex ${areOpensValid && isExpiryValid ? '' : 'invisible'}`}>
          In your terminal
          <code className="text-foreground">
            $ whisper create{opensFlag} --expires {expiresIn}
            {password && ' --password ***'}
          </code>
        </p>
      </form>
    </main>
  );
}
