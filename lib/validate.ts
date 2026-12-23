// Input checks for the dashboard API. Each helper returns the cleaned value,
// or throws a ValidationError whose message is safe to show the user.

export class ValidationError extends Error {}

const RECURRENCES = ["none", "daily", "weekly", "monthly", "yearly", "custom"] as const;
const UNITS = ["days", "weeks", "months", "years"] as const;

export function requiredText(value: unknown, field: string, max: number): string {
  if (typeof value !== "string" || !value.trim()) throw new ValidationError(`${field} is required`);
  const v = value.trim();
  if (v.length > max) throw new ValidationError(`${field} must be ${max} characters or fewer`);
  return v;
}

export function optionalText(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new ValidationError(`${field} must be text`);
  const v = value.trim();
  if (!v) return null;
  if (v.length > max) throw new ValidationError(`${field} must be ${max} characters or fewer`);
  return v;
}

export function optionalPrice(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1e12) {
    throw new ValidationError("Purchase price must be a number of 0 or more");
  }
  return Math.round(n * 100) / 100;
}

export function isoDate(value: unknown, field = "Due date"): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ValidationError(`${field} must be a date`);
  }
  const d = new Date(value + "T00:00:00Z");
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw new ValidationError(`${field} must be a real date`);
  }
  return value;
}

export function recurrence(value: unknown): (typeof RECURRENCES)[number] {
  if (value === undefined) return "none";
  if (typeof value === "string" && (RECURRENCES as readonly string[]).includes(value)) {
    return value as (typeof RECURRENCES)[number];
  }
  throw new ValidationError("Repeat setting is not recognised");
}

export function recurrenceUnit(value: unknown): (typeof UNITS)[number] {
  if (value === undefined) return "years";
  if (typeof value === "string" && (UNITS as readonly string[]).includes(value)) {
    return value as (typeof UNITS)[number];
  }
  throw new ValidationError("Repeat unit is not recognised");
}

export function recurrenceValue(value: unknown): number {
  if (value === undefined) return 1;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 120) {
    throw new ValidationError("Repeat interval must be a whole number from 1 to 120");
  }
  return value;
}

export function noticeDays(value: unknown): number[] {
  if (value === undefined || value === null) return [7, 1];
  if (!Array.isArray(value) || value.length > 10) {
    throw new ValidationError("Reminder days must be a short list of numbers");
  }
  const days = value.map((d) => {
    if (typeof d !== "number" || !Number.isInteger(d) || d < 0 || d > 365) {
      throw new ValidationError("Reminder days must be whole numbers from 0 to 365");
    }
    return d;
  });
  const unique = Array.from(new Set(days)).sort((a, b) => b - a);
  return unique.length ? unique : [7, 1];
}

/** Reads a JSON body, rejecting anything that is not a plain object. */
export async function readJsonObject(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new ValidationError("Request body must be JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError("Request body must be a JSON object");
  }
  return body as Record<string, unknown>;
}
