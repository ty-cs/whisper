import { focusOnMount } from '@/lib/focus';

export function Setting({
  label,
  children,
}: {
  label: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
      {label}
      {children}
    </div>
  );
}

/** A row of presets that ends in a custom choice, which turns into `custom`. */
export function Choices<T extends string | number>({
  label,
  options,
  value,
  onChange,
  custom,
  isCustom,
  onCustom,
  disabled,
}: {
  label: string;
  options: { value: T; label: string; name: string }[];
  value: T;
  onChange: (value: T) => void;
  /** The fields that replace the "Custom" button once it's chosen. */
  custom: React.ReactNode;
  isCustom: boolean;
  onCustom: () => void;
  disabled: boolean;
}) {
  return (
    <Setting
      label={
        <span aria-hidden="true" className="setting-label">
          {label}
        </span>
      }>
      <fieldset className="choices sm:w-101" disabled={disabled}>
        <legend className="sr-only">{label}</legend>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-label={option.name}
            aria-pressed={!isCustom && option.value === value}
            onClick={() => onChange(option.value)}
            className="choice flex-auto px-1.5 text-sm min-[375px]:px-2 sm:px-3 sm:text-base">
            {option.label}
          </button>
        ))}
        {isCustom ? (
          <span className="flex flex-auto items-center justify-center gap-1.5 bg-accent px-1.5 text-background min-[375px]:px-2">
            {custom}
          </span>
        ) : (
          <button
            type="button"
            aria-label={`Custom ${label.toLowerCase()}`}
            onClick={onCustom}
            className="choice flex-auto px-1.5 text-sm min-[375px]:px-2 sm:px-3 sm:text-base">
            Custom
          </button>
        )}
      </fieldset>
    </Setting>
  );
}

/** A whole number inside a selected choice. It grows with what's typed. */
export function AmountInput({
  label,
  value,
  onChange,
  isValid,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  isValid: boolean;
}) {
  return (
    <input
      ref={focusOnMount}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      aria-invalid={!isValid}
      aria-describedby="limits"
      maxLength={5}
      value={value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
      style={{ width: `${Math.max(value.length, 2) + 1}ch` }}
      className="border-b border-background text-center outline-none focus:border-b-2"
    />
  );
}
