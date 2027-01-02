'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@/components/icon';

const LABELS = {
  copied: 'Copied',
  failed: "Couldn't copy. Select the text instead",
};

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [result, setResult] = useState<keyof typeof LABELS | null>(null);

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), 2500);
    return () => clearTimeout(timer);
  }, [result]);

  return (
    <button
      type="button"
      className="btn flex-1"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setResult('copied');
        } catch {
          setResult('failed');
        }
      }}>
      <Icon name={result === 'copied' ? 'check' : 'clipboard'} />
      <span aria-live="polite">{result ? LABELS[result] : label}</span>
    </button>
  );
}
