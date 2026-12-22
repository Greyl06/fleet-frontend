import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth, type Permission } from '@/features/auth/AuthContext';
import { useRoles } from '@/features/roles/RolesContext';
import { useTheme } from '@/features/theme/ThemeContext';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { ErrorBoundary } from '@/components/ui/error-boundary';
import { cn } from '@/lib/utils';
import { safeStorage } from '@/lib/storage';
import { usePresence } from '@/lib/motion';
import { readableHueClasses } from '@/lib/tones';
import {
  Truck,
  LayoutDashboard,
  Wrench,
  Calendar,
  Shield,
  Copy,
  Users,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Bell,
  Package,
  Database,
  Sun,
  Moon,
  ShieldCheck,
  History,
  Paintbrush,
  Gauge,
  TrendingUp,
  Ticket,
  X,
} from 'lucide-react';

// ─── Route config ─────────────────────────────────────────────────────────────

export type AppPage =
  | 'dashboard'
  | 'driver'
  | 'fleet'
  | 'analytics'
  | 'tsrf'
  | 'trip_tickets'
  | 'procurement'
  | 'maintenance_ref'
  | 'users'
  | 'roles'
  | 'history'
  | 'theme_editor'
  | 'form_builder'
  | 'reports';

/** Maps each AppPage key to its URL path. */
export const PAGE_ROUTES: Record<AppPage, string> = {
  dashboard: '/dashboard',
  driver: '/driver',
  fleet: '/fleet',
  analytics: '/analytics',
  tsrf: '/tsrf',
  trip_tickets: '/trip-tickets',
  procurement: '/procurement',
  reports: '/reports',
  users: '/users',
  roles: '/roles',
  maintenance_ref: '/reference-data',
  history: '/history',
  theme_editor: '/theme-editor',
  form_builder: '/form-builder',
};

/** Reverse lookup: URL path → AppPage. */
export const PATH_TO_PAGE: Record<string, AppPage> = Object.fromEntries(
  Object.entries(PAGE_ROUTES).map(([page, path]) => [path, page as AppPage]),
) as Record<string, AppPage>;

// ─── Nav item definitions ─────────────────────────────────────────────────────

interface NavItem {
  id: AppPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: Permission;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, permission: 'view:dashboard' },
  { id: 'driver', label: 'Driver Quick-Log', icon: Gauge, permission: 'view:fleet' },
  { id: 'fleet', label: 'Fleet & KM Monitoring', icon: Wrench, permission: 'view:fleet' },
  { id: 'analytics', label: 'TCO & Cost / KM', icon: TrendingUp, permission: 'view:analytics' },
  { id: 'tsrf', label: 'TSRF Logistics', icon: Calendar, permission: 'view:tsrf' },
  { id: 'trip_tickets', label: 'Trip Tickets', icon: Ticket, permission: 'view:tsrf' },
  { id: 'procurement', label: 'PR Gatekeeper', icon: Shield, permission: 'view:procurement' },
  { id: 'reports', label: 'Reports', icon: Package, permission: 'view:reports' },
];

const SETTINGS_ITEMS: NavItem[] = [
  { id: 'users', label: 'User Management', icon: Users, permission: 'view:users' },
  { id: 'roles', label: 'Roles Management', icon: ShieldCheck, permission: 'view:roles' },
  {
    id: 'maintenance_ref',
    label: 'Reference Data',
    icon: Database,
    permission: 'view:maintenance_ref',
  },
  { id: 'history', label: 'Activity History', icon: History, permission: 'view:audit' },
  { id: 'theme_editor', label: 'Theme Editor', icon: Paintbrush, permission: 'view:theme' },
  { id: 'form_builder', label: 'Form Builder', icon: Copy, permission: 'view:forms' },
];

const APP_NAME = 'Fleet Hub';
const COLLAPSE_KEY = 'fleet_sidebar_collapsed';

function labelForPath(pathname: string): string {
  const matchedPath = Object.keys(PATH_TO_PAGE).find(
    (path) => pathname === path || (path !== '/' && pathname.startsWith(`${path}/`)),
  );
  if (!matchedPath) {
    if (pathname.startsWith('/forms/')) return 'TSRF Logistics';
    return 'Dashboard';
  }
  const page = PATH_TO_PAGE[matchedPath];
  return [...NAV_ITEMS, ...SETTINGS_ITEMS].find((i) => i.id === page)?.label ?? 'Dashboard';
}

// ─── Nav pieces (module level so they keep identity between renders) ─────────

