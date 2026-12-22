import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Ticket, Search, Printer, RotateCw } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import { apiFetch } from '@/lib/api';
import { failureMessage } from '@/lib/apiWrite';
import { TripTicketDetailModal } from './TripTicketDetailModal';
import type { TripTicket } from './types';

const STATUS_BADGE: Record<TripTicket['status'], 'info-soft' | 'warning-soft' | 'success-soft' | 'neutral'> = {
  issued: 'info-soft',
  in_transit: 'warning-soft',
  completed: 'success-soft',
  cancelled: 'neutral',
};

export function TripTicketsPage() {
  const { id: routeTicketId } = useParams<{ id?: string }>();
  const navigate = useNavigate();

  const [tickets, setTickets] = useState<TripTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState<TripTicket | null>(null);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/trip-tickets');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: TripTicket[] = await res.json();
      setTickets(data);
      if (routeTicketId) {
        const match = data.find((t) => t.id === routeTicketId) ?? null;
        if (match) setSelected(match);
      }
    } catch (err) {
      setError(failureMessage(err));
    } finally {
      setLoading(false);
    }
  }, [routeTicketId]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.tsrfNumber.toLowerCase().includes(q) ||
        t.projectName.toLowerCase().includes(q) ||
        (t.plateNumber ?? '').toLowerCase().includes(q) ||
        (t.driverName ?? '').toLowerCase().includes(q)
      );
    });
  }, [tickets, search, statusFilter]);

  const handleUpdated = (updated: TripTicket) => {
    setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    setSelected(updated);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trip Tickets"
        description="Serialized driver trip tickets generated from approved TSRFs (Slide 4 & Slide 12)."
        icon={Ticket}
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadTickets()} className="gap-1.5">
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Ticket #, TSRF #, project, plate, or driver..."
                className="pl-9"
              />
            </div>
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="sm:w-44"
            >
              <option value="all">All statuses</option>
              <option value="issued">Issued</option>
              <option value="in_transit">In Transit</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          </div>

          {loading ? (
            <ListSkeleton rows={5} />
          ) : error ? (
            <EmptyState
              icon={Ticket}
              title="Unable to load trip tickets"
              description={error}
              action={
                <Button size="sm" onClick={() => void loadTickets()}>
                  Retry
                </Button>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Ticket}
              title="No trip tickets yet"
              description="Open an approved TSRF in TSRF Logistics to generate a serialized Trip Ticket."
              action={
                <Button size="sm" onClick={() => navigate('/tsrf')}>
                  Go to TSRF Logistics
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ticket #</TableHead>
                    <TableHead>TSRF #</TableHead>
                    <TableHead>Project</TableHead>
                    <TableHead>Dispatch</TableHead>
                    <TableHead>Plate / Driver</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">OPEX</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="font-mono font-medium">{t.ticketNumber}</TableCell>
                      <TableCell className="font-mono text-xs">{t.tsrfNumber}</TableCell>
                      <TableCell className="max-w-[220px] truncate">{t.projectName}</TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {t.dispatchMode === 'outside_dispatch' ? 'Outside' : 'MMG'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div>{t.plateNumber || t.serviceProvider || '—'}</div>
                        <div className="text-muted-foreground">{t.driverName || '—'}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={STATUS_BADGE[t.status]}>
                          {t.status.replace('_', ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {t.opex.totalAmount
                          ? `₱${t.opex.totalAmount.toLocaleString('en-PH')}`
                          : '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1.5"
                          onClick={() => setSelected(t)}
                        >
                          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                          Open
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {selected && (
        <TripTicketDetailModal
          key={selected.id}
          ticket={selected}
          open={true}
          onClose={() => {
            setSelected(null);
            if (routeTicketId) navigate('/trip-tickets', { replace: true });
          }}
          onUpdated={handleUpdated}
        />
      )}
    </div>
  );
}

