import React, { useEffect, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth, LoginPage } from '@/features/auth';
import { RolesProvider, useRoles, type Permission } from '@/features/roles';
import { ThemeProvider } from '@/features/theme';
import { LovProvider } from '@/features/lov';
import { ActivityLogProvider } from '@/features/activity';
import { SidebarLayout, PAGE_ROUTES } from '@/components/layout';
import { RouteLoadingFallback } from '@/components/layout/RouteLoadingFallback';
import { ToastProvider } from '@/components/ui/toast';
import { OperationsDataProvider, useOperationsData } from '@/features/operations';
import { ShieldOff } from 'lucide-react';

// ─── Lazy-loaded Route Components (code-splitting) ────────────────────────────

const DashboardOverview = React.lazy(() =>
  import('@/features/dashboard/DashboardOverview').then((m) => ({ default: m.DashboardOverview })),
);
const ReportsPage = React.lazy(() =>
  import('@/features/reports/ReportsPage').then((module) => ({ default: module.ReportsPage })),
);
const UserManagementPage = React.lazy(() =>
  import('@/features/auth/UserManagementPage').then((m) => ({ default: m.UserManagementPage })),
);
const RolesManagementPage = React.lazy(() =>
  import('@/features/roles/RolesManagementPage').then((m) => ({ default: m.RolesManagementPage })),
);
const ThemeEditorPage = React.lazy(() =>
  import('@/features/theme/ThemeEditorPage').then((m) => ({ default: m.ThemeEditorPage })),
);
const ReferenceDataPage = React.lazy(() =>
  import('@/features/maintenance/ReferenceDataPage').then((m) => ({
    default: m.ReferenceDataPage,
  })),
);
const ActivityLogPage = React.lazy(() =>
  import('@/features/activity/ActivityLogPage').then((m) => ({ default: m.ActivityLogPage })),
);
const FormBuilderPage = React.lazy(() =>
  import('@/features/form-builder/FormBuilderPage').then((m) => ({ default: m.FormBuilderPage })),
);
const FormSubmissionPage = React.lazy(() =>
  import('@/features/form-builder/FormSubmissionPage').then((module) => ({
    default: module.FormSubmissionPage,
  })),
);
const FleetPage = React.lazy(() =>
  import('@/features/fleet/FleetPage').then((m) => ({ default: m.FleetPage })),
);
const ProcurementPage = React.lazy(() =>
  import('@/features/procurement/ProcurementPage').then((m) => ({ default: m.ProcurementPage })),
);
const TsrfPage = React.lazy(() =>
  import('@/features/logistics/TsrfPage').then((m) => ({ default: m.TsrfPage })),
);
const TripTicketsPage = React.lazy(() =>
  import('@/features/trip-tickets/TripTicketsPage').then((m) => ({
    default: m.TripTicketsPage,
  })),
);
const DriverQuickLogPage = React.lazy(() =>
  import('@/features/driver/DriverQuickLogPage').then((m) => ({
    default: m.DriverQuickLogPage,
  })),
);
const AnalyticsPage = React.lazy(() =>
  import('@/features/analytics/AnalyticsPage').then((m) => ({
    default: m.AnalyticsPage,
  })),
);

// ─── Guarded Route ────────────────────────────────────────────────────────────

