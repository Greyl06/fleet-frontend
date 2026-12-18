import type { FormDefinition, FormField, FormValues, StageFieldPermission } from './types';
import { computeCalculatedFieldValue } from './calculations';

export type RuleOperator =
  | 'eq'
  | 'neq'
  | 'in'
  | 'not_in'
  | 'exists'
  | 'is_empty'
  | 'is_not_empty'
  | 'equals'
  | 'notEquals'
  | 'notIn'
  | 'isEmpty'
  | 'isNotEmpty';

export function normalizeRuleOperator(operator: RuleOperator): RuleOperator {
  switch (operator) {
    case 'equals':
      return 'eq';
    case 'notEquals':
      return 'neq';
    case 'notIn':
      return 'not_in';
    case 'isEmpty':
      return 'is_empty';
    case 'isNotEmpty':
      return 'is_not_empty';
    default:
      return operator;
  }
}

export interface RuleCondition {
  field: string;
  operator: RuleOperator;
  value?: string | number | boolean | Array<string | number>;
}

export interface FieldRule {
  when: RuleCondition;
  show?: boolean;
  required?: boolean;
  enabled?: boolean;
}

export interface ConditionGroup {
  match: 'all' | 'any';
  conditions: ConditionExpression[];
}

export type ConditionExpression = RuleCondition | ConditionGroup;

export interface VisibilityCondition extends ConditionGroup {
  mode: 'show_when' | 'hide_when';
}

export interface ConditionalNode {
  rules?: FieldRule[];
  visibility?: VisibilityCondition;
  required?: boolean;
  requireWhen?: ConditionGroup;
  editableWhen?: ConditionGroup;
}

export const MAX_CONDITION_DEPTH = 5;
export const MAX_CONDITIONS = 100;
export const sectionAccessKey = (id: string) => `@section:${id}`;

export function isEmptyValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  );
}

export function conditionLeaves(expression: ConditionExpression): RuleCondition[] {
  return 'conditions' in expression ? expression.conditions.flatMap(conditionLeaves) : [expression];
}

export function evaluateCondition(condition: ConditionExpression, values: FormValues): boolean {
  if ('conditions' in condition) {
    return (
      condition.conditions.length > 0 &&
      (condition.match === 'all'
        ? condition.conditions.every((child) => evaluateCondition(child, values))
        : condition.conditions.some((child) => evaluateCondition(child, values)))
    );
  }
  const actual = values[condition.field];
  switch (normalizeRuleOperator(condition.operator)) {
    case 'eq':
      return actual === condition.value;
    case 'neq':
      return actual !== condition.value;
    case 'in':
      return Array.isArray(condition.value) && condition.value.includes(actual as string | number);
    case 'not_in':
      return Array.isArray(condition.value) && !condition.value.includes(actual as string | number);
    case 'exists':
    case 'is_not_empty':
      return !isEmptyValue(actual);
    case 'is_empty':
      return isEmptyValue(actual);
    default:
      return false;
  }
}

export function getFieldState(rules: FieldRule[] = [], values: FormValues, required = false) {
  return rules.reduce(
    (state, rule) => {
      if (!evaluateCondition(rule.when, values)) return state;
      return {
        visible: rule.show ?? state.visible,
        required: rule.required ?? state.required,
        enabled: rule.enabled ?? state.enabled,
      };
    },
    { visible: !rules.some((rule) => rule.show === true), required, enabled: true },
  );
}

export function getNodeState(node: ConditionalNode, values: FormValues) {
  const state = getFieldState(node.rules, values, node.required);
  if (node.visibility) {
    const matches = evaluateCondition(node.visibility, values);
    state.visible = node.visibility.mode === 'show_when' ? matches : !matches;
  }
  if (node.requireWhen) state.required = evaluateCondition(node.requireWhen, values);
  if (node.editableWhen)
    state.enabled = state.enabled && evaluateCondition(node.editableWhen, values);
  return state;
}