function SidebarNavLink({
  item,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  const Icon = item.icon;
  const to = PAGE_ROUTES[item.id];
  return (
    <NavLink
      id={`nav-${item.id}`}
      to={to}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      aria-label={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          collapsed && 'justify-center px-0',
          isActive
            ? 'bg-primary text-primary-foreground shadow-sm'
            : 'text-muted-foreground hover:bg-accent hover:text-foreground',
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </NavLink>
  );
}

function SidebarContent({
  collapsed,
  visibleNav,
  visibleSettings,
  onNavigate,
}: {
  collapsed: boolean;
  visibleNav: NavItem[];
  visibleSettings: NavItem[];
  onNavigate: () => void;
}) {
  const { currentUser, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="flex h-full flex-col">
      {/* Logo */}
      <div className={cn('flex items-center gap-3 px-4 py-5', collapsed && 'justify-center px-0')}>
        <div className="shrink-0 rounded-xl bg-primary p-2 shadow-sm">
          <Truck className="h-5 w-5 text-primary-foreground" aria-hidden="true" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-tight text-foreground">{APP_NAME}</p>
          </div>
        )}
      </div>

      <Separator />

      {/* Navigation */}
      <nav aria-label="Main" className="flex-1 space-y-0.5 overflow-y-auto p-3">
        {!collapsed && (
          <p className="px-2 pb-2 pt-1 text-xs font-semibold text-muted-foreground">Navigation</p>
        )}

        {visibleNav.map((item) => (
          <SidebarNavLink key={item.id} item={item} collapsed={collapsed} onNavigate={onNavigate} />
        ))}

        {visibleSettings.length > 0 && (
          <>
            <div className="pb-1 pt-4">
              {collapsed ? (
                <Separator className="my-2" />
              ) : (
                <p className="px-2 py-1 text-xs font-semibold text-muted-foreground">
                  Administration
                </p>
              )}
            </div>
            {visibleSettings.map((item) => (
              <SidebarNavLink
                key={item.id}
                item={item}
                collapsed={collapsed}
                onNavigate={onNavigate}
              />
            ))}
          </>
        )}
      </nav>

      <Separator />

      {/* Bottom: Theme toggle + User */}
      <div className="space-y-2 p-3">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={collapsed ? (theme === 'dark' ? 'Light mode' : 'Dark mode') : undefined}
          className={cn(
            'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            collapsed && 'justify-center px-0',
          )}
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          {!collapsed && <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>}
        </button>

        <div
          className={cn(
            'flex items-center gap-2.5 rounded-lg',
            collapsed ? 'flex-col py-1' : 'bg-muted/40 px-3 py-2',
          )}
        >
          <Avatar className="h-8 w-8 shrink-0">
            <AvatarFallback aria-hidden="true">{currentUser?.avatarInitials}</AvatarFallback>
          </Avatar>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">{currentUser?.name}</p>
              <p className="truncate text-xs text-muted-foreground">{currentUser?.department}</p>
            </div>
          )}
          <button
            type="button"
            onClick={logout}
            aria-label="Sign out"
            title="Sign out"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Off-canvas navigation for phones: a modal drawer that slides in from the left edge. */
