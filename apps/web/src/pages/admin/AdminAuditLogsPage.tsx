import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/ui/DataTable';
import { inputClassName } from '../../components/ui/FormField';
import { ErrorState, PageHeader, Panel } from '../../components/ui/States';
import { apiFetch } from '../../services/api';
import { PaginatedResponse } from '../../types/api';

interface AuditRow {
  id: number;
  action: string;
  entityType: string;
  entityId: string | null;
  actorRole: string | null;
  ipAddress: string | null;
  createdAt: string;
  actor: { fullName: string; email: string } | null;
}

export function AdminAuditLogsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'audit-logs', page, search],
    queryFn: () =>
      apiFetch<PaginatedResponse<AuditRow>>(
        `/audit-logs?page=${page}&pageSize=25&search=${encodeURIComponent(search)}`,
      ),
  });

  const columns: ColumnDef<AuditRow, unknown>[] = [
    { header: 'Timestamp', accessorFn: (r) => new Date(r.createdAt).toLocaleString() },
    {
      header: 'Actor',
      accessorFn: (r) => (r.actor ? `${r.actor.fullName} (${r.actorRole ?? ''})` : 'System / Anonymous'),
    },
    { header: 'Action', accessorKey: 'action' },
    { header: 'Entity', accessorFn: (r) => `${r.entityType}${r.entityId ? ` #${r.entityId}` : ''}` },
    { header: 'IP', accessorFn: (r) => r.ipAddress ?? '—' },
  ];

  return (
    <div>
      <PageHeader
        title="Security & Operational Audit Log"
        subtitle="Immutable trail of authentication events, academic mutations, attendance changes, and result publications."
        breadcrumbs={[{ label: 'Governance' }, { label: 'Audit Log' }]}
      />

      <Panel className="mb-4">
        <input
          aria-label="Filter audit log"
          placeholder="Filter by action, entity type, or actor role..."
          className={`${inputClassName} max-w-md`}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </Panel>

      {error ? (
        <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={data?.items ?? []}
          isLoading={isLoading}
          pagination={data?.pagination}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
