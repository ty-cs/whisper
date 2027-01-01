import type { Metadata } from 'next';
import { JetBrains_Mono } from 'next/font/google';
import localFont from 'next/font/local';
import './globals.css';
import Link from 'next/link';
import { Toaster } from 'sonner';
import { AnimatedTitle } from '@/components/animated-title';
import { Providers } from '@/components/providers';

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
});

// Google's subsets of JetBrains Mono leave out line-drawing characters, so the
// diagrams would take them from a font with other widths and fall out of line.
const monoSymbols = localFont({
  src: './fonts/jetbrains-mono-symbols.woff2',
  variable: '--font-mono-symbols',
  adjustFontFallback: false,
  preload: false,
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
    <html
      lang="en"
      className={`${jetbrainsMono.variable} ${monoSymbols.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <Providers>
          <header className="flex items-center justify-between overflow-x-clip px-5 py-2 sm:px-10">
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
          <Toaster
            position="bottom-center"
            toastOptions={{
              unstyled: true,
              classNames: {
                toast:
                  'w-full border border-line bg-background px-5 py-4 text-foreground',
              },
            }}
          />
        </Providers>
      </body>
    </html>
  );
}
