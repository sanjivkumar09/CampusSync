import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { ErrorState, LoadingState, PageHeader, Panel } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

interface OverviewResponse {
  student: {
    enrollmentNumber: string;
    academicStatus: string;
    user: { fullName: string; email: string };
    department: { code: string; name: string };
    program: { code: string; name: string };
    currentSemester: { number: number; name: string };
    section: { name: string; academicSession: { code: string; name: string } };
  };
  attendanceThreshold: number;
  overallAttendancePct: number | null;
  totalPresent: number;
  totalRecorded: number;
  courseAttendance: Array<{
    subjectId: number;
    code: string;
    title: string;
    credits: number;
    present: number;
    total: number;
    percentage: number | null;
    belowThreshold: boolean;
  }>;
  todaysClasses: Array<{
    id: number;
    startTime: string;
    endTime: string;
    room: string;
    subject: { code: string; title: string };
    faculty: { user: { fullName: string } };
  }>;
  upcomingSchedules: Array<{
    id: number;
    examDate: string;
    startTime: string;
    endTime: string;
    room: string;
    subject: { code: string; title: string };
    examSession: { title: string };
  }>;
  applications: Array<{
    id: number;
    status: string;
    examSession: { id: number; title: string };
  }>;
  publishedResultsCount: number;
  notices: Array<{
    id: number;
    title: string;
    body: string;
    publishedAt: string | null;
  }>;
}

