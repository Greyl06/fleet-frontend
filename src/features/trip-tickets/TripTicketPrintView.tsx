import type { TripTicket, DriverRating } from './types';

const RATINGS: DriverRating[] = ['excellent', 'good', 'average', 'poor', 'bad'];

export function TripTicketPrintView({ ticket }: { ticket: TripTicket }) {
  const dropoffs = Array.from({ length: 5 }, (_, idx) => ticket.dropoffPoints[idx] ?? '');
  const rows = Array.from({ length: 10 }, (_, idx) => ticket.itinerary[idx] ?? null);
  const opex = ticket.opex ?? {};
  const manpower = ticket.manpower ?? {};
  const opexTotal =
    opex.totalAmount ??
    (Number(opex.fuel ?? 0) +
      Number(opex.rfid ?? 0) +
      Number(opex.parking ?? 0) +
      Number(opex.meal ?? 0) +
      Number(opex.accommodation ?? 0) +
      Number(opex.others ?? 0));

  return (
    <main
      className="form-print-sheet text-slate-900 bg-white p-4 space-y-3"
      aria-label="Printable Driver's Trip Ticket"
    >
      <header className="border-2 border-slate-900 text-center py-2">
        <h1 className="text-lg font-bold tracking-wide uppercase">Driver&apos;s Trip Ticket</h1>
      </header>

      <section className="grid grid-cols-3 gap-2 border border-slate-900 p-2 text-xs">
        <div className="space-y-0.5 border-r border-slate-300 pr-2">
          <div>
            <strong>Project Name:</strong> {ticket.projectName}
          </div>
          <div>
            <strong>PIN:</strong> {ticket.pinNumber || '—'}
          </div>
          <div>
            <strong>Purpose:</strong> {ticket.purpose || '—'}
          </div>
          <div>
            <strong>Date Needed:</strong> {ticket.dateNeeded || '—'}
          </div>
          <div>
            <strong>Calltime:</strong> {ticket.callTime || '—'}
          </div>
          <div>
            <strong>Departure Time:</strong> {ticket.departureTime || '—'}
          </div>
        </div>
        <div className="space-y-0.5 border-r border-slate-300 pr-2">
          <div>
            <strong>TSRF No.:</strong> {ticket.tsrfNumber}
          </div>
          {dropoffs.map((point, idx) => (
            <div key={idx}>
              <strong>Drop-off Point {idx + 1}:</strong> {point || '—'}
            </div>
          ))}
        </div>
        <div className="space-y-0.5">
          <div>
            <strong>Trip Ticket No.:</strong> {ticket.ticketNumber}
          </div>
          <div>
            <strong>Service Provider:</strong> {ticket.serviceProvider || '—'}
          </div>
          <div>
            <strong>Vehicle Type:</strong> {ticket.vehicleType || '—'}
          </div>
          <div>
            <strong>Plate No.:</strong> {ticket.plateNumber || '—'}
          </div>
          <div>
            <strong>Driver Name:</strong> {ticket.driverName || '—'}
          </div>
          <div>
            <strong>Driver Contact No.:</strong> {ticket.driverContact || '—'}
          </div>
        </div>
      </section>

      <section className="grid grid-cols-12 gap-2">
        <div className="col-span-8">
          <table className="w-full border-collapse border border-slate-900 text-[10px]">
            <thead>
              <tr className="bg-slate-100">
                <th colSpan={10} className="border border-slate-900 py-1 uppercase">
                  Itinerary Details
                </th>
              </tr>
              <tr className="bg-slate-50">
                <th rowSpan={2} className="border border-slate-900 px-1">
                  #
                </th>
                <th rowSpan={2} className="border border-slate-900 px-1">
                  Date
                </th>
                <th colSpan={2} className="border border-slate-900 px-1">
                  Destination
                </th>
                <th rowSpan={2} className="border border-slate-900 px-1">
                  Dep. Time
                </th>
                <th rowSpan={2} className="border border-slate-900 px-1">
                  Arr. Time
                </th>
                <th colSpan={2} className="border border-slate-900 px-1">
                  ODO Reading
                </th>
                <th rowSpan={2} className="border border-slate-900 px-1">
                  RFID Cost
                </th>
                <th rowSpan={2} className="border border-slate-900 px-1">
                  PIC / Signature
                </th>
              </tr>
              <tr className="bg-slate-50">
                <th className="border border-slate-900 px-1">From</th>
                <th className="border border-slate-900 px-1">To</th>
                <th className="border border-slate-900 px-1">Start</th>
                <th className="border border-slate-900 px-1">End</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr key={idx} className="h-5">
                  <td className="border border-slate-900 text-center">{idx + 1}</td>
                  <td className="border border-slate-900 px-1">{row?.date ?? ''}</td>
                  <td className="border border-slate-900 px-1">{row?.from ?? ''}</td>
                  <td className="border border-slate-900 px-1">{row?.to ?? ''}</td>
                  <td className="border border-slate-900 px-1">{row?.departureTime ?? ''}</td>
                  <td className="border border-slate-900 px-1">{row?.arrivalTime ?? ''}</td>
                  <td className="border border-slate-900 px-1 text-right">
                    {row?.odoStart ?? ''}
                  </td>
                  <td className="border border-slate-900 px-1 text-right">{row?.odoEnd ?? ''}</td>
                  <td className="border border-slate-900 px-1 text-right">
                    {row?.rfidCost ?? ''}
                  </td>
                  <td className="border border-slate-900 px-1">
                    {row?.picName || row?.signature ? `${row.picName} ${row.signature}`.trim() : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="col-span-4 space-y-2 text-[10px]">
          <table className="w-full border-collapse border border-slate-900">
            <thead>
              <tr className="bg-slate-100">
                <th colSpan={4} className="border border-slate-900 py-1 uppercase">
                  Actual Expenses
                </th>
              </tr>
              <tr className="bg-slate-50">
                <th colSpan={2} className="border border-slate-900 px-1">
                  OPEX
                </th>
                <th colSpan={2} className="border border-slate-900 px-1">
                  Manpower Exp
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-900 px-1">Fuel</td>
                <td className="border border-slate-900 px-1 text-right">{opex.fuel ?? ''}</td>
                <td className="border border-slate-900 px-1">Time In</td>
                <td className="border border-slate-900 px-1 text-right">{manpower.timeIn ?? ''}</td>
              </tr>
              <tr>
                <td className="border border-slate-900 px-1">RFID</td>
                <td className="border border-slate-900 px-1 text-right">{opex.rfid ?? ''}</td>
                <td className="border border-slate-900 px-1">Time Out</td>
                <td className="border border-slate-900 px-1 text-right">
                  {manpower.timeOut ?? ''}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-900 px-1">Parking</td>
                <td className="border border-slate-900 px-1 text-right">{opex.parking ?? ''}</td>
                <td className="border border-slate-900 px-1">Total Hour</td>
                <td className="border border-slate-900 px-1 text-right">
                  {manpower.totalHours ?? ''}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-900 px-1">Meal</td>
                <td className="border border-slate-900 px-1 text-right">{opex.meal ?? ''}</td>
                <td className="border border-slate-900 px-1">Regular Time</td>
                <td className="border border-slate-900 px-1 text-right">
                  {manpower.regularHours ?? ''}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-900 px-1">Accom</td>
                <td className="border border-slate-900 px-1 text-right">
                  {opex.accommodation ?? ''}
                </td>
                <td className="border border-slate-900 px-1">Overtime</td>
                <td className="border border-slate-900 px-1 text-right">
                  {manpower.overtimeHours ?? ''}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-900 px-1">Others</td>
                <td className="border border-slate-900 px-1 text-right">{opex.others ?? ''}</td>
                <td colSpan={2} rowSpan={2} className="border border-slate-900" />
              </tr>
              <tr className="font-bold bg-slate-50">
                <td className="border border-slate-900 px-1">Total Amount</td>
                <td className="border border-slate-900 px-1 text-right">
                  {opexTotal > 0 ? opexTotal.toLocaleString('en-PH') : ''}
                </td>
              </tr>
            </tbody>
          </table>

          <table className="w-full border-collapse border border-slate-900">
            <thead>
              <tr className="bg-slate-100">
                <th colSpan={2} className="border border-slate-900 px-1 text-left">
                  Rate our Drivers:
                </th>
                <th className="border border-slate-900 px-1 text-left">Remarks (if any)</th>
              </tr>
            </thead>
            <tbody>
              {RATINGS.map((rating, idx) => (
                <tr key={rating}>
                  <td className="border border-slate-900 px-1 capitalize">{rating}</td>
                  <td className="border border-slate-900 px-1 text-center w-6">
                    {ticket.driverRating === rating ? '☑' : '☐'}
                  </td>
                  {idx === 0 && (
                    <td rowSpan={5} className="border border-slate-900 px-1 align-top">
                      {ticket.ratingRemarks || ''}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid grid-cols-12 gap-2 text-xs">
        <div className="col-span-5 border border-slate-900 p-2 min-h-[48px]">
          <strong>Special Instruction:</strong> {ticket.specialInstructions || '—'}
        </div>
        <div className="col-span-7 border border-slate-900 p-2 min-h-[48px]">
          <strong>Customer Feedback:</strong> {ticket.customerFeedback || '—'}
        </div>
      </section>

      <section className="grid grid-cols-4 border border-slate-900 text-xs text-center">
        <div className="border-r border-slate-900 p-2 space-y-1">
          <div className="text-left font-semibold">Prepared by:</div>
          <div className="pt-4 font-bold">{ticket.preparedByName}</div>
          <div className="text-[10px]">Transport Coordinator</div>
        </div>
        <div className="border-r border-slate-900 p-2 space-y-1">
          <div className="text-left font-semibold">Driver:</div>
          <div className="pt-4 font-bold">{ticket.driverName || 'NAME'}</div>
          <div className="text-[10px]">Plate No.: {ticket.plateNumber || '—'}</div>
        </div>
        <div className="border-r border-slate-900 p-2 space-y-1">
          <div className="text-left font-semibold">SG-on-Duty:</div>
          <div className="pt-4 font-bold">{ticket.sgOnDutyName || 'NAME'}</div>
          <div className="text-[10px]">Security Guard</div>
        </div>
        <div className="p-2 space-y-1">
          <div className="text-left font-semibold">Received by:</div>
          <div className="pt-4 font-bold">{ticket.receivedByName || 'NAME'}</div>
          <div className="text-[10px]">Position / Date</div>
        </div>
      </section>
    </main>
  );
}

