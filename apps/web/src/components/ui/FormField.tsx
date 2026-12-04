import React from 'react';

interface FieldWrapperProps {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}

export function FieldWrapper({ label, htmlFor, error, hint, required, children }: FieldWrapperProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={htmlFor} className="text-xs font-medium text-ink">
        {label}
        {required && <span className="ml-0.5 text-red-600" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export const inputClassName =
  'h-9 w-full min-w-0 rounded border border-border bg-surface px-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-action focus:outline-none disabled:bg-subtle disabled:text-muted';

export const selectClassName =
  'h-9 w-full min-w-0 rounded border border-border bg-surface px-2.5 text-sm text-ink focus:border-action focus:outline-none disabled:bg-subtle disabled:text-muted';

export const textareaClassName =
  'w-full min-w-0 rounded border border-border bg-surface px-2.5 py-2 text-sm text-ink placeholder:text-muted/70 focus:border-action focus:outline-none disabled:bg-subtle disabled:text-muted';
