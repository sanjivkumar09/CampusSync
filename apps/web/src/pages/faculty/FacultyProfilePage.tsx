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

const facultyContactSchema = z.object({
  phone: z.string().trim().min(6, 'Enter a valid phone number').max(30),
  specialization: z.string().trim().max(150).optional(),
  officeRoom: z.string().trim().max(50).optional(),
});

interface FacultyProfileData {
  faculty: {
    id: number;
    employeeCode: string;
    designation: string;
    specialization: string | null;
    officeRoom: string | null;
    status: string;
    user: { fullName: string; email: string; phone: string | null };
    department: { code: string; name: string };
    assignments: Array<{ subject: { code: string; title: string }; section: { name: string } }>;
  };
}

export function FacultyProfilePage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['faculty', 'profile'],
    queryFn: () => apiFetch<FacultyProfileData>('/faculty/me/profile'),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof facultyContactSchema>>({
    resolver: zodResolver(facultyContactSchema),
  });

  useEffect(() => {
    if (data?.faculty) {
      reset({
        phone: data.faculty.user.phone ?? '',
        specialization: data.faculty.specialization ?? '',
        officeRoom: data.faculty.officeRoom ?? '',
      });
    }
  }, [data, reset]);

  if (isLoading) return <LoadingState label="Loading faculty profile..." />;
  if (error || !data) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load profile'} onRetry={() => refetch()} />;
  }

  const f = data.faculty;

  const onSubmit = async (values: z.infer<typeof facultyContactSchema>) => {
    try {
      await apiFetch('/faculty/me/profile', {
        method: 'PATCH',
        body: JSON.stringify(values),
      });
      await queryClient.invalidateQueries({ queryKey: ['faculty', 'profile'] });
      notify('Faculty contact profile updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Faculty Profile"
        subtitle="Institutional appointment record and editable office contact details."
        breadcrumbs={[{ label: 'Faculty Portal', to: '/faculty/overview' }, { label: 'Profile' }]}
        actions={<StatusBadge status={f.status} />}
      />

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="Appointment Summary" className="lg:col-span-6">
          <dl className="divide-y divide-border text-sm">
            {[
              ['Full Name', f.user.fullName],
              ['Employee Code', f.employeeCode],
              ['Institutional Email', f.user.email],
              ['Department', `${f.department.name} (${f.department.code})`],
              ['Designation', f.designation],
              ['Assigned Load', `${f.assignments.length} active class(es)`],
            ].map(([label, val]) => (
              <div key={label} className="flex justify-between gap-4 py-2.5">
                <dt className="text-muted">{label}</dt>
                <dd className="text-right font-medium text-ink">{val}</dd>
              </div>
            ))}
          </dl>
        </Panel>

        <Panel title="Contact & Office Details" className="lg:col-span-6">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <FieldWrapper label="Contact Phone" htmlFor="fac-phone" error={errors.phone?.message} required>
              <input id="fac-phone" className={inputClassName} {...register('phone')} />
            </FieldWrapper>
            <FieldWrapper label="Specialization" htmlFor="fac-spec" error={errors.specialization?.message}>
              <input id="fac-spec" className={inputClassName} {...register('specialization')} />
            </FieldWrapper>
            <FieldWrapper label="Office Room" htmlFor="fac-room" error={errors.officeRoom?.message}>
              <input id="fac-room" className={inputClassName} {...register('officeRoom')} />
            </FieldWrapper>
            <Button type="submit" loading={isSubmitting}>
              Save Profile Details
            </Button>
          </form>
        </Panel>
      </div>
    </div>
  );
}
