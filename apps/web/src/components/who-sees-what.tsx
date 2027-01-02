'use client';

import { Fragment, useEffect, useState } from 'react';
import { Icon, type IconName } from '@/components/icon';
import { fakeCipher, prefersReducedMotion } from '@/lib/cipher';

const ID = '/s/AbCdEfGh';
const KEY = '#3mK9xQvZpL…';
const SECRET = 'Dinner is at 8, not 7.';
const FRAMES = 10;
const FRAME_MS = 35;

interface Viewer {
  name: string;
  icon: IconName;
  canRead: boolean;
  summary: string;
}

const VIEWERS: Viewer[] = [
  {
    name: 'You',
    icon: 'pen',
    canRead: true,
    summary:
      'Your browser makes the key and encrypts the secret before anything is sent.',
  },
  {
    name: 'Server',
    icon: 'server',
    canRead: false,
    summary:
      'The server holds text it can’t read. Browsers never send the part of a link after the #.',
  },
  {
    name: 'Them',
    icon: 'eye',
    canRead: true,
    summary: 'The key in the link decrypts the secret in their browser.',
  },
];

/** Shows text, turning the previous text into it through cipher. */
function MorphingText({ text }: { text: string }) {
  const [shown, setShown] = useState(text);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setShown(text);
      return;
    }
    let frame = 0;
    const timer = setInterval(() => {
      frame++;
      const cut = Math.round((text.length * frame) / FRAMES);
      setShown(text.slice(0, cut) + fakeCipher(text.length - cut));
      if (frame === FRAMES) clearInterval(timer);
    }, FRAME_MS);
    return () => clearInterval(timer);
  }, [text]);

  return shown;
}

function Row({
  label,
  isKnown,
  children,
}: {
  label: string;
  isKnown: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-13 items-center gap-4 border-b border-line/60 px-4">
      <dt className="w-16 shrink-0 text-dim sm:w-28">{label}</dt>
      <dd
        className={`min-w-0 flex-1 wrap-anywhere ${isKnown ? '' : 'text-faint'}`}>
        {children}
      </dd>
      <dd className="flex items-center text-sm text-dim">
        <Icon
          name={isKnown ? 'eye' : 'eyeOff'}
          className={`size-4.5 ${isKnown ? 'text-accent' : 'text-faint'}`}
        />
        <span className="sr-only sm:not-sr-only sm:ml-2.5 sm:w-24">
          {isKnown ? 'Can read' : 'Can’t read'}
        </span>
      </dd>
    </div>
  );
}

/** Shows what each side can read of the same secret. */
export function WhoSeesWhat() {
  const [selected, setSelected] = useState(1);
  const { canRead, summary } = VIEWERS[selected];

  return (
    <div className="card">
      <fieldset className="flex items-center border-b border-line p-3">
        <legend className="sr-only">Who is looking</legend>
        {VIEWERS.map(({ name, icon }, i) => (
          <Fragment key={name}>
            {i > 0 && (
              <span
                aria-hidden="true"
                className="w-3 border-t border-dashed border-faint sm:w-10"
              />
            )}
            <button
              type="button"
              aria-pressed={i === selected}
              onClick={() => setSelected(i)}
              className="choice flex min-h-12 flex-1 items-center justify-center gap-2.5 not-aria-pressed:bg-control">
              <Icon name={icon} className="size-4.5" />
              {name}
            </button>
          </Fragment>
        ))}
      </fieldset>
      <dl>
        <Row label="Secret" isKnown={canRead}>
          <MorphingText text={canRead ? SECRET : 'q7RkT2mVx9LpWc4sNd83'} />
        </Row>
        <Row label="Key" isKnown={canRead}>
          {canRead ? KEY.slice(1) : 'Never sent'}
        </Row>
        <Row label="Link" isKnown>
          {ID}
          {canRead && <span className="text-accent">{KEY}</span>}
        </Row>
      </dl>
      <p
        aria-live="polite"
        className="min-h-24 px-4 py-3.5 text-dim sm:min-h-19">
        {summary}
      </p>
    </div>
  );
}