export interface EvaluationTrace {
  layer: 'stage' | 'parent' | 'condition' | 'validation';
  message: string;
}

export interface EvaluatedNode {
  visible: boolean;
  enabled: boolean;
  required: boolean;
  access: StageFieldPermission;
  trace: EvaluationTrace[];
}

export interface FormEvaluation {
  sections: Record<string, EvaluatedNode>;
  fields: Record<string, EvaluatedNode>;
  errors: Array<{ path: string; message: string }>;
  submissionValues: FormValues;
}

export type StagePermissions = Record<string, StageFieldPermission>;

export function evaluateFormState(
  schema: FormDefinition,
  formValues: FormValues,
  stagePermissions?: StagePermissions,
): FormEvaluation {
  const result: FormEvaluation = { sections: {}, fields: {}, errors: [], submissionValues: {} };
  const resolve = (
    node: ConditionalNode,
    values: FormValues,
    access: StageFieldPermission,
    parent?: EvaluatedNode,
  ): EvaluatedNode => {
    const local = getNodeState(node, values);
    const visible = access !== 'hidden' && parent?.visible !== false && local.visible;
    const enabled = visible && access === 'edit' && parent?.enabled !== false && local.enabled;
    const trace: EvaluationTrace[] = [{ layer: 'stage', message: `Stage access: ${access}.` }];
    if (parent)
      trace.push({
        layer: 'parent',
        message: parent.visible
          ? parent.enabled
            ? 'Parent is visible and permits editing.'
            : 'Parent permits viewing only.'
          : 'Parent is hidden; descendants are hidden.',
      });
    const expressions = [
      ...(node.visibility ? [node.visibility] : []),
      ...(node.rules ?? []).map((rule) => rule.when),
      ...(node.requireWhen ? [node.requireWhen] : []),
      ...(node.editableWhen ? [node.editableWhen] : []),
    ];
    expressions.forEach((expression, index) => {
      trace.push({
        layer: 'condition',
        message: `Condition ${index + 1} (${conditionLeaves(expression)
          .map((condition) => `${condition.field} ${condition.operator}`)
          .join(', ')}): ${evaluateCondition(expression, values) ? 'matched' : 'not matched'}.`,
      });
    });
    trace.push({
      layer: 'condition',
      message: `Conditional visibility: ${local.visible ? 'visible' : 'hidden'}.`,
    });
    const required = enabled && local.required;
    trace.push({
      layer: 'validation',
      message: required
        ? 'Required while editable and visible.'
        : 'No required check for this state.',
    });
    return { visible, enabled, required, access, trace };
  };
  const visit = (
    fields: FormField[],
    values: FormValues,
    ruleValues: FormValues,
    parent: EvaluatedNode,
    prefix = '',
    permissionPrefix = '',
    labelPrefix = '',
  ): FormValues => {
    const submitted: FormValues = {};
    for (const field of fields) {
      const path = `${prefix}${field.key}`;
      const permissionPath = `${permissionPrefix}${field.key}`;
      const access =
        stagePermissions === undefined ? 'edit' : (stagePermissions[permissionPath] ?? 'hidden');
      const state = resolve(field, ruleValues, access, parent);
      result.fields[path] = state;
      const value = values[field.key];
      const label = `${labelPrefix}${field.label}`;
      const error = (message: string) => result.errors.push({ path, message });
      if (field.type === 'repeater') {
        const rows = Array.isArray(value) ? value : [];
        if (state.visible && state.enabled) {
          const min = field.minRows ?? (state.required ? 1 : 0);
          if (rows.length < min)
            error(`${label} requires at least ${min} row${min === 1 ? '' : 's'}.`);
          if (field.maxRows !== undefined && rows.length > field.maxRows)
            error(`${label} allows at most ${field.maxRows} rows.`);
        }
        // A repeater's read permission controls row structure, not explicit child edit grants.
        const rowParent = {
          ...state,
          enabled: parent.enabled && getNodeState(field, ruleValues).enabled,
        };
        const projectedRows = rows.map((row, index) =>
          visit(
            field.rowFields ?? [],
            row,
            { ...ruleValues, ...row },
            rowParent,
            `${path}[${index}].`,
            `${permissionPath}.`,
            `${label} row ${index + 1}: `,
          ),
        );
        if (state.visible && Object.hasOwn(values, field.key)) submitted[field.key] = projectedRows;
        continue;
      }
      if (!state.visible || field.type === 'notice' || field.type === 'heading') continue;
      const isCalculated =
        field.type === 'number' && Boolean(field.calculation?.sourceFields?.length);
      const effectiveValue = isCalculated
        ? computeCalculatedFieldValue(
            field.calculation!.operation,
            field.calculation!.sourceFields,
            { ...ruleValues, ...submitted },
          )
        : value;
      if (isCalculated) {
        state.enabled = false;
        state.required = false;
      }
      if (
        state.required &&
        (isEmptyValue(effectiveValue) || (field.type === 'checkbox' && effectiveValue === false))
      )
        error(`${label} is required.`);
      if (
        state.enabled &&
        field.type === 'entity_lookup' &&
        !isEmptyValue(effectiveValue) &&
        !(field.options ?? []).some((option) => option.value === effectiveValue)
      )
        error(`${label} must be selected from the available fleet records.`);
      if (isCalculated || Object.hasOwn(values, field.key)) submitted[field.key] = effectiveValue;
    }
    return submitted;
  };
  for (const section of schema.sections) {
    const access = stagePermissions?.[sectionAccessKey(section.id)] ?? 'edit';
    const state = resolve(section, formValues, access);
    result.sections[section.id] = state;
    Object.assign(result.submissionValues, visit(section.fields, formValues, formValues, state));
  }
  return result;
}