export function StudentOverviewPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['student', 'overview'],
    queryFn: () => apiFetch<OverviewResponse>('/students/me/overview'),
  });

  if (isLoading) return <LoadingState label="Loading academic overview..." />;
  if (error || !data) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load overview'} onRetry={() => refetch()} />;
  }

  const { student } = data;

  return (
    <div>
      <PageHeader
        title="Academic Overview"
        subtitle={`${student.program.name} · ${student.currentSemester.name} (${student.section.name}) · ${student.enrollmentNumber}`}
        breadcrumbs={[{ label: 'Student Portal' }, { label: 'Overview' }]}
        actions={<StatusBadge status={student.academicStatus} />}
      />

      {/* Key Operational Summary Row */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link to="/student/attendance" className="rounded-md border border-border bg-surface p-4 shadow-card hover:border-action">
          <div className="text-xs font-medium text-muted">Overall Attendance</div>
          <div className="mt-1 text-xl font-semibold text-ink">
            {data.overallAttendancePct !== null ? `${data.overallAttendancePct}%` : 'No sessions'}
          </div>
          <div className="mt-1 text-xs text-muted">
            {data.totalPresent} / {data.totalRecorded} recorded classes (min {data.attendanceThreshold}%)
          </div>
        </Link>

        <Link to="/student/courses" className="rounded-md border border-border bg-surface p-4 shadow-card hover:border-action">
          <div className="text-xs font-medium text-muted">Enrolled Subjects</div>
          <div className="mt-1 text-xl font-semibold text-ink">{data.courseAttendance.length}</div>
          <div className="mt-1 text-xs text-muted">{student.section.academicSession.code} active load</div>
        </Link>

        <Link to="/student/examinations" className="rounded-md border border-border bg-surface p-4 shadow-card hover:border-action">
          <div className="text-xs font-medium text-muted">Exam Registration</div>
          <div className="mt-1 text-xl font-semibold text-ink">
            {data.applications[0] ? data.applications[0].status : 'Not Submitted'}
          </div>
          <div className="mt-1 text-xs text-muted">{data.upcomingSchedules.length} upcoming scheduled paper(s)</div>
        </Link>

        <Link to="/student/results" className="rounded-md border border-border bg-surface p-4 shadow-card hover:border-action">
          <div className="text-xs font-medium text-muted">Published Results</div>
          <div className="mt-1 text-xl font-semibold text-ink">{data.publishedResultsCount}</div>
          <div className="mt-1 text-xs text-muted">Verified subject mark records</div>
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Course-wise Attendance */}
        <div className="lg:col-span-7">
          <Panel
            title="Course-wise Attendance"
            subtitle={`Minimum ${data.attendanceThreshold}% required for regular exam eligibility`}
            actions={
              <Link to="/student/attendance" className="text-xs font-medium text-action hover:underline">
                Detailed register
              </Link>
            }
          >
            {data.courseAttendance.length === 0 ? (
              <p className="text-sm text-muted">No active subject enrollments found.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs uppercase text-muted">
                      <th className="py-2 pr-3 font-semibold">Subject</th>
                      <th className="py-2 px-3 font-semibold">Recorded</th>
                      <th className="py-2 px-3 font-semibold">Rate</th>
                      <th className="py-2 pl-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.courseAttendance.map((c) => (
                      <tr key={c.subjectId}>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-ink">{c.code}</div>
                          <div className="text-xs text-muted">{c.title}</div>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-muted">
                          {c.present} / {c.total}
                        </td>
                        <td className="py-2.5 px-3 font-medium">
                          {c.percentage !== null ? `${c.percentage}%` : '—'}
                        </td>
                        <td className="py-2.5 pl-3">
                          {c.total === 0 ? (
                            <span className="text-xs text-muted">No classes yet</span>
                          ) : c.belowThreshold ? (
                            <Badge tone="danger">Below {data.attendanceThreshold}%</Badge>
                          ) : (
                            <Badge tone="success">Eligible</Badge>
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

        {/* Today's Schedule + Upcoming Exams */}
        <div className="space-y-5 lg:col-span-5">
          <Panel
            title="Today's Classes"
            actions={
              <Link to="/student/timetable" className="text-xs font-medium text-action hover:underline">
                Weekly timetable
              </Link>
            }
          >
            {data.todaysClasses.length === 0 ? (
              <p className="text-sm text-muted">No classes scheduled on today's timetable.</p>
            ) : (
              <ul className="divide-y divide-border">
                {data.todaysClasses.map((slot) => (
                  <li key={slot.id} className="flex items-start justify-between py-2.5 text-sm">
                    <div>
                      <div className="font-medium text-ink">
                        {slot.subject.code} · {slot.subject.title}
                      </div>
                      <div className="text-xs text-muted">
                        {slot.faculty.user.fullName} · {slot.room}
                      </div>
                    </div>
                    <span className="whitespace-nowrap text-xs font-medium text-action">
                      {slot.startTime}–{slot.endTime}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title="Upcoming Examination Dates"
            actions={
              <Link to="/student/examinations" className="text-xs font-medium text-action hover:underline">
                Examination centre
              </Link>
            }
          >
            {data.upcomingSchedules.length === 0 ? (
              <p className="text-sm text-muted">No published upcoming examination dates.</p>
            ) : (
              <ul className="divide-y divide-border">
                {data.upcomingSchedules.map((s) => (
                  <li key={s.id} className="flex items-start justify-between py-2.5 text-sm">
                    <div>
                      <div className="font-medium text-ink">
                        {s.subject.code} · {s.subject.title}
                      </div>
                      <div className="text-xs text-muted">
                        {s.examSession.title} · {s.room}
                      </div>
                    </div>
                    <div className="text-right text-xs">
                      <div className="font-medium text-ink">{s.examDate.slice(0, 10)}</div>
                      <div className="text-muted">
                        {s.startTime}–{s.endTime}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <div className="mt-5">
        <Panel
          title="Recent Announcements"
          actions={
            <Link to="/student/notices" className="text-xs font-medium text-action hover:underline">
              All notices
            </Link>
          }
        >
          {data.notices.length === 0 ? (
            <p className="text-sm text-muted">No announcements at this time.</p>
          ) : (
            <div className="divide-y divide-border">
              {data.notices.map((n) => (
                <article key={n.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">{n.title}</h3>
                    {n.publishedAt && (
                      <time className="text-xs text-muted">{new Date(n.publishedAt).toLocaleDateString()}</time>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-muted">{n.body}</p>
                </article>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
