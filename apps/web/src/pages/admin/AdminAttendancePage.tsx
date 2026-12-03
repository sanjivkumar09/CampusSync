import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { inputClassName, selectClassName } from '../../components/ui/FormField';
import { ErrorState, LoadingState, PageHeader, Panel } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

interface AdminSessionRow {
  id: number;
  sessionDate: string;
  startTime: string;
  endTime: string;
  topic: string | null;
  subject: { id: number; code: string; title: string };
  section: { name: string; program: { code: string } };
  faculty: { user: { fullName: string } };
  attendanceRecords: Array<{
    id: number;
    status: string;
    correctionReason: string | null;
    student: { enrollmentNumber: string; user: { fullName: string } };
  }>;
}

export function AdminAttendancePage() {
  const [subjectId, setSubjectId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const qs = new URLSearchParams();
  if (subjectId) qs.set('subjectId', subjectId);
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);

  const sessionsQuery = useQuery({
    queryKey: ['admin', 'attendance', subjectId, from, to],
    queryFn: () => apiFetch<{ items: AdminSessionRow[] }>(`/attendance/sessions?${qs.toString()}`),
  });

  const subjectsQuery = useQuery({
    queryKey: ['admin', 'subjects-filter'],
    queryFn: () => apiFetch<{ items: Array<{ id: number; code: string; title: string }> }>('/academic/subjects'),
  });

  if (sessionsQuery.isLoading) return <LoadingState label="Loading institutional attendance register..." />;
  if (sessionsQuery.error) {
    return <ErrorState message={(sessionsQuery.error as Error).message} onRetry={() => sessionsQuery.refetch()} />;
  }

  const sessions = sessionsQuery.data?.items ?? [];

  const exportCsv = () => {
    const lines = ['SessionDate,Time,SubjectCode,Program,Section,Faculty,EnrollmentNumber,StudentName,Status,CorrectionReason'];
    for (const s of sessions) {
      for (const r of s.attendanceRecords) {
        lines.push(
          [
            s.sessionDate.slice(0, 10),
            `${s.startTime}-${s.endTime}`,
            s.subject.code,
            s.section.program.code,
            s.section.name,
            `"${s.faculty.user.fullName}"`,
            r.student.enrollmentNumber,
            `"${r.student.user.fullName}"`,
            r.status,
            `"${r.correctionReason ?? ''}"`,
          ].join(','),
        );
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'campussync-attendance-register.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader
        title="Institutional Attendance Register"
        subtitle="Audit conducted class sessions across subjects and sections."
        breadcrumbs={[{ label: 'Administration', to: '/admin/overview' }, { label: 'Attendance Register' }]}
        actions={
          <Button variant="secondary" onClick={exportCsv} disabled={sessions.length === 0}>
            Export CSV
          </Button>
        }
      />

      <Panel className="mb-4">
        <div className="grid gap-3 md:grid-cols-3">
          <select aria-label="Filter by subject" className={selectClassName} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="">All Subjects</option>
            {(subjectsQuery.data?.items ?? []).map((sub) => (
              <option key={sub.id} value={sub.id}>{sub.code} · {sub.title}</option>
            ))}
          </select>
          <input type="date" aria-label="From date" className={inputClassName} value={from} onChange={(e) => setFrom(e.target.value)} />
          <input type="date" aria-label="To date" className={inputClassName} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </Panel>

      <Panel title={`Conducted Sessions (${sessions.length})`}>
        {sessions.length === 0 ? (
          <p className="text-sm text-muted">No recorded class sessions match the current filters.</p>
        ) : (
          <div className="divide-y divide-border">
            {sessions.map((s) => {
              const present = s.attendanceRecords.filter((r) => r.status === 'PRESENT').length;
              const isExpanded = expandedId === s.id;
              return (
                <div key={s.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-ink">
                        {s.sessionDate.slice(0, 10)} · {s.subject.code} ({s.section.program.code} {s.section.name})
                      </div>
                      <div className="text-xs text-muted">
                        {s.faculty.user.fullName} · {s.startTime}–{s.endTime} · Present {present}/{s.attendanceRecords.length}
                      </div>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => setExpandedId(isExpanded ? null : s.id)}>
                      {isExpanded ? 'Hide Roster' : 'View Roster'}
                    </Button>
                  </div>
                  {isExpanded && (
                    <div className="mt-3 overflow-x-auto rounded border border-border bg-subtle p-2.5">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-border text-muted">
                            <th className="py-1.5 pr-3">Enrollment</th>
                            <th className="py-1.5 px-3">Student</th>
                            <th className="py-1.5 px-3">Status</th>
                            <th className="py-1.5 pl-3">Correction Note</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {s.attendanceRecords.map((r) => (
                            <tr key={r.id}>
                              <td className="py-1.5 pr-3 font-mono">{r.student.enrollmentNumber}</td>
                              <td className="py-1.5 px-3">{r.student.user.fullName}</td>
                              <td className="py-1.5 px-3"><StatusBadge status={r.status} /></td>
                              <td className="py-1.5 pl-3 text-muted">{r.correctionReason ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}
