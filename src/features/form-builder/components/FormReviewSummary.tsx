import React from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatPrintableFieldValue } from '../FormPrintView';
import type { FormEvaluation } from '../rules';
import type { FormStep } from '../layout';
import type { FormField, FormValues } from '../types';

const NO_SNAPSHOTS = {};

function displayValue(field: FormField, value: unknown, path: string): string {
  if (field.type === 'signature') return value ? 'Signed' : '—';
  if (field.type === 'radio') {
    const option = field.options?.find((candidate) => candidate.value === String(value ?? ''));
    if (option) return option.label;
  }
  const text = formatPrintableFieldValue(field, value, path, NO_SNAPSHOTS).trim();
  return text || '—';
}

function isAnswerField(field: FormField) {
  return field.type !== 'notice' && field.type !== 'heading';
}

/** Read-only summary of every visible answer, grouped by step (wizard review step). */
export function FormReviewSummary({
  steps,
  values,
  evaluation,
  onEditStep,
}: {
  steps: FormStep[];
  values: FormValues;
  evaluation: FormEvaluation;
  onEditStep: (index: number) => void;
}) {
  return (
    <div className="space-y-4">
      {steps.map((step, stepIndex) => {
        const fields = step.sections
          .flatMap((section) => section.fields)
          .filter((field) => isAnswerField(field) && evaluation.fields[field.key]?.visible);
        if (fields.length === 0) return null;
        const scalarFields = fields.filter((field) => field.type !== 'repeater');
        const repeaters = fields.filter((field) => field.type === 'repeater');
        return (
          <section
            key={step.id}
            aria-label={`Review ${step.title}`}
            className="rounded-2xl border border-border/70 bg-card/80 overflow-hidden"
          >
            <header className="flex items-center justify-between gap-3 border-b border-border/40 bg-muted/20 px-4 py-3 sm:px-5">
              <h4 className="text-sm font-bold text-foreground">
                <span className="mr-2 text-xs text-muted-foreground">{stepIndex + 1}.</span>
                {step.title}
              </h4>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onEditStep(stepIndex)}
                className="h-7 gap-1 text-xs text-primary"
              >
                <Pencil className="h-3 w-3" />
                Edit
              </Button>
            </header>
            <div className="space-y-4 p-4 sm:p-5">
              {scalarFields.length > 0 && (
                <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                  {scalarFields.map((field) => (
                    <div key={field.id} className="min-w-0">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {field.label}
                      </dt>
                      <dd className="mt-0.5 break-words text-sm text-foreground">
                        {displayValue(field, values[field.key], field.key)}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {repeaters.map((field) => {
                const rows = Array.isArray(values[field.key])
                  ? (values[field.key] as FormValues[])
                  : [];
                const columns = (field.rowFields ?? []).filter(
                  (rowField) =>
                    isAnswerField(rowField) &&
                    rows.some(
                      (_, index) =>
                        evaluation.fields[`${field.key}[${index}].${rowField.key}`]?.visible,
                    ),
                );
                return (
                  <div key={field.id} className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {field.label} ({rows.length})
                    </p>
                    {rows.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No entries</p>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-border/70">
                        <table className="w-full text-sm">
                          <thead className="bg-muted/40">
                            <tr>
                              <th className="px-3 py-1.5 text-left text-[11px] font-semibold text-muted-foreground">
                                #
                              </th>
                              {columns.map((rowField) => (
                                <th
                                  key={rowField.id}
                                  className="px-3 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap"
                                >
                                  {rowField.label}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((row, index) => (
                              <tr key={index} className="border-t border-border/50">
                                <td className="px-3 py-1.5 text-xs text-muted-foreground">
                                  {index + 1}
                                </td>
                                {columns.map((rowField) => {
                                  const path = `${field.key}[${index}].${rowField.key}`;
                                  return (
                                    <td key={rowField.id} className="px-3 py-1.5">
                                      {evaluation.fields[path]?.visible
                                        ? displayValue(rowField, row[rowField.key], path)
                                        : ''}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
