import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { useRoles } from '@/features/roles/RolesContext';
import { apiFetch } from '@/lib/api';
import {
  Truck,
  Wrench,
  Shield,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Clock,
  TrendingUp,
  RotateCw,
  Info,
} from 'lucide-react';
import { formatPeso } from '@/lib/format';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  iconBg: string;
  trend?: string;
  trendColor?: string;
  isLoading?: boolean;
}

function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  iconColor,
  iconBg,
  trend,
  trendColor,
  isLoading,
}: StatCardProps) {
  return (
    <div className="bg-card border border-border rounded-xl p-5 hover:border-primary/30 transition-colors">
      <div className="flex items-start justify-between mb-3">
        <div className={`p-2.5 rounded-xl ${iconBg}`}>
          <Icon className={`h-5 w-5 ${iconColor}`} />
        </div>
        {trend && !isLoading && (
          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${trendColor}`}>
            {trend}
          </span>
        )}
      </div>
      {isLoading ? (
        <div className="space-y-2 py-1">
          <div className="h-7 w-16 bg-muted animate-pulse rounded-md" />
          <div className="h-4 w-28 bg-muted animate-pulse rounded-md" />
          <div className="h-3 w-36 bg-muted/60 animate-pulse rounded-md" />
        </div>
      ) : (
        <>
          <p className="text-2xl font-bold text-foreground mb-0.5">{value}</p>
          <p className="text-sm font-medium text-foreground/80">{title}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
        </>
      )}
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

export function DashboardOverview() {
  const { currentUser } = useAuth();
  const { roles } = useRoles();
  const currentRoleDef = roles.find((r) => r.key === currentUser?.role);

  const [statsData, setStatsData] = useState<DashboardStatsData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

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
        iconColor: 'text-blue-700 dark:text-blue-300',
        iconBg: 'bg-blue-500/10',
        trend: `${num(statsData?.totalVehicles)} in fleet`,
        trendColor: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
        isLoading,
      },
      {
        title: 'PMS Alerts',
        value: pmsAlerts,
        subtitle: `${pmsDueVehicles} overdue, ${pmsApproaching} approaching`,
        icon: Wrench,
        iconColor: 'text-amber-800 dark:text-amber-300',
        iconBg: 'bg-amber-500/10',
        trend: pmsAlerts > 0 ? 'Action needed' : 'All on schedule',
        trendColor:
          pmsAlerts > 0 ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
        isLoading,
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
      iconColor: 'text-violet-700 dark:text-violet-300',
      iconBg: 'bg-violet-500/10',
      trend: `${pendingPrs} awaiting approval`,
      trendColor: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
      isLoading,
    });
  }
  if (statsData?.openTsrfCount != null || isLoading) {
    stats.push({
      title: 'Open TSRFs',
      value: num(statsData?.openTsrfCount),
      subtitle: `${num(statsData?.dispatchedCount)} dispatched`,
      icon: Calendar,
      iconColor: 'text-emerald-700 dark:text-emerald-300',
      iconBg: 'bg-emerald-500/10',
      trend: 'Active requests',
      trendColor: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
      isLoading,
    });
  }

  const recentActivity = statsData?.recentActivity ?? null;

  const getActivityVisual = (severity: string, module: string) => {
    if (severity === 'critical' || severity === 'warning') {
      return { icon: AlertTriangle, color: 'text-amber-800 dark:text-amber-300', bg: 'bg-amber-500/10' };
    }
    if (severity === 'success') {
      return { icon: CheckCircle2, color: 'text-emerald-700 dark:text-emerald-300', bg: 'bg-emerald-500/10' };
    }
    if (module.toLowerCase().includes('fleet') || module.toLowerCase().includes('km')) {
      return { icon: TrendingUp, color: 'text-cyan-700 dark:text-cyan-300', bg: 'bg-cyan-500/10' };
    }
    if (module.toLowerCase().includes('procurement') || module.toLowerCase().includes('pr')) {
      return { icon: Shield, color: 'text-violet-700 dark:text-violet-300', bg: 'bg-violet-500/10' };
    }
    if (module.toLowerCase().includes('logistics') || module.toLowerCase().includes('tsrf')) {
      return { icon: Clock, color: 'text-blue-700 dark:text-blue-300', bg: 'bg-blue-500/10' };
    }
    return { icon: Info, color: 'text-primary', bg: 'bg-primary/10' };
  };

  return (
    <div className="space-y-6">
      {/* Welcome & Live Refresh Banner */}
      <div className="bg-gradient-to-r from-primary/10 via-primary/5 to-transparent border border-primary/20 rounded-2xl p-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-foreground">
              Welcome back, {currentUser?.name?.split(' ')[0] || 'User'}! 👋
            </h1>
            <p className="text-muted-foreground text-sm mt-1">
              Current fleet health, spend approvals and transport requests.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {currentRoleDef && (
              <span
                className={`text-xs font-semibold px-3 py-1.5 rounded-full border ${currentRoleDef.color}`}
              >
                {currentRoleDef.label}
              </span>
            )}
            <button
              onClick={() => void loadStats(true)}
              disabled={isRefreshing}
              title="Refresh dashboard figures"
              aria-label="Refresh dashboard figures"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-foreground bg-card hover:bg-muted border border-border rounded-lg transition-colors disabled:opacity-50"
            >
              <RotateCw
                className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-primary' : ''}`}
              />
              <span>{isRefreshing ? 'Syncing...' : 'Sync'}</span>
            </button>
          </div>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm"
        >
          <div className="flex items-start gap-2 text-destructive">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>
              {statsData
                ? `Couldn't refresh the dashboard: ${loadError} Showing the last figures loaded.`
                : `Couldn't load the dashboard: ${loadError}`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void loadStats(true)}
            disabled={isRefreshing}
            className="inline-flex items-center justify-center gap-1.5 self-start sm:self-auto px-3 py-1.5 text-xs font-medium text-foreground bg-card hover:bg-muted border border-border rounded-lg transition-colors disabled:opacity-50"
          >
            <RotateCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            Retry
          </button>
        </div>
      )}

      {/* Stats Cards */}
      {stats.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((stat) => (
            <StatCard key={stat.title} {...stat} />
          ))}
        </div>
      )}

      {/* Recent Activity (only for roles that may read the audit log) */}
      {recentActivity && (
        <div className="bg-card border border-border rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-foreground">Recent Operational Activity</h2>
            <span className="text-xs text-muted-foreground">Latest 10 audit entries</span>
          </div>
          <div className="space-y-3">
            {recentActivity.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No activity has been recorded yet.
              </p>
            )}
            {recentActivity.map((item) => {
              const visual = getActivityVisual(item.severity, item.module);
              const VisualIcon = visual.icon;
              return (
                <div
                  key={item.id}
                  className="flex items-start gap-3 py-2 border-b border-border last:border-0"
                >
                  <div className={`p-1.5 rounded-lg ${visual.bg} shrink-0 mt-0.5`}>
                    <VisualIcon className={`h-3.5 w-3.5 ${visual.color}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-foreground truncate">{item.description}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      By <span className="font-medium text-foreground/80">{item.userName}</span> (
                      {item.userRole}) • {item.module}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0">
                    {formatRelativeTime(item.createdAt)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Quick access modules */}
      <div className="bg-card border border-border rounded-xl p-5">
        <h2 className="text-base font-semibold text-foreground mb-4">System Modules</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            {
              icon: Truck,
              label: 'Fleet & KM Monitoring',
              desc: 'Track vehicles and PMS schedules',
              color: 'text-blue-700 dark:text-blue-300',
              bg: 'bg-blue-500/10',
              border: 'border-blue-500/20',
            },
            {
              icon: Shield,
              label: 'PR Gatekeeper',
              desc: 'Manage purchase requisitions',
              color: 'text-violet-700 dark:text-violet-300',
              bg: 'bg-violet-500/10',
              border: 'border-violet-500/20',
            },
            {
              icon: Calendar,
              label: 'TSRF Logistics',
              desc: 'Service request & dispatch',
              color: 'text-emerald-700 dark:text-emerald-300',
              bg: 'bg-emerald-500/10',
              border: 'border-emerald-500/20',
            },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <div
                key={m.label}
                className={`p-4 rounded-xl border ${m.border} ${m.bg} cursor-default`}
              >
                <Icon className={`h-6 w-6 ${m.color} mb-2`} />
                <p className="font-semibold text-foreground text-sm">{m.label}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{m.desc}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
