// =============================================================================
// create_file safety. The agent can be steered by page text, so the files it
// offers for download must not be ones the OS will execute or render as active
// content when the user double-clicks them (.bat, .command, .js, .html, .svg…).
// Only plain-text formats on this allowlist keep their extension; anything else
// gets ".txt" appended, so "report.bat" downloads as "report.bat.txt".
// =============================================================================

const TEXT_MIME: Record<string, string> = {
  txt: 'text/plain',
  log: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  json: 'application/json',
  jsonl: 'application/json',
  yaml: 'text/yaml',
  yml: 'text/yaml',
  toml: 'text/plain',
  ini: 'text/plain',
  cfg: 'text/plain',
  conf: 'text/plain',
  sql: 'text/plain',
  css: 'text/css',
  rst: 'text/plain',
  adoc: 'text/plain',
  tex: 'text/plain',
  srt: 'text/plain',
  vtt: 'text/vtt',
};

/** Extensions create_file may produce as-is. */
export const SAFE_TEXT_EXTENSIONS: ReadonlySet<string> = new Set(Object.keys(TEXT_MIME));

export function fileExtension(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? filename;
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

/**
 * Make a model-supplied filename safe to offer for download: no path parts or
 * reserved characters, no trailing dots/spaces (Windows drops them, turning
 * "x.bat." into "x.bat"), no leading dots, and an allowlisted text extension.
 * Returns '' when nothing usable is left.
 */
export function safeTextFilename(raw: string): string {
  let name = raw
    .replace(/[\\/]/g, '_')
    .replace(/[<>:"|?*\x00-\x1F\x7F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .replace(/^[. ]+/, '');
  if (!name) return '';
  if (name.length > 120) {
    const ext = fileExtension(name);
    name = name.slice(0, 120 - (ext ? ext.length + 1 : 0)).replace(/[. ]+$/, '') + (ext ? `.${ext}` : '');
  }
  const ext = fileExtension(name);
  if (!SAFE_TEXT_EXTENSIONS.has(ext)) name = `${name}.txt`;
  return name;
}

export function mimeTypeForTextFile(filename: string): string {
  return TEXT_MIME[fileExtension(filename)] ?? 'text/plain';
}

/** A plain (possibly signed) number: never a formula, so left as typed. */
const PLAIN_NUMBER = /^[+-]?\d[\d,]*(\.\d+)?%?$/;

/**
 * One CSV cell. Spreadsheet apps run a cell starting with = + - @ (or a tab /
 * carriage return) as a formula, which can call out to the network or launch
 * programs. Cell text here comes from the model and the pages it read, so such
 * cells get a leading apostrophe and are shown as text. Plain numbers
 * (including negatives) are left alone.
 */
export function csvCell(value: string): string {
  const risky = /^[=+\-@\t\r]/.test(value) && !PLAIN_NUMBER.test(value);
  const v = risky ? `'${value}` : value;
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function toCsv(columns: string[], rows: string[][]): string {
  return [columns, ...rows].map((r) => r.map((c) => csvCell(c ?? '')).join(',')).join('\r\n');
}

/**
 * Neutralise formula cells in delimited text the agent wrote as a whole file
 * (create_file with .csv / .tsv). Walks the text cell by cell, respecting
 * quoted cells, and prefixes a risky cell's content with an apostrophe.
 */
export function neutralizeDelimitedText(content: string, delimiter: ',' | '\t'): string {
  let out = '';
  let i = 0;
  const n = content.length;
  while (i < n) {
    // At the start of a cell.
    if (content[i] === '"') {
      let j = i + 1;
      while (j < n) {
        if (content[j] === '"') {
          if (content[j + 1] === '"') j += 2;
          else break;
        } else j++;
      }
      const inner = content.slice(i + 1, j);
      out += `"${/^[=+\-@\t\r]/.test(inner) && !PLAIN_NUMBER.test(inner) ? "'" : ''}${inner}"`;
      i = Math.min(j + 1, n);
    } else {
      let j = i;
      while (j < n && content[j] !== delimiter && content[j] !== '\n' && content[j] !== '\r') j++;
      const cell = content.slice(i, j);
      out += /^[=+\-@]/.test(cell) && !PLAIN_NUMBER.test(cell) ? `'${cell}` : cell;
      i = j;
    }
    // Copy through to the next cell start (anything after a closing quote, then the separator).
    while (i < n && content[i] !== delimiter && content[i] !== '\n' && content[i] !== '\r') out += content[i++];
    while (i < n && (content[i] === '\n' || content[i] === '\r')) out += content[i++];
    if (i < n && content[i] === delimiter) out += content[i++];
  }
  return out;
}

/** create_file content, made safe for the format its filename implies. */
export function safeTextFileContent(filename: string, content: string): string {
  const ext = fileExtension(filename);
  if (ext === 'csv') return neutralizeDelimitedText(content, ',');
  if (ext === 'tsv') return neutralizeDelimitedText(content, '\t');
  return content;
}
