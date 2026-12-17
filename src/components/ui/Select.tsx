import type { ReactNode, SelectHTMLAttributes } from 'react';

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  error?: string | null;
  children: ReactNode;
}

export function Select({
  label,
  id,
  required,
  error,
  className = '',
  children,
  ...rest
}: SelectProps) {
  const selectId = id || label.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={selectId}
        className="block text-[13px] font-medium text-ink"
      >
        {label}
        {required && (
          <span className="ml-1 text-semantic-danger" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <select
        id={selectId}
        required={required}
        className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 ${
          error ? 'border-semantic-danger' : 'border-borderSoft'
        } ${className}`}
        {...rest}
      >
        {children}
      </select>
      {error && (
        <p role="alert" className="text-[13px] font-medium text-semantic-danger">
          {error}
        </p>
      )}
    </div>
  );
}
