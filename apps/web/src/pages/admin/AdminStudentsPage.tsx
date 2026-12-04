import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import { Download, Plus, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { DataTable } from '../../components/ui/DataTable';
import { FieldWrapper, inputClassName, selectClassName, textareaClassName } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { ErrorState, PageHeader, Panel, useToast } from '../../components/ui/States';
import { apiFetch, downloadFile } from '../../services/api';
import { PaginatedResponse } from '../../types/api';

interface StudentRow {
  id: number;
  enrollmentNumber: string;
  batchYear: number;
  academicStatus: string;
  user: { id: number; email: string; fullName: string; phone: string | null; status: string };
  department: { id: number; code: string; name: string };
  program: { id: number; code: string; name: string };
  currentSemester: { id: number; number: number; name: string };
  section: { id: number; name: string };
}

interface AcademicRefs {
  departments: Array<{ id: number; code: string; name: string }>;
  programs: Array<{ id: number; code: string; name: string; departmentId: number; semesters: Array<{ id: number; number: number; name: string }> }>;
  sections: Array<{ id: number; name: string; programId: number; semesterId: number }>;
  subjects: Array<{ id: number; code: string; title: string }>;
  sessions: Array<{ id: number; code: string; isCurrent: boolean }>;
}

export function AdminStudentsPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [programId, setProgramId] = useState('');
  const [academicStatus, setAcademicStatus] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<StudentRow | null>(null);
  const [enrollTarget, setEnrollTarget] = useState<StudentRow | null>(null);

  // Create student form state
  const [formState, setFormState] = useState({
    fullName: '',
    username: '',
    email: '',
    enrollmentNumber: '',
    password: '',
    departmentId: '',
    programId: '',
    currentSemesterId: '',
    sectionId: '',
    batchYear: '2026',
    phone: '',
  });
  const [submitting, setSubmitting] = useState(false);

  // CSV Import state
  const [csvText, setCsvText] = useState(
    'enrollmentNumber,fullName,email,programCode,semesterNumber,sectionName,batchYear,phone\nCS-2026-9001,Riya Deshpande,student.9001@university.edu,BCA,3,Section A,2025,+91-90000-11111',
  );
  const [importPreview, setImportPreview] = useState<{
    validCount: number;
    errorCount: number;
    errors: Array<{ rowNumber: number; message: string }>;
    parsedRows: Array<Record<string, string>>;
  } | null>(null);

  const [enrollSubjectId, setEnrollSubjectId] = useState('');

  const qs = new URLSearchParams({ page: String(page), pageSize: '15' });
  if (search) qs.set('search', search);
  if (departmentId) qs.set('departmentId', departmentId);
  if (programId) qs.set('programId', programId);
  if (academicStatus) qs.set('academicStatus', academicStatus);

  const studentsQuery = useQuery({
    queryKey: ['admin', 'students', page, search, departmentId, programId, academicStatus],
    queryFn: () => apiFetch<PaginatedResponse<StudentRow>>(`/students?${qs.toString()}`),
  });

  const refsQuery = useQuery({
    queryKey: ['admin', 'academic-refs'],
    queryFn: async (): Promise<AcademicRefs> => {
      const [d, p, s, sub, ses] = await Promise.all([
        apiFetch<{ items: AcademicRefs['departments'] }>('/academic/departments'),
        apiFetch<{ items: AcademicRefs['programs'] }>('/academic/programs'),
        apiFetch<{ items: AcademicRefs['sections'] }>('/academic/sections'),
        apiFetch<{ items: AcademicRefs['subjects'] }>('/academic/subjects'),
        apiFetch<{ items: AcademicRefs['sessions'] }>('/academic/sessions'),
      ]);
      return { departments: d.items, programs: p.items, sections: s.items, subjects: sub.items, sessions: ses.items };
    },
  });

  const refs = refsQuery.data;

  const parseCsvRows = (raw: string): Array<Record<string, string>> => {
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return [];
    const headers = lines[0]!.split(',').map((h) => h.trim());
    return lines.slice(1).map((line) => {
      const vals = line.split(',').map((v) => v.trim());
      const obj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        obj[h] = vals[idx] ?? '';
      });
      return obj;
    });
  };

  const handlePreviewCsv = async () => {
    const parsedRows = parseCsvRows(csvText);
    if (parsedRows.length === 0) {
      notify('Enter CSV header and at least one student row.', 'error');
      return;
    }
    try {
      const res = await apiFetch<{
        validCount: number;
        errorCount: number;
        errors: Array<{ rowNumber: number; message: string }>;
      }>('/students/import/preview', {
        method: 'POST',
        body: JSON.stringify({ rows: parsedRows }),
      });
      setImportPreview({ ...res, parsedRows });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Preview failed.', 'error');
    }
  };

  const handleCommitCsv = async () => {
    if (!importPreview || importPreview.errorCount > 0) return;
    setSubmitting(true);
    try {
      const res = await apiFetch<{ importedCount: number }>('/students/import/commit', {
        method: 'POST',
        body: JSON.stringify({ rows: importPreview.parsedRows }),
      });
      notify(`Imported ${res.importedCount} student(s) successfully.`, 'success');
      setImportOpen(false);
      setImportPreview(null);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'students'] });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Import failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch('/students', {
        method: 'POST',
        body: JSON.stringify({
          fullName: formState.fullName,
          username: formState.username.trim() || undefined,
          email: formState.email,
          enrollmentNumber: formState.enrollmentNumber,
          password: formState.password,
          departmentId: Number(formState.departmentId),
          programId: Number(formState.programId),
          currentSemesterId: Number(formState.currentSemesterId),
          sectionId: Number(formState.sectionId),
          batchYear: Number(formState.batchYear),
          phone: formState.phone || undefined,
        }),
      });
      notify('Student created and enrolled in semester subjects.', 'success');
      setCreateOpen(false);
      setFormState({
        fullName: '',
        username: '',
        email: '',
        enrollmentNumber: '',
        password: '',
        departmentId: '',
        programId: '',
        currentSemesterId: '',
        sectionId: '',
        batchYear: '2026',
        phone: '',
      });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'students'] });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create student.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleAccountStatus = async (student: StudentRow) => {
    const nextStatus = student.user.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await apiFetch(`/users/${student.user.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      notify(`Account ${nextStatus.toLowerCase()} for ${student.user.fullName}.`, 'success');
      await queryClient.invalidateQueries({ queryKey: ['admin', 'students'] });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const handleEnrollStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollTarget || !refs) return;
    const currentSession = refs.sessions.find((s) => s.isCurrent) ?? refs.sessions[0];
    if (!currentSession) return;
    setSubmitting(true);
    try {
      await apiFetch('/academic/enrollments', {
        method: 'POST',
        body: JSON.stringify({
          studentId: enrollTarget.id,
          subjectId: Number(enrollSubjectId || refs.subjects[0]?.id),
          academicSessionId: currentSession.id,
          sectionId: enrollTarget.section.id,
        }),
      });
      notify('Subject enrollment saved.', 'success');
      setEnrollTarget(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to enroll student.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const columns: ColumnDef<StudentRow, unknown>[] = [
    {
      header: 'Enrollment No',
      accessorKey: 'enrollmentNumber',
      cell: ({ row }) => <span className="whitespace-nowrap font-mono text-xs">{row.original.enrollmentNumber}</span>,
    },
    {
      header: 'Student',
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-ink">{row.original.user.fullName}</div>
          <div className="text-xs text-muted">{row.original.user.email}</div>
        </div>
      ),
    },
    {
      header: 'Program & Sem',
      accessorFn: (r) => `${r.program.code} · Sem ${r.currentSemester.number} (${r.section.name})`,
    },
    { header: 'Dept', accessorFn: (r) => r.department.code },
    {
      header: 'Academic',
      cell: ({ row }) => <StatusBadge status={row.original.academicStatus} />,
    },
    {
      header: 'Account',
      cell: ({ row }) => <StatusBadge status={row.original.user.status} />,
    },
    {
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => setSelectedStudent(row.original)}>
            Details
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setEnrollTarget(row.original)}>
            Enroll
          </Button>
          <Button size="sm" variant="ghost" onClick={() => handleToggleAccountStatus(row.original)}>
            {row.original.user.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
          </Button>
        </div>
      ),
    },
  ];

  const selectedProgram = refs?.programs.find((p) => String(p.id) === formState.programId);
  const matchingSections = (refs?.sections ?? []).filter(
    (s) =>
      (!formState.programId || String(s.programId) === formState.programId) &&
      (!formState.currentSemesterId || String(s.semesterId) === formState.currentSemesterId),
  );

  return (
    <div>
      <PageHeader
        title="Student Directory & Enrollment"
        subtitle="Search, filter, enroll, import, and manage student accounts."
        breadcrumbs={[{ label: 'Administration', to: '/admin/overview' }, { label: 'Students' }]}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => downloadFile(`/students/export?${qs.toString()}`, 'campussync-students.csv')}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload className="h-3.5 w-3.5" />
              Import CSV
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              New Student
            </Button>
          </>
        }
      />

      <Panel className="mb-4">
        <div className="grid gap-3 md:grid-cols-4">
          <input
            aria-label="Search students"
            placeholder="Search name, email, or enrollment..."
            className={inputClassName}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <select
            aria-label="Filter by department"
            className={selectClassName}
            value={departmentId}
            onChange={(e) => {
              setDepartmentId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Departments</option>
            {refs?.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} · {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by program"
            className={selectClassName}
            value={programId}
            onChange={(e) => {
              setProgramId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Programs</option>
            {refs?.programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by academic status"
            className={selectClassName}
            value={academicStatus}
            onChange={(e) => {
              setAcademicStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            {['ACTIVE', 'PROBATION', 'GRADUATED', 'WITHDRAWN', 'SUSPENDED'].map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </Panel>

      {studentsQuery.error ? (
        <ErrorState message={(studentsQuery.error as Error).message} onRetry={() => studentsQuery.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={studentsQuery.data?.items ?? []}
          isLoading={studentsQuery.isLoading}
          pagination={studentsQuery.data?.pagination}
          onPageChange={setPage}
        />
      )}

      {/* Create Student Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Student Record" maxWidth="lg">
        {!refs || refs.departments.length === 0 || refs.programs.length === 0 || refs.sections.length === 0 ? (
          <div className="space-y-3 text-sm text-muted">
            <p>
              Creating a student record requires an academic session, department, degree program, and class section.
            </p>
            <Link
              to="/admin/academics"
              onClick={() => setCreateOpen(false)}
              className="inline-block rounded border border-action/30 bg-action-soft px-3 py-1.5 text-xs font-medium text-action hover:border-action"
            >
              Open Academic Setup
            </Link>
          </div>
        ) : (
        <form onSubmit={handleCreateStudent} className="grid gap-3 sm:grid-cols-2" autoComplete="off">
          <FieldWrapper label="Full Name" required>
            <input
              className={inputClassName}
              autoComplete="off"
              value={formState.fullName}
              onChange={(e) => setFormState((s) => ({ ...s, fullName: e.target.value }))}
              required
            />
          </FieldWrapper>
          <FieldWrapper label="Username" hint="Optional; derived from enrollment number if blank.">
            <input
              className={inputClassName}
              autoComplete="off"
              value={formState.username}
              onChange={(e) => setFormState((s) => ({ ...s, username: e.target.value }))}
              placeholder="e.g., cs-2026-0100"
            />
          </FieldWrapper>
          <FieldWrapper label="Institutional Email" required>
            <input
              type="email"
              className={inputClassName}
              autoComplete="off"
              value={formState.email}
              onChange={(e) => setFormState((s) => ({ ...s, email: e.target.value }))}
              required
            />
          </FieldWrapper>
          <FieldWrapper label="Enrollment Number" required>
            <input
              className={inputClassName}
              autoComplete="off"
              value={formState.enrollmentNumber}
              onChange={(e) => setFormState((s) => ({ ...s, enrollmentNumber: e.target.value }))}
              placeholder="CS-2026-0100"
              required
            />
          </FieldWrapper>
          <FieldWrapper label="Initial Password" required>
            <input
              type="password"
              className={inputClassName}
              autoComplete="new-password"
              value={formState.password}
              onChange={(e) => setFormState((s) => ({ ...s, password: e.target.value }))}
              required
            />
          </FieldWrapper>
          <FieldWrapper label="Department" required>
            <select
              className={selectClassName}
              value={formState.departmentId}
              onChange={(e) => setFormState((s) => ({ ...s, departmentId: e.target.value }))}
              required
            >
              <option value="">Select department</option>
              {refs?.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </FieldWrapper>
          <FieldWrapper label="Program" required>
            <select
              className={selectClassName}
              value={formState.programId}
              onChange={(e) =>
                setFormState((s) => ({ ...s, programId: e.target.value, currentSemesterId: '', sectionId: '' }))
              }
              required
            >
              <option value="">Select program</option>
              {refs?.programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </select>
          </FieldWrapper>
          <FieldWrapper label="Semester" required>
            <select
              className={selectClassName}
              value={formState.currentSemesterId}
              onChange={(e) => setFormState((s) => ({ ...s, currentSemesterId: e.target.value, sectionId: '' }))}
              required
            >
              <option value="">Select semester</option>
              {(selectedProgram?.semesters ?? []).map((sem) => (
                <option key={sem.id} value={sem.id}>
                  {sem.name}
                </option>
              ))}
            </select>
          </FieldWrapper>
          <FieldWrapper label="Section" required>
            <select
              className={selectClassName}
              value={formState.sectionId}
              onChange={(e) => setFormState((s) => ({ ...s, sectionId: e.target.value }))}
              required
            >
              <option value="">Select section</option>
              {matchingSections.map((sec) => (
                <option key={sec.id} value={sec.id}>
                  {sec.name}
                </option>
              ))}
            </select>
          </FieldWrapper>
          <FieldWrapper label="Batch Year" required>
            <input
              type="number"
              className={inputClassName}
              value={formState.batchYear}
              onChange={(e) => setFormState((s) => ({ ...s, batchYear: e.target.value }))}
              required
            />
          </FieldWrapper>
          <FieldWrapper label="Phone">
            <input
              className={inputClassName}
              value={formState.phone}
              onChange={(e) => setFormState((s) => ({ ...s, phone: e.target.value }))}
            />
          </FieldWrapper>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Create Student
            </Button>
          </div>
        </form>
        )}
      </Modal>

      {/* CSV Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Bulk Student CSV Import"
        subtitle="Validate rows before committing. Partial imports with row errors are rejected."
        maxWidth="lg"
      >
        <div className="space-y-4">
          <FieldWrapper label="CSV Content" hint="Columns: enrollmentNumber,fullName,email,programCode,semesterNumber,sectionName,batchYear,phone">
            <textarea rows={6} className={`${textareaClassName} font-mono text-xs`} value={csvText} onChange={(e) => setCsvText(e.target.value)} />
          </FieldWrapper>

          <div className="flex gap-2">
            <Button variant="secondary" onClick={handlePreviewCsv}>
              Validate & Preview
            </Button>
            {importPreview && importPreview.errorCount === 0 && (
              <Button onClick={handleCommitCsv} loading={submitting}>
                Commit {importPreview.validCount} Student(s)
              </Button>
            )}
          </div>

          {importPreview && (
            <div className="rounded border border-border bg-subtle p-3 text-xs">
              <div>
                Valid rows: <strong>{importPreview.validCount}</strong> · Errors: <strong>{importPreview.errorCount}</strong>
              </div>
              {importPreview.errors.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-red-700">
                  {importPreview.errors.map((err, i) => (
                    <li key={i}>
                      Row {err.rowNumber}: {err.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </Modal>

      {/* Detail Modal */}
      <Modal
        open={!!selectedStudent}
        onClose={() => setSelectedStudent(null)}
        title={selectedStudent?.user.fullName ?? 'Student Details'}
        subtitle={selectedStudent?.enrollmentNumber}
      >
        {selectedStudent && (
          <dl className="divide-y divide-border text-sm">
            {[
              ['Email', selectedStudent.user.email],
              ['Phone', selectedStudent.user.phone ?? '—'],
              ['Department', selectedStudent.department.name],
              ['Program', selectedStudent.program.name],
              ['Semester', selectedStudent.currentSemester.name],
              ['Section', selectedStudent.section.name],
              ['Batch Year', String(selectedStudent.batchYear)],
              ['Academic Status', selectedStudent.academicStatus],
              ['Account Status', selectedStudent.user.status],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-2">
                <dt className="text-muted">{k}</dt>
                <dd className="font-medium text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </Modal>

      {/* Enroll Subject Modal */}
      <Modal
        open={!!enrollTarget}
        onClose={() => setEnrollTarget(null)}
        title={`Enroll ${enrollTarget?.user.fullName ?? ''}`}
        subtitle={enrollTarget?.enrollmentNumber}
      >
        <form onSubmit={handleEnrollStudent} className="space-y-4">
          <FieldWrapper label="Subject" required>
            <select
              className={selectClassName}
              value={enrollSubjectId || String(refs?.subjects[0]?.id ?? '')}
              onChange={(e) => setEnrollSubjectId(e.target.value)}
            >
              {refs?.subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.code} · {sub.title}
                </option>
              ))}
            </select>
          </FieldWrapper>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEnrollTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Enroll Student
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
