import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { changePasswordSchema } from '@campussync/shared';
import { Button } from '../components/ui/Button';
import { FieldWrapper, inputClassName } from '../components/ui/FormField';
import { PageHeader, Panel, useToast } from '../components/ui/States';
import { resolveHomeRoute, useAuth } from '../hooks/useAuth';
import { apiFetch } from '../services/api';

export function AccountSecurityPage() {
  const { user, refreshUser } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof changePasswordSchema>>({
    resolver: zodResolver(changePasswordSchema),
  });

  const onSubmit = async (values: z.infer<typeof changePasswordSchema>) => {
    const wasMandatory = Boolean(user?.mustChangePassword);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      notify('Password updated. Other active sessions were signed out.', 'success');
      reset();
      const updated = await refreshUser();
      if (wasMandatory) {
        navigate(resolveHomeRoute(updated ?? (user ? { ...user, mustChangePassword: false } : null)), { replace: true });
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update password.', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Account Security"
        subtitle="Manage your institutional password and inspect active account metadata."
        breadcrumbs={[{ label: 'Account' }, { label: 'Security' }]}
      />

      {user?.mustChangePassword && (
        <div role="alert" className="mb-5 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong>Password Change Required:</strong> Update your temporary password below before accessing other CampusSync modules.
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Account Summary">
          <dl className="divide-y divide-border text-sm">
            <div className="flex justify-between py-2.5">
              <dt className="text-muted">Full Name</dt>
              <dd className="font-medium text-ink">{user?.fullName}</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-muted">Username</dt>
              <dd className="font-mono font-medium text-ink">{user?.username}</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-muted">Institutional Email</dt>
              <dd className="font-medium text-ink">{user?.email}</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-muted">Assigned Roles</dt>
              <dd className="font-medium text-ink">{user?.roles.join(', ')}</dd>
            </div>
          </dl>
        </Panel>

        <Panel title="Change Password">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
            <FieldWrapper
              label="Current Password"
              htmlFor="cp-current"
              error={errors.currentPassword?.message}
              required
            >
              <input id="cp-current" type="password" className={inputClassName} {...register('currentPassword')} />
            </FieldWrapper>
            <FieldWrapper
              label="New Password"
              htmlFor="cp-new"
              error={errors.newPassword?.message}
              required
            >
              <input id="cp-new" type="password" className={inputClassName} {...register('newPassword')} />
            </FieldWrapper>
            <Button type="submit" loading={isSubmitting}>
              Update Password
            </Button>
          </form>
        </Panel>
      </div>
    </div>
  );
}
