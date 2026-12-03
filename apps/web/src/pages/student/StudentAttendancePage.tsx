import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle } from 'lucide-react';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { DataTable } from '../../components/ui/DataTable';
import { inputClassName, selectClassName } from '../../components/ui/FormField';
import { ErrorState, LoadingState, PageHeader, Panel } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

interface AttendanceSummaryResponse {
  threshold: number;
  overall: {
    present: number;
    absent: number;
    conducted: number;
    percentage: number | null;
    eligible: boolean;
  };
  bySubject: Array<{
    subjectId: number;
    code: string;
    title: string;
    present: number;
    absent: number;
    total: number;
    percentage: number | null;
    eligible: boolean;
  }>;
  records: Array<{
    id: number;
    status: string;
    correctionReason: string | null;
    classSession: {
      sessionDate: string;
      startTime: string;
      endTime: string;
      topic: string | null;
      subject: { code: string; title: string };
      faculty: { user: { fullName: string } };
    };
  }>;
}

export function StudentAttendancePage() {
  const [subjectId, setSubjectId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const params = new URLSearchParams();
  if (subjectId) params.set('subjectId', subjectId);
  if (from) params.set('from', from);
  if (to) params.set('to', to);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['student', 'attendance', subjectId, from, to],
    queryFn: () => apiFetch<AttendanceSummaryResponse>(`/attendance/student-summary?${params.toString()}`),
  });

  if (isLoading) return <LoadingState label="Calculating attendance records..." />;
  if (error || !data) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load attendance'} onRetry={() => refetch()} />;
  }

  const recordColumns: ColumnDef<AttendanceSummaryResponse['records'][number], unknown>[] = [
    { header: 'Date', accessorFn: (r) => r.classSession.sessionDate.slice(0, 10) },
    { header: 'Time', accessorFn: (r) => `${r.classSession.startTime}–${r.classSession.endTime}` },
    { header: 'Subject', accessorFn: (r) => `${r.classSession.subject.code} · ${r.classSession.subject.title}` },
    { header: 'Faculty', accessorFn: (r) => r.classSession.faculty.user.fullName },
    { header: 'Topic', accessorFn: (r) => r.classSession.topic ?? '—' },
    { header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  return (
    <div>
      <PageHeader
        title="Attendance Register"
        subtitle={`Computed strictly from conducted class sessions. Institutional minimum threshold: ${data.threshold}%.`}
        breadcrumbs={[{ label: 'Student Portal', to: '/student/overview' }, { label: 'Attendance' }]}
      />

      {!data.overall.eligible && data.overall.conducted > 0 && (
        <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="font-semibold">Attendance Eligibility Warning</div>
            <p className="text-xs">
              Your overall recorded attendance ({data.overall.percentage}%) is below the required {data.threshold}% threshold for regular examination registration.
            </p>
          </div>
        </div>
      )}

      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <div className="rounded-md border border-border bg-surface p-4 shadow-card">
          <div className="text-xs text-muted">Overall Percentage</div>
          <div className="mt-1 text-xl font-semibold text-ink">
            {data.overall.percentage !== null ? `${data.overall.percentage}%` : '—'}
          </div>
        </div>
        <div className="rounded-md border border-border bg-surface p-4 shadow-card">
          <div className="text-xs text-muted">Conducted Sessions</div>
          <div className="mt-1 text-xl font-semibold text-ink">{data.overall.conducted}</div>
        </div>
        <div className="rounded-md border border-border bg-surface p-4 shadow-card">
          <div className="text-xs text-muted">Present</div>
          <div className="mt-1 text-xl font-semibold text-emerald-700">{data.overall.present}</div>
        </div>
        <div className="rounded-md border border-border bg-surface p-4 shadow-card">
          <div className="text-xs text-muted">Absent</div>
          <div className="mt-1 text-xl font-semibold text-red-700">{data.overall.absent}</div>
        </div>
      </div>

      <Panel title="Subject-wise Breakdown" className="mb-5">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs uppercase text-muted">
                <th className="py-2 pr-3 font-semibold">Subject</th>
                <th className="py-2 px-3 font-semibold">Conducted</th>
                <th className="py-2 px-3 font-semibold">Present</th>
                <th className="py-2 px-3 font-semibold">Absent</th>
                <th className="py-2 px-3 font-semibold">Percentage</th>
                <th className="py-2 pl-3 font-semibold">Eligibility</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.bySubject.map((s) => (
                <tr key={s.subjectId}>
                  <td className="py-2.5 pr-3 font-medium">
                    {s.code} · {s.title}
                  </td>
                  <td className="py-2.5 px-3">{s.total}</td>
                  <td className="py-2.5 px-3 text-emerald-700">{s.present}</td>
                  <td className="py-2.5 px-3 text-red-700">{s.absent}</td>
                  <td className="py-2.5 px-3 font-medium">{s.percentage !== null ? `${s.percentage}%` : '—'}</td>
                  <td className="py-2.5 pl-3">
                    {s.total === 0 ? (
                      <span className="text-xs text-muted">No sessions yet</span>
                    ) : (
                      <Badge tone={s.eligible ? 'success' : 'danger'}>
                        {s.eligible ? 'Eligible' : `Below ${data.threshold}%`}
                      </Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel
        title="Date-wise Attendance Log"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by subject"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className={`${selectClassName} w-48`}
            >
              <option value="">All subjects</option>
              {data.bySubject.map((s) => (
                <option key={s.subjectId} value={s.subjectId}>
                  {s.code} · {s.title}
                </option>
              ))}
            </select>
            <input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputClassName} w-36`} />
            <input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputClassName} w-36`} />
          </div>
        }
      >
        <DataTable
          columns={recordColumns}
          data={data.records}
          emptyTitle="No recorded attendance sessions"
          emptyDescription="Attendance entries appear once faculty submit conducted sessions."
        />
      </Panel>
    </div>
  );
}