const ProtectedRoute = React.memo(function ProtectedRoute({
  permission,
  children,
}: {
  permission: Permission;
  children: React.ReactNode;
}) {
  const { hasPermission } = useAuth();

  if (!hasPermission(permission)) {
    return (
      <div className="flex h-full min-h-[300px] items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-muted text-muted-foreground">
            <ShieldOff className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mb-1 text-lg font-bold text-foreground">Access restricted</h1>
          <p className="text-sm text-muted-foreground">
            You don't have permission to view this module. Ask an administrator if you need
            access.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
});

// ─── Role Sync Bridge ─────────────────────────────────────────────────────────

function RoleSyncBridge({ children }: { children: React.ReactNode }) {
  const { roles } = useRoles();
  const { setRoleDefinitions } = useAuth();
  useEffect(() => {
    setRoleDefinitions(roles);
  }, [roles]);
  return <>{children}</>;
}

// ─── Inner App ────────────────────────────────────────────────────────────────

function InnerApp() {
  const { isAuthenticated, isLoading, currentUser } = useAuth();
  const { notificationCount } = useOperationsData();

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <RouteLoadingFallback />
      </div>
    );
  }
  if (!isAuthenticated) return <LoginPage />;

  return (
    <Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        {/* Layout route — SidebarLayout wraps all child routes via <Outlet> */}
        <Route element={<SidebarLayout notifications={notificationCount} />}>
          {/* Default redirect */}
          <Route
            index
            element={
              <Navigate
                to={
                  currentUser?.landingPage ??
                  (currentUser?.role === 'auditor' ? PAGE_ROUTES.reports : PAGE_ROUTES.dashboard)
                }
                replace
              />
            }
          />

          {/* Dashboard */}
          <Route
            path={PAGE_ROUTES.dashboard}
            element={
              <ProtectedRoute permission="view:dashboard">
                <DashboardOverview />
              </ProtectedRoute>
            }
          />

          {/* Driver Quick-Log (PWA) */}
          <Route
            path={PAGE_ROUTES.driver}
            element={
              <ProtectedRoute permission="view:fleet">
                <DriverQuickLogPage />
              </ProtectedRoute>
            }
          />

          {/* Fleet */}
          <Route
            path={PAGE_ROUTES.fleet}
            element={
              <ProtectedRoute permission="view:fleet">
                <FleetPage />
              </ProtectedRoute>
            }
          />

          {/* Fleet TCO & Cost-per-Kilometer Analytics (TICKET-113) */}
          <Route
            path={PAGE_ROUTES.analytics}
            element={
              <ProtectedRoute permission="view:analytics">
                <AnalyticsPage />
              </ProtectedRoute>
            }
          />

          {/* Procurement */}
          <Route
            path={PAGE_ROUTES.procurement}
            element={
              <ProtectedRoute permission="view:procurement">
                <ProcurementPage />
              </ProtectedRoute>
            }
          />

          {/* TSRF */}
          <Route
            path="/forms/:formKey/submissions"
            element={
              <ProtectedRoute permission="view:tsrf">
                <FormSubmissionPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/:formKey/submissions/:id"
            element={
              <ProtectedRoute permission="view:tsrf">
                <FormSubmissionPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={PAGE_ROUTES.tsrf}
            element={
              <ProtectedRoute permission="view:tsrf">
                <TsrfPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={`${PAGE_ROUTES.tsrf}/:id`}
            element={
              <ProtectedRoute permission="view:tsrf">
                <TsrfPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={PAGE_ROUTES.trip_tickets}
            element={
              <ProtectedRoute permission="view:tsrf">
                <TripTicketsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={`${PAGE_ROUTES.trip_tickets}/:id`}
            element={
              <ProtectedRoute permission="view:tsrf">
                <TripTicketsPage />
              </ProtectedRoute>
            }
          />

          {/* Users */}
          <Route
            path={PAGE_ROUTES.users}
            element={
              <ProtectedRoute permission="view:users">
                <UserManagementPage />
              </ProtectedRoute>
            }
          />

          {/* Roles */}
          <Route
            path={PAGE_ROUTES.roles}
            element={
              <ProtectedRoute permission="view:roles">
                <RolesManagementPage />
              </ProtectedRoute>
            }
          />

          {/* Reference Data */}
          <Route
            path={PAGE_ROUTES.maintenance_ref}
            element={
              <ProtectedRoute permission="view:maintenance_ref">
                <ReferenceDataPage />
              </ProtectedRoute>
            }
          />

          {/* Activity History */}
          <Route
            path={PAGE_ROUTES.history}
            element={
              <ProtectedRoute permission="view:audit">
                <ActivityLogPage />
              </ProtectedRoute>
            }
          />

          {/* Theme Editor */}
          <Route
            path={PAGE_ROUTES.theme_editor}
            element={
              <ProtectedRoute permission="view:theme">
                <ThemeEditorPage />
              </ProtectedRoute>
            }
          />

          {/* Form Builder */}
          <Route
            path={`${PAGE_ROUTES.form_builder}/*`}
            element={
              <ProtectedRoute permission="view:forms">
                <FormBuilderPage />
              </ProtectedRoute>
            }
          />

          {/* Reports */}
          <Route
            path={PAGE_ROUTES.reports}
            element={
              <ProtectedRoute permission="view:reports">
                <ReportsPage />
              </ProtectedRoute>
            }
          />

          {/* Catch-all → redirect to dashboard */}
          <Route
            path="*"
            element={
              <Navigate
                to={
                  currentUser?.landingPage ??
                  (currentUser?.role === 'auditor' ? PAGE_ROUTES.reports : PAGE_ROUTES.dashboard)
                }
                replace
              />
            }
          />
        </Route>
      </Routes>
    </Suspense>
  );
}

// ─── Root App ─────────────────────────────────────────────────────────────────

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <RolesProvider>
          <AuthProvider>
            <ActivityLogProvider>
              <LovProvider>
                <RoleSyncBridge>
                  <OperationsDataProvider>
                    <InnerApp />
                  </OperationsDataProvider>
                </RoleSyncBridge>
              </LovProvider>
            </ActivityLogProvider>
          </AuthProvider>
        </RolesProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
