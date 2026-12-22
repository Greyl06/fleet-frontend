import React from 'react';
import { describe, expect, it } from 'vitest';
import {
  projectFormValuesToDefinition,
  serializeTsrfValues,
  TSRF_V1,
  TSRF_WORKFLOW,
  bulkSetFieldPermissions,
  bulkUpdateSingleFieldPermission,
  copyStagePermissions,
  getAggregatedFieldPermission,
  parseFormBuilderPath,
  StageFieldAccessSkeleton,
  StageFieldAccessMatrix,
} from '@/features/form-builder';
import { evaluateCondition, getFieldState } from '@/features/form-builder';
import {
  validateFormDefinition,
  validateFormValues,
  validateFormWorkflow,
  pruneWorkflowForFields,
} from '@/features/form-builder';
import {
  choosePublishedDefinition,
  formatPrintableFieldValue,
  resolveEntityLetterhead,
} from '@/features/form-builder';
import { fieldRegistry } from '@/features/form-builder';
import { getWorkflowApprovalStamps } from '@/features/form-builder';
import { moveFieldWithinSections } from '@/features/form-builder/reorder';
import { projectFormForRoleStage } from '@/features/form-builder/preview';
import { parseFormDefinitionImport } from '@/features/form-builder/importSchema';
import { diffFormDefinitions, diffFormWorkflows } from '@/features/form-builder/versionDiff';
import { resolveDraftSaveRequest } from '@/features/form-builder/draftPersistence';
import { describeIntakeRevision } from '@/features/form-builder/PublishedTsrfForm';
import { createEditorHistory, editorHistoryReducer } from '@/features/form-builder/editorHistory';
import { formatFieldOptions, parseFieldOptions } from '@/features/form-builder/fieldConfiguration';
import { evaluateFormState, getNodeState, sectionAccessKey } from '@/features/form-builder/rules';
import type { FormDefinition, WorkflowStage } from '@/features/form-builder/types';

