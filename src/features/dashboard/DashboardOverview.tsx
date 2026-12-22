import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { useRoles } from '@/features/roles/RolesContext';
import { apiFetch } from '@/lib/api';
import {
  Truck,
  Wrench,
  Shield,
  Calendar,
  AlertTriangle,
  AlertOctagon,
  CheckCircle2,
  Clock,
  TrendingUp,
  RotateCw,
  Info,
  ArrowRight,
} from 'lucide-react';
import { formatPeso } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ListSkeleton, Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { PAGE_ROUTES } from '@/components/layout';
import { HUE_SOFT, TONE_SOFT, TONE_TEXT, readableHueClasses, type Tone } from '@/lib/tones';
import { cn } from '@/lib/utils';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Categorical hue for the icon tile (HUE_SOFT key). */
  hue: string;
  trend?: string;
  trendTone?: Tone;
  isLoading?: boolean;
  /** Page the card opens; omitted when the user can't open it. */
  href?: string;
}

const CARD_INTERACTIVE =
  'transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  trendTone = 'neutral',
  isLoading,
  href,
}: StatCardProps) {
  const trendColor =
    trendTone === 'danger'
      ? TONE_TEXT.danger
      : trendTone === 'warning'
        ? TONE_TEXT.warning
        : trendTone === 'success'
          ? TONE_TEXT.success
          : 'text-muted-foreground';
  const body = (
    <>
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="flex items-center gap-1 text-sm font-medium text-muted-foreground">
          {title}
          {href && (
            <ArrowRight
              className="h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 ease-out group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          )}
        </p>
        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </div>
      {isLoading ? (
        <div className="space-y-2 py-1">
          <Skeleton className="h-7 w-16" />
          <Skeleton className="h-3.5 w-32 opacity-70" />
        </div>
      ) : (
        <>
          <p className="text-2xl font-semibold tabular-nums tracking-tight text-foreground">
            {value}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
            <span className="text-muted-foreground">{subtitle}</span>
            {trend && <span className={cn('font-medium', trendColor)}>{trend}</span>}
          </div>
        </>
      )}
    </>
  );

  const base = 'group block bg-card border border-border rounded-xl p-5';
  if (href && !isLoading) {
    return (
      <Link to={href} className={cn(base, CARD_INTERACTIVE)}>
        {body}
      </Link>
    );
  }
  return (
    <div className={base} aria-busy={isLoading || undefined}>
      {body}
    </div>
  );
}

interface ActivityItem {
  id: string;
  userName: string;
  userRole: string;
  action: string;
  module: string;
  description: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  createdAt: string;
}

// Each section is null when the signed-in role may not read the data behind it.
interface DashboardStatsData {
  activeVehicles: number | null;
  totalVehicles: number | null;
  pmsDueVehicles: number | null;
  pmsApproaching: number | null;
  pmsAlerts: number | null;
  pendingPrs: number | null;
  pendingPrTotalValue: number | null;
  openTsrfCount: number | null;
  dispatchedCount: number | null;
  recentActivity: ActivityItem[] | null;
}

function formatRelativeTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHrs = Math.floor(diffMin / 60);
    const diffDays = Math.floor(diffHrs / 24);

    if (diffSec < 60) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHrs < 24) return `${diffHrs}h ago`;
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
  } catch {
    return dateString;
  }
}

/** Icon + tone per activity; severity wins over module so critical never looks like a warning. */
function getActivityVisual(
  severity: string,
  module: string,
): {
  icon: React.ComponentType<{ className?: string }>;
  className: string;
  label?: string;
  tone?: Tone;
} {
  if (severity === 'critical') {
    return { icon: AlertOctagon, className: TONE_SOFT.danger, label: 'Critical', tone: 'danger' };
  }
  if (severity === 'warning') {
    return { icon: AlertTriangle, className: TONE_SOFT.warning, label: 'Warning', tone: 'warning' };
  }
  if (severity === 'success') {
    return { icon: CheckCircle2, className: TONE_SOFT.success };
  }
  const m = module.toLowerCase();
  if (m.includes('fleet') || m.includes('km'))
    return { icon: TrendingUp, className: HUE_SOFT.cyan };
  if (m.includes('procurement') || m.includes('pr'))
    return { icon: Shield, className: HUE_SOFT.violet };
  if (m.includes('logistics') || m.includes('tsrf'))
    return { icon: Clock, className: HUE_SOFT.blue };
  return { icon: Info, className: TONE_SOFT.primary };
}

