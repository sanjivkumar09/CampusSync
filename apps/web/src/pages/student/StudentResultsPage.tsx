import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ErrorState, LoadingState, PageHeader, Panel, useToast } from '../../components/ui/States';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch, downloadFile } from '../../services/api';

interface StudentResultsResponse {
  cgpa: number | null;
  sessions: Array<{
    examSessionId: number;
    examTitle: string;
    academicSession: string;
    semesterName: string;
    sgpa: number | null;
    results: Array<{
      id: number;
      marksObtained: string;
      maxMarks: number;
      passingMarks: number;
      gradeLetter: string;
      gradePoint: string;
      isPass: boolean;
      subject: { code: string; title: string; credits: number };
    }>;
  }>;
}

export function StudentResultsPage() {
  const { user } = useAuth();
  const { notify } = useToast();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['student', 'results'],
    queryFn: () => apiFetch<StudentResultsResponse>('/results'),
  });

  if (isLoading) return <LoadingState label="Loading published academic results..." />;
  if (error || !data) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load results'} onRetry={() => refetch()} />;
  }

  const handleDownloadReport = async (examSessionId: number) => {
    try {
      await downloadFile(`/results/report/${examSessionId}/pdf`, `grade-report-${examSessionId}.pdf`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to download grade report.', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Academic Results & Transcripts"
        subtitle="Official published semester statements of marks. Draft and unverified marks remain hidden."
        breadcrumbs={[{ label: 'Student Portal', to: '/student/overview' }, { label: 'Results' }]}
        actions={
          data.cgpa !== null && (
            <div className="rounded border border-border bg-surface px-3 py-1.5 text-sm">
              Cumulative CGPA: <strong className="text-navy">{data.cgpa.toFixed(2)}</strong>
            </div>
          )
        }
      />

      {user?.demoMode && (
        <div className="mb-4 rounded border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
          Academic Demonstration Mode: Published mark statements and PDF transcripts are synthetic demonstration records.
        </div>
      )}

      {data.sessions.length === 0 ? (
        <Panel title="Published Results">
          <p className="text-sm text-muted">No published examination results are available for your account yet.</p>
        </Panel>
      ) : (
        <div className="space-y-5">
          {data.sessions.map((sess) => (
            <Panel
              key={sess.examSessionId}
              title={sess.examTitle}
              subtitle={`${sess.academicSession} · ${sess.semesterName} · SGPA: ${sess.sgpa !== null ? sess.sgpa.toFixed(2) : 'N/A'}`}
              actions={
                <Button size="sm" variant="secondary" onClick={() => handleDownloadReport(sess.examSessionId)}>
                  <Download className="h-3.5 w-3.5" />
                  Download Grade Report PDF
                </Button>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs uppercase text-muted">
                      <th className="py-2 pr-3 font-semibold">Code</th>
                      <th className="py-2 px-3 font-semibold">Subject</th>
                      <th className="py-2 px-3 font-semibold">Credits</th>
                      <th className="py-2 px-3 font-semibold">Marks</th>
                      <th className="py-2 px-3 font-semibold">Grade</th>
                      <th className="py-2 px-3 font-semibold">GP</th>
                      <th className="py-2 pl-3 font-semibold">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {sess.results.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-3 font-medium">{r.subject.code}</td>
                        <td className="py-2.5 px-3">{r.subject.title}</td>
                        <td className="py-2.5 px-3">{r.subject.credits}</td>
                        <td className="py-2.5 px-3">
                          {Number(r.marksObtained)} / {r.maxMarks}
                        </td>
                        <td className="py-2.5 px-3 font-semibold">{r.gradeLetter}</td>
                        <td className="py-2.5 px-3">{Number(r.gradePoint).toFixed(1)}</td>
                        <td className="py-2.5 pl-3">
                          <StatusBadge status={r.isPass ? 'PASS' : 'FAIL'} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
