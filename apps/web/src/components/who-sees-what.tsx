'use client';

import { useState } from 'react';

const ID = '/s/AbCdEfGh';
const KEY = '3mK9xQvZpL…';
const SECRET = 'Dinner is at 8, not 7.';

const VIEWERS = [
  {
    name: 'You',
    secret: SECRET,
    key: KEY,
    link: `${ID}#${KEY}`,
    summary:
      'Your browser makes the key and encrypts the secret before anything is sent.',
  },
  {
    name: 'Server',
    secret: 'q7RkT2mVx9LpWc4…',
    key: null,
    link: ID,
    summary:
      'The server holds text it can’t read. Browsers never send the part of a link after the #.',
  },
  {
    name: 'Them',
    secret: SECRET,
    key: KEY,
    link: `${ID}#${KEY}`,
    summary: 'The key in the link decrypts the secret in their browser.',
  },
];

/** Shows what each side can read of the same secret. */
export function WhoSeesWhat() {
  const [selected, setSelected] = useState(1);
  const viewer = VIEWERS[selected];

  return (
    <div className="card">
      <fieldset className="choices m-3 mb-0 bg-background">
        <legend className="sr-only">Who is looking</legend>
        {VIEWERS.map(({ name }, i) => (
          <button
            key={name}
            type="button"
            aria-pressed={i === selected}
            onClick={() => setSelected(i)}
            className="choice flex-1">
            {name}
          </button>
        ))}
      </fieldset>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 p-4 sm:gap-x-16">
        <dt className="text-dim">Secret</dt>
        <dd className="wrap-anywhere">{viewer.secret}</dd>
        <dt className="text-dim">Key</dt>
        <dd className={viewer.key ? 'wrap-anywhere' : 'text-dim'}>
          {viewer.key ?? 'Never sent'}
        </dd>
        <dt className="text-dim">Link</dt>
        <dd className="wrap-anywhere">{viewer.link}</dd>
      </dl>
      <p
        aria-live="polite"
        className="min-h-24 border-t border-line px-4 py-3 text-dim sm:min-h-18">
        {viewer.summary}
      </p>
    </div>
  );
}
