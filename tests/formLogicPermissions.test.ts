import { describe, expect, it } from 'vitest';
import {
  resolvePermissionsForRole,
  stagePermissionsForRole,
} from '@/features/form-builder/preview';
import {
  convertLegacyEffects,
  evaluateFormState,
  getNodeState,
  negateCondition,
  requirementMode,
  sectionAccessKey,
} from '@/features/form-builder/rules';
import type { ConditionalNode } from '@/features/form-builder/rules';
import type { FormDefinition, FormValues, WorkflowStage } from '@/features/form-builder/types';

const definition = {
  key: 'company-request',
  name: 'Company Request',
  version: 1,
  status: 'draft',
  sections: [
    {
      id: 'company',
      title: 'Company',
      fields: [
        {
          id: 'entity',
          key: 'select_1',
          section: 'company',
          type: 'select',
          label: 'Entity',
          options: [
            { value: 'HULMA', label: 'HULMA' },
            { value: 'OTHER', label: 'Other' },
          ],
        },
      ],
    },
    {
      id: 'details',
      title: 'Project Details',
      visibility: {
        mode: 'show_when',
        match: 'all',
        conditions: [{ field: 'select_1', operator: 'eq', value: 'HULMA' }],
      },
      fields: [
        {
          id: 'purpose',
          key: 'purpose_of_requests',
          section: 'details',
          type: 'text',
          label: 'Purpose',
          required: true,
        },
      ],
    },
  ],
} as unknown as FormDefinition;

const stage = (fieldPermissions: WorkflowStage['fieldPermissions']): WorkflowStage =>
  ({
    id: 'submitted',
    label: 'Submitted',
    statusCategory: 'in_review',
    fieldPermissions,
  }) as WorkflowStage;

describe('stage permission resolution', () => {
  it('falls back to the strict role default when neither field nor section is set', () => {
    const permissions = resolvePermissionsForRole(
      definition,
      stage({ select_1: { department_requester: 'edit' } }),
      'department_requester',
    );
    expect(permissions.purpose_of_requests).toEqual({ access: 'hidden', source: 'role_default' });
  });

  it('uses the intake default when the preview passes one', () => {
    const permissions = stagePermissionsForRole(
      definition,
      stage({}),
      'department_requester',
      'edit',
    );
    expect(permissions.purpose_of_requests).toBe('edit');
  });

  it('lets unset fields inherit an explicit section value', () => {
    const permissions = resolvePermissionsForRole(
      definition,
      stage({
        [sectionAccessKey('details')]: { department_requester: 'edit' },
      }),
      'department_requester',
    );
    expect(permissions.purpose_of_requests).toEqual({ access: 'edit', source: 'section' });
  });

  it('keeps the section as a ceiling over explicit field grants', () => {
    const permissions = stagePermissionsForRole(
      definition,
      stage({
        [sectionAccessKey('details')]: { department_requester: 'read' },
        purpose_of_requests: { department_requester: 'edit' },
      }),
      'department_requester',
    );
    expect(permissions.purpose_of_requests).toBe('read');
  });

  it('shows the conditional section in preview once the field is reachable', () => {
    const permissions = stagePermissionsForRole(
      definition,
      stage({ select_1: { department_requester: 'edit' } }),
      'department_requester',
      'edit',
    );
    expect(evaluateFormState(definition, {}, permissions).sections.details.visible).toBe(false);
    const evaluation = evaluateFormState(definition, { select_1: 'HULMA' }, permissions);
    expect(evaluation.sections.details.visible).toBe(true);
    expect(evaluation.fields.purpose_of_requests).toMatchObject({
      visible: true,
      enabled: true,
      required: true,
    });
  });
});

describe('legacy requiredness/editability conversion', () => {
  const valueSets: FormValues[] = [{}, { a: 'X' }, { a: 'Y' }, { b: 'Z' }, { a: 'X', b: 'Z' }];
  const expectSameBehaviour = (node: ConditionalNode) => {
    const result = convertLegacyEffects(node);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const converted = { ...node, ...result.updates };
    expect(converted.rules).toBeUndefined();
    for (const values of valueSets) {
      const before = getNodeState(node, values);
      const after = getNodeState(converted, values);
      expect({ required: after.required, enabled: after.enabled }).toEqual({
        required: before.required,
        enabled: before.enabled,
      });
    }
  };

  it('drops no-op "editable when matched" rules', () => {
    const node: ConditionalNode = {
      required: true,
      rules: [{ when: { field: 'a', operator: 'eq', value: 'X' }, enabled: true }],
    };
    expectSameBehaviour(node);
    const result = convertLegacyEffects(node);
    expect(result.ok && result.updates.editableWhen).toBeUndefined();
  });

  it('converts require-when rules into requireWhen', () => {
    expectSameBehaviour({
      rules: [
        { when: { field: 'a', operator: 'eq', value: 'X' }, required: true },
        { when: { field: 'b', operator: 'exists' }, required: true },
      ],
    });
  });

  it('inverts optional-when and lock-when rules', () => {
    expectSameBehaviour({
      required: true,
      rules: [
        { when: { field: 'a', operator: 'eq', value: 'X' }, required: false },
        { when: { field: 'b', operator: 'is_not_empty' }, enabled: false },
      ],
    });
  });

  it('refuses order-dependent rules', () => {
    expect(
      convertLegacyEffects({
        rules: [
          { when: { field: 'a', operator: 'eq', value: 'X' }, required: true },
          { when: { field: 'b', operator: 'exists' }, required: false },
        ],
      }).ok,
    ).toBe(false);
    expect(
      convertLegacyEffects({
        rules: [
          { when: { field: 'a', operator: 'eq', value: 'X' }, enabled: false },
          { when: { field: 'b', operator: 'exists' }, enabled: true },
        ],
      }).ok,
    ).toBe(false);
  });

  it('negates groups with De Morgan', () => {
    expect(
      negateCondition({
        match: 'all',
        conditions: [
          { field: 'a', operator: 'eq', value: 'X' },
          { field: 'b', operator: 'exists' },
        ],
      }),
    ).toEqual({
      match: 'any',
      conditions: [
        { field: 'a', operator: 'neq', value: 'X' },
        { field: 'b', operator: 'is_empty' },
      ],
    });
  });

  it('reports the requirement mode the evaluator actually uses', () => {
    expect(requirementMode({})).toBe('no');
    expect(requirementMode({ required: true })).toBe('always');
    expect(requirementMode({ required: true, requireWhen: { match: 'all', conditions: [] } })).toBe(
      'when',
    );
  });
});
