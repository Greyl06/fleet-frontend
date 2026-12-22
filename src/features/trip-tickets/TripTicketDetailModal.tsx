import React, { useState } from 'react';
import { Printer, Plus, Trash2, Save, CheckCircle2 } from 'lucide-react';
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { TabList, tabPanelProps } from '@/components/ui/tabs';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/toast';
import { sendJson, failureMessage } from '@/lib/apiWrite';
import { TripTicketPrintView } from './TripTicketPrintView';
import type { DriverRating, ItineraryRow, TripTicket } from './types';

interface TripTicketDetailModalProps {
  ticket: TripTicket;
  open: boolean;
  onClose: () => void;
  onUpdated: (ticket: TripTicket) => void;
}

const STATUS_BADGE: Record<TripTicket['status'], 'info-soft' | 'warning-soft' | 'success-soft' | 'neutral'> = {
  issued: 'info-soft',
  in_transit: 'warning-soft',
  completed: 'success-soft',
  cancelled: 'neutral',
};

export function TripTicketDetailModal({
  ticket,
  open,
  onClose,
  onUpdated,
}: TripTicketDetailModalProps) {
  const { currentUser } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();
  const role = currentUser?.role ?? '';
  const canEditActuals = ['admin', 'fleet_team', 'driver'].includes(role);
  const canEditExpenses = ['admin', 'fleet_team'].includes(role);

  // Actuals state
  const [status, setStatus] = useState<TripTicket['status']>(ticket.status);
  const [odoStart, setOdoStart] = useState<string>(ticket.odoStart != null ? String(ticket.odoStart) : '');
  const [odoEnd, setOdoEnd] = useState<string>(ticket.odoEnd != null ? String(ticket.odoEnd) : '');
  const [departureTime, setDepartureTime] = useState(ticket.departureTime ?? '');
  const [sgOnDutyName, setSgOnDutyName] = useState(ticket.sgOnDutyName ?? '');
  const [deliveredInFull, setDeliveredInFull] = useState<boolean>(ticket.deliveredInFull ?? false);
  const [arrivedOnTime, setArrivedOnTime] = useState<boolean>(ticket.arrivedOnTime ?? false);
  const [itinerary, setItinerary] = useState<ItineraryRow[]>(ticket.itinerary);

  // Expenses state
  const [fuel, setFuel] = useState(String(ticket.opex.fuel ?? 0));
  const [rfid, setRfid] = useState(String(ticket.opex.rfid ?? 0));
  const [parking, setParking] = useState(String(ticket.opex.parking ?? 0));
  const [meal, setMeal] = useState(String(ticket.opex.meal ?? 0));
  const [accommodation, setAccommodation] = useState(String(ticket.opex.accommodation ?? 0));
  const [others, setOthers] = useState(String(ticket.opex.others ?? 0));
  const [timeIn, setTimeIn] = useState(ticket.manpower.timeIn ?? '');
  const [timeOut, setTimeOut] = useState(ticket.manpower.timeOut ?? '');
  const [receivedByName, setReceivedByName] = useState(ticket.receivedByName ?? '');

  // Feedback state
  const [driverRating, setDriverRating] = useState<DriverRating>(ticket.driverRating ?? 'excellent');
  const [customerFeedback, setCustomerFeedback] = useState(ticket.customerFeedback ?? '');
  const [ratingRemarks, setRatingRemarks] = useState(ticket.ratingRemarks ?? '');

  const [activeTab, setActiveTab] = useState<'actuals' | 'expenses' | 'feedback'>('actuals');
  const [saving, setSaving] = useState(false);

  const opexTotal =
    (Number(fuel) || 0) +
    (Number(rfid) || 0) +
    (Number(parking) || 0) +
    (Number(meal) || 0) +
    (Number(accommodation) || 0) +
    (Number(others) || 0);

  const updateRow = (index: number, patch: Partial<ItineraryRow>) => {
    setItinerary((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  };

  const addRow = () => {
    setItinerary((prev) => [
      ...prev,
      {
        lineNo: prev.length + 1,
        date: ticket.dateNeeded ?? '',
        from: '',
        to: '',
        departureTime: '',
        arrivalTime: '',
        odoStart: null,
        odoEnd: null,
        rfidCost: null,
        picName: '',
        signature: '',
      },
    ]);
  };

  const saveActuals = async () => {
    setSaving(true);
    try {
      const updated = await sendJson<TripTicket>(
        `/api/trip-tickets/${encodeURIComponent(ticket.id)}/actuals`,
        'PATCH',
        {
          status,
          departureTime: departureTime.trim() || null,
          sgOnDutyName: sgOnDutyName.trim() || null,
          odoStart: odoStart.trim() !== '' ? Number(odoStart) : null,
          odoEnd: odoEnd.trim() !== '' ? Number(odoEnd) : null,
          deliveredInFull,
          arrivedOnTime,
          itinerary,
        },
        'Unable to save trip actuals',
      );
      onUpdated(updated);
      toastSuccess(`Saved actuals for ${updated.ticketNumber}.`);
    } catch (err) {
      toastError(failureMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const saveExpenses = async () => {
    setSaving(true);
    try {
      const updated = await sendJson<TripTicket>(
        `/api/trip-tickets/${encodeURIComponent(ticket.id)}/expenses`,
        'PATCH',
        {
          opex: {
            fuel: Number(fuel) || 0,
            rfid: Number(rfid) || 0,
            parking: Number(parking) || 0,
            meal: Number(meal) || 0,
            accommodation: Number(accommodation) || 0,
            others: Number(others) || 0,
          },
          manpower: {
            timeIn: timeIn.trim(),
            timeOut: timeOut.trim(),
          },
          receivedByName: receivedByName.trim() || null,
        },
        'Unable to save expenses',
      );
      onUpdated(updated);
      toastSuccess(`Saved expenses for ${updated.ticketNumber}.`);
    } catch (err) {
      toastError(failureMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const saveFeedback = async () => {
    setSaving(true);
    try {
      const updated = await sendJson<TripTicket>(
        `/api/trip-tickets/${encodeURIComponent(ticket.id)}/feedback`,
        'PATCH',
        {
          driverRating,
          customerFeedback: customerFeedback.trim() || null,
          ratingRemarks: ratingRemarks.trim() || null,
        },
        'Unable to save feedback',
      );
      onUpdated(updated);
      toastSuccess(`Saved driver rating for ${updated.ticketNumber}.`);
    } catch (err) {
      toastError(failureMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => !next && onClose()}
        className="max-w-4xl print:hidden"
      >
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <DialogTitle className="flex items-center gap-2">
                <span className="font-mono">{ticket.ticketNumber}</span>
                <Badge variant={STATUS_BADGE[ticket.status]}>
                  {ticket.status.replace('_', ' ')}
                </Badge>
                <Badge variant="outline">
                  {ticket.dispatchMode === 'outside_dispatch' ? 'Outside Dispatch' : 'MMG Dispatch'}
                </Badge>
              </DialogTitle>
              <DialogDescription>
                TSRF: {ticket.tsrfNumber} · {ticket.projectName}
              </DialogDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => window.print()}
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Print Ticket
            </Button>
          </div>
        </DialogHeader>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg border border-border/60 bg-muted/20 p-3 text-xs">
          <div>
            <p className="text-muted-foreground">Service Provider</p>
            <p className="font-medium text-foreground">{ticket.serviceProvider || '—'}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Vehicle / Plate</p>
            <p className="font-medium text-foreground">
              {ticket.plateNumber || ticket.vehicleType || '—'}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Driver</p>
            <p className="font-medium text-foreground">{ticket.driverName || '—'}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Date / Calltime</p>
            <p className="font-medium text-foreground">
              {ticket.dateNeeded || '—'} {ticket.callTime || ''}
            </p>
          </div>
        </div>

        <div className="mt-3 space-y-4">
          <TabList
            idBase="trip-ticket-detail"
            label="Trip ticket sections"
            variant="pill"
            value={activeTab}
            onValueChange={setActiveTab}
            items={[
              { value: 'actuals', label: 'Itinerary & Actuals' },
              { value: 'expenses', label: 'OPEX & Manpower' },
              { value: 'feedback', label: 'Driver Rating' },
            ]}
          />

          {activeTab === 'actuals' && (
          <div {...tabPanelProps('trip-ticket-detail', 'actuals')} className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label htmlFor="tt-status">Status</Label>
                <Select
                  id="tt-status"
                  value={status}
                  disabled={!canEditActuals}
                  onChange={(e) => setStatus(e.target.value as TripTicket['status'])}
                >
                  <option value="issued">Issued</option>
                  <option value="in_transit">In Transit</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="tt-odo-start">ODO Start</Label>
                <Input
                  id="tt-odo-start"
                  type="number"
                  value={odoStart}
                  disabled={!canEditActuals}
                  onChange={(e) => setOdoStart(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tt-odo-end">ODO End</Label>
                <Input
                  id="tt-odo-end"
                  type="number"
                  value={odoEnd}
                  disabled={!canEditActuals}
                  onChange={(e) => setOdoEnd(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tt-sg">SG-on-Duty</Label>
                <Input
                  id="tt-sg"
                  value={sgOnDutyName}
                  disabled={!canEditActuals}
                  onChange={(e) => setSgOnDutyName(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1">
                <Label htmlFor="tt-dep">Departure Time</Label>
                <Input
                  id="tt-dep"
                  value={departureTime}
                  disabled={!canEditActuals}
                  onChange={(e) => setDepartureTime(e.target.value)}
                  placeholder="HH:MM"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium pb-2">
                <input
                  type="checkbox"
                  checked={arrivedOnTime}
                  disabled={!canEditActuals}
                  onChange={(e) => setArrivedOnTime(e.target.checked)}
                />
                Arrived on time (for OTIF KPI)
              </label>
              <label className="flex items-center gap-2 text-xs font-medium pb-2">
                <input
                  type="checkbox"
                  checked={deliveredInFull}
                  disabled={!canEditActuals}
                  onChange={(e) => setDeliveredInFull(e.target.checked)}
                />
                Delivered in full (for OTIF KPI)
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Itinerary Rows (Driver Actuals)</Label>
                {canEditActuals && (
                  <Button type="button" variant="outline" size="sm" onClick={addRow}>
                    <Plus className="h-3.5 w-3.5 mr-1" /> Add Stop
                  </Button>
                )}
              </div>
              <div className="overflow-x-auto rounded-md border border-border/60">
                <table className="w-full min-w-[680px] text-xs">
                  <thead className="bg-muted/40 text-muted-foreground">
                    <tr>
                      <th className="p-2 text-left">From</th>
                      <th className="p-2 text-left">To</th>
                      <th className="p-2 text-left w-24">Dep.</th>
                      <th className="p-2 text-left w-24">Arr.</th>
                      <th className="p-2 text-left w-24">RFID ₱</th>
                      <th className="p-2 text-left w-32">PIC Name</th>
                      {canEditActuals && <th className="p-2 w-10" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {itinerary.map((row, idx) => (
                      <tr key={idx}>
                        <td className="p-1.5">
                          <Input
                            value={row.from}
                            disabled={!canEditActuals}
                            onChange={(e) => updateRow(idx, { from: e.target.value })}
                          />
                        </td>
                        <td className="p-1.5">
                          <Input
                            value={row.to}
                            disabled={!canEditActuals}
                            onChange={(e) => updateRow(idx, { to: e.target.value })}
                          />
                        </td>
                        <td className="p-1.5">
                          <Input
                            value={row.departureTime}
                            disabled={!canEditActuals}
                            placeholder="08:00"
                            onChange={(e) => updateRow(idx, { departureTime: e.target.value })}
                          />
                        </td>
                        <td className="p-1.5">
                          <Input
                            value={row.arrivalTime}
                            disabled={!canEditActuals}
                            placeholder="09:30"
                            onChange={(e) => updateRow(idx, { arrivalTime: e.target.value })}
                          />
                        </td>
                        <td className="p-1.5">
                          <Input
                            type="number"
                            value={row.rfidCost ?? ''}
                            disabled={!canEditActuals}
                            onChange={(e) =>
                              updateRow(idx, {
                                rfidCost: e.target.value === '' ? null : Number(e.target.value),
                              })
                            }
                          />
                        </td>
                        <td className="p-1.5">
                          <Input
                            value={row.picName}
                            disabled={!canEditActuals}
                            onChange={(e) => updateRow(idx, { picName: e.target.value })}
                          />
                        </td>
                        {canEditActuals && (
                          <td className="p-1.5 text-center">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setItinerary((prev) => prev.filter((_, i) => i !== idx))
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {canEditActuals && (
              <div className="flex justify-end">
                <Button type="button" size="sm" loading={saving} onClick={() => void saveActuals()}>
                  <Save className="h-3.5 w-3.5 mr-1.5" /> Save Actuals
                </Button>
              </div>
            )}
          </div>
          )}

          {activeTab === 'expenses' && (
          <div {...tabPanelProps('trip-ticket-detail', 'expenses')} className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="tt-fuel">Fuel (PHP)</Label>
                <Input
                  id="tt-fuel"
                  type="number"
                  value={fuel}
                  disabled={!canEditExpenses}
                  onChange={(e) => setFuel(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tt-rfid">RFID / Toll (PHP)</Label>
                <Input
                  id="tt-rfid"
                  type="number"
                  value={rfid}
                  disabled={!canEditExpenses}
                  onChange={(e) => setRfid(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tt-parking">Parking (PHP)</Label>
                <Input
                  id="tt-parking"
                  type="number"
                  value={parking}
                  disabled={!canEditExpenses}
                  onChange={(e) => setParking(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tt-meal">Meal (PHP)</Label>
                <Input
                  id="tt-meal"
                  type="number"
                  value={meal}
                  disabled={!canEditExpenses}
                  onChange={(e) => setMeal(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tt-accom">Accommodation (PHP)</Label>
                <Input
                  id="tt-accom"
                  type="number"
                  value={accommodation}
                  disabled={!canEditExpenses}
                  onChange={(e) => setAccommodation(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tt-others">Others (PHP)</Label>
                <Input
                  id="tt-others"
                  type="number"
                  value={others}
                  disabled={!canEditExpenses}
                  onChange={(e) => setOthers(e.target.value)}
                />
              </div>
            </div>
            <p className="text-xs font-semibold text-foreground">
              Total OPEX: ₱{opexTotal.toLocaleString('en-PH')}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 border-t border-border/50 pt-3">
              <div className="space-y-1">
                <Label htmlFor="tt-time-in">Time In (HH:MM)</Label>
                <Input
                  id="tt-time-in"
                  value={timeIn}
                  disabled={!canEditExpenses}
                  placeholder="07:00"
                  onChange={(e) => setTimeIn(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tt-time-out">Time Out (HH:MM)</Label>
                <Input
                  id="tt-time-out"
                  value={timeOut}
                  disabled={!canEditExpenses}
                  placeholder="17:30"
                  onChange={(e) => setTimeOut(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tt-received-by">Received By</Label>
                <Input
                  id="tt-received-by"
                  value={receivedByName}
                  disabled={!canEditExpenses}
                  onChange={(e) => setReceivedByName(e.target.value)}
                />
              </div>
            </div>
            {ticket.manpower.totalHours != null && (
              <p className="text-xs text-muted-foreground">
                Computed hours: <strong>{ticket.manpower.totalHours}h total</strong> (
                {ticket.manpower.regularHours ?? 0}h regular · {ticket.manpower.overtimeHours ?? 0}h
                OT)
              </p>
            )}
            {canEditExpenses && (
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  loading={saving}
                  onClick={() => void saveExpenses()}
                >
                  <Save className="h-3.5 w-3.5 mr-1.5" /> Save Expenses
                </Button>
              </div>
            )}
          </div>
          )}

          {activeTab === 'feedback' && (
          <div {...tabPanelProps('trip-ticket-detail', 'feedback')} className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="tt-rating">Rate our Driver</Label>
              <Select
                id="tt-rating"
                value={driverRating}
                onChange={(e) => setDriverRating(e.target.value as DriverRating)}
              >
                <option value="excellent">Excellent</option>
                <option value="good">Good</option>
                <option value="average">Average</option>
                <option value="poor">Poor</option>
                <option value="bad">Bad</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="tt-feedback">Customer Feedback</Label>
              <Textarea
                id="tt-feedback"
                rows={3}
                value={customerFeedback}
                onChange={(e) => setCustomerFeedback(e.target.value)}
                placeholder="Notes on trip quality, timeliness, and cargo handling..."
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="tt-remarks">Remarks</Label>
              <Textarea
                id="tt-remarks"
                rows={2}
                value={ratingRemarks}
                onChange={(e) => setRatingRemarks(e.target.value)}
              />
            </div>
            <div className="flex justify-end">
              <Button type="button" size="sm" loading={saving} onClick={() => void saveFeedback()}>
                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" /> Save Feedback
              </Button>
            </div>
          </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </Dialog>

      <div className="hidden print:block">
        <TripTicketPrintView ticket={ticket} />
      </div>
    </>
  );
}

