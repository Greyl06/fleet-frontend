export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'date'
  | 'time'
  | 'select'
  | 'radio'
  | 'lookup'
  | 'entity_lookup'
  | 'checkbox'
  | 'signature'
  | 'notice'
  | 'heading'
  | 'repeater';

export interface FieldCalculation {
  operation: 'sum' | 'multiply' | 'subtract';
  sourceFields: string[];
}

export interface FieldAutoFill {
  sourceField: string;
  attributeKey: string;
}

export interface FormField {
  id: string;
  key: string;
  type: FieldType;
  label: string;
  section: string;
  required?: boolean;
  placeholder?: string;
  defaultValue?: FormValue;
  options?: Array<{ value: string; label: string }>;
  choiceLayout?: 'horizontal' | 'vertical';
  calculation?: FieldCalculation;
  autoFillFrom?: FieldAutoFill;
  dataSource?:
    | { kind: 'lov'; listCode: string }
    | { kind: 'entity'; entity: 'vehicles'; valueField: 'id'; labelField: 'plateNumber' }
    | { kind: 'entity'; entity: 'drivers'; valueField: 'id'; labelField: 'name' }
    | { kind: 'entity'; entity: 'pins'; valueField: 'id'; labelField: 'pinNumber' }
    | {
        kind: 'entity';
        entity: 'pin_budget_items';
        valueField: 'id';
        labelField: 'description';
        filterByForm?: string;
        filterByGlCategory?: string;
        filterByKeyword?: string;
        dependsOnField?: string;
        costField?: string;
        overBudgetPolicy?: 'warn' | 'block';
      };
  content?: string;
  width?: 'full' | 'half';
  rules?: import('./rules').FieldRule[];
  visibility?: import('./rules').VisibilityCondition;
  requireWhen?: import('./rules').ConditionGroup;
  editableWhen?: import('./rules').ConditionGroup;
  rowFields?: FormField[];
  minRows?: number;
  maxRows?: number;
  /** Repeaters only: how line items render while filling in the form. Defaults to 'table'. */
  repeaterDisplay?: RepeaterDisplay;
  meta?: { reportable?: boolean; pii?: boolean };
}

export type RepeaterDisplay = 'table' | 'cards';

export type FormLayoutMode = 'single_page' | 'wizard' | 'tabs' | 'accordion';

export interface FormLayout {
  mode: FormLayoutMode;
  /** Wizard only: add a final read-only Review & Submit step. Defaults to true. */
  showReviewStep?: boolean;
  /** Wizard only: show the progress stepper header. Defaults to true. */
  showProgress?: boolean;
}

export interface FormSection {
  id: string;
  title: string;
  description?: string;
  columnSpan?: 'full' | 'half';
  styleVariant?: 'default' | 'shaded' | 'accent';
  badgeText?: string;
  /** Step / tab / panel group name. Sections sharing a name render together. */
  step?: string;
  rules?: Array<Pick<import('./rules').FieldRule, 'when' | 'show'>>;
  visibility?: import('./rules').VisibilityCondition;
  fields: FormField[];
}

export interface FormDefinition {
  key: string;
  name: string;
  version: number;
  versionName?: string;
  status: 'draft' | 'published' | 'archived';
  /** Presentation template for the fill-in page. Undefined renders as a single page. */
  layout?: FormLayout;
  sections: FormSection[];
}

export type SystemStatusCategory = string;

export type StageFieldPermission = 'edit' | 'read' | 'hidden';

export interface WorkflowStage {
  id: string;
  label: string;
  statusCategory: SystemStatusCategory;
  approverScope?: 'any_in_role' | 'department_head' | 'specific_user';
  assignedUserId?: string;
  fieldPermissions?: Record<string, Record<string, StageFieldPermission>>;
}

export type WorkflowNotifyTarget =
  'requestor' | 'department_head' | 'target_stage_roles' | 'assigned_user';

export interface WorkflowTransition {
  from: string;
  to: string;
  roles: string[];
  requiredFields?: string[];
  reasonRequired?: boolean;
  action?: string;
  notifyByEmail?: boolean;
  notifyTargets?: WorkflowNotifyTarget[];
  emailSubjectTemplate?: string;
}

export interface FormWorkflow {
  initialStage: string;
  statusListCode?: string;
  stages: WorkflowStage[];
  transitions: WorkflowTransition[];
  cutoff: {
    time: string;
    timezone: string;
    latePolicy: 'flag' | 'flag_and_exception_approval';
    exceptionStage?: string;
  };
}

export type FormValue = string | number | boolean | FormValues[] | null | undefined;
export type FormValues = Record<string, FormValue>;

export interface FormDirectoryItem {
  id: string;
  key: string;
  name: string;
  createdAt?: string;
  updatedAt?: string;
  versionCount: number;
  publishedVersion: number | null;
  publishedVersionName: string | null;
  hasDraft: boolean;
  latestVersion: number;
}
