import type { FormDefinition, FormField, StageFieldPermission, WorkflowStage } from './types';
import { sectionAccessKey } from './rules';
import type { StagePermissions } from './rules';

const STRICT_FIELD_ACCESS_ROLES = new Set(['department_requester', 'procurement', 'driver']);

export type PermissionSource = 'explicit' | 'section' | 'role_default';

export interface ResolvedPermission {
  access: StageFieldPermission;
  source: PermissionSource;
}

export function roleDefaultFieldAccess(
  role: string,
  defaultField?: StageFieldPermission,
): StageFieldPermission {
  return defaultField ?? (STRICT_FIELD_ACCESS_ROLES.has(role) ? 'hidden' : 'read');
}

/**
 * Resolves effective access per section/field path and records where it came from.
 * Order for a field: its explicit value, else its section's explicit value, else the role default.
 * The section value is also a ceiling: a field can never exceed it.
 */
export function resolvePermissionsForRole(
  definition: FormDefinition,
  stage: WorkflowStage,
  role: string,
  defaultField?: StageFieldPermission,
): Record<string, ResolvedPermission> {
  const resolved: Record<string, ResolvedPermission> = {};
  const roleDefault = roleDefaultFieldAccess(role, defaultField);
  const visit = (
    fields: FormField[],
    ceiling: StageFieldPermission,
    inherited: StageFieldPermission | undefined,
    prefix = '',
  ) => {
    fields.forEach((field) => {
      const path = prefix ? `${prefix}.${field.key}` : field.key;
      const explicit = stage.fieldPermissions?.[path]?.[role];
      const source: PermissionSource = explicit
        ? 'explicit'
        : inherited
          ? 'section'
          : 'role_default';
      const access = explicit ?? inherited ?? roleDefault;
      const capped =
        ceiling === 'hidden' || access === 'hidden'
          ? 'hidden'
          : ceiling === 'read'
            ? 'read'
            : access;
      resolved[path] = { access: capped, source };
      visit(field.rowFields ?? [], capped === 'hidden' ? 'hidden' : ceiling, inherited, path);
    });
  };
  definition.sections.forEach((section) => {
    const key = sectionAccessKey(section.id);
    const explicit = stage.fieldPermissions?.[key]?.[role];
    const ceiling = explicit ?? 'edit';
    resolved[key] = { access: ceiling, source: explicit ? 'explicit' : 'role_default' };
    visit(section.fields, ceiling, explicit);
  });
  return resolved;
}

export function stagePermissionsForRole(
  definition: FormDefinition,
  stage: WorkflowStage,
  role: string,
  defaultField?: StageFieldPermission,
): StagePermissions {
  return Object.fromEntries(
    Object.entries(resolvePermissionsForRole(definition, stage, role, defaultField)).map(
      ([path, { access }]) => [path, access],
    ),
  );
}

export function projectFormForRoleStage(
  definition: FormDefinition,
  stage: WorkflowStage,
  role: string,
): { definition: FormDefinition; fieldAccess: Record<string, 'read' | 'edit'> } {
  const fieldAccess: Record<string, 'read' | 'edit'> = {};
  const permissions = stagePermissionsForRole(definition, stage, role);
  const projectFields = (fields: FormField[], prefix = ''): FormField[] =>
    fields.flatMap((field) => {
      const path = prefix ? `${prefix}.${field.key}` : field.key;
      const permission = permissions[path];
      if (permission === 'hidden') {
        return [];
      }
      fieldAccess[path] = permission === 'edit' ? 'edit' : 'read';
      return [
        {
          ...field,
          ...(field.rowFields ? { rowFields: projectFields(field.rowFields, path) } : {}),
        },
      ];
    });

  return {
    definition: {
      ...definition,
      sections: definition.sections.map((section) => ({
        ...section,
        fields: projectFields(section.fields),
      })),
    },
    fieldAccess,
  };
}
