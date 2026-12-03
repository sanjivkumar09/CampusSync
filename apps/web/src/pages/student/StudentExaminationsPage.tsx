import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, selectClassName, textareaClassName } from '../../components/ui/FormField';
import { ErrorState, LoadingState, PageHeader, Panel, useToast } from '../../components/ui/States';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch, downloadFile } from '../../services/api';

interface ExamSessionRow {
  id: number;
  title: string;
  examType: string;
  registrationOpensAt: string;
  registrationClosesAt: string;
  minAttendancePercent: string;
  status: string;
  academicSession: { code: string; name: string };
  examSubjects: Array<{ subject: { id: number; code: string; title: string; credits: number } }>;
}

interface ApplicationRow {
  id: number;
  examSessionId: number;
  declarationNote: string;
  attendanceSnapshotPct: string;
  eligibilityMet: boolean;
  status: string;
  rejectionReason: string | null;
  submittedAt: string;
  examSession: { title: string };
  admitCard: { id: number; serialNumber: string; issuedAt: string } | null;
}

interface ScheduleRow {
  id: number;
  examSessionId: number;
  examDate: string;
  startTime: string;
  endTime: string;
  room: string;
  subject: { code: string; title: string };
  examSession: { title: string };
}

interface AdmitCardRow {
  id: number;
  serialNumber: string;
  isDemo: boolean;
  issuedAt: string;
  examSession: { title: string };
  examApplication: { status: string };
}

