import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { DataTable } from '../../components/ui/DataTable';
import { FieldWrapper, inputClassName, selectClassName } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { ErrorState, PageHeader, Panel, useToast } from '../../components/ui/States';
import { apiFetch } from '../../services/api';
import { PaginatedResponse } from '../../types/api';

interface FacultyRow {
  id: number;
  employeeCode: string;
  designation: string;
  officeRoom: string | null;
  status: string;
  user: { id: number; email: string; fullName: string; phone: string | null; status: string };
  department: { id: number; code: string; name: string };
  assignments: Array<{ id: number; subject: { code: string; title: string }; section: { name: string } }>;
}

export function AdminFacultyPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<FacultyRow | null>(null);
  const [saving, setSaving] = useState(false);

  const [formState, setFormState] = useState({
    fullName: '',
    username: '',
    email: '',
    employeeCode: '',
    password: '',
    departmentId: '',
    designation: 'Assistant Professor',
    officeRoom: '',
  });

  const [assignForm, setAssignForm] = useState({ subjectId: '', sectionId: '', academicSessionId: '' });

  const facultyQuery = useQuery({
    queryKey: ['admin', 'faculty', page, search],
    queryFn: () =>
      apiFetch<PaginatedResponse<FacultyRow>>(
        `/faculty?page=${page}&pageSize=15&search=${encodeURIComponent(search)}`,
      ),
  });

  const refsQuery = useQuery({
    queryKey: ['admin', 'faculty-refs'],
    queryFn: async () => {
      const [depts, subs, secs, sessions] = await Promise.all([
        apiFetch<{ items: Array<{ id: number; code: string; name: string }> }>('/academic/departments'),
        apiFetch<{ items: Array<{ id: number; code: string; title: string }> }>('/academic/subjects'),
        apiFetch<{ items: Array<{ id: number; name: string; program: { code: string }; semester: { number: number } }> }>('/academic/sections'),
        apiFetch<{ items: Array<{ id: number; code: string; isCurrent: boolean }> }>('/academic/sessions'),
      ]);
      return {
        departments: depts.items,
        subjects: subs.items,
        sections: secs.items,
        sessions: sessions.items,
      };
    },
  });

  const refs = refsQuery.data;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/faculty', {
        method: 'POST',
        body: JSON.stringify({
          ...formState,
          username: formState.username.trim() || undefined,
          departmentId: Number(formState.departmentId || refs?.departments[0]?.id),
        }),
      });
      notify('Faculty account created.', 'success');
      setCreateOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'faculty'] });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create faculty.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTarget || !refs) return;
    setSaving(true);
    try {
      const currentSess = refs.sessions.find((s) => s.isCurrent) ?? refs.sessions[0];
      await apiFetch('/academic/faculty-assignments', {
        method: 'POST',
        body: JSON.stringify({
          facultyId: assignTarget.id,
          subjectId: Number(assignForm.subjectId || refs.subjects[0]?.id),
          sectionId: Number(assignForm.sectionId || refs.sections[0]?.id),
          academicSessionId: Number(assignForm.academicSessionId || currentSess?.id),
        }),
      });
      notify('Course assignment saved.', 'success');
      setAssignTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'faculty'] });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to assign course.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnDef<FacultyRow, unknown>[] = [
    { header: 'Code', accessorKey: 'employeeCode' },
    {
      header: 'Faculty Member',
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-ink">{row.original.user.fullName}</div>
          <div className="text-xs text-muted">{row.original.user.email}</div>
        </div>
      ),
    },
    { header: 'Department', accessorFn: (r) => r.department.code },
    { header: 'Designation', accessorKey: 'designation' },
    {
      header: 'Assigned Courses',
      cell: ({ row }) =>
        row.original.assignments.length === 0 ? (
          <span className="text-xs text-muted">None</span>
        ) : (
          <span className="text-xs">
            {row.original.assignments.map((a) => `${a.subject.code} (${a.section.name})`).join(', ')}
          </span>
        ),
    },
    { header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.user.status} /> },
    {
      header: 'Actions',
      cell: ({ row }) => (
        <Button size="sm" variant="secondary" onClick={() => setAssignTarget(row.original)}>
          Assign Course
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Faculty Directory & Allocations"
        subtitle="Manage faculty profiles, departments, and subject-section teaching assignments."
        breadcrumbs={[{ label: 'Administration', to: '/admin/overview' }, { label: 'Faculty' }]}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            New Faculty
          </Button>
        }
      />

      <Panel className="mb-4">
        <input
          aria-label="Search faculty"
          placeholder="Search faculty by name, email, or employee code..."
          className={`${inputClassName} max-w-md`}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </Panel>

      {facultyQuery.error ? (
        <ErrorState message={(facultyQuery.error as Error).message} onRetry={() => facultyQuery.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={facultyQuery.data?.items ?? []}
          isLoading={facultyQuery.isLoading}
          pagination={facultyQuery.data?.pagination}
          onPageChange={setPage}
        />
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Faculty Member">
        {!refs || refs.departments.length === 0 ? (
          <div className="space-y-3 text-sm text-muted">
            <p>At least one academic department is required before registering faculty members.</p>
            <Link
              to="/admin/academics?tab=departments"
              onClick={() => setCreateOpen(false)}
              className="inline-block rounded border border-action/30 bg-action-soft px-3 py-1.5 text-xs font-medium text-action hover:border-action"
            >
              Configure Department in Academic Setup
            </Link>
          </div>
        ) : (
          <form onSubmit={handleCreate} className="space-y-3" autoComplete="off">
            <FieldWrapper label="Full Name" required>
              <input className={inputClassName} autoComplete="off" value={formState.fullName} onChange={(e) => setFormState((s) => ({ ...s, fullName: e.target.value }))} required />
            </FieldWrapper>
            <FieldWrapper label="Username" hint="Optional; derived from employee code if left blank.">
              <input className={inputClassName} autoComplete="off" value={formState.username} onChange={(e) => setFormState((s) => ({ ...s, username: e.target.value }))} placeholder="e.g., fac-101" />
            </FieldWrapper>
            <FieldWrapper label="Email" required>
              <input type="email" className={inputClassName} autoComplete="off" value={formState.email} onChange={(e) => setFormState((s) => ({ ...s, email: e.target.value }))} required />
            </FieldWrapper>
            <FieldWrapper label="Employee Code" required>
              <input className={inputClassName} autoComplete="off" value={formState.employeeCode} onChange={(e) => setFormState((s) => ({ ...s, employeeCode: e.target.value }))} required />
            </FieldWrapper>
            <FieldWrapper label="Initial Password" required>
              <input type="password" className={inputClassName} autoComplete="new-password" value={formState.password} onChange={(e) => setFormState((s) => ({ ...s, password: e.target.value }))} required />
            </FieldWrapper>
            <FieldWrapper label="Department" required>
              <select className={selectClassName} value={formState.departmentId || String(refs.departments[0]?.id ?? '')} onChange={(e) => setFormState((s) => ({ ...s, departmentId: e.target.value }))}>
                {refs.departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </FieldWrapper>
            <FieldWrapper label="Designation" required>
              <input className={inputClassName} value={formState.designation} onChange={(e) => setFormState((s) => ({ ...s, designation: e.target.value }))} required />
            </FieldWrapper>
            <FieldWrapper label="Office Room">
              <input className={inputClassName} value={formState.officeRoom} onChange={(e) => setFormState((s) => ({ ...s, officeRoom: e.target.value }))} />
            </FieldWrapper>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" loading={saving}>Create Faculty</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!assignTarget} onClose={() => setAssignTarget(null)} title={`Assign Subject to ${assignTarget?.user.fullName ?? ''}`}>
        {!refs || refs.subjects.length === 0 || refs.sections.length === 0 || refs.sessions.length === 0 ? (
          <div className="space-y-3 text-sm text-muted">
            <p>Configure at least one academic session, section, and subject before assigning teaching courses.</p>
            <Link
              to="/admin/academics"
              onClick={() => setAssignTarget(null)}
              className="inline-block rounded border border-action/30 bg-action-soft px-3 py-1.5 text-xs font-medium text-action hover:border-action"
            >
              Open Academic Setup
            </Link>
          </div>
        ) : (
          <form onSubmit={handleAssign} className="space-y-3">
            <FieldWrapper label="Subject" required>
              <select className={selectClassName} value={assignForm.subjectId || String(refs.subjects[0]?.id ?? '')} onChange={(e) => setAssignForm((s) => ({ ...s, subjectId: e.target.value }))}>
                {refs.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>{sub.code} · {sub.title}</option>
                ))}
              </select>
            </FieldWrapper>
            <FieldWrapper label="Section" required>
              <select className={selectClassName} value={assignForm.sectionId || String(refs.sections[0]?.id ?? '')} onChange={(e) => setAssignForm((s) => ({ ...s, sectionId: e.target.value }))}>
                {refs.sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>{sec.program.code} Sem {sec.semester.number} · {sec.name}</option>
                ))}
              </select>
            </FieldWrapper>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setAssignTarget(null)}>Cancel</Button>
              <Button type="submit" loading={saving}>Save Assignment</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
