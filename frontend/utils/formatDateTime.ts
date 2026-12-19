import {
  normalizeTimestamp,
  formatTimestamp,
  type TimestampInput,
  type TimestampUnit,
} from "@shared/timestamp";

/**
 * Placeholder rendered when a timestamp is missing or invalid.
 *
 * Verification and provenance views should render this instead of an empty
 * cell so users can distinguish "no timestamp" from a rendering bug.
 */
export const MISSING_TIMESTAMP_PLACEHOLDER = "—";

/**
 * Shared display options for date/time formatting.
 *
 * All formatters normalize to UTC before formatting so equal instants always
 * produce identical output regardless of the caller's time zone. Locale is
 * resolved from the runtime (user's locale) unless explicitly provided.
 */
export interface DateTimeFormatOptions {
  /** BCP 47 locale tag; defaults to the runtime/user locale. */
  locale?: string;
  /** IANA time zone; defaults to UTC for deterministic output. */
  timeZone?: string;
}

const DEFAULT_TIME_ZONE = "UTC";

function resolveLocale(locale?: string): string | undefined {
  if (locale) {
    return locale;
  }

  if (typeof Intl !== "undefined" && typeof Intl.DateTimeFormat === "function") {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  }

  return undefined;
}

function resolveTimeZone(timeZone?: string): string {
  return timeZone ?? DEFAULT_TIME_ZONE;
}

function normalizeForDisplay(
  value: TimestampInput,
  unit: TimestampUnit,
): Date | null {
  const normalized = normalizeTimestamp(value, unit);

  if (normalized === null) {
    return null;
  }

  const date = normalized instanceof Date ? normalized : new Date(normalized);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

function formatWithOptions(
  value: TimestampInput,
  unit: TimestampUnit,
  options: Intl.DateTimeFormatOptions,
  formatOptions: DateTimeFormatOptions = {},
): string | null {
  const date = normalizeForDisplay(value, unit);

  if (date === null) {
    return null;
  }

  const locale = resolveLocale(formatOptions.locale);
  const timeZone = resolveTimeZone(formatOptions.timeZone);

  try {
    return formatTimestamp(date, {
      ...options,
      timeZone,
    }, locale);
  } catch {
    return null;
  }
}

/**
 * Formats a timestamp as a date only (e.g. "Jan 5, 2024").
 *
 * Returns `null` for invalid, missing, or non-finite input.
 */
export function formatDate(
  value: TimestampInput,
  unit: TimestampUnit = "milliseconds",
  formatOptions: DateTimeFormatOptions = {},
): string | null {
  return formatWithOptions(
    value,
    unit,
    {
      year: "numeric",
      month: "short",
      day: "numeric",
    },
    formatOptions,
  );
}

/**
 * Formats a timestamp as a date and time (e.g. "Jan 5, 2024, 3:04 PM UTC").
 *
 * Returns `null` for invalid, missing, or non-finite input.
 */
export function formatDateTimeWithOptions(
  value: TimestampInput,
  unit: TimestampUnit = "milliseconds",
  formatOptions: DateTimeFormatOptions = {},
): string | null {
  return formatWithOptions(
    value,
    unit,
    {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    },
    formatOptions,
  );
}

/**
 * Formats a timestamp for display, falling back to a safe placeholder when the
 * value is missing or invalid.
 */
export function formatDateTimeOrPlaceholder(
  value: TimestampInput | null | undefined,
  unit: TimestampUnit = "milliseconds",
  formatOptions: DateTimeFormatOptions = {},
  placeholder: string = MISSING_TIMESTAMP_PLACEHOLDER,
): string {
  const formatted = formatDateTimeWithOptions(value as TimestampInput, unit, formatOptions);
  return formatted ?? placeholder;
}

/**
 * Formats a date-only timestamp, falling back to a safe placeholder when the
 * value is missing or invalid.
 */
export function formatDateOrPlaceholder(
  value: TimestampInput | null | undefined,
  unit: TimestampUnit = "milliseconds",
  formatOptions: DateTimeFormatOptions = {},
  placeholder: string = MISSING_TIMESTAMP_PLACEHOLDER,
): string {
  const formatted = formatDate(value as TimestampInput, unit, formatOptions);
  return formatted ?? placeholder;
}

/**
 * Formats an application timestamp for display in the UI.
 *
 * Semantics (aligned with `packages/shared` timestamp helpers):
 * - Accepts a `Date`, an ISO-8601 string, or a numeric epoch value.
 * - Numeric values are interpreted according to `unit` (defaults to
 *   milliseconds for application timestamps). On-chain ledger timestamps
 *   (seconds) must be passed through `formatLedgerTimestamp` instead.
 * - All values are normalized to UTC before formatting so equal instants
 *   always produce identical output regardless of the caller's time zone.
 * - Returns `null` for invalid or non-finite input.
 */
export function formatDateTime(
  value: TimestampInput,
  unit: TimestampUnit = "milliseconds",
  formatOptions: DateTimeFormatOptions = {},
): string | null {
  return formatDateTimeWithOptions(value, unit, formatOptions);
}

/**
 * Formats an on-chain ledger timestamp (Unix epoch seconds) for display.
 *
 * On-chain contract events emit timestamps in whole seconds since the Unix
 * epoch. This helper converts them to the same normalized UTC representation
 * used for application timestamps, so UI and export output stay consistent
 * for equal instants.
 */
export function formatLedgerTimestamp(
  value: TimestampInput,
  formatOptions: DateTimeFormatOptions = {},
): string | null {
  return formatDateTime(value, "seconds", formatOptions);
}

/**
 * Formats an on-chain ledger timestamp (Unix epoch seconds), falling back to a
 * safe placeholder when the value is missing or invalid.
 */
export function formatLedgerTimestampOrPlaceholder(
  value: TimestampInput | null | undefined,
  formatOptions: DateTimeFormatOptions = {},
  placeholder: string = MISSING_TIMESTAMP_PLACEHOLDER,
): string {
  const formatted = formatLedgerTimestamp(value as TimestampInput, formatOptions);
  return formatted ?? placeholder;
}