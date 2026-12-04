import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { loginSchema } from '@campussync/shared';
import { Button } from '../components/ui/Button';
import { FieldWrapper, inputClassName } from '../components/ui/FormField';
import { resolveHomeRoute, useAuth } from '../hooks/useAuth';
import { apiFetch } from '../services/api';

type LoginForm = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const { data: config } = useQuery({
    queryKey: ['auth', 'config'],
    queryFn: () => apiFetch<{ institutionName: string }>('/auth/config'),
    staleTime: 300_000,
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginForm) => {
    setServerError(null);
    try {
      const user = await login(values.identifier, values.password);
      navigate(resolveHomeRoute(user), { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to sign in.');
    }
  };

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
          <p className="mt-1 text-sm text-muted">Enter your institutional username or email and password.</p>

          {serverError && (
            <div role="alert" className="mt-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
            <FieldWrapper label="Username or Email" htmlFor="login-identifier" error={errors.identifier?.message} required>
              <input
                id="login-identifier"
                type="text"
                autoComplete="username"
                placeholder="username or name@university.edu"
                className={inputClassName}
                aria-invalid={!!errors.identifier}
                {...register('identifier')}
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
                  aria-label="Toggle password visibility"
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
        </div>
      </div>
    </div>
  );
}
