import { Route, Routes } from 'react-router-dom';
import { AuthProvider } from '@/auth/AuthProvider';
import { RequireAuth, RequirePermission } from '@/auth/guards';
import { Layout } from '@/components/Layout';
import { AnnouncementsPage } from '@/pages/AnnouncementsPage';
import { AttendancePage } from '@/pages/AttendancePage';
import { AuditLogPage } from '@/pages/AuditLogPage';
import { CalendarPage } from '@/pages/CalendarPage';
import { ChangePasswordPage } from '@/pages/ChangePasswordPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { DepartmentsPage } from '@/pages/DepartmentsPage';
import { EmployeesPage } from '@/pages/EmployeesPage';
import { HolidaysPage } from '@/pages/HolidaysPage';
import { LeavePage } from '@/pages/LeavePage';
import { LoginPage } from '@/pages/LoginPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { SettingsPage } from '@/pages/SettingsPage';
import { WorkLocationsPage } from '@/pages/WorkLocationsPage';

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<Layout />}>
            <Route index element={<DashboardPage />} />
            <Route path="calendar" element={<CalendarPage />} />
            <Route path="leave" element={<LeavePage />} />
            <Route path="attendance" element={<AttendancePage />} />
            <Route path="employees" element={<EmployeesPage />} />
            <Route element={<RequirePermission permission="departments.manage" />}>
              <Route path="departments" element={<DepartmentsPage />} />
            </Route>
            <Route path="announcements" element={<AnnouncementsPage />} />
            <Route path="holidays" element={<HolidaysPage />} />
            <Route element={<RequirePermission permission="locations.manage" />}>
              <Route path="work-locations" element={<WorkLocationsPage />} />
            </Route>
            <Route element={<RequirePermission permission="audit.view" />}>
              <Route path="audit-log" element={<AuditLogPage />} />
            </Route>
            <Route element={<RequirePermission permission="settings.manage" />}>
              <Route path="settings" element={<SettingsPage />} />
            </Route>
            <Route path="profile" element={<ProfilePage />} />
            <Route path="change-password" element={<ChangePasswordPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </AuthProvider>
  );
}
