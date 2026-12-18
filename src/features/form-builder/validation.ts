import {
  evaluateFormState,
  MAX_CONDITION_DEPTH,
  MAX_CONDITIONS,
  normalizeRuleOperator,
  sectionAccessKey,
} from './rules';
import { validateLayoutConfig } from './layout';
import type { ConditionalNode, ConditionExpression, FieldRule, StagePermissions } from './rules';
import type {
  FormDefinition,
  FormField,
  FormValues,
  FormWorkflow,
  SystemStatusCategory,
} from './types';

const MAX_SCHEMA_BYTES = 256 * 1024;
const SYSTEM_STATUS_CATEGORIES: SystemStatusCategory[] = [
  'draft',
  'in_review',
  'returned',
  'approved',
  'in_progress',
  'completed',
  'rejected',
  'cancelled',
];
const WORKFLOW_ROLES = [
  'department_requester',
  'approver',
  'executive_approver',
  'finance',
  'fleet_team',
  'procurement',
  'admin',
];

export function validateFormDefinition(
  definition: FormDefinition,
  availableLovCodes: Set<string>,
): string[] {
  const errors: string[] = [];
  const rootKeys = new Set(
    definition.sections.flatMap((section) => section.fields.map((field) => field.key)),
  );
  const rootFields = definition.sections.flatMap((section) => section.fields);
  const rootSources = new Map(rootFields.map((field) => [field.key, field]));
  const validateVisibility = (
    node: ConditionalNode,
    owner: string,
    sources: Map<string, FormField>,
    excluded = new Set<string>(),
  ) => {
    const config = node.visibility;
    if (config !== undefined && (!config || !['show_when', 'hide_when'].includes(config.mode))) {
      errors.push(`${owner} has an invalid visibility configuration.`);
      return;
    }
    if (config && node.rules?.some((rule) => rule.show !== undefined))
      errors.push(`${owner} cannot mix visibility conditions with legacy visibility effects.`);
    let count = 0;
    const visitCondition = (condition: ConditionExpression, depth = 0): void => {
      if (++count > MAX_CONDITIONS || depth > MAX_CONDITION_DEPTH) {
        if (count === MAX_CONDITIONS + 1 || depth === MAX_CONDITION_DEPTH + 1)
          errors.push(`${owner} conditions exceed the depth or size limit.`);
        return;
      }
      if (!condition || typeof condition !== 'object') {
        errors.push(`${owner} has an invalid visibility condition.`);
        return;
      }
      if ('conditions' in condition) {
        if (
          !['all', 'any'].includes(condition.match) ||
          !Array.isArray(condition.conditions) ||
          condition.conditions.length === 0
        ) {
          errors.push(`${owner} has an invalid visibility configuration.`);
          return;
        }
        condition.conditions.forEach((child) => visitCondition(child, depth + 1));
        return;
      }
      const source = sources.get(condition.field);
      const operator = normalizeRuleOperator(condition.operator);
      if (
        !source ||
        excluded.has(condition.field) ||
        ['notice', 'heading', 'repeater'].includes(source.type)
      )
        errors.push(`${owner} visibility references an unavailable source field.`);
      if (!['eq', 'neq', 'in', 'not_in', 'exists', 'is_empty', 'is_not_empty'].includes(operator))
        errors.push(`${owner} visibility has an unsupported operator.`);
      if (['exists', 'is_empty', 'is_not_empty'].includes(operator)) return;
      const value = condition.value;
      const multiple = ['in', 'not_in'].includes(operator);
      const values = Array.isArray(value) ? value : [value];
      if (
        (multiple && (!Array.isArray(value) || value.length === 0)) ||
        (!multiple && Array.isArray(value)) ||
        values.some((item) =>
          source?.type === 'number'
            ? typeof item !== 'number' || !Number.isFinite(item)
            : source?.type === 'checkbox'
              ? multiple || typeof item !== 'boolean'
              : typeof item !== 'string' || item.trim() === '',
        )
      )
        errors.push(`${owner} visibility requires valid typed match values.`);
    };
    [config, node.requireWhen, node.editableWhen].forEach((group) => {
      if (group !== undefined) visitCondition(group);
    });
  };
  const validateRuleValue = (rule: FieldRule, owner: string, sources = rootSources) => {
    const source = sources.get(rule.when.field);
    const operator = normalizeRuleOperator(rule.when.operator);
    if (!source || ['exists', 'is_empty', 'is_not_empty'].includes(operator)) return;
    const value = rule.when.value;
    const multiple = ['in', 'not_in'].includes(operator);
    if (
      source.type === 'number' &&
      (multiple
        ? !Array.isArray(value) ||
          value.length === 0 ||
          value.some((item) => typeof item !== 'number' || !Number.isFinite(item))
        : typeof value !== 'number' || !Number.isFinite(value))
    )
      errors.push(`${owner} rule requires numeric match values.`);
    if (source.type === 'checkbox' && (multiple || typeof value !== 'boolean'))
      errors.push(`${owner} rule requires a checked or unchecked match value.`);
  };
  const visit = (
    field: FormField,
    scope: string,
    keys: Set<string>,
    availableRuleKeys: Set<string>,
    availableSources = rootSources,
  ) => {
    const scopedKey = `${scope}${field.key}`;
    validateVisibility(field, `Field "${field.label}"`, availableSources, new Set([field.key]));
    if (!field.key.trim()) errors.push(`Field "${field.label}" is missing a key.`);
    else if (keys.has(scopedKey)) errors.push(`Field key "${scopedKey}" is duplicated.`);
    else keys.add(scopedKey);

    if (!field.label.trim()) errors.push(`Field "${field.key}" is missing a label.`);
    if (field.type === 'select' || (field.type === 'radio' && field.dataSource?.kind !== 'lov')) {
      const choiceKind = field.type === 'select' ? 'Select' : 'Choice';
      const options = Array.isArray(field.options) ? (field.options as unknown[]) : [];
      if (options.length === 0)
        errors.push(`${choiceKind} field "${field.label}" needs at least one option.`);
      const optionValues = new Set<string>();
      options.forEach((option) => {
        if (
          typeof option !== 'object' ||
          option === null ||
          typeof (option as { value?: unknown }).value !== 'string' ||
          typeof (option as { label?: unknown }).label !== 'string' ||
          !(option as { value: string }).value.trim() ||
          !(option as { label: string }).label.trim()
        ) {
          errors.push(`${choiceKind} field "${field.label}" has an invalid option.`);
          return;
        }
        const value = (option as { value: string }).value;
        if (optionValues.has(value))
          errors.push(
            `${choiceKind} field "${field.label}" has duplicate option value "${value}".`,
          );
        optionValues.add(value);
      });
    }
    if (field.calculation !== undefined) {
      if (field.type !== 'number') {
        errors.push(`Field "${field.label}" calculation is only supported on number fields.`);
      } else {
        if (!['sum', 'multiply', 'subtract'].includes(field.calculation.operation)) {
          errors.push(`Field "${field.label}" has an unsupported calculation operation.`);
        }
        if (
          !Array.isArray(field.calculation.sourceFields) ||
          field.calculation.sourceFields.some((sourceKey) => {
            const target = availableSources.get(sourceKey);
            return !target || sourceKey === field.key || target.type !== 'number';
          })
        ) {
          errors.push(`Field "${field.label}" calculation must reference numeric fields.`);
        }
      }
    }
    if (field.autoFillFrom !== undefined) {
      if (!['text', 'number'].includes(field.type)) {
        errors.push(`Field "${field.label}" auto-fill is only supported on text or number fields.`);
      } else {
        const source = availableSources.get(field.autoFillFrom.sourceField);
        if (
          !source ||
          source.key === field.key ||
          !['lookup', 'entity_lookup'].includes(source.type) ||
          !field.autoFillFrom.attributeKey.trim()
        ) {
          errors.push(`Field "${field.label}" auto-fill references an invalid lookup field.`);
        }
      }
    }
    if (field.minRows !== undefined && (!Number.isInteger(field.minRows) || field.minRows < 0))
      errors.push(`Repeater field "${field.label}" minimum rows must be a non-negative integer.`);
    if (field.maxRows !== undefined && (!Number.isInteger(field.maxRows) || field.maxRows < 0))
      errors.push(`Repeater field "${field.label}" maximum rows must be a non-negative integer.`);
    if (
      field.minRows !== undefined &&
      field.maxRows !== undefined &&
      field.maxRows < field.minRows
    ) {
      errors.push(`Repeater field "${field.label}" maximum rows cannot be below minimum rows.`);
    }
    if (
      field.type === 'lookup' &&
      field.dataSource?.kind !== 'lov' &&
      (!Array.isArray(field.options) || field.options.length === 0)
    ) {
      errors.push(`Lookup field "${field.label}" needs a Reference Data List (LOV).`);
    }
    if (field.dataSource?.kind === 'lov' && !availableLovCodes.has(field.dataSource.listCode)) {
      errors.push(
        `Field "${field.label}" references unknown LOV list "${field.dataSource.listCode}".`,
      );
    }
    if (
      field.dataSource?.kind === 'entity' &&
      !['vehicles', 'drivers', 'pins', 'pin_budget_items'].includes(field.dataSource.entity)
    ) {
      errors.push(`Field "${field.label}" references an unsupported entity.`);
    }
    if (field.dataSource?.kind === 'entity' && field.dataSource.entity === 'pin_budget_items') {
      if (field.dataSource.dependsOnField !== undefined) {
        const dep = field.dataSource.dependsOnField;
        if (!dep.trim() || !rootKeys.has(dep) || dep === field.key) {
          errors.push(`Field "${field.label}" dependsOnField references an unknown field.`);
        }
      }
      if (field.dataSource.costField !== undefined) {
        const costFieldKey = field.dataSource.costField.trim();
        const costTarget = costFieldKey ? availableSources.get(costFieldKey) : undefined;
        if (
          !costFieldKey ||
          costFieldKey === field.key ||
          !costTarget ||
          costTarget.type !== 'number'
        ) {
          errors.push(`Field "${field.label}" costField must reference a numeric field.`);
        }
      }
      if (
        field.dataSource.overBudgetPolicy !== undefined &&
        !['warn', 'block'].includes(field.dataSource.overBudgetPolicy)
      ) {
        errors.push(`Field "${field.label}" overBudgetPolicy must be "warn" or "block".`);
      }
    }
    field.rules?.forEach((rule) => {
      validateRuleValue(rule, `Field "${field.label}"`, availableSources);
      if (!availableRuleKeys.has(rule.when.field)) {
        errors.push(`Field "${field.label}" rule references unknown field "${rule.when.field}".`);
      }
    });
    const rowFields = field.rowFields ?? [];
    const childKeys = new Set<string>();
    const rowRuleKeys = new Set([
      ...availableRuleKeys,
      ...rowFields.map((rowField) => rowField.key),
    ]);
    const rowSources = new Map([
      ...availableSources,
      ...rowFields.map((item): [string, FormField] => [item.key, item]),
    ]);
    rowFields.forEach((rowField) =>
      visit(rowField, `${scopedKey}.`, childKeys, rowRuleKeys, rowSources),
    );
  };

  if (!definition.key.trim()) errors.push('Form key is required.');
  if (!definition.name.trim()) errors.push('Form name is required.');
  if (definition.sections.length === 0) errors.push('Add at least one section before publishing.');
  errors.push(...validateLayoutConfig(definition));
  const keys = new Set<string>();
  definition.sections.forEach((section) => {
    const ownKeys = new Set(section.fields.map((field) => field.key));
    validateVisibility(section, `Section "${section.title}"`, rootSources, ownKeys);
    section.rules?.forEach((rule) => {
      const source = rootFields.find((field) => field.key === rule.when.field);
      if (
        !rootKeys.has(rule.when.field) ||
        ownKeys.has(rule.when.field) ||
        !source ||
        ['notice', 'heading', 'repeater'].includes(source.type)
      )
        errors.push(`Section "${section.title}" rule must reference a field in another section.`);
      validateRuleValue(rule, `Section "${section.title}"`);
    });
    section.fields.forEach((field) => visit(field, '', keys, rootKeys));
  });
  if (new TextEncoder().encode(JSON.stringify(definition)).byteLength > MAX_SCHEMA_BYTES) {
    errors.push('Form definition exceeds the 256 KB size limit.');
  }
  return errors;
}

