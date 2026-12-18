/**
 * CSV encoding, parsing and download shared by every export and import in the app.
 *
 * Spreadsheet programs run a cell that starts with =, +, - or @ (or a tab/CR) as a formula,
 * so text taken from user input could execute when someone opens an export. Text cells with
 * such a start get a leading apostrophe, which spreadsheets show as plain text. The same rule
 * is used by the backend report export (fleet-backend src/domain/reporting.ts csvCell).
 * Numbers and booleans are written as they are.
 */
// eslint-disable-next-line no-control-regex -- control characters before a formula still trigger it
const FORMULA_START = /^[\s\u0000-\u001f]*[=+@-]/;
const CONTROL_START = /^[\t\r\n]/;
// eslint-disable-next-line no-control-regex -- mirrors FORMULA_START
const GUARDED = /^'(?=[\s\u0000-\u001f]*[=+@-]|[\t\r\n])/;

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  const safe = FORMULA_START.test(text) || CONTROL_START.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

/** Undoes csvCell's formula guard, so files exported by this app import back unchanged. */
export function restoreGuardedText(value: string): string {
  return GUARDED.test(value) ? value.slice(1) : value;
}

/**
 * Parses CSV text into records (RFC 4180 quoting, CRLF or LF, blank lines skipped, leading
 * byte-order mark ignored). Every field passes through restoreGuardedText.
 */
export function parseCsvRecords(csv: string): string[][] {
  const text = csv.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;
  const endField = () => {
    record.push(restoreGuardedText(field));
    field = '';
  };
  const endRecord = () => {
    if (record.some((value) => value !== '')) records.push(record);
    record = [];
  };

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ',') {
      endField();
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      endField();
      endRecord();
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error('CSV contains an unterminated quoted field.');
  if (field.length > 0 || record.length > 0) {
    endField();
    endRecord();
  }
  return records;
}

/** Saves CSV text as a file in the browser. */
export function downloadCsv(fileName: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
