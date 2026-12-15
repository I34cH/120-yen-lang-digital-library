// RFC-4180 CSV cell escaper with spreadsheet formula-injection neutralization
// (prefixes cells starting with =, +, -, @, tab, or CR with a single quote).
export function escapeCsvCell(value) {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
