import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'WHISPER | How it works',
  description:
    'How Whisper works — E2EE, zero-knowledge architecture, and security model.',
};

const faqs = [
  {
    label: 'What is Whisper?',
    content: (
      <>
        <p>
          Whisper is an anonymous, end-to-end encrypted (E2EE) secret sharing
          tool. You paste a secret, get a one-time URL, and share it. The
          recipient opens the URL and sees the plaintext. No accounts, no
          tracking, no logs.
        </p>
        <p className="mt-3 text-dim">
          Secrets expire automatically (5 minutes to 30 days) and by default can
          only be opened once. The server never sees the decryption key.
        </p>
      </>
    ),
  },
  {
    label: 'How does it work?',
    content: (
      <>
        <p className="mb-4">
          Encryption happens entirely in your browser before anything leaves
          your device.
        </p>
        <pre className="text-xs leading-relaxed text-dim overflow-x-auto">
          {`  YOU (BROWSER)                    SERVER
  ─────────────                    ──────
  plaintext
      │
      ▼
  AES-256-GCM encrypt ──ciphertext──▶ store(id, ciphertext)
  + random key (32B)
      │
      ▼
  share URL:
  https://host/s/<id>#<key>
                  │      │
                  │      └── fragment: NEVER sent to server
                  └───────── path: server only sees the ID`}
        </pre>
        <p className="mt-4 mb-3">When the recipient opens the URL:</p>
        <pre className="text-xs leading-relaxed text-dim overflow-x-auto">
          {`  RECIPIENT (BROWSER)              SERVER
  ───────────────────              ──────
  visit URL with #fragment
      │
  choose "Open it"
      │
      ├─── GET /api/secrets/<id> ──▶ return ciphertext
      │
      ▼
  AES-256-GCM decrypt
  (key from #fragment,
   never left browser)
      │
      ▼
  plaintext shown
  (optionally burned on server)`}
        </pre>
      </>
    ),
  },
  {
    label: 'Is it safe?',
    content: (
      <>
        <p>
          Yes, within the threat model. Whisper uses AES-256-GCM — authenticated
          encryption with a 256-bit key — which is the same algorithm used by
          banks and governments. The key never touches the server.
        </p>
        <p className="mt-3 text-dim">
          What you must trust: the code running in your browser. If the page
          itself is compromised (e.g. a supply-chain attack on the JS bundle),
          all bets are off. For the highest assurance, review the source and
          self-host.
        </p>
        <p className="mt-3 text-dim">
          What you do NOT need to trust: the server operator, the network, TLS
          certificates, or Redis storage — none of these can recover your
          plaintext.
        </p>
      </>
    ),
  },
  {
    label: 'What does the server know?',
    content: (
      <>
        <p>The server stores only:</p>
        <ul className="mt-3 space-y-1 text-dim ml-4">
          <li>
            <span className="text-foreground">ciphertext</span> — the encrypted
            blob (unreadable without the key)
          </li>
          <li>
            <span className="text-foreground">iv</span> — the 12-byte
            initialization vector (public, needed for decryption)
          </li>
          <li>
            <span className="text-foreground">expiresAt</span> — expiration
            timestamp
          </li>
          <li>
            <span className="text-foreground">burnAfterReading</span> — boolean
            flag
          </li>
          <li>
            <span className="text-foreground">maxViews</span> — optional view
            limit
          </li>
        </ul>
        <p className="mt-3 text-dim">
          No IP addresses are logged. No content is readable. The decryption key
          is never transmitted to the server.
        </p>
      </>
    ),
  },
  {
    label: 'The part after the #',
    content: (
      <>
        <p className="mb-4">The shareable URL has a precise structure:</p>
        <pre className="text-xs leading-relaxed text-dim overflow-x-auto">
          {`  https://whisper.example.com/s/AbCdEfGh#3mK9xQvZpL...
  ─────────────────────────── ─────────── ────────────
        domain                   path        fragment
     (reaches server)          secret ID    base58
                                (server     AES key
                                 stores    (browser
                              ciphertext)    only)`}
        </pre>
        <p className="mt-4 text-dim">
          The <span className="text-foreground">#fragment</span> (hash) portion
          of a URL is a browser-side concept. By HTTP specification, browsers
          never include the fragment in requests sent to a server. This is what
          makes Whisper zero-knowledge: the key physically cannot reach the
          server over normal HTTP.
        </p>
      </>
    ),
  },
  {
    label: 'Secrets that open once',
    content: (
      <>
        <p>
          When a secret opens once, the server deletes the ciphertext
          immediately after the first successful retrieval. Visiting the link
          doesn&apos;t retrieve it: the page asks first, so link previews and
          stray taps don&apos;t use it up.
        </p>
        <p className="mt-3 text-dim">
          Note: &quot;first retrieval&quot; means the first HTTP GET that
          returns a 200 — not the first successful decryption. A network-level
          attacker who intercepts the ciphertext before the recipient could burn
          it. This is an inherent limitation of any server-side burn mechanism.
        </p>
        <p className="mt-3 text-dim">
          For extra protection, add a password too.
        </p>
      </>
    ),
  },
  {
    label: 'Passwords',
    content: (
      <>
        <p>
          Optionally add a password when creating a secret. The random URL key
          (in the fragment) is used as the PBKDF2 salt; the password is the
          PBKDF2 input. Together they derive the AES-256-GCM encryption key
          (SHA-256, 600,000 iterations). The plaintext is encrypted directly
          with this derived key — there is no separate key-wrapping step.
        </p>
        <p className="mt-3 text-dim">
          The server never sees the password or derived key. The recipient must
          enter the correct password in their browser; it is combined with the
          URL key to rederive the encryption key. Share the password through a
          separate channel (e.g., a phone call) for maximum security.
        </p>
        <p className="mt-3 text-dim">
          Without the password, the URL key alone is insufficient to decrypt the
          secret.
        </p>
      </>
    ),
  },
  {
    label: 'Technical details',
    content: (
      <>
        <div className="space-y-2">
          {[
            [
              'Algorithm',
              'AES-256-GCM (authenticated encryption, 256-bit key, 12-byte IV)',
            ],
            [
              'Key generation',
              'crypto.getRandomValues() via Web Crypto API (CSPRNG)',
            ],
            ['Key encoding', 'Base58 (Bitcoin alphabet) in URL fragment'],
            ['Key size', '32 bytes = 256 bits'],
            ['IV size', '12 bytes (96 bits, GCM standard)'],
            [
              'Password KDF',
              'PBKDF2-SHA-256, 600,000 iterations; URL key (32 bytes) used as salt',
            ],
            ['Storage backend', 'Upstash Redis via HTTP (server-side)'],
            [
              'CLI interop',
              'Go CLI uses identical AES-256-GCM + Base58 + PBKDF2 key derivation',
            ],
            [
              'Runtime',
              'Web Crypto API — browsers, Node 20+, Cloudflare Workers, Vercel Edge',
            ],
          ].map(([key, val]) => (
            <div key={key} className="flex flex-col sm:flex-row sm:gap-4">
              <span className="text-foreground shrink-0 sm:w-40">{key}</span>
              <span className="text-dim">{val}</span>
            </div>
          ))}
        </div>
        <p className="mt-4 text-dim">
          The TypeScript crypto library (
          <code className="text-foreground">@whisper/crypto</code>) and Go
          implementation (
          <code className="text-foreground">internal/crypto</code>) are
          cross-compatible. Both use the same AES-256-GCM algorithm, key format,
          and password KDF (PBKDF2-SHA-256, URL key as salt).
        </p>
      </>
    ),
  },
  {
    label: 'Limits and trust',
    content: (
      <>
        <p className="mb-3">Things Whisper protects against:</p>
        <ul className="space-y-1 text-dim ml-4 mb-4">
          <li>✓ Server operator reading your secrets</li>
          <li>✓ Database breaches exposing plaintext</li>
          <li>✓ Network interception of the decryption key</li>
          <li>✓ Passive surveillance of stored data</li>
        </ul>
        <p className="mb-3">Things Whisper does NOT protect against:</p>
        <ul className="space-y-1 text-dim ml-4">
          <li>✗ A compromised browser or OS on your device</li>
          <li>✗ A malicious JavaScript bundle served from the host</li>
          <li>✗ Screen recording or shoulder surfing</li>
          <li>✗ The recipient sharing the secret after reading it</li>
          <li>✗ Timing attacks to determine when a secret was accessed</li>
        </ul>
        <p className="mt-4 text-dim">
          For maximum trust: review the source code, verify the deployed bundle,
          and self-host. The architecture is intentionally simple — there is no
          server-side logic that could leak keys.
        </p>
      </>
    ),
  },
];

export default function FaqPage() {
  return (
    <main className="page gap-12">
      <h1 className="page-title">How it works</h1>
      {faqs.map((faq) => (
        <section key={faq.label}>
          <h2 className="mb-4">{faq.label}</h2>
          <div className="text-sm leading-relaxed text-dim">{faq.content}</div>
        </section>
      ))}
    </main>
  );
}
