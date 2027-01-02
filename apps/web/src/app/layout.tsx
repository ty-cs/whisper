import type { Metadata } from 'next';
import { JetBrains_Mono } from 'next/font/google';
import './globals.css';
import Link from 'next/link';
import { Toaster } from 'sonner';
import { AnimatedTitle } from '@/components/animated-title';
import { CipherWall } from '@/components/cipher-wall';
import { Icon } from '@/components/icon';
import { Providers } from '@/components/providers';

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
});

export const metadata: Metadata = {
  title: 'WHISPER | Anonymous E2EE secret sharing',
  description: 'End-to-End Encrypted Secrets.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={jetbrainsMono.variable}>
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
            <Link href="/faq" className="text-action">
              How it works
            </Link>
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
            <a href="https://github.com/ty-cs/whisper" className="text-action">
              Source
            </a>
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
