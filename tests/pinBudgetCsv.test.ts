import { describe, expect, it } from 'vitest';
import { parsePinBudgetCsv, serializePinBudgetCsv } from '@/features/maintenance/pinBudgetCsv';

describe('PIN budget CSV import/export', () => {
  it('round-trips canonical PIN budget CSV rows', () => {
    const csv = serializePinBudgetCsv([
      {
        budgetId: 'BUDGET06',
        budgetType: 'Initial Budget',
        description: 'Vehicle - Commuter Van',
        quantity: 3,
        uom: 'unit',
        noOfDays: 2,
        unitCost: 12500,
        totalCost: 75000,
        remarks: 'BH Team - Van',
        glNumber: '504010',
        glCategory: 'Rentals',
        forms: 'TSRF',
      },
    ]);

    const parsed = parsePinBudgetCsv(csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toEqual([
      {
        budgetId: 'BUDGET06',
        budgetType: 'Initial Budget',
        description: 'Vehicle - Commuter Van',
        quantity: 3,
        uom: 'unit',
        noOfDays: 2,
        unitCost: 12500,
        remarks: 'BH Team - Van',
        glNumber: '504010',
        glCategory: 'Rentals',
        forms: 'TSRF',
      },
    ]);
  });

  it('parses spreadsheet headers with comma-formatted and negative unit costs', () => {
    const csv = [
      'Budget ID,Budget Type,Items/Description,Quantity,UOM,No. of Days,Unit Cost,Total Cost,Remarks,GL Number,GL Category,FORMS',
      'BUDGET06,Initial Budget,Vehicle - Commuter Van,3,unit,2,"12,500.00","75,000.00",BH Team - Van,504010,Rentals,TSRF',
      'VAR02,Cost Reallocation,Airfare,2,pax,2,"-2,500.00","-10,000.00",Reallocation,504047,Transportation/Travel/Delivery Expense,TAF',
    ].join('\r\n');

    const parsed = parsePinBudgetCsv(csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].unitCost).toBe(12500);
    expect(parsed.rows[1].unitCost).toBe(-2500);
  });

  it('rejects duplicate Budget IDs and invalid numeric cells without partial rows', () => {
    const csv = [
      'budget_id,budget_type,description,quantity,uom,no_of_days,unit_cost,forms',
      'BUDGET01,Initial Budget,Item A,2,pax,1,500,TSRF',
      'budget01,Initial Budget,Item B,1,pax,1,500,TSRF',
      'BUDGET02,Initial Budget,Item C,bad,pax,1,500,TSRF',
    ].join('\n');

    const parsed = parsePinBudgetCsv(csv);
    expect(parsed.rows).toEqual([]);
    expect(parsed.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 3, message: 'Duplicate Budget ID "budget01" in CSV.' }),
        expect.objectContaining({ row: 4, message: 'Invalid numeric value "bad".' }),
      ]),
    );
  });

  it('rejects duplicate line items within the same Budget Type + FORMS while allowing variations', () => {
    const duplicateCsv = [
      'budget_id,budget_type,description,quantity,uom,no_of_days,unit_cost,forms',
      'BUDGET01,Initial Budget,Fuel Allowance,1,lot,1,2000,TSRF',
      'BUDGET02,Initial Budget,  fuel   allowance ,1,lot,1,2000,tsrf',
    ].join('\n');

    const dupResult = parsePinBudgetCsv(duplicateCsv);
    expect(dupResult.rows).toEqual([]);
    expect(dupResult.errors).toEqual([
      {
        row: 3,
        message: '"fuel   allowance" is already added under Initial Budget (tsrf) as BUDGET01.',
      },
    ]);

    const variationCsv = [
      'budget_id,budget_type,description,quantity,uom,no_of_days,unit_cost,forms',
      'BUDGET01,Initial Budget,Fuel Allowance,1,lot,1,2000,TSRF',
      'VAR01,Budget Addition,Fuel Allowance,1,lot,1,1500,TSRF',
      'BUDGET02,Initial Budget,Fuel Allowance,1,lot,1,1000,RFCA',
    ].join('\n');

    const varResult = parsePinBudgetCsv(variationCsv);
    expect(varResult.errors).toEqual([]);
    expect(varResult.rows).toHaveLength(3);
  });
});
