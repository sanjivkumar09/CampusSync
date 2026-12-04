import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { StatusBadge } from '../../components/ui/Badge';
import { ErrorState, LoadingState, PageHeader, Panel } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

interface FacultyClass {
  assignmentId: number;
  subject: { id: number; code: string; title: string; credits: number; program: { code: string }; semester: { number: number } };
  section: { id: number; name: string };
  academicSession: { id: number; code: string; name: string };
  students: Array<{
    studentId: number;
    enrollmentNumber: string;
    fullName: string;
    email: string;
    academicStatus: string;
  }>;
}

export function FacultyClassesPage() {
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['faculty', 'classes'],
    queryFn: () => apiFetch<{ classes: FacultyClass[] }>('/faculty/me/classes'),
  });

  if (isLoading) return <LoadingState label="Loading assigned classes..." />;
  if (error || !data) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load classes'} onRetry={() => refetch()} />;
  }

  const classes = data.classes;
  const activeClass = classes.find((c) => c.assignmentId === selectedId) ?? classes[0] ?? null;

  return (
    <div>
      <PageHeader
        title="My Assigned Classes"
        subtitle="Only subjects and sections assigned to your faculty profile are accessible."
        breadcrumbs={[{ label: 'Faculty Portal', to: '/faculty/overview' }, { label: 'My Classes' }]}
      />

      {classes.length === 0 ? (
        <Panel title="Assigned Classes">
          <p className="text-sm text-muted">No active class assignments found for your account.</p>
        </Panel>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="min-w-0 space-y-2 lg:col-span-4">
            {classes.map((c) => (
              <button
                key={c.assignmentId}
                type="button"
                onClick={() => setSelectedId(c.assignmentId)}
                className={`w-full rounded-md border p-3.5 text-left transition-colors ${
                  activeClass?.assignmentId === c.assignmentId
                    ? 'border-action bg-action-soft'
                    : 'border-border bg-surface hover:bg-subtle'
                }`}
              >
                <div className="font-semibold text-ink">
                  {c.subject.code} · {c.subject.title}
                </div>
                <div className="mt-1 text-xs text-muted">
                  {c.subject.program.code} Sem {c.subject.semester.number} · {c.section.name} · {c.students.length} students
                </div>
              </button>
            ))}
          </div>

          <div className="min-w-0 lg:col-span-8">
            {activeClass && (
              <Panel
                title={`${activeClass.subject.code} · ${activeClass.subject.title}`}
                subtitle={`${activeClass.section.name} · ${activeClass.academicSession.name} · ${activeClass.students.length} enrolled`}
              >
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-border text-xs uppercase text-muted">
                        <th className="py-2 pr-3 font-semibold">Enrollment No</th>
                        <th className="py-2 px-3 font-semibold">Student Name</th>
                        <th className="py-2 px-3 font-semibold">Institutional Email</th>
                        <th className="py-2 pl-3 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {activeClass.students.map((st) => (
                        <tr key={st.studentId}>
                          <td className="py-2.5 pr-3 font-mono text-xs">{st.enrollmentNumber}</td>
                          <td className="py-2.5 px-3 font-medium">{st.fullName}</td>
                          <td className="py-2.5 px-3 text-muted">{st.email}</td>
                          <td className="py-2.5 pl-3">
                            <StatusBadge status={st.academicStatus} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
