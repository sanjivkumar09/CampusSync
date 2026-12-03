import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ROLES } from '@campussync/shared';
import { LoadingState, PageHeader, Panel } from '../components/ui/States';
import { resolveHomeRoute, useAuth } from '../hooks/useAuth';
import { AppShell } from '../layouts/AppShell';
import { AccountSecurityPage } from '../pages/AccountSecurityPage';
import { LoginPage } from '../pages/LoginPage';
import { AdminAcademicsPage } from '../pages/admin/AdminAcademicsPage';
import { AdminAttendancePage } from '../pages/admin/AdminAttendancePage';
import { AdminAuditLogsPage } from '../pages/admin/AdminAuditLogsPage';
import { AdminExaminationsPage } from '../pages/admin/AdminExaminationsPage';
import { AdminFacultyPage } from '../pages/admin/AdminFacultyPage';
import { AdminNoticesPage } from '../pages/admin/AdminNoticesPage';
import { AdminOverviewPage } from '../pages/admin/AdminOverviewPage';
import { AdminResultsPage } from '../pages/admin/AdminResultsPage';
import { AdminSettingsPage } from '../pages/admin/AdminSettingsPage';
import { AdminStudentsPage } from '../pages/admin/AdminStudentsPage';
import { AdminTimetablesPage } from '../pages/admin/AdminTimetablesPage';
import { AdminUsersPage } from '../pages/admin/AdminUsersPage';
import { FacultyAttendancePage } from '../pages/faculty/FacultyAttendancePage';
import { FacultyClassesPage } from '../pages/faculty/FacultyClassesPage';
import { FacultyNoticesPage } from '../pages/faculty/FacultyNoticesPage';
import { FacultyOverviewPage } from '../pages/faculty/FacultyOverviewPage';
import { FacultyProfilePage } from '../pages/faculty/FacultyProfilePage';
import { StudentAttendancePage } from '../pages/student/StudentAttendancePage';
import { StudentCoursesPage } from '../pages/student/StudentCoursesPage';
import { StudentExaminationsPage } from '../pages/student/StudentExaminationsPage';
import { StudentNoticesPage } from '../pages/student/StudentNoticesPage';
import { StudentOverviewPage } from '../pages/student/StudentOverviewPage';
import { StudentProfilePage } from '../pages/student/StudentProfilePage';
import { StudentResultsPage } from '../pages/student/StudentResultsPage';
import { StudentTimetablePage } from '../pages/student/StudentTimetablePage';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
        <div className="w-full max-w-md">
          <LoadingState label="Verifying institutional session..." />
        </div>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword && location.pathname !== '/account/security') {
    return <Navigate to="/account/security" replace />;
  }
  return <>{children}</>;
}

function RequireRole({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const { user, hasRole } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!hasRole(...roles)) {
    return (
      <div>
        <PageHeader title="Access Restricted" subtitle="Your account does not hold permissions for this module." />
        <Panel>
          <p className="text-sm text-muted">
            Contact Academic Administration if you require access to this operational workspace.
          </p>
        </Panel>
      </div>
    );
  }
  return <>{children}</>;
}

function HomeRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <LoadingState label="Loading workspace..." />;
  return <Navigate to={resolveHomeRoute(user)} replace />;
}