export function validateFormWorkflow(
  workflow: FormWorkflow,
  fields: FormField[],
  sectionIds: string[] = [],
  allowedStatuses?: ReadonlySet<string>,
  availableLovCodes?: ReadonlySet<string>,
): string[] {
  const errors: string[] = [];
  if (workflow.statusListCode !== undefined) {
    if (!workflow.statusListCode.trim()) {
      errors.push('Workflow status reference list code cannot be empty.');
    } else if (availableLovCodes && !availableLovCodes.has(workflow.statusListCode)) {
      errors.push(`Workflow status reference list "${workflow.statusListCode}" does not exist.`);
    }
  }
  const validStatuses = allowedStatuses ?? new Set<string>(SYSTEM_STATUS_CATEGORIES);
  const stageIds = new Set<string>();
  workflow.stages.forEach((stage) => {
    if (!stage.id.trim()) errors.push('Workflow stage ID is required.');
    else if (stageIds.has(stage.id)) errors.push(`Workflow stage ID "${stage.id}" is duplicated.`);
    else stageIds.add(stage.id);
    if (!stage.label.trim()) errors.push(`Workflow stage "${stage.id}" needs a label.`);
    if (!stage.statusCategory.trim() || !validStatuses.has(stage.statusCategory))
      errors.push(`Workflow stage "${stage.id}" has an invalid status category.`);
    if (
      stage.approverScope !== undefined &&
      !['any_in_role', 'department_head', 'specific_user'].includes(stage.approverScope)
    ) {
      errors.push(`Workflow stage "${stage.label}" has an invalid approver scope.`);
    }
    if (stage.approverScope === 'specific_user' && !stage.assignedUserId?.trim()) {
      errors.push(`Workflow stage "${stage.label}" requires an assigned user.`);
    }
  });
  if (!stageIds.has(workflow.initialStage))
    errors.push('Initial workflow stage must reference an existing stage.');

  const fieldKeys = new Set<string>();
  const collectKeys = (nestedFields: FormField[], prefix = '') =>
    nestedFields.forEach((field) => {
      const key = prefix ? `${prefix}.${field.key}` : field.key;
      fieldKeys.add(key);
      if (field.rowFields) collectKeys(field.rowFields, key);
    });
  collectKeys(fields);
  sectionIds.forEach((id) => fieldKeys.add(sectionAccessKey(id)));
  workflow.stages.forEach((stage) => {
    Object.entries(stage.fieldPermissions ?? {}).forEach(([fieldKey, rolePermissions]) => {
      if (!fieldKeys.has(fieldKey))
        errors.push(`Stage "${stage.label}" permissions reference unknown field "${fieldKey}".`);
      Object.entries(rolePermissions).forEach(([role, permission]) => {
        if (!WORKFLOW_ROLES.includes(role))
          errors.push(`Stage "${stage.label}" uses unknown role "${role}".`);
        if (!['edit', 'read', 'hidden'].includes(permission))
          errors.push(`Stage "${stage.label}" has an invalid field permission.`);
      });
    });
  });
  workflow.transitions.forEach((transition, index) => {
    if (!stageIds.has(transition.from) || !stageIds.has(transition.to))
      errors.push(`Workflow transition ${index + 1} references an unknown stage.`);
    if (transition.from === transition.to)
      errors.push(`Workflow transition ${index + 1} cannot loop to the same stage.`);
    if (transition.roles.length === 0)
      errors.push(`Workflow transition ${index + 1} must allow at least one role.`);
    transition.requiredFields?.forEach((key) => {
      if (!fieldKeys.has(key))
        errors.push(`Workflow transition ${index + 1} requires unknown field "${key}".`);
    });
    const target = workflow.stages.find((stage) => stage.id === transition.to);
    if (
      target &&
      ['returned', 'rejected', 'cancelled'].includes(target.statusCategory) &&
      !transition.reasonRequired
    ) {
      errors.push(`Transition to ${target.label} must require a reason.`);
    }
  });
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(workflow.cutoff.time))
    errors.push('Cutoff time must use 24-hour HH:MM format.');
  if (!workflow.cutoff.timezone.trim()) errors.push('Cutoff timezone is required.');
  if (
    workflow.cutoff.latePolicy === 'flag_and_exception_approval' &&
    !stageIds.has(workflow.cutoff.exceptionStage ?? '')
  ) {
    errors.push('Cutoff exception stage must reference an existing stage.');
  }
  return errors;
}

