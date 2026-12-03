import { useQuery } from '@tanstack/react-query';
import { StatusBadge } from '../../components/ui/Badge';
import { ErrorState, LoadingState, PageHeader, Panel } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

interface NoticeItem {
  id: number;
  title: string;
  body: string;
  targetAudience: string;
  status: string;
  publishedAt: string | null;
  author: { fullName: string };
  subject: { code: string; title: string } | null;
  department: { code: string; name: string } | null;
}

export function StudentNoticesPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['notices', 'list'],
    queryFn: () => apiFetch<{ items: NoticeItem[] }>('/notices'),
  });

  if (isLoading) return <LoadingState label="Loading notices..." />;
  if (error) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load notices'} onRetry={() => refetch()} />;
  }

  const items = data?.items ?? [];

  return (
    <div>
      <PageHeader
        title="University & Course Notices"
        subtitle="Official announcements targeted to your program, courses, and campus cohort."
        breadcrumbs={[{ label: 'Student Portal', to: '/student/overview' }, { label: 'Notices' }]}
      />

      <Panel>
        {items.length === 0 ? (
          <p className="text-sm text-muted">No active announcements available.</p>
        ) : (
          <div className="divide-y divide-border">
            {items.map((n) => (
              <article key={n.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-ink">{n.title}</h2>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={n.targetAudience} />
                    {n.subject && (
                      <span className="rounded border border-border bg-subtle px-2 py-0.5 text-xs text-ink">
                        {n.subject.code}
                      </span>
                    )}
                  </div>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-ink/90">{n.body}</p>
                <div className="mt-2 text-xs text-muted">
                  Published by {n.author.fullName}
                  {n.publishedAt ? ` · ${new Date(n.publishedAt).toLocaleString()}` : ''}
                </div>
              </article>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
