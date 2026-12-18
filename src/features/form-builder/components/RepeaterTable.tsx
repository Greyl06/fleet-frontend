import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { FormField, FormValues } from '../types';

const COLUMN_MIN_WIDTH: Partial<Record<FormField['type'], string>> = {
  checkbox: 'min-w-[90px]',
  number: 'min-w-[120px]',
  date: 'min-w-[150px]',
  time: 'min-w-[120px]',
  textarea: 'min-w-[220px]',
};

export function singularLabel(label: string): string {
  return label.replace(/s$/, '');
}

interface RepeaterTableProps {
  field: FormField;
  rows: FormValues[];
  canEdit: boolean;
  required: boolean;
  onAddRow: () => void;
  onRemoveRow: (index: number) => void;
  /** Whether a column has at least one visible cell. */
  isColumnVisible: (rowField: FormField) => boolean;
  isColumnRequired: (rowField: FormField) => boolean;
  renderCell: (rowField: FormField, rowIndex: number) => React.ReactNode;
}

/** Editable spreadsheet-style view of a repeater's line items. */
export function RepeaterTable({
  field,
  rows,
  canEdit,
  required,
  onAddRow,
  onRemoveRow,
  isColumnVisible,
  isColumnRequired,
  renderCell,
}: RepeaterTableProps) {
  const rowFields = field.rowFields ?? [];
  const columns = rows.length > 0 ? rowFields.filter(isColumnVisible) : rowFields;
  const canAdd = canEdit && rows.length < (field.maxRows ?? Number.POSITIVE_INFINITY);
  const minRows = field.minRows ?? 1;
  const itemName = singularLabel(field.label);

  return (
    <div className="col-span-full space-y-3 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-foreground">
            {field.label}
            {required && <span className="text-destructive ml-1">*</span>}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {rows.length} {rows.length === 1 ? 'entry recorded' : 'entries recorded'}
            {field.maxRows !== undefined && ` · max ${field.maxRows}`}
          </p>
        </div>
        {canAdd && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onAddRow}
            className="h-7 text-xs text-primary hover:text-primary gap-1"
          >
            <Plus className="h-3 w-3" />
            <span>Add {itemName}</span>
          </Button>
        )}
      </div>

      <div className="w-full overflow-x-auto rounded-xl border border-border/80 bg-background/50">
        <table className="w-full text-sm" aria-label={field.label}>
          <thead className="bg-muted/40 border-b border-border/70">
            <tr>
              <th
                scope="col"
                className="w-10 px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
              >
                #
              </th>
              {columns.map((rowField) => (
                <th
                  key={rowField.id}
                  scope="col"
                  className={`px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap ${
                    COLUMN_MIN_WIDTH[rowField.type] ?? 'min-w-[170px]'
                  }`}
                >
                  {rowField.label}
                  {isColumnRequired(rowField) && <span className="text-destructive ml-0.5">*</span>}
                </th>
              ))}
              {canEdit && (
                <th scope="col" className="w-12 px-2 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (canEdit ? 2 : 1)}
                  className="px-3 py-6 text-center text-xs text-muted-foreground"
                >
                  No {field.label.toLowerCase()} added yet.
                  {canAdd && (
                    <>
                      {' '}
                      <button
                        type="button"
                        onClick={onAddRow}
                        className="font-semibold text-primary hover:underline"
                      >
                        Add the first one
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ) : (
              rows.map((_, index) => (
                <tr
                  key={index}
                  className="border-b border-border/50 last:border-0 align-top hover:bg-muted/20"
                >
                  <td className="px-3 py-2.5">
                    <span className="inline-block text-[11px] font-bold text-primary font-mono bg-primary/10 px-1.5 py-0.5 rounded-md">
                      {index + 1}
                    </span>
                  </td>
                  {columns.map((rowField) => (
                    <td key={rowField.id} className="px-2 py-1.5">
                      {renderCell(rowField, index)}
                    </td>
                  ))}
                  {canEdit && (
                    <td className="px-2 py-2 text-right">
                      <button
                        type="button"
                        aria-label={`Remove ${itemName} ${index + 1}`}
                        title="Remove row"
                        className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                        onClick={() => onRemoveRow(index)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {required && rows.length < minRows && (
        <p className="text-xs text-destructive">
          Add at least {minRows} row{minRows === 1 ? '' : 's'}.
        </p>
      )}
    </div>
  );
}
