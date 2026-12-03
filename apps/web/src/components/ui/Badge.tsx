import React from 'react';

type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const toneClasses: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  info: 'bg-action-soft text-action border-blue-200',
  success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-red-50 text-red-800 border-red-200',
};

const STATUS_TONE: Record<string, Tone> = {
  ACTIVE: 'success',
  APPROVED: 'success',
  PUBLISHED: 'success',
  PRESENT: 'success',
  OPEN: 'info',
  VERIFIED: 'info',
  SUBMITTED: 'warning',
  DRAFT: 'neutral',
  ON_LEAVE: 'warning',
  PROBATION: 'warning',
  CLOSED: 'neutral',
  COMPLETED: 'neutral',
  ARCHIVED: 'neutral',
  INACTIVE: 'danger',
  SUSPENDED: 'danger',
  REJECTED: 'danger',
  ABSENT: 'danger',
  WITHDRAWN: 'danger',
  PASS: 'success',
  FAIL: 'danger',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${toneClasses[tone]}`}>
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const key = status.toUpperCase();
  const tone = STATUS_TONE[key] ?? 'neutral';
  return <Badge tone={tone}>{status.replace(/_/g, ' ')}</Badge>;
}
