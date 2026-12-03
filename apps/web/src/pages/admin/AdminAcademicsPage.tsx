import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, inputClassName, selectClassName } from '../../components/ui/FormField';
import { ErrorState, LoadingState, PageHeader, Panel, useToast } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

export function AdminAcademicsPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'sessions' | 'departments' | 'programs' | 'subjects'>('departments');

  const [sessionForm, setSessionForm] = useState({ code: '', name: '', startDate: '', endDate: '', isCurrent: false });
  const [deptForm, setDeptForm] = useState({ code: '', name: '', headName: '' });
  const [progForm, setProgForm] = useState({ departmentId: '', code: '', name: '', degreeType: 'UG', totalSemesters: '6' });
  const [subForm, setSubForm] = useState({ departmentId: '', programId: '', semesterId: '', code: '', title: '', credits: '4' });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'academics-all'],
    queryFn: async () => {
      const [sessions, departments, programs, subjects] = await Promise.all([
        apiFetch<{ items: Array<{ id: number; code: string; name: string; startDate: string; endDate: string; isCurrent: boolean; status: string }> }>('/academic/sessions'),
        apiFetch<{ items: Array<{ id: number; code: string; name: string; headName: string | null; status: string; _count: { programs: number; subjects: number; students: number } }> }>('/academic/departments'),
        apiFetch<{ items: Array<{ id: number; code: string; name: string; degreeType: string; totalSemesters: number; department: { code: string }; semesters: Array<{ id: number; number: number; name: string }> }> }>('/academic/programs'),
        apiFetch<{ items: Array<{ id: number; code: string; title: string; credits: number; status: string; program: { code: string }; semester: { number: number } }> }>('/academic/subjects'),
      ]);
      return {
        sessions: sessions.items,
        departments: departments.items,
        programs: programs.items,
        subjects: subjects.items,
      };
    },
  });

  if (isLoading) return <LoadingState label="Loading academic hierarchy..." />;
  if (error || !data) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load academic data'} onRetry={() => refetch()} />;
  }

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin', 'academics-all'] });

  const createSession = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/academic/sessions', { method: 'POST', body: JSON.stringify(sessionForm) });
      notify('Academic session created.', 'success');
      setSessionForm({ code: '', name: '', startDate: '', endDate: '', isCurrent: false });
      await refresh();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const createDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/academic/departments', { method: 'POST', body: JSON.stringify(deptForm) });
      notify('Department created.', 'success');
      setDeptForm({ code: '', name: '', headName: '' });
      await refresh();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const createProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/academic/programs', {
        method: 'POST',
        body: JSON.stringify({
          departmentId: Number(progForm.departmentId || data.departments[0]?.id),
          code: progForm.code,
          name: progForm.name,
          degreeType: progForm.degreeType,
          totalSemesters: Number(progForm.totalSemesters),
        }),
      });
      notify('Program and semesters created.', 'success');
      setProgForm({ departmentId: '', code: '', name: '', degreeType: 'UG', totalSemesters: '6' });
      await refresh();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const selectedProgram = data.programs.find((p) => String(p.id) === subForm.programId) ?? data.programs[0];

  const createSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/academic/subjects', {
        method: 'POST',
        body: JSON.stringify({
          departmentId: Number(subForm.departmentId || data.departments[0]?.id),
          programId: Number(subForm.programId || selectedProgram?.id),
          semesterId: Number(subForm.semesterId || selectedProgram?.semesters[0]?.id),
          code: subForm.code,
          title: subForm.title,
          credits: Number(subForm.credits),
        }),
      });
      notify('Subject created.', 'success');
      setSubForm({ departmentId: '', programId: '', semesterId: '', code: '', title: '', credits: '4' });
      await refresh();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Academic Structure & Curriculum"
        subtitle="Manage relational academic sessions, departments, degree programs, semesters, and subjects."
        breadcrumbs={[{ label: 'Administration', to: '/admin/overview' }, { label: 'Academic Setup' }]}
      />

      <div className="mb-5 flex flex-wrap gap-1 border-b border-border pb-2">
        {[
          ['departments', `Departments (${data.departments.length})`],
          ['programs', `Programs (${data.programs.length})`],
          ['subjects', `Subjects (${data.subjects.length})`],
          ['sessions', `Sessions (${data.sessions.length})`],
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

      {tab === 'departments' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <Panel title="Create Department" className="lg:col-span-4">
            <form onSubmit={createDepartment} className="space-y-3">
              <FieldWrapper label="Code" required>
                <input className={inputClassName} value={deptForm.code} onChange={(e) => setDeptForm((s) => ({ ...s, code: e.target.value }))} placeholder="LAW" required />
              </FieldWrapper>
              <FieldWrapper label="Department Name" required>
                <input className={inputClassName} value={deptForm.name} onChange={(e) => setDeptForm((s) => ({ ...s, name: e.target.value }))} required />
              </FieldWrapper>
              <FieldWrapper label="Head of Department">
                <input className={inputClassName} value={deptForm.headName} onChange={(e) => setDeptForm((s) => ({ ...s, headName: e.target.value }))} />
              </FieldWrapper>
              <Button type="submit">Create Department</Button>
            </form>
          </Panel>
          <Panel title="Departments" className="lg:col-span-8">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase text-muted">
                    <th className="py-2 pr-3 font-semibold">Code</th>
                    <th className="py-2 px-3 font-semibold">Name</th>
                    <th className="py-2 px-3 font-semibold">HoD</th>
                    <th className="py-2 px-3 font-semibold">Programs / Students</th>
                    <th className="py-2 pl-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.departments.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2.5 pr-3 font-semibold">{d.code}</td>
                      <td className="py-2.5 px-3">{d.name}</td>
                      <td className="py-2.5 px-3 text-muted">{d.headName ?? '—'}</td>
                      <td className="py-2.5 px-3 text-xs">{d._count.programs} programs · {d._count.students} students</td>
                      <td className="py-2.5 pl-3"><StatusBadge status={d.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}

      {tab === 'programs' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <Panel title="Create Academic Program" className="lg:col-span-4">
            <form onSubmit={createProgram} className="space-y-3">
              <FieldWrapper label="Department" required>
                <select className={selectClassName} value={progForm.departmentId || String(data.departments[0]?.id ?? '')} onChange={(e) => setProgForm((s) => ({ ...s, departmentId: e.target.value }))}>
                  {data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </FieldWrapper>
              <FieldWrapper label="Program Code" required>
                <input className={inputClassName} value={progForm.code} onChange={(e) => setProgForm((s) => ({ ...s, code: e.target.value }))} required />
              </FieldWrapper>
              <FieldWrapper label="Program Name" required>
                <input className={inputClassName} value={progForm.name} onChange={(e) => setProgForm((s) => ({ ...s, name: e.target.value }))} required />
              </FieldWrapper>
              <FieldWrapper label="Total Semesters" required>
                <input type="number" min={1} max={12} className={inputClassName} value={progForm.totalSemesters} onChange={(e) => setProgForm((s) => ({ ...s, totalSemesters: e.target.value }))} required />
              </FieldWrapper>
              <Button type="submit">Create Program</Button>
            </form>
          </Panel>
          <Panel title="Programs" className="lg:col-span-8">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase text-muted">
                    <th className="py-2 pr-3 font-semibold">Code</th>
                    <th className="py-2 px-3 font-semibold">Name</th>
                    <th className="py-2 px-3 font-semibold">Dept</th>
                    <th className="py-2 pl-3 font-semibold">Semesters</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.programs.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-3 font-semibold">{p.code}</td>
                      <td className="py-2.5 px-3">{p.name}</td>
                      <td className="py-2.5 px-3">{p.department.code}</td>
                      <td className="py-2.5 pl-3">{p.semesters.length} / {p.totalSemesters}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}

      {tab === 'subjects' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <Panel title="Add Subject" className="lg:col-span-4">
            <form onSubmit={createSubject} className="space-y-3">
              <FieldWrapper label="Department" required>
                <select className={selectClassName} value={subForm.departmentId || String(data.departments[0]?.id ?? '')} onChange={(e) => setSubForm((s) => ({ ...s, departmentId: e.target.value }))}>
                  {data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </FieldWrapper>
              <FieldWrapper label="Program" required>
                <select className={selectClassName} value={subForm.programId || String(selectedProgram?.id ?? '')} onChange={(e) => setSubForm((s) => ({ ...s, programId: e.target.value, semesterId: '' }))}>
                  {data.programs.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
                </select>
              </FieldWrapper>
              <FieldWrapper label="Semester" required>
                <select className={selectClassName} value={subForm.semesterId || String(selectedProgram?.semesters[0]?.id ?? '')} onChange={(e) => setSubForm((s) => ({ ...s, semesterId: e.target.value }))}>
                  {(selectedProgram?.semesters ?? []).map((sem) => <option key={sem.id} value={sem.id}>{sem.name}</option>)}
                </select>
              </FieldWrapper>
              <FieldWrapper label="Subject Code" required>
                <input className={inputClassName} value={subForm.code} onChange={(e) => setSubForm((s) => ({ ...s, code: e.target.value }))} required />
              </FieldWrapper>
              <FieldWrapper label="Title" required>
                <input className={inputClassName} value={subForm.title} onChange={(e) => setSubForm((s) => ({ ...s, title: e.target.value }))} required />
              </FieldWrapper>
              <FieldWrapper label="Credits" required>
                <input type="number" min={1} max={12} className={inputClassName} value={subForm.credits} onChange={(e) => setSubForm((s) => ({ ...s, credits: e.target.value }))} required />
              </FieldWrapper>
              <Button type="submit">Add Subject</Button>
            </form>
          </Panel>
          <Panel title="Subject Catalogue" className="lg:col-span-8">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase text-muted">
                    <th className="py-2 pr-3 font-semibold">Code</th>
                    <th className="py-2 px-3 font-semibold">Title</th>
                    <th className="py-2 px-3 font-semibold">Program / Sem</th>
                    <th className="py-2 px-3 font-semibold">Credits</th>
                    <th className="py-2 pl-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.subjects.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 pr-3 font-semibold">{s.code}</td>
                      <td className="py-2.5 px-3">{s.title}</td>
                      <td className="py-2.5 px-3">{s.program.code} · Sem {s.semester.number}</td>
                      <td className="py-2.5 px-3">{s.credits}</td>
                      <td className="py-2.5 pl-3"><StatusBadge status={s.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}

      {tab === 'sessions' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <Panel title="Create Academic Session" className="lg:col-span-4">
            <form onSubmit={createSession} className="space-y-3">
              <FieldWrapper label="Session Code" required>
                <input className={inputClassName} value={sessionForm.code} onChange={(e) => setSessionForm((s) => ({ ...s, code: e.target.value }))} placeholder="2027-28" required />
              </FieldWrapper>
              <FieldWrapper label="Session Name" required>
                <input className={inputClassName} value={sessionForm.name} onChange={(e) => setSessionForm((s) => ({ ...s, name: e.target.value }))} required />
              </FieldWrapper>
              <FieldWrapper label="Start Date" required>
                <input type="date" className={inputClassName} value={sessionForm.startDate} onChange={(e) => setSessionForm((s) => ({ ...s, startDate: e.target.value }))} required />
              </FieldWrapper>
              <FieldWrapper label="End Date" required>
                <input type="date" className={inputClassName} value={sessionForm.endDate} onChange={(e) => setSessionForm((s) => ({ ...s, endDate: e.target.value }))} required />
              </FieldWrapper>
              <Button type="submit">Create Session</Button>
            </form>
          </Panel>
          <Panel title="Academic Sessions" className="lg:col-span-8">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase text-muted">
                    <th className="py-2 pr-3 font-semibold">Code</th>
                    <th className="py-2 px-3 font-semibold">Name</th>
                    <th className="py-2 px-3 font-semibold">Dates</th>
                    <th className="py-2 pl-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.sessions.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 pr-3 font-semibold">{s.code} {s.isCurrent ? '(Current)' : ''}</td>
                      <td className="py-2.5 px-3">{s.name}</td>
                      <td className="py-2.5 px-3 text-xs text-muted">{s.startDate.slice(0, 10)} → {s.endDate.slice(0, 10)}</td>
                      <td className="py-2.5 pl-3"><StatusBadge status={s.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