export function AppRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route index element={<HomeRedirect />} />
          <Route path="account/security" element={<AccountSecurityPage />} />

          {/* Student Portal */}
          <Route
            path="student/overview"
            element={
              <RequireRole roles={[ROLES.STUDENT]}>
                <StudentOverviewPage />
              </RequireRole>
            }
          />
          <Route
            path="student/profile"
            element={
              <RequireRole roles={[ROLES.STUDENT]}>
                <StudentProfilePage />
              </RequireRole>
            }
          />
          <Route
            path="student/courses"
            element={
              <RequireRole roles={[ROLES.STUDENT]}>
                <StudentCoursesPage />
              </RequireRole>
            }
          />
          <Route
            path="student/timetable"
            element={
              <RequireRole roles={[ROLES.STUDENT]}>
                <StudentTimetablePage mode="student" />
              </RequireRole>
            }
          />
          <Route
            path="student/attendance"
            element={
              <RequireRole roles={[ROLES.STUDENT]}>
                <StudentAttendancePage />
              </RequireRole>
            }
          />
          <Route
            path="student/examinations"
            element={
              <RequireRole roles={[ROLES.STUDENT]}>
                <StudentExaminationsPage />
              </RequireRole>
            }
          />
          <Route
            path="student/results"
            element={
              <RequireRole roles={[ROLES.STUDENT]}>
                <StudentResultsPage />
              </RequireRole>
            }
          />
          <Route
            path="student/notices"
            element={
              <RequireRole roles={[ROLES.STUDENT]}>
                <StudentNoticesPage />
              </RequireRole>
            }
          />

          {/* Faculty Portal */}
          <Route
            path="faculty/overview"
            element={
              <RequireRole roles={[ROLES.FACULTY]}>
                <FacultyOverviewPage />
              </RequireRole>
            }
          />
          <Route
            path="faculty/classes"
            element={
              <RequireRole roles={[ROLES.FACULTY]}>
                <FacultyClassesPage />
              </RequireRole>
            }
          />
          <Route
            path="faculty/attendance"
            element={
              <RequireRole roles={[ROLES.FACULTY]}>
                <FacultyAttendancePage />
              </RequireRole>
            }
          />
          <Route
            path="faculty/timetable"
            element={
              <RequireRole roles={[ROLES.FACULTY]}>
                <StudentTimetablePage mode="faculty" />
              </RequireRole>
            }
          />
          <Route
            path="faculty/notices"
            element={
              <RequireRole roles={[ROLES.FACULTY]}>
                <FacultyNoticesPage />
              </RequireRole>
            }
          />
          <Route
            path="faculty/profile"
            element={
              <RequireRole roles={[ROLES.FACULTY]}>
                <FacultyProfilePage />
              </RequireRole>
            }
          />

          {/* Admin & Exam Cell Portal */}
          <Route
            path="admin/overview"
            element={
              <RequireRole roles={[ROLES.ADMIN, ROLES.EXAM_CELL]}>
                <AdminOverviewPage />
              </RequireRole>
            }
          />
          <Route
            path="admin/students"
            element={
              <RequireRole roles={[ROLES.ADMIN, ROLES.EXAM_CELL]}>
                <AdminStudentsPage />
              </RequireRole>
            }
          />
          <Route
            path="admin/faculty"
            element={
              <RequireRole roles={[ROLES.ADMIN]}>
                <AdminFacultyPage />
              </RequireRole>
            }
          />
          <Route
            path="admin/academics"
            element={
              <RequireRole roles={[ROLES.ADMIN]}>
                <AdminAcademicsPage />
              </RequireRole>
            }
          />
          <Route
            path="admin/timetables"
            element={
              <RequireRole roles={[ROLES.ADMIN]}>
                <AdminTimetablesPage />
              </RequireRole>
            }
          />
          <Route
            path="admin/attendance"
            element={
              <RequireRole roles={[ROLES.ADMIN]}>
                <AdminAttendancePage />
              </RequireRole>
            }
          />
          <Route
            path="admin/examinations"
            element={
              <RequireRole roles={[ROLES.ADMIN, ROLES.EXAM_CELL]}>
                <AdminExaminationsPage />
              </RequireRole>
            }
          />
          <Route
            path="admin/results"
            element={
              <RequireRole roles={[ROLES.ADMIN, ROLES.EXAM_CELL]}>
                <AdminResultsPage />
              </RequireRole>
            }
          />
          <Route
            path="admin/notices"
            element={
              <RequireRole roles={[ROLES.ADMIN, ROLES.EXAM_CELL]}>
                <AdminNoticesPage />
              </RequireRole>
            }
          />
          <Route
            path="admin/users"
            element={
              <RequireRole roles={[ROLES.ADMIN]}>
                <AdminUsersPage />
              </RequireRole>
            }
          />
          <Route
            path="admin/settings"
            element={
              <RequireRole roles={[ROLES.ADMIN]}>
                <AdminSettingsPage />
              </RequireRole>
            }
          />
          <Route
            path="admin/audit-logs"
            element={
              <RequireRole roles={[ROLES.ADMIN, ROLES.EXAM_CELL]}>
                <AdminAuditLogsPage />
              </RequireRole>
            }
          />

          <Route
            path="*"
            element={
              <div>
                <PageHeader title="Page Not Found" subtitle="The requested CampusSync route does not exist." />
                <Panel>
                  <p className="text-sm text-muted">Use the navigation sidebar to select an available module.</p>
                </Panel>
              </div>
            }
          />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