export function withoutVisibilityEffects(rules: FieldRule[] = []): FieldRule[] {
  return rules.flatMap((rule) => {
    if (rule.required === undefined && rule.enabled === undefined) return [];
    const remaining = { ...rule };
    delete remaining.show;
    return [remaining];
  });
}

const NEGATED_OPERATORS: Partial<Record<RuleOperator, RuleOperator>> = {
  eq: 'neq',
  neq: 'eq',
  in: 'not_in',
  not_in: 'in',
  exists: 'is_empty',
  is_not_empty: 'is_empty',
  is_empty: 'is_not_empty',
};

/** Logical NOT of an expression (De Morgan for groups). Undefined when no exact negation exists. */
export function negateCondition(expression: ConditionExpression): ConditionExpression | undefined {
  if ('conditions' in expression) {
    // An empty group is false, and so would be its "negation": no exact inverse.
    if (expression.conditions.length === 0) return undefined;
    const children = expression.conditions.map(negateCondition);
    if (children.some((child) => child === undefined)) return undefined;
    return {
      match: expression.match === 'all' ? 'any' : 'all',
      conditions: children as ConditionExpression[],
    };
  }
  const operator = NEGATED_OPERATORS[normalizeRuleOperator(expression.operator)];
  if (!operator) return undefined;
  if (['in', 'not_in'].includes(operator) && !Array.isArray(expression.value)) return undefined;
  return { ...expression, operator };
}

export type RequirementMode = 'no' | 'always' | 'when';

export function requirementMode(node: ConditionalNode): RequirementMode {
  // requireWhen overrides the base flag in getNodeState, so it wins here too.
  return node.requireWhen ? 'when' : node.required ? 'always' : 'no';
}

export type LegacyEffectUpdates = Pick<
  ConditionalNode,
  'rules' | 'required' | 'requireWhen' | 'editableWhen'
>;

export function hasLegacyEffects(node: ConditionalNode): boolean {
  return (node.rules ?? []).some(
    (rule) => rule.required !== undefined || rule.enabled !== undefined,
  );
}

