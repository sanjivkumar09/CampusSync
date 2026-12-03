import { useQuery } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import { StatusBadge } from '../../components/ui/Badge';
import { DataTable } from '../../components/ui/DataTable';
import { ErrorState, LoadingState, PageHeader } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

interface EnrollmentRow {
  id: number;
  status: string;
  subject: {
    code: string;
    title: string;
    credits: number;
    maxMarks: number;
    passingMarks: number;
    program: { code: string };
    semester: { number: number; name: string };
  };
  section: { name: string };
  academicSession: { code: string; name: string };
}

export function StudentCoursesPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['student', 'enrollments'],
    queryFn: () => apiFetch<{ items: EnrollmentRow[] }>('/academic/enrollments'),
  });

  if (isLoading) return <LoadingState label="Loading enrolled subjects..." />;
  if (error) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load courses'} onRetry={() => refetch()} />;
  }

  const columns: ColumnDef<EnrollmentRow, unknown>[] = [
    { header: 'Code', accessorFn: (r) => r.subject.code },
    { header: 'Subject Title', accessorFn: (r) => r.subject.title },
    { header: 'Program / Sem', accessorFn: (r) => `${r.subject.program.code} · Sem ${r.subject.semester.number}` },
    { header: 'Section', accessorFn: (r) => r.section.name },
    { header: 'Credits', accessorFn: (r) => r.subject.credits },
    { header: 'Pass / Max', accessorFn: (r) => `${r.subject.passingMarks} / ${r.subject.maxMarks}` },
    { header: 'Session', accessorFn: (r) => r.academicSession.code },
    {
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
  ];

  return (
    <div>
      <PageHeader
        title="My Enrolled Courses"
        subtitle="Active subject registrations for your current academic session."
        breadcrumbs={[{ label: 'Student Portal', to: '/student/overview' }, { label: 'My Courses' }]}
      />
      <DataTable
        columns={columns}
        data={data?.items ?? []}
        emptyTitle="No active enrollments"
        emptyDescription="Contact Academic Administration if your course enrollments have not been assigned."
      />
    </div>
  );
}
