/**
 * Formats a Date or ISO string as DD-MM-YYYY per Section 5.
 */
export function formatDateDDMMYYYY(dateInput: Date | string): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid date provided');
  }
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
}

/**
 * Computes Indian Financial Year label (April to March), e.g., "2026-27".
 */
export function getIndianFinancialYear(date: Date = new Date()): string {
  const month = date.getMonth() + 1; // 1..12
  const year = date.getFullYear();
  const startYear = month >= 4 ? year : year - 1;
  const endYearShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endYearShort}`;
}
