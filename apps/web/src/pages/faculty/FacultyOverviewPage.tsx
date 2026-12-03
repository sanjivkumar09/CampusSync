import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ErrorState, LoadingState, PageHeader, Panel } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

interface FacultyDashboardData {
  faculty: {
    employeeCode: string;
    designation: string;
    officeRoom: string | null;
    user: { fullName: string; email: string };
    department: { code: string; name: string };
  };
  assignments: Array<{
    id: number;
    subject: { id: number; code: string; title: string; program: { code: string }; semester: { number: number } };
    section: { id: number; name: string };
    academicSession: { code: string };
  }>;
  todaysSchedule: Array<{
    id: number;
    startTime: string;
    endTime: string;
    room: string;
    subject: { id: number; code: string; title: string };
    section: { id: number; name: string; program: { code: string } };
  }>;
  pendingTodaySessions: Array<{
    id: number;
    subject: { id: number; code: string; title: string };
    section: { id: number; name: string };
  }>;
  recentSessions: Array<{
    id: number;
    sessionDate: string;
    startTime: string;
    endTime: string;
    topic: string | null;
    subject: { code: string; title: string };
    section: { name: string };
    _count: { attendanceRecords: number };
  }>;
  notices: Array<{
    id: number;
    title: string;
    body: string;
    publishedAt: string | null;
  }>;
}

export function FacultyOverviewPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['faculty', 'dashboard'],
    queryFn: () => apiFetch<FacultyDashboardData>('/faculty/me/dashboard'),
  });

  if (isLoading) return <LoadingState label="Loading faculty dashboard..." />;
  if (error || !data) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load dashboard'} onRetry={() => refetch()} />;
  }

  return (
    <div>
      <PageHeader
        title="Faculty Teaching Workspace"
        subtitle={`${data.faculty.designation} · ${data.faculty.department.name} · ${data.faculty.employeeCode}`}
        breadcrumbs={[{ label: 'Faculty Portal' }, { label: 'Dashboard' }]}
        actions={
          <Link to="/faculty/attendance">
            <Button>Record Class Attendance</Button>
          </Link>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border border-border bg-surface p-4 shadow-card">
          <div className="text-xs text-muted">Assigned Classes</div>
          <div className="mt-1 text-xl font-semibold text-ink">{data.assignments.length}</div>
          <div className="mt-1 text-xs text-muted">Active subject-section allocations</div>
        </div>
        <div className="rounded-md border border-border bg-surface p-4 shadow-card">
          <div className="text-xs text-muted">Today's Classes</div>
          <div className="mt-1 text-xl font-semibold text-ink">{data.todaysSchedule.length}</div>
          <div className="mt-1 text-xs text-muted">{data.pendingTodaySessions.length} pending attendance today</div>
        </div>
        <div className="rounded-md border border-border bg-surface p-4 shadow-card">
          <div className="text-xs text-muted">Office Room</div>
          <div className="mt-1 text-xl font-semibold text-ink">{data.faculty.officeRoom ?? '—'}</div>
          <div className="mt-1 text-xs text-muted">{data.faculty.department.code} Department</div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel
          title="Today's Teaching Schedule"
          className="lg:col-span-6"
          actions={
            <Link to="/faculty/timetable" className="text-xs font-medium text-action hover:underline">
              Full timetable
            </Link>
          }
        >
          {data.todaysSchedule.length === 0 ? (
            <p className="text-sm text-muted">No classes scheduled for today.</p>
          ) : (
            <ul className="divide-y divide-border">
              {data.todaysSchedule.map((slot) => (
                <li key={slot.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <div className="font-medium text-ink">
                      {slot.subject.code} · {slot.subject.title}
                    </div>
                    <div className="text-xs text-muted">
                      {slot.section.program.code} {slot.section.name} · {slot.room}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-action">
                    {slot.startTime}–{slot.endTime}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Recent Recorded Sessions"
          className="lg:col-span-6"
          actions={
            <Link to="/faculty/attendance" className="text-xs font-medium text-action hover:underline">
              Manage attendance
            </Link>
          }
        >
          {data.recentSessions.length === 0 ? (
            <p className="text-sm text-muted">No conducted sessions recorded yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {data.recentSessions.map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <div className="font-medium text-ink">
                      {s.subject.code} ({s.section.name})
                    </div>
                    <div className="text-xs text-muted">
                      {s.sessionDate.slice(0, 10)} · {s.startTime}–{s.endTime} · {s.topic ?? 'Lecture'}
                    </div>
                  </div>
                  <StatusBadge status="COMPLETED" />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="mt-5">
        <Panel
          title="Assigned Courses"
          actions={
            <Link to="/faculty/classes" className="text-xs font-medium text-action hover:underline">
              View student rosters
            </Link>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase text-muted">
                  <th className="py-2 pr-3 font-semibold">Subject</th>
                  <th className="py-2 px-3 font-semibold">Program / Sem</th>
                  <th className="py-2 px-3 font-semibold">Section</th>
                  <th className="py-2 pl-3 font-semibold">Session</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.assignments.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 pr-3 font-medium">
                      {a.subject.code} · {a.subject.title}
                    </td>
                    <td className="py-2.5 px-3">
                      {a.subject.program.code} · Sem {a.subject.semester.number}
                    </td>
                    <td className="py-2.5 px-3">{a.section.name}</td>
                    <td className="py-2.5 pl-3">{a.academicSession.code}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
}
