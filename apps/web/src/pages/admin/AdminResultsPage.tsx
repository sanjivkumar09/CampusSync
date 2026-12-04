import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, inputClassName, selectClassName } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { ErrorState, LoadingState, PageHeader, Panel, useToast } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

interface ResultItem {
  id: number;
  marksObtained: string;
  maxMarks: number;
  passingMarks: number;
  gradeLetter: string;
  gradePoint: string;
  isPass: boolean;
  status: 'DRAFT' | 'VERIFIED' | 'PUBLISHED';
  correctionReason: string | null;
  examSession: { id: number; title: string };
  subject: { id: number; code: string; title: string };
  student: { id: number; enrollmentNumber: string; user: { fullName: string } };
}

export function AdminResultsPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [entryForm, setEntryForm] = useState({ examSessionId: '', subjectId: '', studentId: '', marksObtained: '75' });
  const [correctTarget, setCorrectTarget] = useState<ResultItem | null>(null);
  const [correctMarks, setCorrectMarks] = useState('');
  const [correctReason, setCorrectReason] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'results-console'],
    queryFn: async () => {
      const [results, exams, subjects, students] = await Promise.all([
        apiFetch<{ items: ResultItem[] }>('/results'),
        apiFetch<{ items: Array<{ id: number; title: string }> }>('/examinations'),
        apiFetch<{ items: Array<{ id: number; code: string; title: string }> }>('/academic/subjects'),
        apiFetch<{ items: Array<{ id: number; enrollmentNumber: string; user: { fullName: string } }> }>('/students?pageSize=100'),
      ]);
      return {
        results: results.items,
        exams: exams.items,
        subjects: subjects.items,
        students: students.items,
      };
    },
  });

  if (isLoading) return <LoadingState label="Loading results management..." />;
  if (error || !data) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load results'} onRetry={() => refetch()} />;
  }

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin', 'results-console'] });

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/results/bulk', {
        method: 'POST',
        body: JSON.stringify({
          examSessionId: Number(entryForm.examSessionId || data.exams[0]?.id),
          subjectId: Number(entryForm.subjectId || data.subjects[0]?.id),
          entries: [
            {
              studentId: Number(entryForm.studentId || data.students[0]?.id),
              marksObtained: Number(entryForm.marksObtained),
            },
          ],
        }),
      });
      notify('Draft marks saved and grade computed.', 'success');
      await refresh();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleVerify = async (id: number) => {
    try {
      await apiFetch('/results/verify', { method: 'PATCH', body: JSON.stringify({ resultIds: [id] }) });
      notify('Result verified.', 'success');
      await refresh();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handlePublish = async (id: number) => {
    try {
      await apiFetch('/results/publish', { method: 'PATCH', body: JSON.stringify({ resultIds: [id] }) });
      notify('Result published to student transcript.', 'success');
      await refresh();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctTarget) return;
    try {
      await apiFetch(`/results/${correctTarget.id}/correct`, {
        method: 'POST',
        body: JSON.stringify({ newMarks: Number(correctMarks), reason: correctReason }),
      });
      notify('Published result corrected and audited.', 'success');
      setCorrectTarget(null);
      setCorrectReason('');
      await refresh();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Results & Grading Management"
        subtitle="Controlled lifecycle: Draft entry -> Verification -> Official Publication -> Audited Corrections."
        breadcrumbs={[{ label: 'Examination Cell' }, { label: 'Results' }]}
      />

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="Enter Draft Marks" className="lg:col-span-4">
          {data.exams.length === 0 || data.subjects.length === 0 || data.students.length === 0 ? (
            <div className="space-y-3 text-sm text-muted">
              <p>Draft marks entry requires at least one examination session, subject, and registered student.</p>
              <div className="flex flex-wrap gap-2">
                {data.exams.length === 0 && (
                  <Link to="/admin/examinations" className="rounded border border-action/30 bg-action-soft px-3 py-1.5 text-xs font-medium text-action hover:border-action">
                    Create Examination
                  </Link>
                )}
                {data.subjects.length === 0 && (
                  <Link to="/admin/academics?tab=subjects" className="rounded border border-action/30 bg-action-soft px-3 py-1.5 text-xs font-medium text-action hover:border-action">
                    Add Subjects
                  </Link>
                )}
                {data.students.length === 0 && (
                  <Link to="/admin/students" className="rounded border border-action/30 bg-action-soft px-3 py-1.5 text-xs font-medium text-action hover:border-action">
                    Add Student
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveDraft} className="space-y-3">
            <FieldWrapper label="Examination Session" required>
              <select className={selectClassName} value={entryForm.examSessionId || String(data.exams[0]?.id ?? '')} onChange={(e) => setEntryForm((s) => ({ ...s, examSessionId: e.target.value }))}>
                {data.exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
              </select>
            </FieldWrapper>
            <FieldWrapper label="Subject" required>
              <select className={selectClassName} value={entryForm.subjectId || String(data.subjects[0]?.id ?? '')} onChange={(e) => setEntryForm((s) => ({ ...s, subjectId: e.target.value }))}>
                {data.subjects.map((sub) => <option key={sub.id} value={sub.id}>{sub.code} · {sub.title}</option>)}
              </select>
            </FieldWrapper>
            <FieldWrapper label="Student" required>
              <select className={selectClassName} value={entryForm.studentId || String(data.students[0]?.id ?? '')} onChange={(e) => setEntryForm((s) => ({ ...s, studentId: e.target.value }))}>
                {data.students.map((st) => <option key={st.id} value={st.id}>{st.enrollmentNumber} · {st.user.fullName}</option>)}
              </select>
            </FieldWrapper>
            <FieldWrapper label="Marks Obtained" required>
              <input type="number" min={0} max={100} step="0.5" className={inputClassName} value={entryForm.marksObtained} onChange={(e) => setEntryForm((s) => ({ ...s, marksObtained: e.target.value }))} required />
            </FieldWrapper>
            <Button type="submit">Save Draft Marks</Button>
            </form>
          )}
        </Panel>

        <Panel title={`Results Ledger (${data.results.length})`} className="lg:col-span-8">
          {data.results.length === 0 ? (
            <p className="text-sm text-muted">No examination marks recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase text-muted">
                  <th className="py-2 pr-3 font-semibold">Student</th>
                  <th className="py-2 px-3 font-semibold">Subject</th>
                  <th className="py-2 px-3 font-semibold">Marks / Grade</th>
                  <th className="py-2 px-3 font-semibold">State</th>
                  <th className="py-2 pl-3 font-semibold">Workflow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.results.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium">{r.student.user.fullName}</div>
                      <div className="text-xs text-muted">{r.student.enrollmentNumber}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium">{r.subject.code}</div>
                      <div className="text-xs text-muted">{r.examSession.title}</div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {Number(r.marksObtained)}/{r.maxMarks} · <strong>{r.gradeLetter}</strong>
                    </td>
                    <td className="py-2.5 px-3"><StatusBadge status={r.status} /></td>
                    <td className="py-2.5 pl-3">
                      {r.status === 'DRAFT' && (
                        <Button size="sm" variant="secondary" onClick={() => handleVerify(r.id)}>Verify</Button>
                      )}
                      {r.status === 'VERIFIED' && (
                        <Button size="sm" onClick={() => handlePublish(r.id)}>Publish</Button>
                      )}
                      {r.status === 'PUBLISHED' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setCorrectTarget(r);
                            setCorrectMarks(String(Number(r.marksObtained)));
                          }}
                        >
                          Correct
                        </Button>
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

      <Modal
        open={!!correctTarget}
        onClose={() => setCorrectTarget(null)}
        title="Controlled Post-Publication Correction"
        subtitle={correctTarget ? `${correctTarget.student.enrollmentNumber} · ${correctTarget.subject.code}` : undefined}
      >
        <form onSubmit={handleCorrection} className="space-y-3">
          <FieldWrapper label="Revised Marks" required>
            <input type="number" min={0} max={correctTarget?.maxMarks ?? 100} step="0.5" className={inputClassName} value={correctMarks} onChange={(e) => setCorrectMarks(e.target.value)} required />
          </FieldWrapper>
          <FieldWrapper label="Audited Correction Reason" required>
            <input className={inputClassName} value={correctReason} onChange={(e) => setCorrectReason(e.target.value)} placeholder="e.g., Approved revaluation committee decision #RV-2026-14" required minLength={5} />
          </FieldWrapper>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCorrectTarget(null)}>Cancel</Button>
            <Button type="submit">Apply Audited Correction</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
