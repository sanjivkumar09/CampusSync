import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, LoadingState, PageHeader, Panel } from '../../components/ui/States';
import { apiFetch } from '../../services/api';

const DAYS = [
  { code: 'MON', label: 'Monday' },
  { code: 'TUE', label: 'Tuesday' },
  { code: 'WED', label: 'Wednesday' },
  { code: 'THU', label: 'Thursday' },
  { code: 'FRI', label: 'Friday' },
  { code: 'SAT', label: 'Saturday' },
];

const JS_DAY_TO_CODE: Record<number, string> = {
  1: 'MON',
  2: 'TUE',
  3: 'WED',
  4: 'THU',
  5: 'FRI',
  6: 'SAT',
};

interface TimetableRow {
  id: number;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  room: string;
  subject: { code: string; title: string; credits: number };
  section: { name: string; program: { code: string }; semester: { number: number } };
  faculty: { user: { fullName: string } };
}

export function StudentTimetablePage({ mode = 'student' }: { mode?: 'student' | 'faculty' }) {
  const todayCode = JS_DAY_TO_CODE[new Date().getDay()] ?? 'MON';
  const [view, setView] = useState<'week' | 'day'>('week');
  const [selectedDay, setSelectedDay] = useState(todayCode);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['timetables', mode],
    queryFn: () => apiFetch<{ items: TimetableRow[] }>('/academic/timetables'),
  });

  if (isLoading) return <LoadingState label="Loading timetable..." />;
  if (error) {
    return <ErrorState message={error instanceof Error ? error.message : 'Unable to load timetable'} onRetry={() => refetch()} />;
  }

  const items = data?.items ?? [];
  const visibleDays = view === 'week' ? DAYS : DAYS.filter((d) => d.code === selectedDay);

  return (
    <div>
      <PageHeader
        title={mode === 'faculty' ? 'Teaching Timetable' : 'Class Timetable'}
        subtitle="Weekly and daily schedule from confirmed timetable entries."
        breadcrumbs={[
          { label: mode === 'faculty' ? 'Faculty Portal' : 'Student Portal' },
          { label: 'Timetable' },
        ]}
        actions={
          <div className="flex items-center gap-1 rounded border border-border bg-surface p-0.5">
            <button
              type="button"
              onClick={() => setView('week')}
              className={`rounded px-2.5 py-1 text-xs font-medium ${view === 'week' ? 'bg-action text-white' : 'text-muted hover:text-ink'}`}
            >
              Week View
            </button>
            <button
              type="button"
              onClick={() => setView('day')}
              className={`rounded px-2.5 py-1 text-xs font-medium ${view === 'day' ? 'bg-action text-white' : 'text-muted hover:text-ink'}`}
            >
              Day View
            </button>
          </div>
        }
      />

      {view === 'day' && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {DAYS.map((d) => (
            <button
              key={d.code}
              type="button"
              onClick={() => setSelectedDay(d.code)}
              className={`rounded border px-3 py-1.5 text-xs font-medium ${
                selectedDay === d.code
                  ? 'border-action bg-action text-white'
                  : 'border-border bg-surface text-ink hover:bg-subtle'
              }`}
            >
              {d.label}
              {d.code === todayCode ? ' (Today)' : ''}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visibleDays.map((day) => {
          const dayItems = items.filter((i) => i.dayOfWeek === day.code);
          const isToday = day.code === todayCode;
          return (
            <Panel
              key={day.code}
              title={isToday ? `${day.label} · Today` : day.label}
              className={isToday ? 'border-action/60' : ''}
            >
              {dayItems.length === 0 ? (
                <p className="text-xs text-muted">No classes scheduled.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {dayItems.map((slot) => (
                    <li key={slot.id} className="py-2.5 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-action">
                          {slot.startTime} – {slot.endTime}
                        </span>
                        <span className="rounded border border-border bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink">
                          {slot.room}
                        </span>
                      </div>
                      <div className="mt-1 text-sm font-medium text-ink">
                        {slot.subject.code} · {slot.subject.title}
                      </div>
                      <div className="text-xs text-muted">
                        {mode === 'faculty'
                          ? `${slot.section.program.code} Sem ${slot.section.semester.number} · ${slot.section.name}`
                          : slot.faculty.user.fullName}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
