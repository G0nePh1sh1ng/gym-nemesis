/** Calendar helpers. Weeks run Monday to Sunday and are keyed by their Monday. */

const DAY_MS = 86_400_000;

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** The calendar day an instant falls on in the lifter's own time zone. */
export function localDay(instant: Date, timeZone: string): string {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(instant);
  const part = (type: string) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function toUtc(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

export function addDays(day: string, days: number): string {
  return new Date(toUtc(day) + days * DAY_MS).toISOString().slice(0, 10);
}

export function addWeeks(week: string, weeks: number): string {
  return addDays(week, weeks * 7);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

export function weekOf(day: string): string {
  const weekday = (new Date(toUtc(day)).getUTCDay() + 6) % 7;
  return addDays(day, -weekday);
}

/** A week belongs to the month and year that hold its Thursday, as in ISO 8601. */
export function monthOf(week: string): string {
  return addDays(week, 3).slice(0, 7);
}

export function yearOf(week: string): string {
  return addDays(week, 3).slice(0, 4);
}

export function weekLabel(week: string): string {
  const format = (day: string) =>
    new Date(toUtc(day)).toLocaleDateString("en", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  return `${format(week)} to ${format(addDays(week, 6))}`;
}

export function dayLabel(day: string): string {
  return new Date(toUtc(day)).toLocaleDateString("en", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function monthLabel(month: string): string {
  return new Date(toUtc(`${month}-01`)).toLocaleDateString("en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
