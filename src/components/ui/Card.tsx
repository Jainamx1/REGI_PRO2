import type { ReactNode } from 'react';

export function Card({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-card border border-borderSoft bg-white p-6 shadow-sm ${className}`}
    >
      {children}
    </section>
  );
}
