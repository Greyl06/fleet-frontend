import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorkflowActions } from '../src/features/form-builder/TSRFDetailView';
import { evaluateTsrfSubmissionTime, DEFAULT_TSRF_CUTOFF } from '../src/domain/tsrf';
import {
  collectEditableFormChanges,
  FormRenderer,
} from '../src/features/form-builder/FormRenderer';
vi.mock('@/features/lov', () => ({ useLov: () => ({ getActiveItems: () => [] }) }));
vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({ currentUser: { id: 'owner', role: 'department_requester' } }),
}));
vi.mock('@/components/ui/toast', () => ({
  useToast: () => ({ error: vi.fn(), warning: vi.fn() }),
}));
import type { FormField, FormValues } from '../src/features/form-builder/types';

describe('Domain Rule 5: TSRF Cutoff Time Flagging', () => {
  it('renders new intake without an undefined validation state', () => {
    const html = renderToStaticMarkup(
      React.createElement(FormRenderer, {
        definition: {
          key: 'test',
          name: 'Test',
          version: 1,
          status: 'published',
          sections: [
            {
              id: 'main',
              title: 'Request',
              fields: [
                {
                  id: 'project',
                  key: 'project',
                  type: 'text',
                  label: 'Project',
                  section: 'main',
                  required: true,
                },
              ],
            },
          ],
        },
        onSubmit: vi.fn(),
      }),
    );
    expect(html).toContain('Project');
    expect(html).toContain('Submit Request');
  });
  it('renders only server-authorized workflow actions', () => {
    const onTransition = async () => {};
    expect(
      renderToStaticMarkup(
        React.createElement(WorkflowActions, {
          transitions: [],
          onTransition,
        }),
      ),
    ).toBe('');
    const html = renderToStaticMarkup(
      React.createElement(WorkflowActions, {
        transitions: [
          {
            toStage: 'endorsement',
            label: 'Endorsement',
            statusCategory: 'in_review',
            reasonRequired: false,
          },
          {
            toStage: 'returned',
            label: 'Returned',
            statusCategory: 'returned',
            reasonRequired: true,
          },
        ],
        onTransition,
      }),
    );
    expect(html).toContain('Workflow actions');
    expect(html).toContain('Endorsement</button>');
    expect(html).toContain('Returned</button>');
    expect(html).not.toContain('Rejected</button>');
  });

  it('should not flag TSRF request submitted before 16:00 (4:00 PM) standard cutoff', () => {
    // 2:30 PM (14:30)
    const submissionTime = new Date('2026-09-23T14:30:00+08:00');
    const result = evaluateTsrfSubmissionTime(submissionTime);

    expect(result.isFlaggedAfterCutoff).toBe(false);
    expect(result.cutoffTime).toBe('16:00');
    expect(DEFAULT_TSRF_CUTOFF.cutoffHour).toBe(16);
    expect(result.reason).toBeUndefined();
  });

  it('should flag TSRF request submitted at 16:01 (after 4:00 PM standard cutoff)', () => {
    // 4:01 PM (16:01)
    const submissionTime = new Date('2026-09-23T16:01:00+08:00');
    const result = evaluateTsrfSubmissionTime(submissionTime);

    expect(result.isFlaggedAfterCutoff).toBe(true);
    expect(result.cutoffTime).toBe('16:00');
    expect(result.reason).toContain('which is after daily cut-off time (16:00)');
    expect(result.reason).toContain('Flagged for supervisory exception review');
  });

  it('should flag TSRF request submitted late in the evening (e.g. 19:45)', () => {
    const submissionTime = new Date('2026-09-23T19:45:00+08:00');
    const result = evaluateTsrfSubmissionTime(submissionTime);

    expect(result.isFlaggedAfterCutoff).toBe(true);
  });

  it('should support department-specific cutoff overrides (e.g., early cutoff at 14:00)', () => {
    const customConfig = { cutoffHour: 14, cutoffMinute: 0 };

    // 14:15 is after custom 14:00 cutoff
    const submissionTime = new Date('2026-09-23T14:15:00+08:00');
    const result = evaluateTsrfSubmissionTime(submissionTime, customConfig);

    expect(result.isFlaggedAfterCutoff).toBe(true);
    expect(result.cutoffTime).toBe('14:00');
  });

  it('should include only changed editable fields, including nested repeater edits', () => {
    const fields: FormField[] = [
      { id: 'project', key: 'project', type: 'text', label: 'Project', section: 'request' },
      { id: 'notes', key: 'notes', type: 'text', label: 'Notes', section: 'request' },
      {
        id: 'passengers',
        key: 'passengers',
        type: 'repeater',
        label: 'Passengers',
        section: 'request',
        rowFields: [
          { id: 'name', key: 'name', type: 'text', label: 'Name', section: 'passenger' },
          { id: 'role', key: 'role', type: 'text', label: 'Role', section: 'passenger' },
        ],
      },
    ];
    const initial: FormValues = {
      project: 'Original',
      notes: 'Read-only',
      passengers: [{ name: 'Ana', role: 'Driver' }],
    };
    const updated: FormValues = {
      project: 'Revised',
      notes: 'Changed read-only value',
      passengers: [{ name: 'Ana Reyes', role: 'Changed read-only role' }],
    };

    expect(
      collectEditableFormChanges(fields, initial, updated, {
        project: 'edit',
        notes: 'read',
        passengers: 'read',
        'passengers.name': 'edit',
        'passengers.role': 'read',
      }),
    ).toEqual({
      project: 'Revised',
      passengers: [{ name: 'Ana Reyes' }],
    });
  });

  it('evaluates the cutoff in Manila time whatever the device time zone', () => {
    // 08:30 UTC is 16:30 in Manila: late, even on a device set to UTC.
    expect(evaluateTsrfSubmissionTime(new Date('2026-09-23T08:30:00Z')).isFlaggedAfterCutoff).toBe(
      true,
    );
    // 07:00 UTC is 15:00 in Manila: on time.
    expect(evaluateTsrfSubmissionTime(new Date('2026-09-23T07:00:00Z')).isFlaggedAfterCutoff).toBe(
      false,
    );
  });
});
