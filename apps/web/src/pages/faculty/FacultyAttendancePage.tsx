import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getKolkataDateString } from '@campussync/shared';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, inputClassName, selectClassName } from '../../components/ui/FormField';
import { ErrorState, LoadingState, PageHeader, Panel, useToast } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

interface FacultyClass {
  assignmentId: number;
  subject: { id: number; code: string; title: string };
  section: { id: number; name: string };
  academicSession: { id: number; code: string };
  students: Array<{ studentId: number; enrollmentNumber: string; fullName: string }>;
}

interface SessionHistoryRow {
  id: number;
  academicSessionId: number;
  subjectId: number;
  sectionId: number;
  sessionDate: string;
  startTime: string;
  endTime: string;
  topic: string | null;
  subject: { code: string; title: string };
  section: { name: string };
  attendanceRecords: Array<{
    studentId: number;
    status: 'PRESENT' | 'ABSENT';
    student: { enrollmentNumber: string; user: { fullName: string } };
  }>;
}

export function FacultyAttendancePage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const classesQuery = useQuery({
    queryKey: ['faculty', 'classes'],
    queryFn: () => apiFetch<{ classes: FacultyClass[] }>('/faculty/me/classes'),
  });

  const historyQuery = useQuery({
    queryKey: ['faculty', 'attendance-sessions'],
    queryFn: () => apiFetch<{ items: SessionHistoryRow[] }>('/attendance/sessions'),
  });

  const classes = classesQuery.data?.classes ?? [];
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>('');
  const [sessionDate, setSessionDate] = useState(() => getKolkataDateString());
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [topic, setTopic] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [attendanceMap, setAttendanceMap] = useState<Record<number, 'PRESENT' | 'ABSENT'>>({});
  const [saving, setSaving] = useState(false);

  const activeClass =
    classes.find((c) => String(c.assignmentId) === selectedAssignmentId) ?? classes[0] ?? null;

  useEffect(() => {
    if (!activeClass) return;
    const initial: Record<number, 'PRESENT' | 'ABSENT'> = {};
    for (const s of activeClass.students) {
      initial[s.studentId] = 'PRESENT';
    }
    setAttendanceMap(initial);
  }, [activeClass?.assignmentId]);

  if (classesQuery.isLoading) return <LoadingState label="Loading classroom roster..." />;
  if (classesQuery.error) {
    return <ErrorState message={(classesQuery.error as Error).message} onRetry={() => classesQuery.refetch()} />;
  }

  const markAll = (status: 'PRESENT' | 'ABSENT') => {
    if (!activeClass) return;
    const next: Record<number, 'PRESENT' | 'ABSENT'> = {};
    for (const s of activeClass.students) next[s.studentId] = status;
    setAttendanceMap(next);
  };

  const loadHistoricalForEdit = (session: SessionHistoryRow) => {
    const match = classes.find(
      (c) => c.subject.id === session.subjectId && c.section.id === session.sectionId,
    );
    if (match) setSelectedAssignmentId(String(match.assignmentId));
    setSessionDate(session.sessionDate.slice(0, 10));
    setStartTime(session.startTime);
    setEndTime(session.endTime);
    setTopic(session.topic ?? '');
    const loaded: Record<number, 'PRESENT' | 'ABSENT'> = {};
    for (const r of session.attendanceRecords) {
      loaded[r.studentId] = r.status;
    }
    setAttendanceMap(loaded);
    notify('Loaded session into editor. Provide a correction reason before saving.', 'info');
  };

  const students = activeClass?.students ?? [];
  const presentCount = students.filter((s) => (attendanceMap[s.studentId] ?? 'PRESENT') === 'PRESENT').length;
  const absentCount = students.length - presentCount;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass || students.length === 0) return;

    setSaving(true);
    try {
      const res = await apiFetch<{ presentCount: number; absentCount: number }>('/attendance/batch', {
        method: 'POST',
        body: JSON.stringify({
          academicSessionId: activeClass.academicSession.id,
          subjectId: activeClass.subject.id,
          sectionId: activeClass.section.id,
          sessionDate,
          startTime,
          endTime,
          topic: topic.trim() || undefined,
          correctionReason: correctionReason.trim() || undefined,
          records: students.map((s) => ({
            studentId: s.studentId,
            status: attendanceMap[s.studentId] ?? 'PRESENT',
          })),
        }),
      });
      notify(
        `Saved attendance transactionally: ${res.presentCount} Present, ${res.absentCount} Absent.`,
        'success',
      );
      setCorrectionReason('');
      await queryClient.invalidateQueries({ queryKey: ['faculty', 'attendance-sessions'] });
      await queryClient.invalidateQueries({ queryKey: ['faculty', 'dashboard'] });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save attendance.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Classroom Attendance Management"
        subtitle="Record or amend attendance for your assigned class rosters in a single atomic transaction."
        breadcrumbs={[{ label: 'Faculty Portal', to: '/faculty/overview' }, { label: 'Attendance' }]}
      />

      {classes.length === 0 ? (
        <Panel>
          <p className="text-sm text-muted">No assigned classes available for attendance marking.</p>
        </Panel>
      ) : (
        <div className="space-y-6">
          <Panel title="Session & Roster Marking">
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid gap-3 md:grid-cols-5">
                <div className="md:col-span-2">
                  <FieldWrapper label="Assigned Class" htmlFor="att-class" required>
                    <select
                      id="att-class"
                      className={selectClassName}
                      value={String(activeClass?.assignmentId ?? '')}
                      onChange={(e) => setSelectedAssignmentId(e.target.value)}
                    >
                      {classes.map((c) => (
                        <option key={c.assignmentId} value={c.assignmentId}>
                          {c.subject.code} · {c.subject.title} ({c.section.name})
                        </option>
                      ))}
                    </select>
                  </FieldWrapper>
                </div>

                <FieldWrapper label="Session Date" htmlFor="att-date" required>
                  <input
                    id="att-date"
                    type="date"
                    className={inputClassName}
                    value={sessionDate}
                    onChange={(e) => setSessionDate(e.target.value)}
                    required
                  />
                </FieldWrapper>

                <FieldWrapper label="Start Time" htmlFor="att-start" required>
                  <input
                    id="att-start"
                    type="time"
                    className={inputClassName}
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    required
                  />
                </FieldWrapper>

                <FieldWrapper label="End Time" htmlFor="att-end" required>
                  <input
                    id="att-end"
                    type="time"
                    className={inputClassName}
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    required
                  />
                </FieldWrapper>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <FieldWrapper label="Lecture Topic (optional)" htmlFor="att-topic">
                  <input
                    id="att-topic"
                    className={inputClassName}
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="e.g., Relational Algebra & Joins"
                  />
                </FieldWrapper>
                <FieldWrapper
                  label="Correction Reason (required when editing existing session)"
                  htmlFor="att-reason"
                >
                  <input
                    id="att-reason"
                    className={inputClassName}
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                    placeholder="Reason for amending an already recorded class session"
                  />
                </FieldWrapper>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border bg-subtle px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span>
                    Enrolled: <strong>{students.length}</strong>
                  </span>
                  <span className="text-emerald-800">
                    Present: <strong>{presentCount}</strong>
                  </span>
                  <span className="text-red-800">
                    Absent: <strong>{absentCount}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => markAll('PRESENT')}>
                    Mark All Present
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => markAll('ABSENT')}>
                    Mark All Absent
                  </Button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs uppercase text-muted">
                      <th className="py-2 pr-3 font-semibold">Enrollment No</th>
                      <th className="py-2 px-3 font-semibold">Student Name</th>
                      <th className="py-2 pl-3 font-semibold">Attendance Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {students.map((st) => {
                      const val = attendanceMap[st.studentId] ?? 'PRESENT';
                      return (
                        <tr key={st.studentId}>
                          <td className="py-2 pr-3 font-mono text-xs">{st.enrollmentNumber}</td>
                          <td className="py-2 px-3 font-medium">{st.fullName}</td>
                          <td className="py-2 pl-3">
                            <div className="inline-flex rounded border border-border bg-surface p-0.5">
                              <button
                                type="button"
                                onClick={() => setAttendanceMap((m) => ({ ...m, [st.studentId]: 'PRESENT' }))}
                                className={`rounded px-3 py-1 text-xs font-medium ${
                                  val === 'PRESENT' ? 'bg-emerald-700 text-white' : 'text-muted hover:text-ink'
                                }`}
                              >
                                Present
                              </button>
                              <button
                                type="button"
                                onClick={() => setAttendanceMap((m) => ({ ...m, [st.studentId]: 'ABSENT' }))}
                                className={`rounded px-3 py-1 text-xs font-medium ${
                                  val === 'ABSENT' ? 'bg-red-700 text-white' : 'text-muted hover:text-ink'
                                }`}
                              >
                                Absent
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <Button type="submit" loading={saving} disabled={students.length === 0}>
                  Save Attendance Transaction
                </Button>
              </div>
            </form>
          </Panel>

          <Panel title="Recorded Class Sessions History">
            {(historyQuery.data?.items ?? []).length === 0 ? (
              <p className="text-sm text-muted">No attendance sessions recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs uppercase text-muted">
                      <th className="py-2 pr-3 font-semibold">Date & Time</th>
                      <th className="py-2 px-3 font-semibold">Class</th>
                      <th className="py-2 px-3 font-semibold">Topic</th>
                      <th className="py-2 px-3 font-semibold">Present / Total</th>
                      <th className="py-2 pl-3 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(historyQuery.data?.items ?? []).map((s) => {
                      const p = s.attendanceRecords.filter((r) => r.status === 'PRESENT').length;
                      return (
                        <tr key={s.id}>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            {s.sessionDate.slice(0, 10)} · {s.startTime}–{s.endTime}
                          </td>
                          <td className="py-2.5 px-3 font-medium">
                            {s.subject.code} ({s.section.name})
                          </td>
                          <td className="py-2.5 px-3 text-muted">{s.topic ?? '—'}</td>
                          <td className="py-2.5 px-3">
                            <StatusBadge status="COMPLETED" />{' '}
                            <span className="ml-1 text-xs text-muted">
                              {p}/{s.attendanceRecords.length}
                            </span>
                          </td>
                          <td className="py-2.5 pl-3">
                            <Button size="sm" variant="secondary" onClick={() => loadHistoricalForEdit(s)}>
                              Load to Edit
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
