'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@/components/icon';
import { fakeCipher, prefersReducedMotion } from '@/lib/cipher';

const LENGTH = 450;
const SHUFFLE_MS = 80;
const SHUFFLED_PER_TICK = 24;

/** Stands in for the secret. Shuffles while there's something to wait for. */
export function EncryptedCard({
  status,
  isBusy,
  isShort = false,
  children,
}: {
  status: string;
  isBusy: boolean;
  isShort?: boolean;
  children?: React.ReactNode;
}) {
  const [cipher, setCipher] = useState('');

  // Random text can't be rendered on the server, so it's filled in here.
  useEffect(() => setCipher(fakeCipher(LENGTH)), []);

  useEffect(() => {
    if (!isBusy || prefersReducedMotion()) return;
    const timer = setInterval(() => {
      setCipher((current) => {
        const chars = [...current];
        for (const char of fakeCipher(SHUFFLED_PER_TICK)) {
          chars[Math.floor(Math.random() * LENGTH)] = char;
        }
        return chars.join('');
      });
    }, SHUFFLE_MS);
    return () => clearInterval(timer);
  }, [isBusy]);

  return (
    <div className="card">
      <div className="card-bar border-b">
        <span className="flex items-center gap-2.5">
          {isBusy ? (
            <Spinner />
          ) : (
            <Icon name="lock" className="size-4.5 text-accent" />
          )}
          <span role="status">{status}</span>
        </span>
        <span>Text or file</span>
      </div>
      <p
        aria-hidden="true"
        className={`m-4 overflow-hidden wrap-anywhere text-faint ${isShort ? 'h-24' : 'h-36'}`}>
        {cipher}
      </p>
      {children}
    </div>
  );
}

export function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="size-4.5 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
    />
  );
}
