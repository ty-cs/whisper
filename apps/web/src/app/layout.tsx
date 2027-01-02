import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono } from 'next/font/google';
import localFont from 'next/font/local';
import './globals.css';
import Link from 'next/link';
import { Toaster } from 'sonner';
import { AnimatedTitle } from '@/components/animated-title';
import { CipherWall } from '@/components/cipher-wall';
import { Icon } from '@/components/icon';
import { NavLink } from '@/components/nav-link';
import { Providers } from '@/components/providers';
import { ServerStatus } from '@/components/server-status';

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
});

// Draws every character as a dot, as wide as a JetBrains Mono letter.
const dots = localFont({
  src: '../fonts/dots.woff2',
  variable: '--font-dots',
  display: 'block',
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: 'WHISPER | Anonymous E2EE secret sharing',
  description: 'End-to-End Encrypted Secrets.',
};

export const viewport: Viewport = { themeColor: '#08080a' };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${jetbrainsMono.variable} ${dots.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <CipherWall />
        <Providers>
          <header className="relative flex items-center justify-between overflow-x-clip border-b border-line bg-background px-5 py-1 sm:px-10">
            <Link
              href="/"
              aria-label="Whisper"
              className="flex h-12 items-center">
              <AnimatedTitle />
            </Link>
            <NavLink href="/faq">How it works</NavLink>
          </header>
          {children}
          <footer className="relative mt-auto flex items-center justify-between border-t border-line bg-background px-5 text-sm text-dim sm:px-10">
            <p className="flex items-center gap-2">
              <Icon name="lock" className="size-4 text-accent" />
              <span>
                End-to-end encrypted
                <span className="hidden sm:inline">
                  . Keys never reach the server.
                </span>
              </span>
            </p>
            <div className="flex items-center gap-5 sm:gap-8">
              <ServerStatus />
              <a
                href="https://github.com/ty-cs/whisper"
                className="text-action">
                Source
              </a>
            </div>
          </footer>
          <Toaster
            position="bottom-center"
            toastOptions={{
              unstyled: true,
              classNames: {
                toast:
                  'w-full border border-line bg-surface px-5 py-4 text-foreground',
              },
            }}
          />
        </Providers>
      </body>
    </html>
  );
}
