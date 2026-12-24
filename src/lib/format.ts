/**
 * Formats a stored timestamp as a date and time in the interface language,
 * such as "Dec 24, 2026, 10:30 AM" or "24 dic 2026, 10:30".
 */
export function formatDateTime(isoTimestamp: string, language: string): string {
  return new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(isoTimestamp));
}
