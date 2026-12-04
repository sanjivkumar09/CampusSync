import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, inputClassName, selectClassName } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { ErrorState, LoadingState, PageHeader, Panel, useToast } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

interface ExamSessionItem {
  id: number;
  title: string;
  examType: string;
  registrationOpensAt: string;
  registrationClosesAt: string;
  minAttendancePercent: string;
  status: string;
  academicSession: { code: string };
  _count: { applications: number; schedules: number; results: number };
}

interface ApplicationItem {
  id: number;
  examSessionId: number;
  declarationNote: string;
  attendanceSnapshotPct: string;
  eligibilityMet: boolean;
  status: string;
  rejectionReason: string | null;
  examSession: { title: string };
  student: {
    enrollmentNumber: string;
    user: { fullName: string };
    program: { code: string };
    currentSemester: { number: number };
  };
  admitCard: { id: number; serialNumber: string } | null;
}

interface ScheduleItem {
  id: number;
  examDate: string;
  startTime: string;
  endTime: string;
  room: string;
  status: string;
  examSession: { title: string };
  subject: { code: string; title: string; program: { code: string }; semester: { number: number } };
}

export function AdminExaminationsPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'sessions' | 'applications' | 'schedules'>('applications');
  const [rejectTarget, setRejectTarget] = useState<ApplicationItem | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const [examForm, setExamForm] = useState({
    academicSessionId: '',
    title: '',
    examType: 'REGULAR',
    registrationOpensAt: '2026-12-01',
    registrationClosesAt: '2027-01-31',
    minAttendancePercent: '75',
  });

  const [schedForm, setSchedForm] = useState({
    examSessionId: '',
    subjectId: '',
    examDate: '2027-01-25',
    startTime: '10:00',
    endTime: '13:00',
    room: 'Exam Hall C',
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'examinations-console'],
    queryFn: async () => {
      const [exams, apps, schedules, sessions, subjects] = await Promise.all([
        apiFetch<{ items: ExamSessionItem[] }>('/examinations'),
        apiFetch<{ items: ApplicationItem[] }>('/examinations/applications'),
        apiFetch<{ items: ScheduleItem[] }>('/examinations/schedules'),
        apiFetch<{ items: Array<{ id: number; code: string; isCurrent: boolean }> }>('/academic/sessions'),
        apiFetch<{ items: Array<{ id: number; code: string; title: string }> }>('/academic/subjects'),
      ]);
      return {
        exams: exams.items,
        apps: apps.items,
        schedules: schedules.items,
        academicSessions: sessions.items,
        subjects: subjects.items,
      };
    },
  });

  if (isLoading) return <LoadingState label="Loading examination control..." />;
  if (error || !data) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load examinations'} onRetry={() => refetch()} />;
  }

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin', 'examinations-console'] });
  const currentAcadSess = data.academicSessions.find((s) => s.isCurrent) ?? data.academicSessions[0];

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/examinations', {
        method: 'POST',
        body: JSON.stringify({
          academicSessionId: Number(examForm.academicSessionId || currentAcadSess?.id),
          title: examForm.title,
          examType: examForm.examType,
          registrationOpensAt: examForm.registrationOpensAt,
          registrationClosesAt: examForm.registrationClosesAt,
          minAttendancePercent: Number(examForm.minAttendancePercent),
          status: 'OPEN',
          subjectIds: data.subjects.map((s) => s.id),
        }),
      });
      notify('Examination session created and opened.', 'success');
      setExamForm((s) => ({ ...s, title: '' }));
      await refresh();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleApprove = async (app: ApplicationItem) => {
    try {
      await apiFetch(`/examinations/applications/${app.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'APPROVED' }),
      });
      notify(`Application approved for ${app.student.enrollmentNumber}.`, 'success');
      await refresh();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    try {
      await apiFetch(`/examinations/applications/${rejectTarget.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'REJECTED', rejectionReason }),
      });
      notify('Application rejected with recorded reason.', 'info');
      setRejectTarget(null);
      setRejectionReason('');
      await refresh();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleIssueAdmitCard = async (appId: number) => {
    try {
      const res = await apiFetch<{ item: { serialNumber: string } }>('/examinations/admit-cards/issue', {
        method: 'POST',
        body: JSON.stringify({ applicationId: appId }),
      });
      notify(`Admit card ${res.item.serialNumber} issued.`, 'success');
      await refresh();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/examinations/schedules', {
        method: 'POST',
        body: JSON.stringify({
          examSessionId: Number(schedForm.examSessionId || data.exams[0]?.id),
          subjectId: Number(schedForm.subjectId || data.subjects[0]?.id),
          examDate: schedForm.examDate,
          startTime: schedForm.startTime,
          endTime: schedForm.endTime,
          room: schedForm.room,
        }),
      });
      notify('Draft exam schedule saved.', 'success');
      await refresh();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handlePublishSchedule = async (id: number) => {
    try {
      await apiFetch(`/examinations/schedules/${id}/publish`, { method: 'PATCH', body: JSON.stringify({}) });
      notify('Examination schedule published to students.', 'success');
      await refresh();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Examination Control"
        subtitle="Configure exam sessions, review candidate applications, prevent schedule conflicts, and issue admit cards."
        breadcrumbs={[{ label: 'Examination Cell' }, { label: 'Control Console' }]}
      />

      <div className="mb-5 flex flex-wrap gap-1 border-b border-border pb-2">
        {[
          ['applications', `Applications (${data.apps.length})`],
          ['schedules', `Schedules (${data.schedules.length})`],
          ['sessions', `Exam Sessions (${data.exams.length})`],
        ].map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k as typeof tab)}
            className={`rounded px-3 py-1.5 text-xs font-medium ${tab === k ? 'bg-action text-white' : 'text-muted hover:bg-subtle hover:text-ink'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'applications' && (
        <Panel title="Candidate Applications Review Queue">
          {data.apps.length === 0 ? (
            <p className="text-sm text-muted">No candidate examination applications submitted yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase text-muted">
                    <th className="py-2 pr-3 font-semibold">Candidate</th>
                    <th className="py-2 px-3 font-semibold">Examination</th>
                    <th className="py-2 px-3 font-semibold">Attendance</th>
                    <th className="py-2 px-3 font-semibold">Status</th>
                    <th className="py-2 px-3 font-semibold">Admit Card</th>
                    <th className="py-2 pl-3 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.apps.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-ink">{a.student.user.fullName}</div>
                        <div className="text-xs text-muted">
                          {a.student.enrollmentNumber} · {a.student.program.code} Sem {a.student.currentSemester.number}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-xs">{a.examSession.title}</td>
                      <td className="py-2.5 px-3">{Number(a.attendanceSnapshotPct)}%</td>
                      <td className="py-2.5 px-3"><StatusBadge status={a.status} /></td>
                      <td className="py-2.5 px-3 text-xs font-mono">{a.admitCard?.serialNumber ?? '—'}</td>
                      <td className="py-2.5 pl-3">
                        <div className="flex flex-wrap gap-1.5">
                          {a.status === 'SUBMITTED' && (
                            <>
                              <Button size="sm" onClick={() => handleApprove(a)}>Approve</Button>
                              <Button size="sm" variant="danger" onClick={() => setRejectTarget(a)}>Reject</Button>
                            </>
                          )}
                          {a.status === 'APPROVED' && !a.admitCard && (
                            <Button size="sm" variant="secondary" onClick={() => handleIssueAdmitCard(a.id)}>
                              Issue Admit Card
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {tab === 'schedules' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <Panel title="Draft Examination Paper" className="lg:col-span-4">
            {data.exams.length === 0 || data.subjects.length === 0 ? (
              <div className="space-y-3 text-sm text-muted">
                <p>Scheduling papers requires an examination session and at least one curriculum subject.</p>
                <div className="flex flex-wrap gap-2">
                  {data.exams.length === 0 && (
                    <Button type="button" variant="secondary" onClick={() => setTab('sessions')}>
                      Create Exam Session
                    </Button>
                  )}
                  {data.subjects.length === 0 && (
                    <Link to="/admin/academics?tab=subjects" className="rounded border border-action/30 bg-action-soft px-3 py-1.5 text-xs font-medium text-action hover:border-action">
                      Add Subjects
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateSchedule} className="space-y-3">
                <FieldWrapper label="Examination Session" required>
                  <select className={selectClassName} value={schedForm.examSessionId || String(data.exams[0]?.id ?? '')} onChange={(e) => setSchedForm((s) => ({ ...s, examSessionId: e.target.value }))}>
                    {data.exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
                  </select>
                </FieldWrapper>
                <FieldWrapper label="Subject" required>
                  <select className={selectClassName} value={schedForm.subjectId || String(data.subjects[0]?.id ?? '')} onChange={(e) => setSchedForm((s) => ({ ...s, subjectId: e.target.value }))}>
                    {data.subjects.map((sub) => <option key={sub.id} value={sub.id}>{sub.code} · {sub.title}</option>)}
                  </select>
                </FieldWrapper>
                <FieldWrapper label="Date" required>
                  <input type="date" className={inputClassName} value={schedForm.examDate} onChange={(e) => setSchedForm((s) => ({ ...s, examDate: e.target.value }))} required />
                </FieldWrapper>
                <div className="grid grid-cols-2 gap-2">
                  <FieldWrapper label="Start" required>
                    <input type="time" className={inputClassName} value={schedForm.startTime} onChange={(e) => setSchedForm((s) => ({ ...s, startTime: e.target.value }))} required />
                  </FieldWrapper>
                  <FieldWrapper label="End" required>
                    <input type="time" className={inputClassName} value={schedForm.endTime} onChange={(e) => setSchedForm((s) => ({ ...s, endTime: e.target.value }))} required />
                  </FieldWrapper>
                </div>
                <FieldWrapper label="Hall / Venue" required>
                  <input className={inputClassName} value={schedForm.room} onChange={(e) => setSchedForm((s) => ({ ...s, room: e.target.value }))} required />
                </FieldWrapper>
                <Button type="submit">Save Draft Schedule</Button>
              </form>
            )}
          </Panel>

          <Panel title="Scheduled Examination Papers" className="lg:col-span-8">
            {data.schedules.length === 0 ? (
              <p className="text-sm text-muted">No examination paper schedules created yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs uppercase text-muted">
                      <th className="py-2 pr-3 font-semibold">Subject</th>
                      <th className="py-2 px-3 font-semibold">Date & Time</th>
                      <th className="py-2 px-3 font-semibold">Venue</th>
                      <th className="py-2 px-3 font-semibold">Status</th>
                      <th className="py-2 pl-3 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.schedules.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium">{s.subject.code} · {s.subject.title}</div>
                          <div className="text-xs text-muted">{s.examSession.title}</div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-xs">{s.examDate.slice(0, 10)} · {s.startTime}–{s.endTime}</td>
                        <td className="py-2.5 px-3 text-xs">{s.room}</td>
                        <td className="py-2.5 px-3"><StatusBadge status={s.status} /></td>
                        <td className="py-2.5 pl-3">
                          {s.status === 'DRAFT' && (
                            <Button size="sm" onClick={() => handlePublishSchedule(s.id)}>Publish</Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}

      {tab === 'sessions' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <Panel title="Configure Examination Session" className="lg:col-span-4">
            {data.academicSessions.length === 0 ? (
              <div className="space-y-3 text-sm text-muted">
                <p>An academic session is required before configuring an examination session.</p>
                <Link to="/admin/academics?tab=sessions" className="inline-block rounded border border-action/30 bg-action-soft px-3 py-1.5 text-xs font-medium text-action hover:border-action">
                  Create Academic Session
                </Link>
              </div>
            ) : (
              <form onSubmit={handleCreateExam} className="space-y-3">
                <FieldWrapper label="Title" required>
                  <input className={inputClassName} value={examForm.title} onChange={(e) => setExamForm((s) => ({ ...s, title: e.target.value }))} placeholder="End Semester Examination Dec 2026" required />
                </FieldWrapper>
                <FieldWrapper label="Exam Type" required>
                  <select className={selectClassName} value={examForm.examType} onChange={(e) => setExamForm((s) => ({ ...s, examType: e.target.value }))}>
                    <option value="REGULAR">Regular</option>
                    <option value="SUPPLEMENTARY">Supplementary</option>
                    <option value="MIDTERM">Midterm</option>
                  </select>
                </FieldWrapper>
                <div className="grid grid-cols-2 gap-2">
                  <FieldWrapper label="Opens" required>
                    <input type="date" className={inputClassName} value={examForm.registrationOpensAt} onChange={(e) => setExamForm((s) => ({ ...s, registrationOpensAt: e.target.value }))} required />
                  </FieldWrapper>
                  <FieldWrapper label="Closes" required>
                    <input type="date" className={inputClassName} value={examForm.registrationClosesAt} onChange={(e) => setExamForm((s) => ({ ...s, registrationClosesAt: e.target.value }))} required />
                  </FieldWrapper>
                </div>
                <FieldWrapper label="Min Attendance (%)" required>
                  <input type="number" min={0} max={100} className={inputClassName} value={examForm.minAttendancePercent} onChange={(e) => setExamForm((s) => ({ ...s, minAttendancePercent: e.target.value }))} required />
                </FieldWrapper>
                <Button type="submit">Create & Open Session</Button>
              </form>
            )}
          </Panel>

          <Panel title="Examination Sessions" className="lg:col-span-8">
            {data.exams.length === 0 ? (
              <p className="text-sm text-muted">No examination sessions configured yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs uppercase text-muted">
                      <th className="py-2 pr-3 font-semibold">Title</th>
                      <th className="py-2 px-3 font-semibold">Window</th>
                      <th className="py-2 px-3 font-semibold">Eligibility</th>
                      <th className="py-2 pl-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.exams.map((ex) => (
                      <tr key={ex.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium">{ex.title}</div>
                          <div className="text-xs text-muted">{ex.academicSession.code} · {ex._count.applications} apps · {ex._count.schedules} papers</div>
                        </td>
                        <td className="py-2.5 px-3 text-xs">{ex.registrationOpensAt.slice(0, 10)} → {ex.registrationClosesAt.slice(0, 10)}</td>
                        <td className="py-2.5 px-3 text-xs">{Number(ex.minAttendancePercent)}% min</td>
                        <td className="py-2.5 pl-3"><StatusBadge status={ex.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}

      <Modal open={!!rejectTarget} onClose={() => setRejectTarget(null)} title="Reject Examination Application">
        <form onSubmit={handleReject} className="space-y-4">
          <FieldWrapper label="Rejection Reason" required>
            <input
              className={inputClassName}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Document the eligibility or administrative reason"
              required
            />
          </FieldWrapper>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button type="submit" variant="danger">Confirm Rejection</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