export function StudentExaminationsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'register' | 'applications' | 'timetable' | 'admit'>('register');
  const [selectedExamId, setSelectedExamId] = useState('');
  const [declarationNote, setDeclarationNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const examsQuery = useQuery({
    queryKey: ['student', 'exams'],
    queryFn: () => apiFetch<{ items: ExamSessionRow[] }>('/examinations'),
  });
  const appsQuery = useQuery({
    queryKey: ['student', 'exam-applications'],
    queryFn: () => apiFetch<{ items: ApplicationRow[] }>('/examinations/applications'),
  });
  const schedulesQuery = useQuery({
    queryKey: ['student', 'exam-schedules'],
    queryFn: () => apiFetch<{ items: ScheduleRow[] }>('/examinations/schedules'),
  });
  const cardsQuery = useQuery({
    queryKey: ['student', 'admit-cards'],
    queryFn: () => apiFetch<{ items: AdmitCardRow[] }>('/examinations/admit-cards'),
  });

  if (examsQuery.isLoading || appsQuery.isLoading) {
    return <LoadingState label="Loading examination centre..." />;
  }
  if (examsQuery.error) {
    return <ErrorState message={(examsQuery.error as Error).message} onRetry={() => examsQuery.refetch()} />;
  }

  const exams = examsQuery.data?.items ?? [];
  const applications = appsQuery.data?.items ?? [];
  const schedules = schedulesQuery.data?.items ?? [];
  const admitCards = cardsQuery.data?.items ?? [];

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetExam = Number(selectedExamId || exams.find((x) => x.status === 'OPEN')?.id);
    if (!targetExam) {
      notify('Select an open examination session.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/examinations/applications', {
        method: 'POST',
        body: JSON.stringify({ examSessionId: targetExam, declarationNote }),
      });
      notify('Examination application submitted.', 'success');
      setDeclarationNote('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['student', 'exam-applications'] }),
        queryClient.invalidateQueries({ queryKey: ['student', 'overview'] }),
      ]);
      setTab('applications');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to submit application.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPdf = async (card: AdmitCardRow) => {
    try {
      await downloadFile(`/examinations/admit-cards/${card.id}/pdf`, `admit-card-${card.serialNumber}.pdf`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to download admit card PDF.', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Examination Centre"
        subtitle="Registration windows, submitted applications, published schedules, and admit cards."
        breadcrumbs={[{ label: 'Student Portal', to: '/student/overview' }, { label: 'Examination Centre' }]}
      />

      <div className="mb-5 flex flex-wrap gap-1 border-b border-border pb-2">
        {[
          ['register', 'Available Exams & Apply'],
          ['applications', `Applications (${applications.length})`],
          ['timetable', `Exam Timetable (${schedules.length})`],
          ['admit', `Admit Cards (${admitCards.length})`],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key as typeof tab)}
            className={`rounded px-3 py-1.5 text-xs font-medium ${
              tab === key ? 'bg-action text-white' : 'text-muted hover:bg-subtle hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'register' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <Panel title="Available Examination Sessions" className="lg:col-span-7">
            {exams.length === 0 ? (
              <p className="text-sm text-muted">No examination sessions are mapped to your current program and semester.</p>
            ) : (
              <div className="divide-y divide-border">
                {exams.map((ex) => (
                  <div key={ex.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-ink">{ex.title}</div>
                      <StatusBadge status={ex.status} />
                    </div>
                    <div className="mt-1 text-xs text-muted">
                      {ex.academicSession.name} · {ex.examType} · Registration:{' '}
                      {ex.registrationOpensAt.slice(0, 10)} to {ex.registrationClosesAt.slice(0, 10)} · Min attendance:{' '}
                      {Number(ex.minAttendancePercent)}%
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {ex.examSubjects.map((es) => (
                        <span key={es.subject.id} className="rounded border border-border bg-subtle px-2 py-0.5 text-xs text-ink">
                          {es.subject.code}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Submit Examination Application" className="lg:col-span-5">
            <form onSubmit={handleApply} className="space-y-4">
              <FieldWrapper label="Examination Session" htmlFor="ex-select" required>
                <select
                  id="ex-select"
                  className={selectClassName}
                  value={selectedExamId || String(exams.find((e) => e.status === 'OPEN')?.id ?? '')}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                >
                  {exams
                    .filter((e) => e.status === 'OPEN')
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.title}
                      </option>
                    ))}
                </select>
              </FieldWrapper>

              <FieldWrapper
                label="Candidate Declaration"
                htmlFor="ex-note"
                hint="Confirm coursework completion and eligibility declaration."
                required
              >
                <textarea
                  id="ex-note"
                  rows={3}
                  className={textareaClassName}
                  value={declarationNote}
                  onChange={(e) => setDeclarationNote(e.target.value)}
                  placeholder="I confirm my attendance and coursework details for this examination session."
                  required
                  minLength={5}
                />
              </FieldWrapper>

              <Button type="submit" loading={submitting} disabled={!exams.some((e) => e.status === 'OPEN')}>
                Submit Application
              </Button>
            </form>
          </Panel>
        </div>
      )}

      {tab === 'applications' && (
        <Panel title="Submitted Examination Applications">
          {applications.length === 0 ? (
            <p className="text-sm text-muted">You have not submitted any examination applications yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {applications.map((app) => (
                <div key={app.id} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-ink">{app.examSession.title}</div>
                      <div className="text-xs text-muted">
                        Submitted {new Date(app.submittedAt).toLocaleDateString()} · Recorded attendance snapshot:{' '}
                        {Number(app.attendanceSnapshotPct)}%
                      </div>
                    </div>
                    <StatusBadge status={app.status} />
                  </div>
                  <p className="mt-1.5 text-sm text-muted">{app.declarationNote}</p>
                  {app.status === 'REJECTED' && app.rejectionReason && (
                    <div className="mt-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                      <strong>Rejection Reason:</strong> {app.rejectionReason}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}

      {tab === 'timetable' && (
        <Panel title="Published Examination Timetable">
          {schedules.length === 0 ? (
            <p className="text-sm text-muted">Examination timetable has not been published yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase text-muted">
                    <th className="py-2 pr-3 font-semibold">Examination</th>
                    <th className="py-2 px-3 font-semibold">Subject</th>
                    <th className="py-2 px-3 font-semibold">Date</th>
                    <th className="py-2 px-3 font-semibold">Time</th>
                    <th className="py-2 pl-3 font-semibold">Venue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {schedules.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 pr-3 text-xs text-muted">{s.examSession.title}</td>
                      <td className="py-2.5 px-3 font-medium">
                        {s.subject.code} · {s.subject.title}
                      </td>
                      <td className="py-2.5 px-3">{s.examDate.slice(0, 10)}</td>
                      <td className="py-2.5 px-3">
                        {s.startTime}–{s.endTime}
                      </td>
                      <td className="py-2.5 pl-3">{s.room}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {tab === 'admit' && (
        <Panel title="Authorized Admit Cards">
          {admitCards.length === 0 ? (
            <p className="text-sm text-muted">
              Admit cards become available once your examination application is approved and schedules are published.
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {admitCards.map((card) => (
                <div key={card.id} className="rounded-md border border-border bg-subtle p-4">
                  {(card.isDemo || user?.demoMode) && (
                    <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                      Academic Demonstration · Unofficial Document
                    </div>
                  )}
                  <div className="font-semibold text-ink">{card.examSession.title}</div>
                  <div className="mt-1 text-xs text-muted">
                    Serial: <span className="font-mono text-ink">{card.serialNumber}</span> · Issued{' '}
                    {new Date(card.issuedAt).toLocaleDateString()}
                  </div>
                  <div className="mt-3">
                    <Button size="sm" onClick={() => handleDownloadPdf(card)}>
                      <Download className="h-3.5 w-3.5" />
                      Download Admit Card PDF
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
