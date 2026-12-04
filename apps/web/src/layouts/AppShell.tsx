import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  CalendarCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Settings,
  ShieldAlert,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { PERMISSIONS, ROLES } from '@campussync/shared';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../services/api';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

export function AppShell() {
  const { user, logout, hasRole, hasPermission } = useAuth();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const { data: sessionsData } = useQuery({
    queryKey: ['academic', 'sessions'],
    queryFn: () => apiFetch<{ items: Array<{ id: number; code: string; name: string; isCurrent: boolean }> }>('/academic/sessions'),
    enabled: !!user && !user.mustChangePassword,
    staleTime: 300_000,
  });

  const { data: noticesData } = useQuery({
    queryKey: ['notices', 'shell'],
    queryFn: () => apiFetch<{ items: Array<{ id: number; title: string; publishedAt: string | null }> }>('/notices'),
    enabled: !!user && !user.mustChangePassword,
    staleTime: 60_000,
  });

  const currentSession = sessionsData?.items.find((s) => s.isCurrent) ?? sessionsData?.items[0];
  const recentNotices = (noticesData?.items ?? []).slice(0, 5);

  const navGroups: NavGroup[] = [];

  if (user?.mustChangePassword) {
    navGroups.push({
      title: 'Security Setup Required',
      items: [{ label: 'Account Security', to: '/account/security', icon: Lock }],
    });
  } else if (hasRole(ROLES.ADMIN, ROLES.EXAM_CELL)) {
    const adminOps: NavItem[] = [
      { label: 'Operations Overview', to: '/admin/overview', icon: LayoutDashboard },
    ];
    if (hasPermission(PERMISSIONS.STUDENTS_READ)) {
      adminOps.push({ label: 'Students', to: '/admin/students', icon: GraduationCap });
    }
    if (hasPermission(PERMISSIONS.FACULTY_MANAGE)) {
      adminOps.push({ label: 'Faculty', to: '/admin/faculty', icon: UserCheck });
    }
    if (hasPermission(PERMISSIONS.ACADEMIC_MANAGE)) {
      adminOps.push({ label: 'Academic Setup', to: '/admin/academics', icon: Building2 });
    }
    if (hasPermission(PERMISSIONS.TIMETABLE_MANAGE)) {
      adminOps.push({ label: 'Timetables', to: '/admin/timetables', icon: Calendar });
    }
    if (hasPermission(PERMISSIONS.ACADEMIC_MANAGE)) {
      adminOps.push({ label: 'Attendance Register', to: '/admin/attendance', icon: CalendarCheck });
    }
    navGroups.push({ title: 'Academic Operations', items: adminOps });

    const examOps: NavItem[] = [];
    if (hasPermission(PERMISSIONS.EXAMS_CONFIGURE, PERMISSIONS.EXAMS_REVIEW, PERMISSIONS.EXAMS_SCHEDULE)) {
      examOps.push({ label: 'Examination Control', to: '/admin/examinations', icon: FileSpreadsheet });
    }
    if (hasPermission(PERMISSIONS.RESULTS_ENTER, PERMISSIONS.RESULTS_VERIFY, PERMISSIONS.RESULTS_PUBLISH)) {
      examOps.push({ label: 'Results & Grading', to: '/admin/results', icon: Award });
    }
    if (examOps.length > 0) {
      navGroups.push({ title: 'Examination Cell', items: examOps });
    }

    const govOps: NavItem[] = [
      { label: 'Notices', to: '/admin/notices', icon: Megaphone },
    ];
    if (hasPermission(PERMISSIONS.USERS_MANAGE)) {
      govOps.push({ label: 'Users & RBAC', to: '/admin/users', icon: UserCog });
    }
    if (hasPermission(PERMISSIONS.SETTINGS_MANAGE)) {
      govOps.push({ label: 'Settings & Grading', to: '/admin/settings', icon: Settings });
    }
    if (hasPermission(PERMISSIONS.AUDIT_READ)) {
      govOps.push({ label: 'Audit Log', to: '/admin/audit-logs', icon: ShieldAlert });
    }
    govOps.push({ label: 'Account Security', to: '/account/security', icon: Lock });
    navGroups.push({ title: 'Governance', items: govOps });
  } else if (hasRole(ROLES.FACULTY)) {
    navGroups.push({
      title: 'Teaching Workspace',
      items: [
        { label: 'Dashboard', to: '/faculty/overview', icon: LayoutDashboard },
        { label: 'My Classes', to: '/faculty/classes', icon: Users },
        { label: 'Mark Attendance', to: '/faculty/attendance', icon: ClipboardCheck },
        { label: 'Timetable', to: '/faculty/timetable', icon: Calendar },
        { label: 'Course Notices', to: '/faculty/notices', icon: Megaphone },
        { label: 'My Profile', to: '/faculty/profile', icon: Users },
        { label: 'Account Security', to: '/account/security', icon: Lock },
      ],
    });
  } else {
    navGroups.push({
      title: 'Academic Portal',
      items: [
        { label: 'Overview', to: '/student/overview', icon: LayoutDashboard },
        { label: 'My Courses', to: '/student/courses', icon: BookOpen },
        { label: 'Timetable', to: '/student/timetable', icon: Calendar },
        { label: 'Attendance', to: '/student/attendance', icon: CalendarCheck },
      ],
    });
    navGroups.push({
      title: 'Examinations & Records',
      items: [
        { label: 'Examination Centre', to: '/student/examinations', icon: FileText },
        { label: 'Results & Transcripts', to: '/student/results', icon: Award },
        { label: 'Notices', to: '/student/notices', icon: Megaphone },
        { label: 'My Profile', to: '/student/profile', icon: Users },
        { label: 'Account Security', to: '/account/security', icon: Lock },
      ],
    });
  }

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const initials = (user?.fullName ?? 'CS')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderNavContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col bg-navy text-slate-200">
      <div className="flex h-14 items-center justify-between border-b border-white/10 px-4">
        <Link to="/" className="flex items-center gap-2.5 overflow-hidden" onClick={() => setMobileOpen(false)}>
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-action text-xs font-bold text-white">
            CS
          </div>
          {(!collapsed || isMobile) && (
            <div className="truncate">
              <div className="text-sm font-semibold tracking-tight text-white">CampusSync</div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">University ERP</div>
            </div>
          )}
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="rounded p-1 text-slate-300 hover:bg-navy-hover hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden rounded p-1 text-slate-300 hover:bg-navy-hover hover:text-white lg:inline-flex"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      <nav aria-label="Primary navigation" className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4">
        {navGroups.map((group) => (
          <div key={group.title}>
            {(!collapsed || isMobile) && (
              <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.title}
              </div>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      title={collapsed && !isMobile ? item.label : undefined}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 rounded px-2.5 py-2 text-sm font-medium transition-colors duration-150 ${
                          isActive
                            ? 'bg-action text-white'
                            : 'text-slate-300 hover:bg-navy-hover hover:text-white'
                        }`
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-2.5">
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-navy-hover hover:text-white"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          {(!collapsed || isMobile) && <span>Sign out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      {/* Desktop Sidebar */}
      <aside className={`hidden shrink-0 transition-all duration-150 lg:block ${collapsed ? 'w-16' : 'w-60'}`}>
        <div className="sticky top-0 h-screen">{renderNavContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-64 max-w-[85vw]">{renderNavContent(true)}</aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-surface px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded border border-border p-1.5 text-ink hover:bg-subtle lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-muted">
              <span className="hidden font-medium text-ink sm:inline">CampusSync Institutional Portal</span>
              {currentSession && (
                <span className="rounded border border-border bg-subtle px-2 py-0.5 font-medium text-ink">
                  Session {currentSession.code}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Notifications Popover */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                className="relative flex h-8 w-8 items-center justify-center rounded border border-border bg-surface text-muted hover:bg-subtle hover:text-ink"
              >
                <Bell className="h-4 w-4" />
                {recentNotices.length > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-action" />
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-md border border-border bg-surface p-3 shadow-popover">
                  <div className="mb-2 flex items-center justify-between border-b border-border pb-2">
                    <span className="text-xs font-semibold text-ink">Recent Announcements</span>
                    <Link
                      to={
                        hasRole(ROLES.ADMIN, ROLES.EXAM_CELL)
                          ? '/admin/notices'
                          : hasRole(ROLES.FACULTY)
                            ? '/faculty/notices'
                            : '/student/notices'
                      }
                      onClick={() => setNotifOpen(false)}
                      className="text-xs font-medium text-action hover:underline"
                    >
                      View all
                    </Link>
                  </div>
                  {recentNotices.length === 0 ? (
                    <p className="py-3 text-xs text-muted">No recent announcements.</p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {recentNotices.map((n) => (
                        <li key={n.id} className="py-2 text-xs">
                          <p className="font-medium text-ink">{n.title}</p>
                          {n.publishedAt && (
                            <p className="mt-0.5 text-[11px] text-muted">
                              {new Date(n.publishedAt).toLocaleDateString()}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded border border-border bg-surface px-2.5 py-1 text-left hover:bg-subtle"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded bg-navy text-[11px] font-semibold text-white">
                  {initials}
                </span>
                <div className="hidden sm:block">
                  <div className="text-xs font-medium leading-tight text-ink">{user?.fullName}</div>
                  <div className="text-[11px] leading-tight text-muted">{user?.roles.join(', ')}</div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-muted" />
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-md border border-border bg-surface py-1.5 shadow-popover">
                  <div className="border-b border-border px-3 py-2">
                    <div className="text-xs font-semibold text-ink">{user?.fullName}</div>
                    <div className="truncate text-[11px] text-muted">{user?.email}</div>
                  </div>
                  {hasRole(ROLES.STUDENT) && (
                    <Link
                      to="/student/profile"
                      onClick={() => setProfileOpen(false)}
                      className="block px-3 py-1.5 text-xs text-ink hover:bg-subtle"
                    >
                      My Student Profile
                    </Link>
                  )}
                  {hasRole(ROLES.FACULTY) && (
                    <Link
                      to="/faculty/profile"
                      onClick={() => setProfileOpen(false)}
                      className="block px-3 py-1.5 text-xs text-ink hover:bg-subtle"
                    >
                      My Faculty Profile
                    </Link>
                  )}
                  <Link
                    to="/account/security"
                    onClick={() => setProfileOpen(false)}
                    className="block px-3 py-1.5 text-xs text-ink hover:bg-subtle"
                  >
                    Password & Security
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="mt-1 block w-full border-t border-border px-3 py-1.5 text-left text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
