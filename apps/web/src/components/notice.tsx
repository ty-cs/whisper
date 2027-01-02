import Link from 'next/link';
import { Icon, type IconName } from '@/components/icon';
import { VanishingCipher } from '@/components/vanishing-cipher';

/** A screen with a message and a way out. */
export function Notice({
  title,
  icon,
  status,
  lead,
  isErased = false,
  children,
  action,
}: {
  title: string;
  icon: IconName;
  /** A word or two for the top of the card. */
  status: string;
  lead: string;
  /** Shows ciphertext being erased. */
  isErased?: boolean;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <main key={title} className="page page-enter">
      <div>
        <h1 className="page-title">{title}</h1>
        <p className="page-lead">{lead}</p>
      </div>
      <div className="card">
        <p className="card-bar justify-start gap-2.5 border-b">
          <Icon name={icon} className="size-4.5 text-accent" />
          {status}
        </p>
        {isErased && <VanishingCipher />}
        <p className={`p-4 ${isErased ? 'border-t border-line' : ''}`}>
          {children}
        </p>
      </div>
      {action ?? (
        <Link href="/" className="btn">
          <Icon name="lock" />
          Write a secret
        </Link>
      )}
    </main>
  );
}