export function validateFormValues(
  definition: FormDefinition,
  values: FormValues,
  permissions?: StagePermissions,
): string[] {
  return evaluateFormState(definition, values, permissions).errors.map((error) => error.message);
}

export function pruneWorkflowForFields(
  workflow: FormWorkflow,
  fields: FormField[],
  sectionIds?: string[],
): { workflow: FormWorkflow; modified: boolean } {
  const fieldKeys = new Set<string>();
  const collectKeys = (nestedFields: FormField[], prefix = '') =>
    nestedFields.forEach((field) => {
      const key = prefix ? `${prefix}.${field.key}` : field.key;
      fieldKeys.add(key);
      if (field.rowFields) collectKeys(field.rowFields, key);
    });
  collectKeys(fields);
  if (sectionIds) sectionIds.forEach((id) => fieldKeys.add(sectionAccessKey(id)));

  let modified = false;
  const stages = workflow.stages.map((stage) => {
    if (!stage.fieldPermissions) return stage;
    const cleanedPerms: Record<string, Record<string, 'edit' | 'read' | 'hidden'>> = {};
    let stageModified = false;
    for (const [key, perms] of Object.entries(stage.fieldPermissions)) {
      if (fieldKeys.has(key) || (!sectionIds && key.startsWith('@section:'))) {
        cleanedPerms[key] = perms;
      } else {
        stageModified = true;
      }
    }
    if (stageModified) {
      modified = true;
      return { ...stage, fieldPermissions: cleanedPerms };
    }
    return stage;
  });

  const transitions = workflow.transitions.map((transition) => {
    if (!transition.requiredFields) return transition;
    const validRequired = transition.requiredFields.filter((key) => fieldKeys.has(key));
    if (validRequired.length !== transition.requiredFields.length) {
      modified = true;
      return { ...transition, requiredFields: validRequired };
    }
    return transition;
  });

  return {
    workflow: modified ? { ...workflow, stages, transitions } : workflow,
    modified,
  };
}