/**
 * Rewrites legacy ordered `rules[]` required/enabled effects into `requireWhen` / `editableWhen`
 * with identical evaluation results. Refuses (ok: false) when the result depends on rule order.
 */
export function convertLegacyEffects(
  node: ConditionalNode,
): { ok: true; updates: LegacyEffectUpdates } | { ok: false; reason: string } {
  const rules = node.rules ?? [];
  if (rules.some((rule) => rule.show !== undefined))
    return { ok: false, reason: 'Replace the legacy visibility rules first.' };
  const updates: LegacyEffectUpdates = {
    rules: undefined,
    required: node.required,
    requireWhen: node.requireWhen,
    editableWhen: node.editableWhen,
  };
  const negateAll = (items: FieldRule[]) => {
    const negated = items.map((rule) => negateCondition(rule.when));
    return negated.some((item) => item === undefined)
      ? undefined
      : (negated as ConditionExpression[]);
  };

  // An existing requireWhen already overrides every legacy required effect, so those are dead.
  const requiredRules = rules.filter((rule) => rule.required !== undefined);
  if (!node.requireWhen && requiredRules.length > 0) {
    if (requiredRules.every((rule) => rule.required === true)) {
      if (!node.required)
        updates.requireWhen = { match: 'any', conditions: requiredRules.map((rule) => rule.when) };
    } else if (requiredRules.every((rule) => rule.required === false)) {
      if (node.required) {
        const negated = negateAll(requiredRules);
        if (!negated)
          return { ok: false, reason: 'A required rule uses a condition that cannot be inverted.' };
        updates.required = false;
        updates.requireWhen = { match: 'all', conditions: negated };
      }
    } else {
      return {
        ok: false,
        reason:
          'Some rules require this field and others make it optional, so the result depends on rule order. Recreate them as one "Required only when" group.',
      };
    }
  }

  // enabled starts true: an "enabled" rule only matters when it follows a "disabled" rule.
  const enabledRules = rules.filter((rule) => rule.enabled !== undefined);
  if (
    enabledRules.some(
      (rule, index) =>
        rule.enabled === true &&
        enabledRules.slice(0, index).some((previous) => previous.enabled === false),
    )
  )
    return {
      ok: false,
      reason:
        'A rule re-enables editing after another disables it, so the result depends on rule order. Recreate them as one "Restrict editing" group.',
    };
  const disabling = enabledRules.filter((rule) => rule.enabled === false);
  if (disabling.length > 0) {
    const negated = negateAll(disabling);
    if (!negated)
      return { ok: false, reason: 'An editability rule uses a condition that cannot be inverted.' };
    updates.editableWhen = {
      match: 'all',
      conditions: [...(node.editableWhen ? [node.editableWhen] : []), ...negated],
    };
  }
  return { ok: true, updates };
}

export function visibilityFingerprint(node: ConditionalNode): string | undefined {
  const expressionKey = (expression: ConditionExpression): string => {
    if ('conditions' in expression) {
      const children = [...new Set(expression.conditions.map(expressionKey))].sort();
      return children.length === 1 ? children[0] : JSON.stringify([expression.match, children]);
    }
    const operator = normalizeRuleOperator(expression.operator);
    const value = Array.isArray(expression.value)
      ? [...new Set(expression.value.map((item) => JSON.stringify(item)))].sort()
      : expression.value;
    return JSON.stringify([expression.field, operator, value]);
  };
  if (node.visibility)
    return JSON.stringify([node.visibility.mode, expressionKey(node.visibility)]);
  const effects = node.rules?.filter((rule) => rule.show !== undefined) ?? [];
  if (effects.length === 0) return undefined;
  const show = effects[0].show;
  if (effects.every((rule) => rule.show === show))
    return JSON.stringify([
      show ? 'show_when' : 'hide_when',
      expressionKey({ match: 'any', conditions: effects.map((rule) => rule.when) }),
    ]);
  return JSON.stringify(effects.map((rule) => [rule.show, expressionKey(rule.when)]));
}
