export type PinStatus = 'active' | 'inactive';

export interface PinBudgetItem {
  id: string;
  pinId: string;
  budgetId: string;
  budgetType: string;
  description: string;
  quantity: number;
  uom: string;
  noOfDays: number;
  unitCost: number;
  totalCost: number;
  pendingCost?: number;
  deductedCost?: number;
  remainingBudget?: number;
  remarks: string;
  glNumber: string;
  glCategory: string;
  forms: string;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface PinBudgetItemFormData {
  budgetId: string;
  budgetType: string;
  description: string;
  quantity: number;
  uom: string;
  noOfDays: number;
  unitCost: number;
  remarks: string;
  glNumber: string;
  glCategory: string;
  forms: string;
}

export interface ProjectPin {
  id: string;
  pinNumber: string;
  projectName: string;
  poNumber?: string;
  projectDuration?: string;
  totalBudget: number;
  pendingBudget?: number;
  deductedBudget?: number;
  remainingBudget?: number;
  status: PinStatus;
  itemCount: number;
  tsrfItemCount: number;
  items?: PinBudgetItem[];
  createdAt?: string;
  updatedAt?: string;
}

export interface PinFormData {
  pinNumber: string;
  projectName: string;
  poNumber?: string;
  projectDuration?: string;
  status: PinStatus;
  items: PinBudgetItemFormData[];
}

export type PinChargeState = 'pending' | 'deducted' | 'released';
export type OverBudgetPolicy = 'warn' | 'block';

export interface PinBudgetCharge {
  id: string;
  submissionId: string;
  submissionNumber: string;
  formKey: string;
  formName: string;
  fieldKey: string;
  pinBudgetItemId: string;
  budgetId: string;
  itemDescription: string;
  amount: number;
  chargeState: PinChargeState;
  overBudgetPolicy: OverBudgetPolicy;
  submissionStatus: string;
  stage: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export const BUDGET_TYPE_PRESETS = [
  'Initial Budget',
  'Budget Addition',
  'Cost Reallocation',
  'Scope Change',
] as const;

export const UOM_PRESETS = [
  'pax',
  'unit',
  'lot',
  'pc',
  'gal',
  'meter',
  'set',
  'trip',
  'day',
] as const;

export const FORMS_PRESETS = ['TSRF', 'MRF', 'RFCA', 'ADMN', 'PR/MWF', 'PR', 'TAF'] as const;

export const GL_CATEGORY_PRESETS = [
  'Salaries and Wages',
  'Utilities',
  'Miscellaneous',
  'Rentals',
  'Supplies & Materials',
  'Local Warehouses & Other Related Exp',
  'Meals',
  'Transportation/Travel/Delivery Expense',
  'Production Materials',
  'Subcon Services',
] as const;
