import type { Metadata } from 'next';
import { JetBrains_Mono } from 'next/font/google';
import './globals.css';
import Link from 'next/link';
import { Toaster } from 'sonner';
import { AnimatedTitle } from '@/components/animated-title';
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
        <Providers>
          <header className="flex items-center justify-between overflow-x-clip px-5 py-2 sm:px-10">
            <Link
              href="/"
              aria-label="Whisper"
              className="flex h-12 items-center">
              <AnimatedTitle />
              <span
                aria-hidden="true"
                className="cursor ml-1 inline-block h-5 w-2.5 bg-foreground"
              />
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
