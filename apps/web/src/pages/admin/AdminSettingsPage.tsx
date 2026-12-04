import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, inputClassName } from '../../components/ui/FormField';
import { ErrorState, LoadingState, PageHeader, Panel, useToast } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

interface SettingsData {
  configs: Array<{ key: string; value: string; description: string | null }>;
  gradingRules: Array<{
    id: number;
    name: string;
    minPercentage: string;
    maxPercentage: string;
    gradeLetter: string;
    gradePoint: string;
    isPassing: boolean;
  }>;
}

export function AdminSettingsPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Record<string, string>>({});

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => apiFetch<SettingsData>('/academic/settings'),
  });

  useEffect(() => {
    if (data?.configs) {
      const map: Record<string, string> = {};
      for (const c of data.configs) map[c.key] = c.value;
      setValues(map);
    }
  }, [data]);

  if (isLoading) return <LoadingState label="Loading system configuration..." />;
  if (error || !data) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load settings'} onRetry={() => refetch()} />;
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/academic/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          updates: Object.entries(values).map(([key, value]) => ({ key, value })),
        }),
      });
      notify('Institutional configuration updated.', 'success');
      await queryClient.invalidateQueries({ queryKey: ['admin', 'settings'] });
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Institutional Configuration & Grading Rules"
        subtitle="Configure attendance eligibility policies, correction windows, and grade point brackets."
        breadcrumbs={[{ label: 'Governance' }, { label: 'Settings' }]}
      />

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="Operational Policies" className="lg:col-span-5">
          <form onSubmit={handleSave} className="space-y-3.5">
            {data.configs.map((cfg) => (
              <FieldWrapper
                key={cfg.key}
                label={cfg.key.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())}
                hint={cfg.description ?? undefined}
              >
                <input
                  className={inputClassName}
                  value={values[cfg.key] ?? ''}
                  onChange={(e) => setValues((v) => ({ ...v, [cfg.key]: e.target.value }))}
                  required
                />
              </FieldWrapper>
            ))}
            <Button type="submit">Save Configuration</Button>
          </form>
        </Panel>

        <Panel title="Configured Grading Scale" subtitle="Applied automatically during marks entry and transcript generation." className="lg:col-span-7">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase text-muted">
                  <th className="py-2 pr-3 font-semibold">Grade</th>
                  <th className="py-2 px-3 font-semibold">Percentage Range</th>
                  <th className="py-2 px-3 font-semibold">Grade Point</th>
                  <th className="py-2 pl-3 font-semibold">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.gradingRules.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 font-semibold">{r.gradeLetter}</td>
                    <td className="py-2 px-3">
                      {Number(r.minPercentage)}% – {Number(r.maxPercentage)}%
                    </td>
                    <td className="py-2 px-3">{Number(r.gradePoint).toFixed(1)}</td>
                    <td className="py-2 pl-3 text-xs">{r.isPassing ? 'Passing' : 'Fail'}</td>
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
