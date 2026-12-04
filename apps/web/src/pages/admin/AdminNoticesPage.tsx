import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, inputClassName, selectClassName, textareaClassName } from '../../components/ui/FormField';
import { ErrorState, LoadingState, PageHeader, Panel, useToast } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

interface NoticeRow {
  id: number;
  title: string;
  body: string;
  targetAudience: string;
  status: string;
  publishedAt: string | null;
  author: { fullName: string };
}

export function AdminNoticesPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ title: '', body: '', targetAudience: 'ALL', status: 'PUBLISHED' });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'notices'],
    queryFn: () => apiFetch<{ items: NoticeRow[] }>('/notices?includeArchived=true'),
  });

  if (isLoading) return <LoadingState label="Loading notices..." />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => refetch()} />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/notices', { method: 'POST', body: JSON.stringify(form) });
      notify('Announcement saved.', 'success');
      setForm({ title: '', body: '', targetAudience: 'ALL', status: 'PUBLISHED' });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'notices'] });
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const setNoticeStatus = async (id: number, status: string) => {
    try {
      await apiFetch(`/notices/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'notices'] });
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Institutional Notices"
        subtitle="Publish targeted announcements across student, faculty, and administrative cohorts."
        breadcrumbs={[{ label: 'Governance' }, { label: 'Notices' }]}
      />

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="Create Announcement" className="lg:col-span-4">
          <form onSubmit={handleSubmit} className="space-y-3">
            <FieldWrapper label="Title" required>
              <input className={inputClassName} value={form.title} onChange={(e) => setForm((s) => ({ ...s, title: e.target.value }))} required minLength={3} />
            </FieldWrapper>
            <FieldWrapper label="Target Audience" required>
              <select className={selectClassName} value={form.targetAudience} onChange={(e) => setForm((s) => ({ ...s, targetAudience: e.target.value }))}>
                <option value="ALL">All Campus</option>
                <option value="STUDENT">Students</option>
                <option value="FACULTY">Faculty</option>
                <option value="EXAM_CELL">Examination Cell</option>
                <option value="ADMIN">Administrators</option>
              </select>
            </FieldWrapper>
            <FieldWrapper label="State" required>
              <select className={selectClassName} value={form.status} onChange={(e) => setForm((s) => ({ ...s, status: e.target.value }))}>
                <option value="PUBLISHED">Publish Immediately</option>
                <option value="DRAFT">Save as Draft</option>
              </select>
            </FieldWrapper>
            <FieldWrapper label="Message Body" required>
              <textarea rows={4} className={textareaClassName} value={form.body} onChange={(e) => setForm((s) => ({ ...s, body: e.target.value }))} required minLength={5} />
            </FieldWrapper>
            <Button type="submit">Save Notice</Button>
          </form>
        </Panel>

        <Panel title="Announcements Registry" className="lg:col-span-8">
          {(data?.items ?? []).length === 0 ? (
            <p className="text-sm text-muted">No institutional announcements published yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {(data?.items ?? []).map((n) => (
                <article key={n.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-ink">{n.title}</div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={n.targetAudience} />
                      <StatusBadge status={n.status} />
                      {n.status === 'DRAFT' && (
                        <Button size="sm" onClick={() => setNoticeStatus(n.id, 'PUBLISHED')}>Publish</Button>
                      )}
                      {n.status !== 'ARCHIVED' && (
                        <Button size="sm" variant="secondary" onClick={() => setNoticeStatus(n.id, 'ARCHIVED')}>Archive</Button>
                      )}
                    </div>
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
