'use client';

import { useEffect, useState } from 'react';
import { fakeCipher, prefersReducedMotion } from '@/lib/cipher';

const LENGTH = 450;
const ERASED = '·';
const ERASED_PER_TICK = 14;
const TICK_MS = 50;

/** Ciphertext that's erased letter by letter until only dots are left. */
export function VanishingCipher() {
  const [chars, setChars] = useState<string[]>([]);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setChars(Array(LENGTH).fill(ERASED));
      return;
    }
    const current = [...fakeCipher(LENGTH)];
    const left = current.map((_, i) => i);
    setChars([...current]);
    const timer = setInterval(() => {
      for (let i = 0; i < ERASED_PER_TICK && left.length; i++) {
        const [index] = left.splice(Math.floor(Math.random() * left.length), 1);
        current[index] = ERASED;
      }
      setChars([...current]);
      if (!left.length) clearInterval(timer);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <p
      aria-hidden="true"
      className="m-4 h-36 overflow-hidden wrap-anywhere text-faint">
      {chars.join('')}
    </p>
  );
}