const MODULES = [
  {
    page: 'fleet' as const,
    permission: 'view:fleet',
    icon: Truck,
    label: 'Fleet & KM Monitoring',
    desc: 'Track vehicles and PMS schedules',
    hue: 'blue',
  },
  {
    page: 'procurement' as const,
    permission: 'view:procurement',
    icon: Shield,
    label: 'PR Gatekeeper',
    desc: 'Manage purchase requisitions',
    hue: 'violet',
  },
  {
    page: 'tsrf' as const,
    permission: 'view:tsrf',
    icon: Calendar,
    label: 'TSRF Logistics',
    desc: 'Service request & dispatch',
    hue: 'emerald',
  },
];

export function DashboardOverview() {
  const { currentUser, hasPermission } = useAuth();
  const { roles } = useRoles();
  const currentRoleDef = roles.find((r) => r.key === currentUser?.role);

  const [statsData, setStatsData] = useState<DashboardStatsData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const loadStats = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setIsRefreshing(true);
    try {
      const res = await apiFetch('/api/dashboard/stats');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || body.error || `Request failed (${res.status}).`);
      }
      const data: DashboardStatsData = await res.json();
      setStatsData(data);
      setLoadError(null);
      setUpdatedAt(new Date());
    } catch (cause) {
      // Keep the last real figures if a refresh fails, but never show invented ones.
      setLoadError(
        cause instanceof Error && cause.message
          ? cause.message
          : 'The dashboard could not reach the server.',
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const num = (value: number | null | undefined) => value ?? 0;
  const linkIf = (permission: string, page: keyof typeof PAGE_ROUTES) =>
    hasPermission(permission) ? PAGE_ROUTES[page] : undefined;

  const stats: StatCardProps[] = [];
  if (statsData?.totalVehicles != null || isLoading) {
    const pmsApproaching = num(statsData?.pmsApproaching);
    const pmsDueVehicles = num(statsData?.pmsDueVehicles);
    const pmsAlerts = num(statsData?.pmsAlerts);
    stats.push(
      {
        title: 'Active Vehicles',
        value: num(statsData?.activeVehicles),
        subtitle: `${pmsApproaching} with PMS due soon`,
        icon: Truck,
        hue: 'blue',
        trend: `${num(statsData?.totalVehicles)} in fleet`,
        trendTone: 'info',
        isLoading,
        href: linkIf('view:fleet', 'fleet'),
      },
      {
        title: 'PMS Alerts',
        value: pmsAlerts,
        subtitle: `${pmsDueVehicles} overdue, ${pmsApproaching} approaching`,
        icon: Wrench,
        hue: 'amber',
        trend: pmsDueVehicles > 0 ? 'Overdue' : pmsAlerts > 0 ? 'Action needed' : 'All on schedule',
        trendTone: pmsDueVehicles > 0 ? 'danger' : pmsAlerts > 0 ? 'warning' : 'success',
        isLoading,
        href: linkIf('view:fleet', 'fleet'),
      },
    );
  }
  if (statsData?.pendingPrs != null || isLoading) {
    const pendingPrs = num(statsData?.pendingPrs);
    stats.push({
      title: 'Pending PRs',
      value: pendingPrs,
      subtitle: `${formatPeso(num(statsData?.pendingPrTotalValue))} total value`,
      icon: Shield,
      hue: 'violet',
      trend: `${pendingPrs} awaiting approval`,
      trendTone: pendingPrs > 0 ? 'warning' : 'neutral',
      isLoading,
      href: linkIf('view:procurement', 'procurement'),
    });
  }
  if (statsData?.openTsrfCount != null || isLoading) {
    stats.push({
      title: 'Open TSRFs',
      value: num(statsData?.openTsrfCount),
      subtitle: `${num(statsData?.dispatchedCount)} dispatched`,
      icon: Calendar,
      hue: 'emerald',
      trend: 'Active requests',
      trendTone: 'neutral',
      isLoading,
      href: linkIf('view:tsrf', 'tsrf'),
    });
  }

  const recentActivity = statsData?.recentActivity ?? null;
  const showActivitySkeleton = isLoading && hasPermission('view:audit');
  const modules = MODULES.filter((m) => hasPermission(m.permission));
  const updatedLabel = updatedAt?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="space-y-6">
      {/* Page header */}
      <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground">
            Fleet overview
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Current fleet health, spend approvals, and transport requests
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 shrink-0">
          {currentRoleDef && (
            <span
              className={cn(
                'text-xs font-medium px-2.5 py-1 rounded-md border',
                readableHueClasses(currentRoleDef.color),
              )}
            >
              {currentRoleDef.label}
            </span>
          )}
          <span
            role="status"
            aria-live="polite"
            className="text-xs text-muted-foreground tabular-nums"
          >
            {isRefreshing
              ? 'Refreshing…'
              : updatedLabel
                ? `Updated ${updatedLabel}`
                : isLoading
                  ? 'Loading…'
                  : ''}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadStats(true)}
            loading={isRefreshing}
            disabled={isLoading}
            aria-label="Refresh dashboard figures"
            className="gap-1.5"
          >
            {!isRefreshing && <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />}
            Refresh
          </Button>
        </div>
      </header>

      {loadError && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm"
        >
          <div className="flex items-start gap-2 text-destructive">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              {statsData
                ? `Couldn't refresh the dashboard: ${loadError} Showing the last figures loaded.`
                : `Couldn't load the dashboard: ${loadError}`}
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadStats(true)}
            loading={isRefreshing}
            className="gap-1.5 self-start sm:self-auto"
          >
            {!isRefreshing && <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />}
            Retry
          </Button>
        </div>
      )}

      {/* KPI cards */}
      {stats.length > 0 && (
        <section aria-label="Key figures">
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-4">
            {stats.map((stat) => (
              <StatCard key={stat.title} {...stat} />
            ))}
          </div>
        </section>
      )}

      {/* Recent activity (only for roles that may read the audit log) */}
      {(recentActivity || showActivitySkeleton) && (
        <section
          aria-labelledby="dashboard-activity-title"
          className="bg-card border border-border rounded-xl p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 id="dashboard-activity-title" className="text-base font-semibold text-foreground">
              Recent operational activity
            </h2>
            <span className="text-xs text-muted-foreground">Latest 10 audit entries</span>
          </div>
          {showActivitySkeleton && !recentActivity ? (
            <ListSkeleton rows={4} label="Loading recent activity…" />
          ) : recentActivity && recentActivity.length === 0 ? (
            <EmptyState
              icon={Clock}
              title="No activity has been recorded yet."
              description="Actions such as logged mileage, approvals and dispatches will appear here."
            />
          ) : (
            <ul className="divide-y divide-border">
              {recentActivity?.map((item) => {
                const visual = getActivityVisual(item.severity, item.module);
                const VisualIcon = visual.icon;
                return (
                  <li key={item.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                    <div
                      className={cn('p-1.5 rounded-lg border shrink-0 mt-0.5', visual.className)}
                    >
                      <VisualIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {visual.label && (
                          <Badge
                            variant={visual.tone === 'danger' ? 'destructive-soft' : 'warning-soft'}
                          >
                            {visual.label}
                          </Badge>
                        )}
                        <p className="text-sm text-foreground line-clamp-2 sm:line-clamp-1 min-w-0">
                          {item.description}
                        </p>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        By <span className="font-medium text-foreground/80">{item.userName}</span> (
                        {item.userRole}) · {item.module}
                      </p>
                    </div>
                    <time
                      dateTime={item.createdAt}
                      title={new Date(item.createdAt).toLocaleString()}
                      className="text-xs text-muted-foreground shrink-0 tabular-nums"
                    >
                      {formatRelativeTime(item.createdAt)}
                    </time>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Module shortcuts */}
      {modules.length > 0 && (
        <section
          aria-labelledby="dashboard-modules-title"
          className="bg-card border border-border rounded-xl p-5"
        >
          <h2 id="dashboard-modules-title" className="text-base font-semibold text-foreground mb-4">
            System modules
          </h2>
          <ul className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {modules.map((m) => {
              const Icon = m.icon;
              return (
                <li key={m.page}>
                  <Link
                    to={PAGE_ROUTES[m.page]}
                    className={cn(
                      'group flex h-full items-start gap-3 p-4 rounded-xl border border-border bg-card',
                      CARD_INTERACTIVE,
                    )}
                  >
                    <span className="rounded-lg border border-border bg-muted/60 p-2 shrink-0 text-muted-foreground">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1 font-medium text-foreground text-sm">
                        {m.label}
                        <ArrowRight
                          className="h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 ease-out group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="block text-xs text-muted-foreground mt-0.5">{m.desc}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
