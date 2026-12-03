import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, inputClassName, selectClassName, textareaClassName } from '../../components/ui/FormField';
import { ErrorState, LoadingState, PageHeader, Panel, useToast } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

interface FacultyClass {
  subject: { id: number; code: string; title: string };
}

interface NoticeRow {
  id: number;
  title: string;
  body: string;
  targetAudience: string;
  status: string;
  publishedAt: string | null;
  subject: { code: string; title: string } | null;
  author: { id: number; fullName: string };
}

export function FacultyNoticesPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [subjectId, setSubjectId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  const classesQuery = useQuery({
    queryKey: ['faculty', 'classes'],
    queryFn: () => apiFetch<{ classes: FacultyClass[] }>('/faculty/me/classes'),
  });

  const noticesQuery = useQuery({
    queryKey: ['faculty', 'notices'],
    queryFn: () => apiFetch<{ items: NoticeRow[] }>('/notices?includeArchived=true'),
  });

  if (classesQuery.isLoading || noticesQuery.isLoading) {
    return <LoadingState label="Loading course announcements..." />;
  }
  if (noticesQuery.error) {
    return <ErrorState message={(noticesQuery.error as Error).message} onRetry={() => noticesQuery.refetch()} />;
  }

  // Deduplicate assigned subjects
  const uniqueSubjects = Array.from(
    new Map((classesQuery.data?.classes ?? []).map((c) => [c.subject.id, c.subject])).values(),
  );

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSub = Number(subjectId || uniqueSubjects[0]?.id);
    if (!targetSub) {
      notify('No assigned course selected.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/notices', {
        method: 'POST',
        body: JSON.stringify({
          title,
          body,
          targetAudience: 'STUDENT',
          subjectId: targetSub,
          status: 'PUBLISHED',
        }),
      });
      notify('Course announcement published to enrolled students.', 'success');
      setTitle('');
      setBody('');
      await queryClient.invalidateQueries({ queryKey: ['faculty', 'notices'] });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to publish notice.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (id: number) => {
    try {
      await apiFetch(`/notices/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'ARCHIVED' }),
      });
      notify('Notice archived.', 'info');
      await queryClient.invalidateQueries({ queryKey: ['faculty', 'notices'] });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to archive notice.', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Course Announcements"
        subtitle="Publish and manage announcements scoped strictly to students in your assigned subjects."
        breadcrumbs={[{ label: 'Faculty Portal', to: '/faculty/overview' }, { label: 'Notices' }]}
      />

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="Publish Course Notice" className="lg:col-span-5">
          <form onSubmit={handlePublish} className="space-y-3.5">
            <FieldWrapper label="Assigned Subject" htmlFor="fn-subject" required>
              <select
                id="fn-subject"
                className={selectClassName}
                value={subjectId || String(uniqueSubjects[0]?.id ?? '')}
                onChange={(e) => setSubjectId(e.target.value)}
              >
                {uniqueSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.title}
                  </option>
                ))}
              </select>
            </FieldWrapper>
            <FieldWrapper label="Title" htmlFor="fn-title" required>
              <input id="fn-title" className={inputClassName} value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} />
            </FieldWrapper>
            <FieldWrapper label="Announcement Body" htmlFor="fn-body" required>
              <textarea id="fn-body" rows={4} className={textareaClassName} value={body} onChange={(e) => setBody(e.target.value)} required minLength={5} />
            </FieldWrapper>
            <Button type="submit" loading={saving} disabled={uniqueSubjects.length === 0}>
              Publish to Course
            </Button>
          </form>
        </Panel>

        <Panel title="Announcement History" className="lg:col-span-7">
          <div className="divide-y divide-border">
            {(noticesQuery.data?.items ?? []).map((n) => (
              <article key={n.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-ink">{n.title}</div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={n.status} />
                    {n.subject && n.status !== 'ARCHIVED' && (
                      <Button size="sm" variant="secondary" onClick={() => handleArchive(n.id)}>
                        Archive
                      </Button>
                    )}
                  </div>
                </div>
                <p className="mt-1 text-sm text-muted">{n.body}</p>
                <div className="mt-1 text-xs text-muted">
                  {n.subject ? `${n.subject.code} · ` : ''}By {n.author.fullName}
                </div>
              </article>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
