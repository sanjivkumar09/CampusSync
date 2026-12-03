import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, inputClassName } from '../../components/ui/FormField';
import { ErrorState, LoadingState, PageHeader, Panel, useToast } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

const contactSchema = z.object({
  phone: z.string().trim().min(6, 'Enter a valid phone number').max(30),
  guardianName: z.string().trim().min(2, 'Enter guardian name').max(150),
  address: z.string().trim().min(5, 'Enter residential address').max(255),
});

interface StudentProfileData {
  student: {
    id: number;
    enrollmentNumber: string;
    batchYear: number;
    guardianName: string | null;
    address: string | null;
    academicStatus: string;
    user: { fullName: string; email: string; phone: string | null };
    department: { code: string; name: string };
    program: { code: string; name: string };
    currentSemester: { number: number; name: string };
    section: { name: string };
  };
}

export function StudentProfilePage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['student', 'profile'],
    queryFn: () => apiFetch<StudentProfileData>('/students/me/profile'),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof contactSchema>>({
    resolver: zodResolver(contactSchema),
  });

  useEffect(() => {
    if (data?.student) {
      reset({
        phone: data.student.user.phone ?? '',
        guardianName: data.student.guardianName ?? '',
        address: data.student.address ?? '',
      });
    }
  }, [data, reset]);

  if (isLoading) return <LoadingState label="Loading student profile..." />;
  if (error || !data) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load profile'} onRetry={() => refetch()} />;
  }

  const s = data.student;
  const initials = s.user.fullName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const onSubmit = async (values: z.infer<typeof contactSchema>) => {
    try {
      await apiFetch('/students/me/profile', {
        method: 'PATCH',
        body: JSON.stringify(values),
      });
      await queryClient.invalidateQueries({ queryKey: ['student', 'profile'] });
      notify('Personal contact details updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="My Profile"
        subtitle="Official university records are read-only. You may update permitted personal contact details."
        breadcrumbs={[{ label: 'Student Portal', to: '/student/overview' }, { label: 'My Profile' }]}
        actions={<StatusBadge status={s.academicStatus} />}
      />

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="Official Academic Record" className="lg:col-span-6">
          <div className="mb-4 flex items-center gap-3.5 border-b border-border pb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded bg-navy text-sm font-semibold text-white">
              {initials}
            </div>
            <div>
              <div className="text-base font-semibold text-ink">{s.user.fullName}</div>
              <div className="text-xs text-muted">{s.enrollmentNumber}</div>
            </div>
          </div>
          <dl className="divide-y divide-border text-sm">
            {[
              ['Institutional Email', s.user.email],
              ['Department', `${s.department.name} (${s.department.code})`],
              ['Program', `${s.program.name} (${s.program.code})`],
              ['Academic Batch', String(s.batchYear)],
              ['Current Semester', s.currentSemester.name],
              ['Section', s.section.name],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 py-2.5">
                <dt className="text-muted">{label}</dt>
                <dd className="text-right font-medium text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>

        <Panel title="Personal Contact Information" subtitle="Changes are audited and reflected immediately." className="lg:col-span-6">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <FieldWrapper label="Contact Phone" htmlFor="st-phone" error={errors.phone?.message} required>
              <input id="st-phone" className={inputClassName} {...register('phone')} />
            </FieldWrapper>
            <FieldWrapper label="Guardian / Parent Name" htmlFor="st-guardian" error={errors.guardianName?.message} required>
              <input id="st-guardian" className={inputClassName} {...register('guardianName')} />
            </FieldWrapper>
            <FieldWrapper label="Residential Address" htmlFor="st-address" error={errors.address?.message} required>
              <input id="st-address" className={inputClassName} {...register('address')} />
            </FieldWrapper>
            <Button type="submit" loading={isSubmitting}>
              Save Personal Details
            </Button>
          </form>
        </Panel>
      </div>
    </div>
  );
}
