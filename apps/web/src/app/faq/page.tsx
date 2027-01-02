import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/icon';
import { WhoSeesWhat } from '@/components/who-sees-what';

export const metadata: Metadata = {
  title: 'WHISPER | How it works',
  description:
    'How Whisper works — E2EE, zero-knowledge architecture, and security model.',
};

const DETAILS = [
  ['Encryption', 'AES-256-GCM, with a 12-byte IV'],
  ['Key', '32 random bytes from Web Crypto, Base58 in the link'],
  ['Password', 'PBKDF2-SHA-256, 600,000 iterations, salted with the key'],
  ['Storage', 'Upstash Redis'],
  ['CLI', 'The Go CLI uses the same format, so links work in both'],
];

const QUESTIONS = [
  {
    question: 'Is it safe?',
    answer:
      'The server, the network and the database never get what they’d need to read your secret. You do have to trust the code running in your browser. For the most assurance, review the source and host it yourself.',
  },
  {
    question: 'What does the server know?',
    answer:
      'The encrypted text, when it expires, how many times it can be opened, and whether it has a password. It can’t read the secret.',
  },
  {
    question: 'When is it deleted?',
    answer:
      'After its last view, or when it expires. A view counts once the encrypted text is sent to a browser, even if the password is then wrong. Visiting the link doesn’t count: the page asks first, so link previews don’t use it up.',
  },
  {
    question: 'What does a password add?',
    answer:
      'Someone who gets the link still can’t read the secret. The password never reaches the server. Send it in a different message.',
  },
  {
    question: 'What can’t it stop?',
    answer:
      'A device that’s already compromised, a tampered copy of this site, or a person who shares what they read.',
  },
];

export default function FaqPage() {
  return (
    <main className="page page-enter">
      <div>
        <h1 className="page-title">How it works</h1>
        <p className="page-lead">
          Pick a side to see what it can read of the same secret.
        </p>
      </div>
      <WhoSeesWhat />

      <section className="mt-6">
        <h2 className="section-title">Questions</h2>
        {QUESTIONS.map(({ question, answer }, i) => (
          <details
            key={question}
            name="questions"
            open={i === 0}
            className="question group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 group-open:text-accent hover:text-accent [&::-webkit-details-marker]:hidden">
              {question}
              <Icon
                name="plus"
                className="size-4.5 text-dim transition-transform duration-200 group-open:rotate-45 group-open:text-accent motion-reduce:transition-none"
              />
            </summary>
            <p className="max-w-[62ch] pb-5 text-dim">{answer}</p>
          </details>
        ))}
      </section>

      <section className="mt-6">
        <h2 className="section-title">Under the hood</h2>
        <dl>
          {DETAILS.map(([name, value]) => (
            <div
              key={name}
              className="border-b border-line/60 py-3.5 sm:flex sm:gap-4">
              <dt className="shrink-0 text-dim sm:w-32">{name}</dt>
              <dd className="max-sm:mt-0.5">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Link href="/" className="btn mt-4">
        <Icon name="lock" />
        Write a secret
      </Link>
    </main>
  );
}
