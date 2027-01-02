import { useState } from 'react';
import { Icon } from '@/components/icon';

/**
 * A plain text input that hides its letters. With type="password", password
 * managers take the page for a login and offer to fill in the secret.
 */
export function PasswordField({
  value,
  onChange,
  placeholder,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled: boolean;
}) {
  const [isShown, setIsShown] = useState(false);

  return (
    <div className="flex h-12 bg-control outline-accent has-[input:focus-visible]:outline-2 sm:w-101">
      <input
        id="lock"
        type="text"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className={`min-w-0 flex-1 px-3.5 outline-none placeholder:text-dim ${isShown || !value ? '' : 'masked'}`}
      />
      <button
        type="button"
        aria-label={isShown ? 'Hide password' : 'Show password'}
        onClick={() => setIsShown(!isShown)}
        className="flex w-12 cursor-pointer items-center justify-center text-dim hover:text-foreground">
        <Icon name={isShown ? 'eyeOff' : 'eye'} />
      </button>
    </div>
  );
}
