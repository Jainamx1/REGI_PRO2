import type { InputHTMLAttributes } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string | null;
  hint?: string;
}

export function Input({
  label,
  id,
  required,
  error,
  hint,
  className = '',
  ...rest
}: InputProps) {
  const inputId = id || label.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={inputId}
        className="block text-[13px] font-medium text-ink"
      >
        {label}
        {required && (
          <span className="ml-1 text-semantic-danger" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <input
        id={inputId}
        required={required}
        aria-invalid={error ? 'true' : undefined}
        className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-ink placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 disabled:bg-slate-100 ${
          error ? 'border-semantic-danger' : 'border-borderSoft'
        } ${className}`}
        {...rest}
      />
      {hint && !error && <p className="text-[13px] text-ink-secondary">{hint}</p>}
      {error && (
        <p role="alert" className="text-[13px] font-medium text-semantic-danger">
          {error}
        </p>
      )}
    </div>
  );
}
