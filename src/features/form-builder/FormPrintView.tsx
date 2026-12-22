import React from 'react';
import { evaluateFormState } from './rules';
import type { FormEvaluation } from './rules';
import type { FormDefinition, FormField, FormValues } from './types';

interface FormPrintViewProps {
  definition: FormDefinition;
  values: FormValues;
  submissionNumber: string;
  labelSnapshots: Record<string, { code: string; label: string }>;
  status?: string;
  stage?: string;
  isLate?: boolean;
  createdAt?: string;
  currentAssignee?: { name: string; role: string } | null;
  currentResponsibleRoles?: string[];
  workflowEvents?: FormPrintWorkflowEvent[];
}

export interface FormPrintWorkflowEvent {
  fromStage: string | null;
  toStage: string;
  actorName: string;
  actorRole: string;
  createdAt: string;
}

interface WorkflowStamp {
  actorName: string;
  actorRole: string;
  createdAt: string;
}

export function getWorkflowApprovalStamps(events: FormPrintWorkflowEvent[]): {
  requestor: WorkflowStamp | null;
  buHead: WorkflowStamp | null;
  ce: WorkflowStamp | null;
  cfo: WorkflowStamp | null;
  finance: WorkflowStamp | null;
  approval: WorkflowStamp | null;
} {
  const latestEvent = (predicate: (event: FormPrintWorkflowEvent) => boolean) =>
    [...events]
      .sort(
        (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
      )
      .find(predicate);
  const toStamp = (event: FormPrintWorkflowEvent | undefined): WorkflowStamp | null =>
    event
      ? {
          actorName: event.actorName,
          actorRole: event.actorRole,
          createdAt: event.createdAt,
        }
      : null;

  const requestor = toStamp(
    latestEvent((event) => event.fromStage === null && event.toStage === 'submitted'),
  );
  const buHead = toStamp(
    latestEvent(
      (event) => event.fromStage === 'submitted' && event.toStage === 'fleet_pre_plotting',
    ),
  );
  const ce = toStamp(
    latestEvent((event) => event.fromStage === 'ce_approval' && event.toStage === 'cfo_approval'),
  );
  const cfo = toStamp(
    latestEvent(
      (event) => event.fromStage === 'cfo_approval' && event.toStage === 'fleet_acknowledgement',
    ),
  );
  const legacyFinance = toStamp(
    latestEvent((event) => event.fromStage === 'finance_verification'),
  );
  const legacyApproval = toStamp(latestEvent((event) => event.toStage === 'approval'));

  return {
    requestor,
    buHead,
    ce,
    cfo,
    finance: legacyFinance ?? cfo,
    approval: legacyApproval ?? ce,
  };
}

function displayStatus(value: string | undefined): string {
  if (!value) return 'Not available';
  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function resolveEntityLetterhead(
  values: FormValues,
  labelSnapshots: FormPrintViewProps['labelSnapshots'],
): string {
  const snapshot = labelSnapshots.entity?.label;
  if (snapshot?.trim()) return snapshot.trim();
  const value = values.entity;
  return typeof value === 'string' && value.trim() ? value.trim() : 'FLEET LOGISTICS';
}

export function formatPrintableFieldValue(
  field: FormField,
  value: unknown,
  path: string,
  snapshots: FormPrintViewProps['labelSnapshots'],
) {
  if (value === undefined || value === null || value === '') return ' ';
  if (field.type === 'radio' && field.options?.length) {
    const selected = String(value);
    return field.options
      .map((opt) => `${opt.value === selected ? '☑' : '☐'} ${opt.label}`)
      .join('   ');
  }
  const snapshot = snapshots[path];
  if (snapshot) return snapshot.label;
  const option = field.options?.find((candidate) => candidate.value === String(value));
  if (option) return option.label;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (field.type === 'notice') return field.content ?? '';
  if (field.type === 'heading') return field.label;
  return ' ';
}

function PrintField({
  field,
  values,
  path,
  labelSnapshots,
  evaluation,
}: {
  field: FormField;
  values: FormValues;
  path: string;
  labelSnapshots: FormPrintViewProps['labelSnapshots'];
  evaluation: FormEvaluation;
}) {
  const value = values[field.key];
  if (!evaluation.fields[path]?.visible) return null;
  if (field.type === 'notice') {
    return <div className="form-print-notice">{field.content}</div>;
  }
  if (field.type === 'heading') {
    return (
      <div className="form-print-heading" key={path}>
        <strong>{field.label}</strong>
        {field.content && <span>{field.content}</span>}
      </div>
    );
  }
  if (field.type === 'repeater') {
    const rows = Array.isArray(value) ? value : [];
    const rowFields = (field.rowFields ?? []).filter((rowField) =>
      rows.some((_, index) => evaluation.fields[`${path}[${index}].${rowField.key}`]?.visible),
    );
    return (
      <section className="form-print-repeater" key={path}>
        <h3>{field.label}</h3>
        <table>
          <thead>
            <tr>
              {rowFields.map((rowField) => (
                <th key={rowField.key}>{rowField.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {rowFields.map((rowField) => (
                  <td key={rowField.key}>
                    {evaluation.fields[`${path}[${index}].${rowField.key}`]?.visible &&
                      formatPrintableFieldValue(
                        rowField,
                        row[rowField.key],
                        `${path}[${index}].${rowField.key}`,
                        labelSnapshots,
                      )}
                  </td>
                ))}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={Math.max(rowFields.length, 1)}>No entries</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    );
  }
  if (field.type === 'signature') {
    const sigStr = typeof value === 'string' ? value : '';
    return (
      <div className="form-print-field" key={path}>
        <span>{field.label}</span>
        {sigStr.startsWith('data:image/') ? (
          <img src={sigStr} alt={field.label} style={{ maxHeight: 56, objectFit: 'contain' }} />
        ) : (
          <strong style={{ fontStyle: 'italic' }}>{sigStr || ' '}</strong>
        )}
      </div>
    );
  }
  return (
    <div className="form-print-field" key={path}>
      <span>{field.label}</span>
      <strong>{formatPrintableFieldValue(field, value, path, labelSnapshots)}</strong>
    </div>
  );
}

export function FormPrintView({
  definition,
  values,
  submissionNumber,
  labelSnapshots,
  status,
  stage,
  isLate,
  createdAt,
  currentAssignee,
  currentResponsibleRoles = [],
  workflowEvents = [],
}: FormPrintViewProps) {
  const evaluation = evaluateFormState(definition, values);
  const responsibility = currentAssignee
    ? `${currentAssignee.name} (${displayStatus(currentAssignee.role)})`
    : currentResponsibleRoles.length
      ? `${currentResponsibleRoles.map(displayStatus).join(', ')} queue`
      : 'No active assignee';
  const approvalStamps = getWorkflowApprovalStamps(workflowEvents);
  const entityLetterhead = resolveEntityLetterhead(values, labelSnapshots);
  return (
    <main className="form-print-sheet" aria-label="Printable form">
      <header className="form-print-header">
        <div>
          <p>{entityLetterhead}</p>
          <h1>{definition.name}</h1>
        </div>
        <div className="form-print-number">
          <span>TSRF No.</span>
          <strong>{submissionNumber}</strong>
        </div>
      </header>
      <section className="form-print-metadata" aria-label="Request status">
        <div>
          <span>Status</span>
          <strong>{displayStatus(status)}</strong>
        </div>
        <div>
          <span>Workflow stage</span>
          <strong>{displayStatus(stage)}</strong>
        </div>
        <div>
          <span>Current responsibility</span>
          <strong>{responsibility}</strong>
        </div>
        <div>
          <span>Submitted</span>
          <strong>{createdAt ? new Date(createdAt).toLocaleString() : ' '}</strong>
        </div>
        <div>
          <span>Cut-off</span>
          <strong>{isLate === undefined ? ' ' : isLate ? 'Late' : 'On time'}</strong>
        </div>
      </section>
      {definition.sections
        .filter((section) => evaluation.sections[section.id].visible)
        .map((section) => (
          <section
            className="form-print-section"
            key={section.id}
            style={
              section.styleVariant === 'shaded'
                ? { backgroundColor: '#f1f5f9', borderColor: '#cbd5e1' }
                : undefined
            }
          >
            <h2>
              {section.title}
              {section.badgeText ? ` — ${section.badgeText}` : ''}
            </h2>
            {section.description && <p className="form-print-description">{section.description}</p>}
            <div className="form-print-fields">
              {section.fields.map((field) => (
                <PrintField
                  key={field.id}
                  field={field}
                  values={values}
                  path={field.key}
                  labelSnapshots={labelSnapshots}
                  evaluation={evaluation}
                />
              ))}
            </div>
          </section>
        ))}
      <section
        className="form-print-approvals"
        aria-label="Approval stamps and signatures"
      >
        <h2>Approvals &amp; Sign-Offs</h2>
        <div
          className="form-print-approval-grid"
          style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}
        >
          {[
            { heading: 'Requested by', subtitle: 'Requestor', stamp: approvalStamps.requestor },
            { heading: 'Noted by', subtitle: 'BU Head', stamp: approvalStamps.buHead },
            { heading: 'Approved by', subtitle: 'CE Head', stamp: approvalStamps.approval },
            { heading: 'Approved by', subtitle: 'Chief Finance Officer', stamp: approvalStamps.finance },
          ].map(({ heading, subtitle, stamp }) => (
            <div key={subtitle}>
              <h3>{heading}</h3>
              <span>{subtitle}</span>
              <strong>{stamp?.actorName ?? ' '}</strong>
              <span>Role</span>
              <strong>{stamp?.actorRole ?? ' '}</strong>
              <span>Signature</span>
              <strong aria-label={`${subtitle} signature`}> </strong>
              <span>Date</span>
              <strong>{stamp ? new Date(stamp.createdAt).toLocaleString() : ' '}</strong>
            </div>
          ))}
        </div>
      </section>
      <footer className="form-print-footer">
        Generated from {definition.name} v{definition.version}
      </footer>
    </main>
  );
}
