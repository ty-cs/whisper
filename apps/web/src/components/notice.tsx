import Link from 'next/link';
import { Icon, type IconName } from '@/components/icon';

/** A screen with a message and a way out. */
export function Notice({
  title,
  icon,
  lead,
  children,
  action,
}: {
  title: string;
  icon: IconName;
  lead: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <main className="page">
      <h1 className="page-title">{title}</h1>
      <div className="pt-1 pb-3">
        <Icon name={icon} className="size-8 text-dim" />
        <p className="mt-4">{lead}</p>
        <p className="mt-1.5 text-dim">{children}</p>
      </div>
      {action ?? (
        <Link href="/" className="btn">
          Write a secret
        </Link>
      )}
    </main>
  );
}
