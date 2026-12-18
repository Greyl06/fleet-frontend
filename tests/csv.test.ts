import { describe, expect, it } from 'vitest';
import { csvCell, parseCsvRecords, restoreGuardedText, toCsv } from '../src/lib/csv';
import {
  parseReferenceDataCsv,
  serializeReferenceDataCsv,
} from '../src/features/maintenance/referenceDataCsv';
import type { LovAttribute } from '../src/features/lov';

describe('csvCell', () => {
  it('neutralises text a spreadsheet would run as a formula', () => {
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe(`"'=HYPERLINK(""http://x"",""y"")"`);
    expect(csvCell('+1-555')).toBe("'+1-555");
    expect(csvCell('-cmd')).toBe("'-cmd");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('  =1+1')).toBe("'  =1+1");
    expect(csvCell('\tTab')).toBe("'\tTab");
  });

  it('leaves ordinary text, numbers and booleans alone', () => {
    expect(csvCell('Fleet Ops')).toBe('Fleet Ops');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell(-42)).toBe('-42');
    expect(csvCell(true)).toBe('true');
    expect(csvCell(null)).toBe('');
    expect(
      toCsv([
        ['a', 1],
        ['b', 2],
      ]),
    ).toBe('a,1\r\nb,2');
  });
});

describe('parseCsvRecords', () => {
  it('parses quoting, CRLF, blank lines and a byte-order mark', () => {
    expect(parseCsvRecords('﻿a,"b,c"\r\n\r\n"d""e",f\n')).toEqual([
      ['a', 'b,c'],
      ['d"e', 'f'],
    ]);
  });

  it('round-trips guarded text exported by this app', () => {
    const values = ['=SUM(A1:A2)', '-left', '@me', 'plain', "'quoted"];
    expect(parseCsvRecords(toCsv([values]))).toEqual([values]);
    expect(restoreGuardedText("'plain")).toBe("'plain");
  });
});

describe('reference data export', () => {
  it('guards formula-like values and imports them back unchanged', () => {
    const attributes: LovAttribute[] = [
      {
        id: 'a',
        listCode: 'VENDORS',
        key: 'notes',
        label: 'Notes',
        type: 'text',
        required: false,
        showInGrid: true,
        sortOrder: 0,
        options: [],
      } as LovAttribute,
    ];
    const csv = serializeReferenceDataCsv(attributes, [
      { code: 'V1', label: '=cmd|"/c calc"!A1', status: 'active', attrs: { notes: '-net' } },
    ]);
    expect(csv).toContain(`"'=cmd|""/c calc""!A1"`);
    const parsed = parseReferenceDataCsv(csv, attributes);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows[0]).toMatchObject({ label: '=cmd|"/c calc"!A1', attrs: { notes: '-net' } });
  });
});
