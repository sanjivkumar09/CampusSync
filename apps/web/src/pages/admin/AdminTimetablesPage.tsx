import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, inputClassName, selectClassName } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/Modal';
import { ErrorState, LoadingState, PageHeader, Panel, useToast } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

export function AdminTimetablesPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [form, setForm] = useState({
    academicSessionId: '',
    sectionId: '',
    subjectId: '',
    facultyId: '',
    dayOfWeek: 'MON',
    startTime: '09:00',
    endTime: '10:00',
    room: 'Room 301',
  });
  const [saving, setSaving] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'timetables-console'],
    queryFn: async () => {
      const [tt, sessions, sections, subjects, faculty] = await Promise.all([
        apiFetch<{ items: Array<{ id: number; dayOfWeek: string; startTime: string; endTime: string; room: string; subject: { code: string; title: string }; section: { name: string; program: { code: string }; semester: { number: number } }; faculty: { user: { fullName: string } } }> }>('/academic/timetables'),
        apiFetch<{ items: Array<{ id: number; code: string; isCurrent: boolean }> }>('/academic/sessions'),
        apiFetch<{ items: Array<{ id: number; name: string; program: { code: string }; semester: { number: number } }> }>('/academic/sections'),
        apiFetch<{ items: Array<{ id: number; code: string; title: string }> }>('/academic/subjects'),
        apiFetch<{ items: Array<{ id: number; employeeCode: string; user: { fullName: string } }> }>('/faculty?pageSize=100'),
      ]);
      return {
        entries: tt.items,
        sessions: sessions.items,
        sections: sections.items,
        subjects: subjects.items,
        faculty: faculty.items,
      };
    },
  });

  if (isLoading) return <LoadingState label="Loading timetables..." />;
  if (error || !data) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load timetables'} onRetry={() => refetch()} />;
  }

  const currentSess = data.sessions.find((s) => s.isCurrent) ?? data.sessions[0];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/academic/timetables', {
        method: 'POST',
        body: JSON.stringify({
          academicSessionId: Number(form.academicSessionId || currentSess?.id),
          sectionId: Number(form.sectionId || data.sections[0]?.id),
          subjectId: Number(form.subjectId || data.subjects[0]?.id),
          facultyId: Number(form.facultyId || data.faculty[0]?.id),
          dayOfWeek: form.dayOfWeek,
          startTime: form.startTime,
          endTime: form.endTime,
          room: form.room,
        }),
      });
      notify('Timetable entry scheduled without conflicts.', 'success');
      await queryClient.invalidateQueries({ queryKey: ['admin', 'timetables-console'] });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Scheduling conflict detected.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (id: number) => {
    try {
      await apiFetch(`/academic/timetables/${id}`, { method: 'DELETE' });
      notify('Timetable slot archived.', 'info');
      await queryClient.invalidateQueries({ queryKey: ['admin', 'timetables-console'] });
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Timetable Configuration"
        subtitle="Schedule section classes with automated faculty, section, and classroom conflict prevention."
        breadcrumbs={[{ label: 'Administration', to: '/admin/overview' }, { label: 'Timetables' }]}
      />

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="Schedule Class Slot" className="lg:col-span-4">
          {data.sessions.length === 0 || data.sections.length === 0 || data.subjects.length === 0 || data.faculty.length === 0 ? (
            <div className="space-y-3 text-sm text-muted">
              <p>Scheduling requires at least one academic session, class section, subject, and faculty member.</p>
              <div className="flex flex-wrap gap-2">
                <Link to="/admin/academics" className="rounded border border-action/30 bg-action-soft px-3 py-1.5 text-xs font-medium text-action hover:border-action">
                  Academic Setup
                </Link>
                {data.faculty.length === 0 && (
                  <Link to="/admin/faculty" className="rounded border border-action/30 bg-action-soft px-3 py-1.5 text-xs font-medium text-action hover:border-action">
                    Add Faculty
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleCreate} className="space-y-3">
            <FieldWrapper label="Section" required>
              <select className={selectClassName} value={form.sectionId || String(data.sections[0]?.id ?? '')} onChange={(e) => setForm((s) => ({ ...s, sectionId: e.target.value }))}>
                {data.sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>{sec.program.code} Sem {sec.semester.number} · {sec.name}</option>
                ))}
              </select>
            </FieldWrapper>
            <FieldWrapper label="Subject" required>
              <select className={selectClassName} value={form.subjectId || String(data.subjects[0]?.id ?? '')} onChange={(e) => setForm((s) => ({ ...s, subjectId: e.target.value }))}>
                {data.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>{sub.code} · {sub.title}</option>
                ))}
              </select>
            </FieldWrapper>
            <FieldWrapper label="Faculty" required>
              <select className={selectClassName} value={form.facultyId || String(data.faculty[0]?.id ?? '')} onChange={(e) => setForm((s) => ({ ...s, facultyId: e.target.value }))}>
                {data.faculty.map((f) => (
                  <option key={f.id} value={f.id}>{f.user.fullName} ({f.employeeCode})</option>
                ))}
              </select>
            </FieldWrapper>
            <FieldWrapper label="Day of Week" required>
              <select className={selectClassName} value={form.dayOfWeek} onChange={(e) => setForm((s) => ({ ...s, dayOfWeek: e.target.value }))}>
                {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </FieldWrapper>
            <div className="grid grid-cols-2 gap-2">
              <FieldWrapper label="Start" required>
                <input type="time" className={inputClassName} value={form.startTime} onChange={(e) => setForm((s) => ({ ...s, startTime: e.target.value }))} required />
              </FieldWrapper>
              <FieldWrapper label="End" required>
                <input type="time" className={inputClassName} value={form.endTime} onChange={(e) => setForm((s) => ({ ...s, endTime: e.target.value }))} required />
              </FieldWrapper>
            </div>
            <FieldWrapper label="Classroom / Lab" required>
              <input className={inputClassName} value={form.room} onChange={(e) => setForm((s) => ({ ...s, room: e.target.value }))} required />
            </FieldWrapper>
            <Button type="submit" loading={saving}>Add Timetable Slot</Button>
            </form>
          )}
        </Panel>

        <Panel title="Active Timetable Entries" className="lg:col-span-8">
          {data.entries.length === 0 ? (
            <p className="text-sm text-muted">No timetable entries configured yet.</p>
          ) : (
            <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase text-muted">
                  <th className="py-2 pr-3 font-semibold">Day & Time</th>
                  <th className="py-2 px-3 font-semibold">Section</th>
                  <th className="py-2 px-3 font-semibold">Subject</th>
                  <th className="py-2 px-3 font-semibold">Faculty</th>
                  <th className="py-2 px-3 font-semibold">Room</th>
                  <th className="py-2 pl-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.entries.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 pr-3 whitespace-nowrap">{e.dayOfWeek} · {e.startTime}–{e.endTime}</td>
                    <td className="py-2 px-3 text-xs">{e.section.program.code} S{e.section.semester.number} {e.section.name}</td>
                    <td className="py-2 px-3 font-medium">{e.subject.code}</td>
                    <td className="py-2 px-3 text-xs">{e.faculty.user.fullName}</td>
                    <td className="py-2 px-3 text-xs">{e.room}</td>
                    <td className="py-2 pl-3">
                      <Button size="sm" variant="ghost" onClick={() => setConfirmRemoveId(e.id)}>Remove</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </Panel>
      </div>

      <ConfirmDialog
        open={confirmRemoveId !== null}
        onClose={() => setConfirmRemoveId(null)}
        onConfirm={() => {
          if (confirmRemoveId !== null) {
            void handleArchive(confirmRemoveId);
            setConfirmRemoveId(null);
          }
        }}
        title="Archive Timetable Entry"
        description="Remove this scheduled class slot from active student and faculty timetables? Historical attendance records remain preserved."
        confirmLabel="Remove Slot"
      />
    </div>
  );
}