function MobileNavDrawer({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { mounted, state } = usePresence(open, 200);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => {
      panelRef.current?.querySelector<HTMLElement>('[data-drawer-close]')?.focus();
    }, 0);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus();
    };
  }, [open, onClose]);

  if (!mounted) return null;

  return (
    <div className={cn('fixed inset-0 z-50 md:hidden', !open && 'pointer-events-none')}>
      <div
        data-state={state}
        className="drawer-overlay absolute inset-0 bg-black/60"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Navigation"
        data-state={state}
        data-side="left"
        className="drawer-panel relative flex h-full w-[min(18rem,85vw)] flex-col border-r border-border bg-card shadow-2xl"
      >
        <button
          type="button"
          data-drawer-close
          onClick={onClose}
          aria-label="Close navigation menu"
          className="absolute right-2 top-4 z-10 inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
        {children}
      </div>
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

interface SidebarLayoutProps {
  notifications?: number;
}

export function SidebarLayout({ notifications = 0 }: SidebarLayoutProps) {
  const { currentUser, hasPermission } = useAuth();
  const { roles } = useRoles();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(() => safeStorage.getItem(COLLAPSE_KEY) === '1');
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const firstRoute = useRef(true);

  const visibleNav = useMemo(
    () => NAV_ITEMS.filter((item) => hasPermission(item.permission)),
    [hasPermission],
  );
  const visibleSettings = useMemo(
    () => SETTINGS_ITEMS.filter((item) => hasPermission(item.permission)),
    [hasPermission],
  );

  const activeLabel = useMemo(() => labelForPath(location.pathname), [location.pathname]);

  // Name the browser tab after the page, and move focus to the new page for screen-reader
  // and keyboard users (not on the first load).
  useEffect(() => {
    document.title = `${activeLabel} · ${APP_NAME}`;
    if (firstRoute.current) {
      firstRoute.current = false;
      return;
    }
    mainRef.current?.focus({ preventScroll: true });
    mainRef.current?.scrollTo?.({ top: 0 });
  }, [location.pathname, activeLabel]);

  // Close the drawer whenever the route changes (including back/forward).
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const closeMobile = useCallback(() => setMobileOpen(false), []);
  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      safeStorage.setItem(COLLAPSE_KEY, prev ? '0' : '1');
      return !prev;
    });
  }, []);

  const roleDef = currentUser ? roles.find((r) => r.key === currentUser.role) : undefined;
  const bellLabel =
    notifications > 0
      ? `${notifications} item${notifications === 1 ? '' : 's'} need attention: PMS due or PRs pending`
      : 'Nothing needs attention';
  const bellContent = (
    <>
      <Bell className="h-4 w-4" aria-hidden="true" />
      {notifications > 0 && (
        <span
          aria-hidden="true"
          className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-destructive-foreground tabular-nums"
        >
          {notifications > 99 ? '99+' : notifications}
        </span>
      )}
    </>
  );
  const iconButton =
    'relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[10001] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-lg"
      >
        Skip to content
      </a>

      {/* Desktop Sidebar */}
      <aside
        aria-label="Sidebar"
        className={cn(
          'relative hidden shrink-0 flex-col border-r border-border bg-card md:flex',
          'transition-[width] duration-200 ease-out motion-reduce:transition-none',
          collapsed ? 'w-[68px]' : 'w-60',
        )}
      >
        <SidebarContent
          collapsed={collapsed}
          visibleNav={visibleNav}
          visibleSettings={visibleSettings}
          onNavigate={closeMobile}
        />

        <button
          type="button"
          onClick={toggleCollapsed}
          className="absolute -right-3 top-[72px] z-10 inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </aside>

      {/* Mobile navigation drawer */}
      <MobileNavDrawer open={mobileOpen} onClose={closeMobile}>
        <SidebarContent
          collapsed={false}
          visibleNav={visibleNav}
          visibleSettings={visibleSettings}
          onNavigate={closeMobile}
        />
      </MobileNavDrawer>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3 md:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className={cn(iconButton, 'md:hidden')}
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            {/* Phones: the current page name. Desktop: a breadcrumb. */}
            <p className="truncate text-sm font-semibold text-foreground md:hidden">{activeLabel}</p>
            <nav aria-label="Breadcrumb" className="hidden md:block">
              <ol className="flex items-center gap-2 text-sm">
                <li className="text-muted-foreground">Fleet Hub</li>
                <li aria-hidden="true">
                  <ChevronRight className="h-3 w-3 text-muted-foreground" />
                </li>
                <li aria-current="page" className="font-semibold text-foreground">
                  {activeLabel}
                </li>
              </ol>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={toggleTheme}
              className={cn(iconButton, 'md:hidden')}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {/* Attention count (PMS-due vehicles + pending PRs); both are broken down on the dashboard. */}
            {hasPermission('view:dashboard') ? (
              <NavLink
                to={PAGE_ROUTES.dashboard}
                aria-label={`${bellLabel}. Open dashboard`}
                title={bellLabel}
                className={iconButton}
              >
                {bellContent}
              </NavLink>
            ) : (
              <span
                role="img"
                aria-label={bellLabel}
                title={bellLabel}
                className="relative inline-flex h-9 w-9 items-center justify-center text-muted-foreground"
              >
                {bellContent}
              </span>
            )}

            {roleDef && (
              <span
                className={cn(
                  'hidden sm:inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold',
                  readableHueClasses(roleDef.color),
                )}
              >
                {roleDef.label}
              </span>
            )}

            <Avatar className="h-8 w-8" title={currentUser?.name}>
              <AvatarFallback className="text-xs">{currentUser?.avatarInitials}</AvatarFallback>
            </Avatar>
          </div>
        </header>

        {/* Page Content — rendered by React Router's <Outlet> */}
        <main
          id="main-content"
          ref={mainRef}
          tabIndex={-1}
          className="flex-1 overflow-y-auto bg-background p-4 focus:outline-none md:p-6"
        >
          <ErrorBoundary
            key={location.pathname}
            fallbackTitle="This page encountered an unexpected error"
          >
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
