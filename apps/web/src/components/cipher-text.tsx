'use client';

import { useEffect, useState } from 'react';
import { fakeCipher } from '@/lib/cipher';

const FRAMES = 20;
const FRAME_MS = 50;
// Only what fits on screen is worth animating.
const MAX_CHARS = 400;

/** Turns text into cipher, and keeps shuffling until it's unmounted. */
export function EncryptingText({ text }: { text: string }) {
  const plain = text.slice(0, MAX_CHARS);
  const [shown, setShown] = useState(plain);

  useEffect(() => {
    let frame = 0;
    const timer = setInterval(() => {
      frame = Math.min(frame + 1, FRAMES / 2);
      const cut = Math.round((plain.length * frame) / (FRAMES / 2));
      setShown(fakeCipher(cut) + plain.slice(cut));
    }, FRAME_MS);
    return () => clearInterval(timer);
  }, [plain]);

  return <span aria-hidden="true">{shown}</span>;
}

/** Resolves cipher into text, then calls onDone. */
export function DecryptingText({
  text,
  onDone,
}: {
  text: string;
  onDone: () => void;
}) {
  const [shown, setShown] = useState({ plain: '', noise: '' });

  useEffect(() => {
    const plain = text.slice(0, MAX_CHARS);
    let frame = 0;
    const timer = setInterval(() => {
      frame++;
      if (frame > FRAMES) {
        clearInterval(timer);
        onDone();
        return;
      }
      setShown({
        plain: plain.slice(0, Math.round((plain.length * frame) / FRAMES)),
        noise: fakeCipher(Math.round(180 * (1 - frame / FRAMES))),
      });
    }, FRAME_MS);
    return () => clearInterval(timer);
  }, [text, onDone]);

  return (
    <span aria-hidden="true">
      {shown.plain}
      <span className="text-faint">{shown.noise}</span>
    </span>
  );
}
