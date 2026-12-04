import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { DataTable } from '../../components/ui/DataTable';
import { FieldWrapper, inputClassName, selectClassName } from '../../components/ui/FormField';
import { Modal, ConfirmDialog } from '../../components/ui/Modal';
import { ErrorState, PageHeader, Panel, useToast } from '../../components/ui/States';
import { apiFetch } from '../../services/api';
import { PaginatedResponse } from '../../types/api';

interface UserRow {
  id: number;
  username: string;
  email: string;
  fullName: string;
  status: string;
  lastLoginAt: string | null;
  roles: Array<{ role: { id: number; code: string; name: string } }>;
}

interface RoleItem {
  id: number;
  code: string;
  name: string;
  description: string | null;
  permissions: Array<{ permission: { code: string; description: string } }>;
}

export function AdminUsersPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [recoveryInfo, setRecoveryInfo] = useState<{ email: string; token: string; expiresAt: string } | null>(null);
  const [confirmToggleUser, setConfirmToggleUser] = useState<UserRow | null>(null);
  const [form, setForm] = useState({ fullName: '', username: '', email: '', password: '', roleCode: 'EXAM_CELL' });

  const usersQuery = useQuery({
    queryKey: ['admin', 'users', page, search],
    queryFn: () =>
      apiFetch<PaginatedResponse<UserRow>>(
        `/users?page=${page}&pageSize=15&search=${encodeURIComponent(search)}`,
      ),
  });

  const rolesQuery = useQuery({
    queryKey: ['admin', 'roles'],
    queryFn: () => apiFetch<{ roles: RoleItem[] }>('/users/roles'),
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName: form.fullName,
          username: form.username.trim() || undefined,
          email: form.email,
          password: form.password,
          roleCodes: [form.roleCode],
        }),
      });
      notify('Administrative user account created.', 'success');
      setCreateOpen(false);
      setForm({ fullName: '', username: '', email: '', password: '', roleCode: 'EXAM_CELL' });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const toggleStatus = async (u: UserRow) => {
    const next = u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await apiFetch(`/users/${u.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
      notify(`Updated ${u.email} status to ${next}.`, 'success');
      await queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const issueRecovery = async (u: UserRow) => {
    try {
      const res = await apiFetch<{ recoveryToken: string; expiresAt: string }>(`/users/${u.id}/reset-token`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setRecoveryInfo({ email: u.email, token: res.recoveryToken, expiresAt: res.expiresAt });
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const columns: ColumnDef<UserRow, unknown>[] = [
    {
      header: 'User',
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.fullName}</div>
          <div className="text-xs text-muted">
            <span className="font-mono">@{row.original.username}</span> · {row.original.email}
          </div>
        </div>
      ),
    },
    { header: 'Roles', accessorFn: (r) => r.roles.map((x) => x.role.code).join(', ') },
    { header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      header: 'Last Login',
      accessorFn: (r) => (r.lastLoginAt ? new Date(r.lastLoginAt).toLocaleString() : 'Never'),
    },
    {
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => setConfirmToggleUser(row.original)}>
            {row.original.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => issueRecovery(row.original)}>
            Recovery Token
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users & Access Control"
        subtitle="Manage institutional accounts, status activation, password recovery tokens, and RBAC permission groups."
        breadcrumbs={[{ label: 'Governance' }, { label: 'Users & RBAC' }]}
        actions={<Button onClick={() => setCreateOpen(true)}>Create Admin / Exam Cell User</Button>}
      />

      <Panel>
        <input
          aria-label="Search users"
          placeholder="Search by name, username, or email..."
          className={`${inputClassName} max-w-md`}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </Panel>

      {usersQuery.error ? (
        <ErrorState message={(usersQuery.error as Error).message} onRetry={() => usersQuery.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={usersQuery.data?.items ?? []}
          isLoading={usersQuery.isLoading}
          pagination={usersQuery.data?.pagination}
          onPageChange={setPage}
        />
      )}

      <Panel title="Role-Based Access Control Matrix" subtitle="Backend middleware enforces these permissions authoritatively.">
        <div className="grid gap-4 md:grid-cols-2">
          {(rolesQuery.data?.roles ?? []).map((r) => (
            <div key={r.id} className="rounded border border-border bg-subtle p-3.5">
              <div className="font-semibold text-ink">
                {r.name} <span className="font-mono text-xs text-muted">({r.code})</span>
              </div>
              <p className="mt-0.5 text-xs text-muted">{r.description}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {r.permissions.length === 0 ? (
                  <span className="text-xs text-muted">Self-scoped student endpoints only</span>
                ) : (
                  r.permissions.map((p) => (
                    <span key={p.permission.code} className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink">
                      {p.permission.code}
                    </span>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Provision Staff Account">
        <form onSubmit={handleCreate} className="space-y-3" autoComplete="off">
          <FieldWrapper label="Full Name" required>
            <input className={inputClassName} autoComplete="off" value={form.fullName} onChange={(e) => setForm((s) => ({ ...s, fullName: e.target.value }))} required />
          </FieldWrapper>
          <FieldWrapper label="Username" hint="Optional; derived from email prefix if left blank.">
            <input className={inputClassName} autoComplete="off" value={form.username} onChange={(e) => setForm((s) => ({ ...s, username: e.target.value }))} placeholder="e.g., examcell" />
          </FieldWrapper>
          <FieldWrapper label="Email" required>
            <input type="email" className={inputClassName} autoComplete="off" value={form.email} onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))} required />
          </FieldWrapper>
          <FieldWrapper label="Role" required>
            <select className={selectClassName} value={form.roleCode} onChange={(e) => setForm((s) => ({ ...s, roleCode: e.target.value }))}>
              <option value="EXAM_CELL">Examination Controller (EXAM_CELL)</option>
              <option value="ADMIN">University Administrator (ADMIN)</option>
            </select>
          </FieldWrapper>
          <FieldWrapper label="Temporary Password" required>
            <input type="password" className={inputClassName} autoComplete="new-password" value={form.password} onChange={(e) => setForm((s) => ({ ...s, password: e.target.value }))} required />
          </FieldWrapper>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit">Create Account</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!recoveryInfo} onClose={() => setRecoveryInfo(null)} title="One-Time Password Recovery Token">
        {recoveryInfo && (
          <div className="space-y-3 text-sm">
            <p className="text-muted">
              Deliver this single-use recovery token to <strong>{recoveryInfo.email}</strong>. Expires{' '}
              {new Date(recoveryInfo.expiresAt).toLocaleString()}.
            </p>
            <div className="break-all rounded border border-border bg-subtle p-3 font-mono text-xs text-ink">
              {recoveryInfo.token}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirmToggleUser}
        onClose={() => setConfirmToggleUser(null)}
        onConfirm={() => {
          if (confirmToggleUser) {
            void toggleStatus(confirmToggleUser);
            setConfirmToggleUser(null);
          }
        }}
        title={confirmToggleUser?.status === 'ACTIVE' ? 'Deactivate User Account' : 'Activate User Account'}
        description={
          confirmToggleUser?.status === 'ACTIVE'
            ? `Deactivating ${confirmToggleUser.email} immediately revokes all active sessions and prevents sign-in.`
            : `Re-activate ${confirmToggleUser?.email ?? ''} to restore portal access?`
        }
        confirmLabel={confirmToggleUser?.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
        danger={confirmToggleUser?.status === 'ACTIVE'}
      />
    </div>
  );
}
