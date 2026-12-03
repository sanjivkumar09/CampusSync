import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { loginSchema } from '@campussync/shared';
import { Button } from '../components/ui/Button';
import { FieldWrapper, inputClassName } from '../components/ui/FormField';
import { Modal } from '../components/ui/Modal';
import { useToast } from '../components/ui/States';
import { resolveHomeRoute, useAuth } from '../hooks/useAuth';
import { apiFetch } from '../services/api';

type LoginForm = z.infer<typeof loginSchema>;

const resetSchema = z.object({
  token: z.string().min(16, 'Enter the recovery token provided by your administrator'),
  newPassword: z
    .string()
    .min(12, 'Password must be at least 12 characters')
    .regex(/[A-Z]/, 'Include an uppercase letter')
    .regex(/[a-z]/, 'Include a lowercase letter')
    .regex(/[0-9]/, 'Include a number'),
});

export function LoginPage() {
  const { login } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [recoveryOpen, setRecoveryOpen] = useState(false);

  const { data: config } = useQuery({
    queryKey: ['auth', 'config'],
    queryFn: () => apiFetch<{ demoMode: boolean; institutionName: string }>('/auth/config'),
    staleTime: 300_000,
  });

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  const resetForm = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
  });

  const onSubmit = async (values: LoginForm) => {
    setServerError(null);
    try {
      const user = await login(values.email, values.password);
      navigate(resolveHomeRoute(user), { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to sign in.');
    }
  };

  const onResetSubmit = async (values: z.infer<typeof resetSchema>) => {
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      notify('Password updated. Sign in with your new password.', 'success');
      resetForm.reset();
      setRecoveryOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to reset password.', 'error');
    }
  };

  const demoAccounts = [
    { label: 'Student', email: 'student@demo.test' },
    { label: 'Faculty', email: 'faculty@demo.test' },
    { label: 'Exam Cell', email: 'examcell@demo.test' },
    { label: 'Administrator', email: 'admin@demo.test' },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-canvas lg:grid lg:grid-cols-12">
      {/* Institutional Context Column */}
      <div className="flex flex-col justify-between bg-navy px-6 py-10 text-slate-200 lg:col-span-5 lg:px-12 lg:py-14">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-action text-sm font-bold text-white">
              CS
            </div>
            <span className="text-base font-semibold tracking-tight text-white">CampusSync</span>
          </div>
          <p className="mt-10 text-xs font-semibold uppercase tracking-widest text-slate-400">
            {config?.institutionName ?? 'University Academic Operations'}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white lg:text-3xl">
            Integrated Student ERP & Examination Portal
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300">
            Unified academic records, classroom attendance, examination registration, admit cards, and verified grade reporting.
          </p>
        </div>

        <div className="mt-8 border-t border-white/10 pt-5 text-xs text-slate-400">
          <div className="flex items-center gap-2 text-slate-300">
            <ShieldCheck className="h-4 w-4 text-blue-300" aria-hidden="true" />
            <span>Role-verified institutional access</span>
          </div>
          <p className="mt-1">
            Accounts are provisioned exclusively by Academic Administration. Public self-registration is disabled.
          </p>
        </div>
      </div>

      {/* Sign-in Form Column */}
      <div className="flex flex-1 items-center justify-center px-6 py-10 lg:col-span-7">
        <div className="w-full max-w-md rounded-md border border-border bg-surface p-6 shadow-card sm:p-8">
          <h2 className="text-xl font-semibold text-ink">Sign in to CampusSync</h2>
          <p className="mt-1 text-sm text-muted">Enter your institutional email and password.</p>

          {serverError && (
            <div role="alert" className="mt-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
            <FieldWrapper label="Institutional Email" htmlFor="login-email" error={errors.email?.message} required>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="name@university.edu"
                className={inputClassName}
                aria-invalid={!!errors.email}
                {...register('email')}
              />
            </FieldWrapper>

            <FieldWrapper label="Password" htmlFor="login-password" error={errors.password?.message} required>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className={`${inputClassName} pr-10`}
                  aria-invalid={!!errors.password}
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </FieldWrapper>

            <Button type="submit" loading={isSubmitting} className="w-full">
              Sign in
            </Button>
          </form>

          <div className="mt-4 flex items-center justify-between border-t border-border pt-4 text-xs">
            <button
              type="button"
              onClick={() => setRecoveryOpen(true)}
              className="inline-flex items-center gap-1.5 font-medium text-action hover:underline"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Use administrator recovery token
            </button>
          </div>

          {config?.demoMode && (
            <div className="mt-5 rounded border border-border bg-subtle p-3.5">
              <div className="text-xs font-semibold text-ink">Demonstration Environment Accounts</div>
              <p className="mt-0.5 text-[11px] text-muted">
                Synthetic data only. Demo password configured in server environment (<code className="font-mono">DEMO_SEED_PASSWORD</code>).
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                {demoAccounts.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setValue('email', acc.email, { shouldValidate: true });
                      setValue('password', 'CampusDemo123!', { shouldValidate: true });
                    }}
                    className="rounded border border-border bg-surface px-2.5 py-1.5 text-left text-xs hover:border-action hover:bg-action-soft"
                  >
                    <div className="font-medium text-ink">{acc.label}</div>
                    <div className="truncate text-[11px] text-muted">{acc.email}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <Modal
        open={recoveryOpen}
        onClose={() => setRecoveryOpen(false)}
        title="Complete Password Recovery"
        subtitle="Enter the one-time token issued by your administrator."
      >
        <form onSubmit={resetForm.handleSubmit(onResetSubmit)} className="space-y-4">
          <FieldWrapper label="Recovery Token" htmlFor="rec-token" error={resetForm.formState.errors.token?.message} required>
            <input id="rec-token" className={inputClassName} {...resetForm.register('token')} />
          </FieldWrapper>
          <FieldWrapper
            label="New Password"
            htmlFor="rec-password"
            error={resetForm.formState.errors.newPassword?.message}
            hint="Minimum 12 characters with uppercase, lowercase, and digit."
            required
          >
            <input id="rec-password" type="password" className={inputClassName} {...resetForm.register('newPassword')} />
          </FieldWrapper>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRecoveryOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={resetForm.formState.isSubmitting}>
              Reset Password
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
