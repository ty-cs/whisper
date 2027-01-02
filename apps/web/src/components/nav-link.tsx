'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** A link in the header that shows when you're on its page. */
export function NavLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  const isCurrent = usePathname() === href;
  return (
    <Link
      href={href}
      aria-current={isCurrent ? 'page' : undefined}
      className="text-action aria-[current=page]:text-accent">
      {children}
    </Link>
  );
}
