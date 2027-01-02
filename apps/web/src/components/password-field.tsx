import { useState } from 'react';
import { Icon } from '@/components/icon';

export function PasswordField({
  value,
  onChange,
  placeholder,
  autoComplete,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete: string;
  disabled: boolean;
}) {
  const [isShown, setIsShown] = useState(false);

  return (
    <div className="flex h-12 rounded-md bg-control sm:w-101">
      <input
        id="password"
        type={isShown ? 'text' : 'password'}
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className="min-w-0 flex-1 rounded-md px-3.5 placeholder:text-dim"
      />
      <button
        type="button"
        aria-label={isShown ? 'Hide password' : 'Show password'}
        onClick={() => setIsShown(!isShown)}
        className="flex w-12 cursor-pointer items-center justify-center rounded-md text-dim hover:text-foreground">
        <Icon name={isShown ? 'eyeOff' : 'eye'} />
      </button>
    </div>
  );
}