describe('TSRF form definition', () => {
  it('resolves nested groups, section inheritance and stage ceilings in one evaluation', () => {
    const schema: FormDefinition = {
      key: 'pipeline',
      name: 'Pipeline',
      status: 'draft',
      version: 1,
      sections: [
        {
          id: 'input',
          title: 'Input',
          fields: [
            { id: 'entity', key: 'select_1', type: 'text', label: 'Entity', section: 'input' },
            { id: 'urgent', key: 'urgent', type: 'checkbox', label: 'Urgent', section: 'input' },
          ],
        },
        {
          id: 'details',
          title: 'Project Details',
          visibility: {
            mode: 'show_when',
            match: 'all',
            conditions: [
              { field: 'select_1', operator: 'in', value: ['GVE', 'GVI'] },
              {
                match: 'any',
                conditions: [
                  { field: 'urgent', operator: 'eq', value: true },
                  { field: 'reference', operator: 'is_empty' },
                ],
              },
            ],
          },
          fields: [
            {
              id: 'purpose',
              key: 'purpose',
              label: 'Purpose',
              type: 'text',
              section: 'details',
              required: true,
              rules: [{ when: { field: 'select_1', operator: 'is_not_empty' }, enabled: true }],
            },
          ],
        },
      ],
    };
    const permissions = { select_1: 'edit', urgent: 'edit', purpose: 'edit' } as const;
    for (const entity of [null, undefined, '', 'OTHER']) {
      const state = evaluateFormState(schema, { select_1: entity }, permissions);
      expect(state.fields.purpose).toMatchObject({
        visible: false,
        required: false,
        enabled: false,
      });
      expect(state.errors).toEqual([]);
    }
    const matched = evaluateFormState(schema, { select_1: 'GVI' }, permissions);
    expect(matched.errors).toEqual([{ path: 'purpose', message: 'Purpose is required.' }]);
    expect(
      evaluateFormState(schema, { select_1: 'GVE', reference: 'R', urgent: false }, permissions)
        .fields.purpose.visible,
    ).toBe(false);
    const readOnly = evaluateFormState(
      schema,
      { select_1: 'GVE' },
      { ...permissions, purpose: 'read' },
    );
    expect(readOnly.fields.purpose).toMatchObject({
      visible: true,
      enabled: false,
      required: false,
    });
    expect(readOnly.errors).toEqual([]);
    const denied = evaluateFormState(
      schema,
      { select_1: 'GVE', purpose: 'not sent' },
      { ...permissions, [sectionAccessKey('details')]: 'hidden' },
    );
    expect(denied.fields.purpose.visible).toBe(false);
    expect(denied.submissionValues).not.toHaveProperty('purpose');
    expect(denied.fields.purpose.trace).toContainEqual({
      layer: 'parent',
      message: 'Parent is hidden; descendants are hidden.',
    });
    expect(validateFormDefinition(schema, new Set())).toContain(
      'Section "Project Details" visibility references an unavailable source field.',
    );
    schema.sections[0].fields.push({
      id: 'reference',
      key: 'reference',
      type: 'text',
      label: 'Reference',
      section: 'input',
    });
    expect(validateFormDefinition(schema, new Set())).toEqual([]);
    expect(parseFormDefinitionImport(JSON.stringify(schema), new Set()).definition).toEqual(schema);
  });

  it('treats positive legacy rules as an allowlist and evaluates conditional requiredness and editability', () => {
    const when = { field: 'entity', operator: 'eq' as const, value: 'GVE' };
    const node = {
      required: true,
      rules: [{ when, show: true }],
      requireWhen: {
        match: 'all' as const,
        conditions: [{ field: 'reference', operator: 'is_empty' as const }],
      },
      editableWhen: {
        match: 'any' as const,
        conditions: [{ field: 'locked', operator: 'neq' as const, value: true }],
      },
    };
    for (const entity of [undefined, null, '', 'OTHER'])
      expect(getNodeState(node, { entity }).visible).toBe(false);
    expect(getNodeState(node, { entity: 'GVE' })).toMatchObject({
      visible: true,
      required: true,
      enabled: true,
    });
    expect(getNodeState(node, { entity: 'GVE', reference: 'REF', locked: true })).toMatchObject({
      visible: true,
      required: false,
      enabled: false,
    });
  });
  it('identifies retired and newly required fields before intake resubmission', () => {
    const next = structuredClone(TSRF_V1);
    next.sections[1].fields = next.sections[1].fields.filter(
      (field) => field.key !== 'projectName',
    );
    next.sections[1].fields.push({
      id: 'new-required',
      key: 'justification',
      label: 'Justification',
      section: next.sections[1].id,
      type: 'text',
      required: true,
    });
    expect(describeIntakeRevision(TSRF_V1, next)).toEqual(
      expect.arrayContaining(['projectName: removed', 'justification: added']),
    );
  });
  it('updates the saved draft instead of creating new forms or versions on every save', () => {
    const state = {
      loaded: true,
      definitionId: 'definition-id',
      draftVersionId: 'draft-id',
      hasChanges: true,
    };
    expect(resolveDraftSaveRequest(state)).toEqual({
      url: '/api/forms/versions/draft-id',
      method: 'PUT',
    });
    expect(resolveDraftSaveRequest({ ...state, hasChanges: false })).toBeNull();
    expect(
      resolveDraftSaveRequest({ ...state, draftVersionId: null, hasChanges: false }),
    ).toBeNull();
    expect(resolveDraftSaveRequest({ ...state, loaded: false })).toBeNull();
    expect(resolveDraftSaveRequest({ ...state, draftVersionId: null })).toEqual({
      url: '/api/forms/definition-id/versions',
      method: 'POST',
    });
    expect(resolveDraftSaveRequest({ ...state, definitionId: null, draftVersionId: null })).toEqual(
      { url: '/api/forms', method: 'POST' },
    );
  });

  it('includes stage field access and transition changes in the published comparison', () => {
    const workflow = structuredClone(TSRF_WORKFLOW);
    expect(diffFormWorkflows(TSRF_WORKFLOW, workflow)).toEqual([]);
    workflow.stages[1].fieldPermissions = { projectName: { department_requester: 'read' } };
    workflow.transitions[0].reasonRequired = true;
    expect(diffFormWorkflows(TSRF_WORKFLOW, workflow)).toEqual([
      { kind: 'workflow', action: 'changed', path: 'stages' },
      { kind: 'workflow', action: 'changed', path: 'transitions' },
    ]);
  });

  it('tracks section rule changes and rejects conditions that reference the same section', () => {
    const definition = structuredClone(TSRF_V1);
    const before = structuredClone(definition);
    definition.sections[1].rules = [
      { when: { field: 'projectName', operator: 'exists' }, show: false },
    ];
    expect(diffFormDefinitions(before, definition)).toContainEqual(
      expect.objectContaining({ kind: 'section', action: 'changed', details: ['rules'] }),
    );
    expect(
      validateFormDefinition(definition, new Set(['DEPARTMENTS', 'VEHICLE_TYPES', 'ENTITIES'])),
    ).toContain(
      `Section "${definition.sections[1].title}" rule must reference a field in another section.`,
    );
  });

  it('reorders fields by keyboard action without moving them across sections', () => {
    const sections = structuredClone(TSRF_V1.sections);
    const section = sections[1];
    const initialOrder = section.fields.map((field) => field.id);

    const moved = moveFieldWithinSections(sections, initialOrder[1], -1);
    expect(moved[1].fields.map((field) => field.id)).toEqual([
      initialOrder[1],
      initialOrder[0],
      ...initialOrder.slice(2),
    ]);
    expect(moved[0]).toBe(sections[0]);
    expect(moveFieldWithinSections(sections, initialOrder[0], -1)).toBe(sections);
  });

  it('projects the preview by role and stage, including nested field access', () => {
    const stage = {
      id: 'preview',
      label: 'Preview',
      statusCategory: 'in_review' as const,
      fieldPermissions: {
        projectName: { department_requester: 'edit' as const, admin: 'hidden' as const },
        department: { department_requester: 'hidden' as const, admin: 'read' as const },
        passengers: { department_requester: 'read' as const },
        'passengers.name': { department_requester: 'edit' as const },
      },
    };

    const requestor = projectFormForRoleStage(TSRF_V1, stage, 'department_requester');
    const requestorFields = requestor.definition.sections.flatMap((section) => section.fields);
    expect(requestorFields.some((field) => field.key === 'projectName')).toBe(true);
    expect(requestorFields.some((field) => field.key === 'department')).toBe(false);
    expect(requestor.fieldAccess.projectName).toBe('edit');
    expect(requestor.fieldAccess['passengers.name']).toBe('edit');

    const administrator = projectFormForRoleStage(TSRF_V1, stage, 'admin');
    const administratorFields = administrator.definition.sections.flatMap(
      (section) => section.fields,
    );
    expect(administratorFields.some((field) => field.key === 'projectName')).toBe(false);
    expect(administrator.fieldAccess.department).toBe('read');
    expect(administrator.fieldAccess.origin).toBe('read');
  });

  it('validates imported form JSON and rejects malformed schemas or missing LOVs', () => {
    const valid = parseFormDefinitionImport(
      JSON.stringify(TSRF_V1),
      new Set(['DEPARTMENTS', 'VEHICLE_TYPES', 'ENTITIES']),
    );
    expect(valid.definition?.key).toBe(TSRF_V1.key);
    expect(valid.errors).toEqual([]);

    expect(parseFormDefinitionImport('{', new Set()).errors).toContain(
      'Import file must contain valid JSON.',
    );
    const invalid = structuredClone(TSRF_V1);
    invalid.sections[1].fields.find((field) => field.key === 'projectName')!.dataSource = {
      kind: 'lov',
      listCode: 'MISSING',
    };
    expect(
      parseFormDefinitionImport(JSON.stringify(invalid), new Set(['DEPARTMENTS', 'ENTITIES']))
        .errors,
    ).toContain('Field "Project Name" references unknown LOV list "MISSING".');
  });

  it('diffs versioned schemas by section, field, and nested field properties', () => {
    const previous = structuredClone(TSRF_V1);
    const next = structuredClone(TSRF_V1);
    next.sections[0].title = 'Updated notice';
    const projectName = next.sections[1].fields.find((field) => field.key === 'projectName')!;
    projectName.label = 'Updated Project Name';
    const passengers = next.sections
      .flatMap((section) => section.fields)
      .find((field) => field.key === 'passengers')!;
    passengers.rowFields![0].required = !passengers.rowFields![0].required;
    next.sections[1].fields.push({
      id: 'new-field',
      key: 'newField',
      type: 'text',
      label: 'New Field',
      section: 'trip-details',
    });

    expect(diffFormDefinitions(previous, next)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'section', action: 'changed', path: 'TSRF Intake' }),
        expect.objectContaining({
          kind: 'field',
          action: 'changed',
          path: 'projectName',
          details: expect.arrayContaining(['label']),
        }),
        expect.objectContaining({
          kind: 'field',
          action: 'changed',
          path: 'passengers.name',
          details: expect.arrayContaining(['required']),
        }),
        expect.objectContaining({ kind: 'field', action: 'added', path: 'newField' }),
      ]),
    );
    expect(diffFormDefinitions(previous, previous)).toEqual([]);
  });

  it('supports undo, redo, and a new edit branch in editor history', () => {
    const initial = {
      definition: structuredClone(TSRF_V1),
      workflow: structuredClone(TSRF_WORKFLOW),
    };
    const changed = structuredClone(initial);
    changed.definition.name = 'Renamed TSRF';
    const branched = structuredClone(initial);
    branched.definition.name = 'Branched TSRF';

    const edited = editorHistoryReducer(createEditorHistory(initial), {
      type: 'edit',
      snapshot: changed,
    });
    expect(edited.present.definition.name).toBe('Renamed TSRF');
    const applied = editorHistoryReducer(createEditorHistory(initial), {
      type: 'apply',
      snapshot: changed,
    });
    expect(applied.present.definition.name).toBe('Renamed TSRF');
    expect(applied.past).toHaveLength(1);
    const undone = editorHistoryReducer(edited, { type: 'undo' });
    expect(undone.present.definition.name).toBe(TSRF_V1.name);
    const redone = editorHistoryReducer(undone, { type: 'redo' });
    expect(redone.present.definition.name).toBe('Renamed TSRF');
    const undoThenBranch = editorHistoryReducer(undone, { type: 'edit', snapshot: branched });
    expect(undoThenBranch.future).toHaveLength(0);
    expect(editorHistoryReducer(undoThenBranch, { type: 'redo' })).toBe(undoThenBranch);
  });

  it('round-trips select options with optional explicit labels', () => {
    const options = parseFieldOptions('fleet_asset:Fleet Asset\nthird_party_trucker');
    expect(options).toEqual([
      { value: 'fleet_asset', label: 'Fleet Asset' },
      { value: 'third_party_trucker', label: 'third_party_trucker' },
    ]);
    expect(parseFieldOptions(formatFieldOptions(options))).toEqual(options);
  });

  it('validates select options and repeater row limits before publishing', () => {
    const invalid = structuredClone(TSRF_V1);
    const select = invalid.sections[1].fields.find((field) => field.key === 'allocationType')!;
    select.options = [
      { value: 'fleet_asset', label: 'Fleet Asset' },
      { value: 'fleet_asset', label: 'Duplicate' },
    ];
    const repeater = invalid.sections
      .flatMap((section) => section.fields)
      .find((field) => field.type === 'repeater')!;
    repeater.minRows = 4;
    repeater.maxRows = 2;

    expect(
      validateFormDefinition(invalid, new Set(['DEPARTMENTS', 'VEHICLE_TYPES', 'ENTITIES'])),
    ).toEqual(
      expect.arrayContaining([
        'Select field "Allocation Type" has duplicate option value "fleet_asset".',
        `Repeater field "${repeater.label}" maximum rows cannot be below minimum rows.`,
      ]),
    );
  });

  it('contains published intake fields bound to the expected LOVs', () => {
    const fields = TSRF_V1.sections.flatMap((section) => section.fields);
    const entity = fields.find((field) => field.key === 'entity');
    const department = fields.find((field) => field.key === 'department');
    const vehicleType = fields.find((field) => field.key === 'vehicleType');

    expect(TSRF_V1.status).toBe('published');
    expect(entity?.dataSource).toEqual({ kind: 'lov', listCode: 'ENTITIES' });
    expect(department?.dataSource).toEqual({ kind: 'lov', listCode: 'DEPARTMENTS' });
    expect(vehicleType?.dataSource).toEqual({ kind: 'lov', listCode: 'VEHICLE_TYPES' });
    expect(fields.some((field) => field.key === 'origin')).toBe(true);
    expect(fields.some((field) => field.key === 'destination')).toBe(true);
    expect(fields.find((field) => field.key === 'stops')?.type).toBe('repeater');
    expect(fields.find((field) => field.key === 'passengers')?.type).toBe('repeater');
    expect(fields.find((field) => field.key === 'cargo')?.type).toBe('repeater');
    const allocationType = fields.find((field) => field.key === 'allocationType');
    const fleetVehicle = fields.find((field) => field.key === 'assignedVehicleId');
    const endingOdometer = fields.find((field) => field.key === 'endingKm');
    const thirdParty = fields.find((field) => field.key === 'truckerName');
    expect(allocationType?.type).toBe('select');
    expect(fleetVehicle?.type).toBe('entity_lookup');
    expect(fleetVehicle?.dataSource).toMatchObject({ kind: 'entity', entity: 'vehicles' });
    expect(endingOdometer?.type).toBe('number');
    expect(endingOdometer?.rules?.[0].when.value).toBe('fleet_asset');
    expect(fleetVehicle?.rules?.[0].when.value).toBe('third_party_trucker');
    expect(thirdParty?.rules?.[0].when.value).toBe('fleet_asset');
  });

  it('evaluates declarative visibility and requiredness rules', () => {
    const values = { vehicleType: 'TRUCK6W' };
    expect(
      evaluateCondition({ field: 'vehicleType', operator: 'eq', value: 'TRUCK6W' }, values),
    ).toBe(true);
    expect(
      getFieldState(
        [
          {
            when: { field: 'vehicleType', operator: 'eq', value: 'TRUCK6W' },
            show: true,
            required: true,
          },
        ],
        values,
      ),
    ).toEqual({ visible: true, required: true, enabled: true });
  });

  it('evaluates explicit All/Any visibility and hides unmatched positive visibility rules', () => {
    const conditions = [
      { field: 'entity', operator: 'eq' as const, value: 'GVE' },
      { field: 'count', operator: 'in' as const, value: [2, 3] },
      { field: 'flag', operator: 'eq' as const, value: false },
    ];
    for (const entity of [undefined, '', 'OTHER', 'GVE']) {
      expect(
        getNodeState(
          { visibility: { mode: 'show_when', match: 'all', conditions } },
          { entity, count: 2, flag: false },
        ).visible,
      ).toBe(entity === 'GVE');
    }
    expect(
      getNodeState(
        { visibility: { mode: 'show_when', match: 'all', conditions } },
        { entity: 'GVE', count: '2', flag: false },
      ).visible,
    ).toBe(false);
    expect(
      getNodeState(
        { visibility: { mode: 'show_when', match: 'any', conditions } },
        { entity: 'OTHER', count: 0, flag: false },
      ).visible,
    ).toBe(true);
    expect(
      getNodeState(
        { visibility: { mode: 'hide_when', match: 'any', conditions } },
        { entity: 'OTHER', count: 0, flag: false },
      ).visible,
    ).toBe(false);
    expect(getNodeState({ rules: [{ when: conditions[0], show: true }] }, {}).visible).toBe(false);
  });

  it('round-trips explicit visibility through import and tracks it in version diffs', () => {
    const before: FormDefinition = {
      key: 'visibility',
      name: 'Visibility',
      version: 1,
      status: 'draft',
      sections: [
        {
          id: 'input',
          title: 'Input',
          fields: [
            { id: 'entity', key: 'entity', type: 'text', label: 'Entity', section: 'input' },
          ],
        },
        {
          id: 'details',
          title: 'Details',
          fields: [
            {
              id: 'note',
              key: 'note',
              type: 'text',
              label: 'Note',
              section: 'details',
              required: true,
            },
          ],
        },
      ],
    };
    const after = structuredClone(before);
    after.sections[1].visibility = {
      mode: 'show_when',
      match: 'all',
      conditions: [{ field: 'entity', operator: 'eq', value: 'GVE' }],
    };
    expect(parseFormDefinitionImport(JSON.stringify(after), new Set())).toEqual({
      definition: after,
      errors: [],
    });
    expect(diffFormDefinitions(before, after)).toContainEqual({
      kind: 'section',
      action: 'changed',
      path: 'Details',
      details: ['visibility'],
    });
    expect(validateFormValues(after, {})).toEqual([]);
    expect(validateFormValues(after, { entity: 'GVE' })).toContain('Note is required.');
    after.sections[1].rules = [{ when: { field: 'entity', operator: 'exists' }, show: true }];
    expect(validateFormDefinition(after, new Set())).toContain(
      'Section "Details" cannot mix visibility conditions with legacy visibility effects.',
    );
    after.sections[1].rules = [];
    after.sections[1].visibility.conditions = [{ field: 'note', operator: 'exists' }];
    expect(validateFormDefinition(after, new Set())).toContain(
      'Section "Details" visibility references an unavailable source field.',
    );
  });

  it('accepts active driver entity lookup sources', () => {
    const definition = structuredClone(TSRF_V1);
    definition.sections[1].fields.push({
      id: 'assigned-driver',
      key: 'driverId',
      type: 'entity_lookup',
      label: 'Assigned Driver',
      section: 'trip-details',
      dataSource: {
        kind: 'entity',
        entity: 'drivers',
        valueField: 'id',
        labelField: 'name',
      },
    });

    expect(
      validateFormDefinition(definition, new Set(['DEPARTMENTS', 'VEHICLE_TYPES', 'ENTITIES'])),
    ).toEqual([]);
  });

  it('validates workflow stages, transition roles, and cutoff configuration', () => {
    const fields = TSRF_V1.sections.flatMap((section) => section.fields);
    expect(validateFormWorkflow(TSRF_WORKFLOW, fields)).toEqual([]);

    const invalid = structuredClone(TSRF_WORKFLOW);
    invalid.cutoff.time = '25:90';
    invalid.transitions[0].roles = [];
    invalid.stages[0].fieldPermissions = { missing_field: { department_requester: 'edit' } };
    expect(validateFormWorkflow(invalid, fields)).toEqual(
      expect.arrayContaining([
        'Workflow transition 1 must allow at least one role.',
        'Cutoff time must use 24-hour HH:MM format.',
        'Stage "Draft" permissions reference unknown field "missing_field".',
      ]),
    );

    const customStatusWorkflow = {
      initialStage: 'draft',
      statusListCode: 'CUSTOM_STATUSES',
      stages: [
        { id: 'draft', label: 'Draft', statusCategory: 'queued' },
        { id: 'done', label: 'Done', statusCategory: 'dispatched' },
      ],
      transitions: [{ from: 'draft', to: 'done', roles: ['department_requester'] }],
      cutoff: { time: '12:00', timezone: 'Asia/Manila', latePolicy: 'flag' as const },
    };
    expect(
      validateFormWorkflow(
        customStatusWorkflow,
        fields,
        [],
        new Set(['queued', 'dispatched']),
        new Set(['CUSTOM_STATUSES']),
      ),
    ).toEqual([]);
    expect(
      validateFormWorkflow(
        customStatusWorkflow,
        fields,
        [],
        new Set(['queued']),
        new Set(['OTHER_LIST']),
      ),
    ).toEqual(
      expect.arrayContaining([
        'Workflow status reference list "CUSTOM_STATUSES" does not exist.',
        'Workflow stage "done" has an invalid status category.',
      ]),
    );
  });

  it('allows requestors to edit and resubmit the default returned TSRF', () => {
    const returnedStage = TSRF_WORKFLOW.stages.find((stage) => stage.id === 'returned');
    expect(returnedStage?.fieldPermissions).toMatchObject({
      projectName: { department_requester: 'edit' },
      'passengers.name': { department_requester: 'edit' },
      'cargo.description': { department_requester: 'edit' },
    });
    expect(TSRF_WORKFLOW.transitions).toContainEqual(
      expect.objectContaining({
        from: 'returned',
        to: TSRF_WORKFLOW.initialStage,
        roles: ['department_requester', 'admin'],
        action: 'resubmitted',
      }),
    );
  });

  it('keeps submitted request details readable to requestors throughout the default workflow', () => {
    for (const stage of TSRF_WORKFLOW.stages) {
      const projected = projectFormForRoleStage(TSRF_V1, stage, 'department_requester');
      expect(projected.fieldAccess.projectName).toBe(stage.id === 'returned' ? 'edit' : 'read');
      expect(projected.fieldAccess['passengers.name']).toBe(
        stage.id === 'returned' ? 'edit' : 'read',
      );
      expect(projected.fieldAccess['cargo.description']).toBe(
        stage.id === 'returned' ? 'edit' : 'read',
      );
      expect(projected.fieldAccess.endingKm).toBeUndefined();
    }
  });

  it('allows owners to cancel submitted or returned TSRFs with a reason', () => {
    expect(TSRF_WORKFLOW.transitions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          from: 'submitted',
          to: 'cancelled',
          roles: ['department_requester', 'admin'],
          reasonRequired: true,
        }),
        expect.objectContaining({
          from: 'returned',
          to: 'cancelled',
          roles: ['department_requester', 'admin'],
          reasonRequired: true,
        }),
      ]),
    );
  });

  it('keeps the odometer requestor-hidden and fleet-editable until trip completion', () => {
    const submitted = TSRF_WORKFLOW.stages.find((stage) => stage.id === 'submitted')!;
    const inProgress = TSRF_WORKFLOW.stages.find((stage) => stage.id === 'in_progress')!;
    expect(submitted.fieldPermissions?.endingKm?.department_requester).toBe('hidden');
    expect(inProgress.fieldPermissions?.endingKm).toMatchObject({
      department_requester: 'hidden',
      fleet_team: 'edit',
      admin: 'edit',
    });
  });

  it('passes disabled rule state to registered field controls', () => {
    const field = TSRF_V1.sections[1].fields[0];
    const element = fieldRegistry.text({
      field,
      value: 'Project',
      disabled: true,
      onChange: () => undefined,
    });
    expect(React.isValidElement(element)).toBe(true);
    expect((element as React.ReactElement<{ disabled?: boolean }>).props.disabled).toBe(true);
  });

  it('serializes schema values into the existing TSRF submission shape', () => {
    const data = serializeTsrfValues({
      projectName: 'Project',
      department: 'IT',
      origin: 'Origin',
      destination: 'Destination',
      departureDate: '2026-10-02',
      callTime: '08:00',
      vehicleType: 'VAN',
      allocationType: 'fleet_asset',
      assignedVehicleId: 'vehicle-id',
      endingKm: 5200,
      stops: [{ locationName: 'Origin', address: 'Address', waitingTimeMinutes: 10 }],
      passengers: [{ name: 'Passenger', department: 'IT', role: 'Tech' }],
      cargo: [{ description: 'Tools', quantity: 2, isFragile: false }],
    });

    expect(data).toEqual({
      projectName: 'Project',
      department: 'IT',
      origin: 'Origin',
      destination: 'Destination',
      departureDate: '2026-10-02',
      callTime: '08:00',
      vehicleType: 'VAN',
      allocationType: 'fleet_asset',
      assignedVehicleId: 'vehicle-id',
      endingKm: 5200,
      stops: [{ stopOrder: 1, locationName: 'Origin', address: 'Address', waitingTimeMinutes: 10 }],
      passengers: [{ name: 'Passenger', department: 'IT', role: 'Tech' }],
      cargo: [{ description: 'Tools', quantity: 2, isFragile: false }],
    });
  });

  it('projects published submissions to the loaded schema including repeater row fields', () => {
    const staleDefinition = structuredClone(TSRF_V1);
    staleDefinition.sections[1].fields = staleDefinition.sections[1].fields.filter(
      (field) => field.key !== 'allocationType',
    );
    const stopRepeater = staleDefinition.sections
      .find((section) => section.id === 'route')
      ?.fields.find((field) => field.key === 'stops');
    stopRepeater!.rowFields = stopRepeater!.rowFields!.filter((field) => field.key !== 'stopOrder');

    const projected = projectFormValuesToDefinition(staleDefinition, {
      projectName: 'Project',
      allocationType: 'fleet_asset',
      stops: [
        {
          stopOrder: 1,
          locationName: 'Origin',
          address: 'Address',
          waitingTimeMinutes: 10,
        },
      ],
    });

    expect(projected).not.toHaveProperty('allocationType');
    expect(projected.projectName).toBe('Project');
    expect(projected.stops).toEqual([
      { locationName: 'Origin', address: 'Address', waitingTimeMinutes: 10 },
    ]);
  });

  it('prints option labels and saved LOV labels instead of internal codes', () => {
    const fields = TSRF_V1.sections.flatMap((section) => section.fields);
    const allocationType = fields.find((field) => field.key === 'allocationType')!;
    const department = fields.find((field) => field.key === 'department')!;

    expect(formatPrintableFieldValue(allocationType, 'fleet_asset', 'allocationType', {})).toBe(
      'Fleet Asset',
    );
    expect(
      formatPrintableFieldValue(department, 'IT', 'department', {
        department: { code: 'IT', label: 'Information Technology' },
      }),
    ).toBe('Information Technology');
  });

  it('uses the saved entity label for print letterhead and falls back safely', () => {
    expect(
      resolveEntityLetterhead(
        { entity: 'GVE' },
        { entity: { code: 'GVE', label: 'Global Ventures Enterprise' } },
      ),
    ).toBe('Global Ventures Enterprise');
    expect(resolveEntityLetterhead({ entity: 'HULMA' }, {})).toBe('HULMA');
    expect(resolveEntityLetterhead({}, {})).toBe('FLEET LOGISTICS');
  });

  it('projects the latest finance verification and approval events for printing', () => {
    const stamps = getWorkflowApprovalStamps([
      {
        fromStage: null,
        toStage: 'submitted',
        actorName: 'Requester',
        actorRole: 'department_requester',
        createdAt: '2026-10-01T08:00:00.000Z',
      },
      {
        fromStage: 'endorsement',
        toStage: 'finance_verification',
        actorName: 'Finance Reviewer',
        actorRole: 'finance',
        createdAt: '2026-10-01T09:00:00.000Z',
      },
      {
        fromStage: 'finance_verification',
        toStage: 'approval',
        actorName: 'Finance Reviewer',
        actorRole: 'finance',
        createdAt: '2026-10-01T10:00:00.000Z',
      },
      {
        fromStage: 'endorsement',
        toStage: 'approval',
        actorName: 'Approver',
        actorRole: 'approver',
        createdAt: '2026-10-01T11:00:00.000Z',
      },
    ]);

    expect(stamps.finance).toMatchObject({
      actorName: 'Finance Reviewer',
      actorRole: 'finance',
      createdAt: '2026-10-01T10:00:00.000Z',
    });
    expect(stamps.approval).toMatchObject({
      actorName: 'Approver',
      actorRole: 'approver',
      createdAt: '2026-10-01T11:00:00.000Z',
    });
    expect(getWorkflowApprovalStamps([])).toEqual({
      requestor: null,
      buHead: null,
      ce: null,
      cfo: null,
      finance: null,
      approval: null,
    });
  });

  it('accepts seeded nested keys and rejects duplicate root keys and missing LOVs', () => {
    const codes = new Set(['DEPARTMENTS', 'VEHICLE_TYPES', 'ENTITIES']);
    expect(validateFormDefinition(TSRF_V1, codes)).toEqual([]);

    const nestedRule = structuredClone(TSRF_V1);
    const stopFields = nestedRule.sections
      .find((section) => section.id === 'route')
      ?.fields.find((field) => field.key === 'stops')?.rowFields;
    expect(stopFields).toBeDefined();
    stopFields![0].rules = [{ when: { field: 'address', operator: 'exists' }, required: true }];
    expect(validateFormDefinition(nestedRule, codes)).toEqual([]);

    const invalid = structuredClone(TSRF_V1);
    invalid.sections[1].fields.find((field) => field.key === 'entity')!.key = 'department';
    invalid.sections[1].fields.find(
      (field) => field.label === 'Requesting Department',
    )!.dataSource = {
      kind: 'lov',
      listCode: 'MISSING',
    };
    expect(validateFormDefinition(invalid, codes)).toEqual(
      expect.arrayContaining([
        'Field key "department" is duplicated.',
        'Field "Requesting Department" references unknown LOV list "MISSING".',
      ]),
    );
  });

  it('rejects missing references but permits required fields that can be hidden', () => {
    const invalid = structuredClone(TSRF_V1);
    const projectName = invalid.sections[1].fields.find((field) => field.key === 'projectName')!;
    projectName.required = true;
    projectName.defaultValue = undefined;
    projectName.rules = [
      { when: { field: 'missing_field', operator: 'exists' }, required: true },
      { when: { field: 'department', operator: 'exists' }, show: false },
    ];

    expect(
      validateFormDefinition(invalid, new Set(['DEPARTMENTS', 'VEHICLE_TYPES', 'ENTITIES'])),
    ).toEqual(
      expect.arrayContaining([
        'Field "Project Name" rule references unknown field "missing_field".',
      ]),
    );
  });

  it('blocks submissions without the required passenger row', () => {
    const errors = validateFormValues(TSRF_V1, {
      projectName: 'Project',
      department: 'IT',
      departureDate: '2026-10-02',
      callTime: '08:00',
      vehicleType: 'VAN',
      origin: 'Origin',
      destination: 'Destination',
      stops: [{}],
      passengers: [],
      cargo: [],
    });
    expect(errors).toContain('Passengers requires at least 1 row.');
  });

  it('uses the newest published definition rather than an unpublished draft', () => {
    const published = { ...TSRF_V1, version: 2 };
    const selected = choosePublishedDefinition([
      {
        id: 'draft',
        version: 3,
        status: 'draft',
        schema: { ...TSRF_V1, version: 3, status: 'draft' },
      },
      { id: 'published-v1', version: 1, status: 'published', schema: TSRF_V1 },
      { id: 'published-v2', version: 2, status: 'published', schema: published },
    ]);
    expect(selected.version).toBe(2);
    expect(selected.status).toBe('published');
  });

  it('prunes workflow stage permissions and transition required fields when fields are retired', () => {
    const workflow = {
      ...TSRF_WORKFLOW,
      stages: [
        {
          ...TSRF_WORKFLOW.stages[0],
          fieldPermissions: {
            department: { department_requester: 'edit' as const },
            retired_field_x: { department_requester: 'hidden' as const },
          },
        },
      ],
      transitions: [
        {
          ...TSRF_WORKFLOW.transitions[0],
          requiredFields: ['department', 'retired_field_x'],
        },
      ],
    };

    const remainingFields = TSRF_V1.sections
      .flatMap((s) => s.fields)
      .filter((f) => f.key !== 'retired_field_x');

    const result = pruneWorkflowForFields(workflow, remainingFields);
    expect(result.modified).toBe(true);
    expect(result.workflow.stages[0].fieldPermissions?.retired_field_x).toBeUndefined();
    expect(result.workflow.stages[0].fieldPermissions?.department).toBeDefined();
    expect(result.workflow.transitions[0].requiredFields).toEqual(['department']);
  });

  describe('bulk workflow stage permissions', () => {
    const testStages = [
      { id: 'stage_1', label: 'Draft', statusCategory: 'draft' as const },
      { id: 'stage_2', label: 'Review', statusCategory: 'in_review' as const },
      { id: 'stage_3', label: 'Approved', statusCategory: 'approved' as const },
    ];
    const testFields = [{ key: 'project_name' }, { key: 'destination' }, { key: 'contact' }];

    it('bulk sets all fields to editable across multiple selected stages', () => {
      const updated = bulkSetFieldPermissions({
        stages: testStages,
        stageIds: ['stage_1', 'stage_2'],
        role: 'department_requester',
        access: 'edit',
        fields: testFields,
      });

      expect(updated[0].fieldPermissions?.project_name?.department_requester).toBe('edit');
      expect(updated[0].fieldPermissions?.destination?.department_requester).toBe('edit');
      expect(updated[1].fieldPermissions?.project_name?.department_requester).toBe('edit');
      expect(updated[1].fieldPermissions?.destination?.department_requester).toBe('edit');
      // Unselected stage remains untouched
      expect(updated[2].fieldPermissions).toBeUndefined();
    });

    it('bulk sets all fields to read-only or resets them to default', () => {
      const withEdits = bulkSetFieldPermissions({
        stages: testStages,
        stageIds: ['stage_1', 'stage_2', 'stage_3'],
        role: 'approver',
        access: 'read',
        fields: testFields,
      });

      expect(withEdits.every((s) => s.fieldPermissions?.project_name?.approver === 'read')).toBe(
        true,
      );

      const reset = bulkSetFieldPermissions({
        stages: withEdits,
        stageIds: ['stage_1', 'stage_2'],
        role: 'approver',
        access: '',
        fields: testFields,
      });

      expect(reset[0].fieldPermissions).toEqual({});
      expect(reset[1].fieldPermissions).toEqual({});
      expect(reset[2].fieldPermissions?.project_name?.approver).toBe('read');
    });

    it('bulk updates a single field permission across selected stages', () => {
      const updated = bulkUpdateSingleFieldPermission({
        stages: testStages,
        stageIds: ['stage_2', 'stage_3'],
        role: 'finance',
        fieldKey: 'destination',
        access: 'hidden',
      });

      expect(updated[0].fieldPermissions?.destination?.finance).toBeUndefined();
      expect(updated[1].fieldPermissions?.destination?.finance).toBe('hidden');
      expect(updated[2].fieldPermissions?.destination?.finance).toBe('hidden');
    });

    it('copies permissions from a source stage to target stages', () => {
      const sourceStages = [
        {
          id: 'source',
          label: 'Source',
          statusCategory: 'draft' as const,
          fieldPermissions: {
            project_name: { department_requester: 'edit' as const, approver: 'read' as const },
            destination: { department_requester: 'edit' as const },
          },
        },
        { id: 'target_1', label: 'Target 1', statusCategory: 'in_review' as const },
        { id: 'target_2', label: 'Target 2', statusCategory: 'approved' as const },
      ];

      // Copy for specific role
      const copiedRole = copyStagePermissions({
        stages: sourceStages,
        sourceStageId: 'source',
        targetStageIds: ['target_1'],
        role: 'department_requester',
      });

      expect(copiedRole[1].fieldPermissions?.project_name?.department_requester).toBe('edit');
      expect(copiedRole[1].fieldPermissions?.project_name?.approver).toBeUndefined();
      expect(copiedRole[2].fieldPermissions).toBeUndefined();

      // Copy for all roles
      const copiedAll = copyStagePermissions({
        stages: sourceStages,
        sourceStageId: 'source',
        targetStageIds: ['target_1', 'target_2'],
      });

      expect(copiedAll[1].fieldPermissions).toEqual(sourceStages[0].fieldPermissions);
      expect(copiedAll[2].fieldPermissions).toEqual(sourceStages[0].fieldPermissions);
    });

    it('accurately reports aggregate field permission status as uniform or mixed', () => {
      const stages = [
        {
          id: 's1',
          label: 'S1',
          statusCategory: 'draft' as const,
          fieldPermissions: { project_name: { approver: 'read' as const } },
        },
        {
          id: 's2',
          label: 'S2',
          statusCategory: 'in_review' as const,
          fieldPermissions: { project_name: { approver: 'read' as const } },
        },
        {
          id: 's3',
          label: 'S3',
          statusCategory: 'approved' as const,
          fieldPermissions: { project_name: { approver: 'hidden' as const } },
        },
      ];

      expect(
        getAggregatedFieldPermission({
          stages,
          stageIds: ['s1', 's2'],
          role: 'approver',
          fieldKey: 'project_name',
        }),
      ).toBe('read');

      expect(
        getAggregatedFieldPermission({
          stages,
          stageIds: ['s1', 's2', 's3'],
          role: 'approver',
          fieldKey: 'project_name',
        }),
      ).toBe('mixed');
    });
  });

  describe('Unified FormBuilder Routing Path Parser', () => {
    it('correctly parses base form builder URL', () => {
      expect(parseFormBuilderPath('/form-builder')).toEqual({
        formKey: undefined,
        version: undefined,
        role: undefined,
        stage: undefined,
        isPreview: false,
      });
    });

    it('correctly parses preview URL with role and stage for core TSRF', () => {
      expect(parseFormBuilderPath('/form-builder/preview/approver/dispatch_assignment')).toEqual({
        formKey: undefined,
        version: undefined,
        role: 'approver',
        stage: 'dispatch_assignment',
        isPreview: true,
      });
    });

    it('correctly parses preview URL with version', () => {
      expect(parseFormBuilderPath('/form-builder/preview/finance/submitted/2')).toEqual({
        formKey: undefined,
        version: '2',
        role: 'finance',
        stage: 'submitted',
        isPreview: true,
      });
    });

    it('correctly parses custom form paths', () => {
      expect(parseFormBuilderPath('/form-builder/forms/trip_inspection')).toEqual({
        formKey: 'trip_inspection',
        version: undefined,
        role: undefined,
        stage: undefined,
        isPreview: false,
      });

      expect(
        parseFormBuilderPath('/form-builder/forms/trip_inspection/preview/driver/draft'),
      ).toEqual({
        formKey: 'trip_inspection',
        version: undefined,
        role: 'driver',
        stage: 'draft',
        isPreview: true,
      });

      expect(parseFormBuilderPath('/form-builder/forms/trip_inspection/versions/5')).toEqual({
        formKey: 'trip_inspection',
        version: '5',
        role: undefined,
        stage: undefined,
        isPreview: false,
      });
    });
  });

  describe('StageFieldAccessMatrix and Loading States', () => {
    it('exports StageFieldAccessSkeleton and StageFieldAccessMatrix components', () => {
      expect(StageFieldAccessSkeleton).toBeDefined();
      expect(StageFieldAccessMatrix).toBeDefined();
    });

    it('correctly aggregates field permissions across multiple stages in bulk mode', () => {
      const stages = [
        {
          id: 'stage_1',
          label: 'Stage 1',
          statusCategory: 'in_review',
          fieldPermissions: {
            fieldA: { department_requester: 'edit' as const },
            fieldB: { department_requester: 'read' as const },
          },
        },
        {
          id: 'stage_2',
          label: 'Stage 2',
          statusCategory: 'in_review',
          fieldPermissions: {
            fieldA: { department_requester: 'edit' as const },
            fieldB: { department_requester: 'hidden' as const },
          },
        },
      ];

      // fieldA is 'edit' in both stages -> aggregated is 'edit'
      const aggFieldA = getAggregatedFieldPermission({
        stages,
        stageIds: ['stage_1', 'stage_2'],
        role: 'department_requester',
        fieldKey: 'fieldA',
      });
      expect(aggFieldA).toBe('edit');

      // fieldB differs ('read' vs 'hidden') -> aggregated is 'mixed'
      const aggFieldB = getAggregatedFieldPermission({
        stages,
        stageIds: ['stage_1', 'stage_2'],
        role: 'department_requester',
        fieldKey: 'fieldB',
      });
      expect(aggFieldB).toBe('mixed');

      // non-existent field returns ''
      const aggUnknown = getAggregatedFieldPermission({
        stages,
        stageIds: ['stage_1', 'stage_2'],
        role: 'department_requester',
        fieldKey: 'fieldC',
      });
      expect(aggUnknown).toBe('');
    });

    it('bulk updates single field permission across stages cleanly', () => {
      const stages = [
        { id: 'stage_1', label: 'Stage 1', statusCategory: 'in_review', fieldPermissions: {} },
        { id: 'stage_2', label: 'Stage 2', statusCategory: 'in_review', fieldPermissions: {} },
      ];

      const updated = bulkUpdateSingleFieldPermission({
        stages,
        stageIds: ['stage_1', 'stage_2'],
        role: 'approver',
        fieldKey: 'approver_notes',
        access: 'edit',
      });

      expect(updated[0].fieldPermissions?.approver_notes?.approver).toBe('edit');
      expect(updated[1].fieldPermissions?.approver_notes?.approver).toBe('edit');
    });

    it('copies stage permissions selectively by role', () => {
      const stages: WorkflowStage[] = [
        {
          id: 'stage_source',
          label: 'Source',
          statusCategory: 'in_review',
          fieldPermissions: {
            fieldA: { requester: 'read' as const, admin: 'edit' as const },
          },
        },
        { id: 'stage_dest', label: 'Dest', statusCategory: 'in_review', fieldPermissions: {} },
      ];

      const copiedRoleOnly = copyStagePermissions({
        stages,
        sourceStageId: 'stage_source',
        targetStageIds: ['stage_dest'],
        role: 'requester',
      });

      expect(copiedRoleOnly[1].fieldPermissions?.fieldA?.requester).toBe('read');
      expect(copiedRoleOnly[1].fieldPermissions?.fieldA?.admin).toBeUndefined();
    });
  });
});
