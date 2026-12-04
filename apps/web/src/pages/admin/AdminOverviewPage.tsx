import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ErrorState, LoadingState, PageHeader, Panel } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

interface AdminSummary {
  currentSession: { code: string; name: string } | null;
  counts: {
    activeStudents: number;
    activeFaculty: number;
    activeDepartments: number;
    activePrograms: number;
    activeSessions: number;
    activeSections: number;
    activeSubjects: number;
    pendingExamApps: number;
    openExams: number;
    unpublishedResults: number;
  };
  recentAudit: Array<{
    id: number;
    action: string;
    entityType: string;
    entityId: string | null;
    actorRole: string | null;
    createdAt: string;
    actor: { fullName: string; email: string } | null;
  }>;
}

export function AdminOverviewPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'summary'],
    queryFn: () => apiFetch<AdminSummary>('/academic/admin-summary'),
  });

  if (isLoading) return <LoadingState label="Loading institutional operations summary..." />;
  if (error || !data) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load summary'} onRetry={() => refetch()} />;
  }

  const { counts } = data;
  const tiles = [
    { label: 'Total Students', value: counts.activeStudents, to: '/admin/students', hint: 'Active enrolled students' },
    { label: 'Total Faculty', value: counts.activeFaculty, to: '/admin/faculty', hint: 'Active teaching staff' },
    { label: 'Academic Programs', value: counts.activePrograms, to: '/admin/academics?tab=programs', hint: 'Configured degree programs' },
    { label: 'Active Examinations', value: counts.openExams, to: '/admin/examinations', hint: 'Open examination windows' },
    { label: 'Pending Applications', value: counts.pendingExamApps, to: '/admin/examinations', hint: 'Awaiting controller review' },
    { label: 'Active Subjects', value: counts.activeSubjects, to: '/admin/academics?tab=subjects', hint: 'Curriculum catalogue' },
  ];

  const setupActions = [
    {
      done: counts.activeSessions > 0 && !!data.currentSession,
      emptyText: 'No academic session configured',
      cta: 'Create Academic Session',
      to: '/admin/academics?tab=sessions',
    },
    {
      done: counts.activeDepartments > 0,
      emptyText: 'No departments configured',
      cta: 'Create Department',
      to: '/admin/academics?tab=departments',
    },
    {
      done: counts.activePrograms > 0,
      emptyText: 'No academic programs configured',
      cta: 'Create Program',
      to: '/admin/academics?tab=programs',
    },
    {
      done: counts.activeSections > 0,
      emptyText: 'No class sections configured',
      cta: 'Create Section',
      to: '/admin/academics?tab=sections',
    },
    {
      done: counts.activeFaculty > 0,
      emptyText: 'No faculty registered',
      cta: 'Add Faculty',
      to: '/admin/faculty',
    },
    {
      done: counts.activeStudents > 0,
      emptyText: 'No students registered',
      cta: 'Add Student',
      to: '/admin/students',
    },
    {
      done: counts.openExams > 0,
      emptyText: 'No examinations scheduled',
      cta: 'Create Examination',
      to: '/admin/examinations',
    },
  ].filter((item) => !item.done);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Institutional Operations Overview"
        subtitle={
          data.currentSession
            ? `Active Session: ${data.currentSession.name} (${data.currentSession.code})`
            : 'No active academic session configured yet'
        }
        breadcrumbs={[{ label: 'Administration' }, { label: 'Overview' }]}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((t) => (
          <Link
            key={t.label}
            to={t.to}
            className="rounded-md border border-border bg-surface p-4 shadow-card transition-colors hover:border-action"
          >
            <div className="text-xs font-medium text-muted">{t.label}</div>
            <div className="mt-1 text-2xl font-semibold text-ink">{t.value}</div>
            <div className="mt-1 text-xs text-action">{t.hint}</div>
          </Link>
        ))}
      </div>

      {setupActions.length > 0 && (
        <Panel
          title="Institutional Setup Checklist"
          subtitle="Complete the foundational academic setup below to onboard cohorts, timetables, attendance, and examinations."
        >
          <div className="divide-y divide-border">
            {setupActions.map((item) => (
              <div key={item.cta} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                <span className="text-sm text-ink">{item.emptyText}</span>
                <Link
                  to={item.to}
                  className="rounded border border-action/30 bg-action-soft px-3 py-1 text-xs font-medium text-action hover:border-action"
                >
                  {item.cta}
                </Link>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <Panel
        title="Recent System Audit Activity"
        actions={
          <Link to="/admin/audit-logs" className="text-xs font-medium text-action hover:underline">
            Full audit log
          </Link>
        }
      >
        {data.recentAudit.length === 0 ? (
          <p className="text-sm text-muted">No audit records logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase text-muted">
                  <th className="py-2 pr-3 font-semibold">Timestamp</th>
                  <th className="py-2 px-3 font-semibold">Actor</th>
                  <th className="py-2 px-3 font-semibold">Action</th>
                  <th className="py-2 pl-3 font-semibold">Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.recentAudit.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-3 text-xs text-muted whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2 px-3 text-xs">
                      {log.actor ? `${log.actor.fullName} (${log.actorRole ?? ''})` : 'System'}
                    </td>
                    <td className="py-2 px-3 font-mono text-xs font-medium text-ink">{log.action}</td>
                    <td className="py-2 pl-3 text-xs text-muted">
                      {log.entityType}
                      {log.entityId ? ` #${log.entityId}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
