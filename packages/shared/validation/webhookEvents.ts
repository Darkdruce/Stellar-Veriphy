/**
 * Shared, versioned webhook event schemas.
 *
 * This module is the single source of truth for the shape of integration
 * webhook events emitted by the platform. Both the webhook service and the
 * focused tests import `validateWebhookEvent` from here so that emitted
 * payloads are validated against the same schema definitions.
 *
 * See `docs/registry_events.md` for the documented event catalogue.
 */

export const WEBHOOK_EVENT_SCHEMA_VERSION = '1.0.0' as const;

export type WebhookEventSchemaVersion = typeof WEBHOOK_EVENT_SCHEMA_VERSION;

export const WEBHOOK_EVENT_TYPES = [
  'package.published',
  'package.updated',
  'package.deleted',
  'package.version.published',
  'package.version.deprecated',
  'package.version.yanked',
  'package.downloaded',
  'registry.sync.completed',
  'registry.sync.failed',
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

export interface WebhookEventEnvelope<TType extends WebhookEventType = WebhookEventType, TData = unknown> {
  /** Unique identifier for this event delivery. */
  id: string;
  /** Event type, one of the supported `WEBHOOK_EVENT_TYPES`. */
  type: TType;
  /** Schema version the payload conforms to. */
  schemaVersion: WebhookEventSchemaVersion;
  /** ISO-8601 timestamp of when the event occurred. */
  timestamp: string;
  /** Identifier of the integration/tenant that emitted the event. */
  source: string;
  /** Event-specific payload. */
  data: TData;
}

export interface WebhookEventValidationError {
  /** JSON-pointer-like path to the offending field (e.g. `data.name`). */
  path: string;
  /** Machine-readable error code. */
  code: string;
  /** Human-readable description of the failure. */
  message: string;
}

export interface WebhookEventValidationResult {
  valid: boolean;
  errors: WebhookEventValidationError[];
}

type SchemaType = 'string' | 'number' | 'boolean' | 'object' | 'array' | 'integer';

interface FieldSchema {
  type: SchemaType;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  enum?: readonly unknown[];
  pattern?: RegExp;
  format?: 'date-time' | 'uri' | 'email';
  items?: FieldSchema;
  properties?: Record<string, FieldSchema>;
  additionalProperties?: boolean;
  nullable?: boolean;
}

interface EventDataSchema {
  properties: Record<string, FieldSchema>;
  additionalProperties?: boolean;
}

const ISO_DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

const URI_PATTERN = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/\S+$/;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const stringField = (options: Omit<FieldSchema, 'type'> = {}): FieldSchema => ({
  type: 'string',
  ...options,
});

const numberField = (options: Omit<FieldSchema, 'type'> = {}): FieldSchema => ({
  type: 'number',
  ...options,
});

const booleanField = (options: Omit<FieldSchema, 'type'> = {}): FieldSchema => ({
  type: 'boolean',
  ...options,
});

const objectField = (options: Omit<FieldSchema, 'type'> = {}): FieldSchema => ({
  type: 'object',
  ...options,
});

const arrayField = (options: Omit<FieldSchema, 'type'> = {}): FieldSchema => ({
  type: 'array',
  ...options,
});

const packageReferenceProperties: Record<string, FieldSchema> = {
  name: stringField({ required: true, minLength: 1, maxLength: 214 }),
  version: stringField({ required: false, minLength: 1, maxLength: 128 }),
  registry: stringField({ required: false, minLength: 1, maxLength: 256 }),
};

const packageReferenceSchema = objectField({
  required: true,
  properties: packageReferenceProperties,
  additionalProperties: true,
});

const actorSchema = objectField({
  required: false,
  properties: {
    id: stringField({ required: true, minLength: 1 }),
    name: stringField({ required: false }),
    email: stringField({ required: false, format: 'email' }),
  },
  additionalProperties: true,
});

/**
 * Per-event-type schemas describing the `data` payload of each event.
 */
export const WEBHOOK_EVENT_DATA_SCHEMAS: Record<WebhookEventType, EventDataSchema> = {
  'package.published': {
    properties: {
      package: packageReferenceSchema,
      actor: actorSchema,
      publishedAt: stringField({ required: false, format: 'date-time' }),
    },
    additionalProperties: true,
  },
  'package.updated': {
    properties: {
      package: packageReferenceSchema,
      actor: actorSchema,
      changes: arrayField({
        required: false,
        items: stringField({ minLength: 1 }),
      }),
    },
    additionalProperties: true,
  },
  'package.deleted': {
    properties: {
      package: packageReferenceSchema,
      actor: actorSchema,
      reason: stringField({ required: false }),
    },
    additionalProperties: true,
  },
  'package.version.published': {
    properties: {
      package: packageReferenceSchema,
      version: stringField({ required: true, minLength: 1, maxLength: 128 }),
      actor: actorSchema,
      publishedAt: stringField({ required: false, format: 'date-time' }),
    },
    additionalProperties: true,
  },
  'package.version.deprecated': {
    properties: {
      package: packageReferenceSchema,
      version: stringField({ required: true, minLength: 1, maxLength: 128 }),
      message: stringField({ required: false }),
      actor: actorSchema,
    },
    additionalProperties: true,
  },
  'package.version.yanked': {
    properties: {
      package: packageReferenceSchema,
      version: stringField({ required: true, minLength: 1, maxLength: 128 }),
      reason: stringField({ required: false }),
      actor: actorSchema,
    },
    additionalProperties: true,
  },
  'package.downloaded': {
    properties: {
      package: packageReferenceSchema,
      version: stringField({ required: false, minLength: 1, maxLength: 128 }),
      count: numberField({ required: false, minimum: 0 }),
    },
    additionalProperties: true,
  },
  'registry.sync.completed': {
    properties: {
      registry: stringField({ required: true, minLength: 1, maxLength: 256 }),
      packagesSynced: numberField({ required: true, minimum: 0 }),
      durationMs: numberField({ required: false, minimum: 0 }),
    },
    additionalProperties: true,
  },
  'registry.sync.failed': {
    properties: {
      registry: stringField({ required: true, minLength: 1, maxLength: 256 }),
      error: stringField({ required: true, minLength: 1 }),
      retryable: booleanField({ required: false }),
    },
    additionalProperties: true,
  },
};

const envelopeSchema: FieldSchema = objectField({
  required: true,
  properties: {
    id: stringField({ required: true, minLength: 1 }),
    type: stringField({ required: true, enum: WEBHOOK_EVENT_TYPES }),
    schemaVersion: stringField({ required: true, minLength: 1 }),
    timestamp: stringField({ required: true, format: 'date-time' }),
    source: stringField({ required: true, minLength: 1 }),
    data: objectField({ required: true }),
  },
  additionalProperties: true,
});

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function matchesFormat(value: string, format: NonNullable<FieldSchema['format']>): boolean {
  switch (format) {
    case 'date-time':
      return ISO_DATE_TIME_PATTERN.test(value) && !Number.isNaN(Date.parse(value));
    case 'uri':
      return URI_PATTERN.test(value);
    case 'email':
      return EMAIL_PATTERN.test(value);
    default:
      return true;
  }
}

function validateValue(
  value: unknown,
  schema: FieldSchema,
  path: string,
  errors: WebhookEventValidationError[],
): void {
  if (value === undefined || value === null) {
    if (schema.nullable && value === null) {
      return;
    }
    if (schema.required) {
      errors.push({
        path,
        code: 'required',
        message: `Field "${path}" is required.`,
      });
    }
    return;
  }

  switch (schema.type) {
    case 'string': {
      if (typeof value !== 'string') {
        errors.push({
          path,
          code: 'invalid_type',
          message: `Field "${path}" must be a string.`,
        });
        return;
      }
      if (schema.minLength !== undefined && value.length < schema.minLength) {
        errors.push({
          path,
          code: 'min_length',
          message: `Field "${path}" must be at least ${schema.minLength} characters long.`,
        });
      }
      if (schema.maxLength !== undefined && value.length > schema.maxLength) {
        errors.push({
          path,
          code: 'max_length',
          message: `Field "${path}" must be at most ${schema.maxLength} characters long.`,
        });
      }
      if (schema.pattern && !schema.pattern.test(value)) {
        errors.push({
          path,
          code: 'pattern',
          message: `Field "${path}" does not match the expected pattern.`,
        });
      }
      if (schema.format && !matchesFormat(value, schema.format)) {
        errors.push({
          path,
          code: 'invalid_format',
          message: `Field "${path}" must be a valid ${schema.format}.`,
        });
      }
      if (schema.enum && !schema.enum.includes(value)) {
        errors.push({
          path,
          code: 'invalid_enum',
          message: `Field "${path}" must be one of: ${schema.enum.join(', ')}.`,
        });
      }
      return;
    }
    case 'number':
    case 'integer': {
      if (typeof value !== 'number' || Number.isNaN(value)) {
        errors.push({
          path,
          code: 'invalid_type',
          message: `Field "${path}" must be a number.`,
        });
        return;
      }
      if (schema.type === 'integer' && !Number.isInteger(value)) {
        errors.push({
          path,
          code: 'invalid_type',
          message: `Field "${path}" must be an integer.`,
        });
      }
      if (schema.minimum !== undefined && value < schema.minimum) {
        errors.push({
          path,
          code: 'minimum',
          message: `Field "${path}" must be greater than or equal to ${schema.minimum}.`,
        });
      }
      if (schema.maximum !== undefined && value > schema.maximum) {
        errors.push({
          path,
          code: 'maximum',
          message: `Field "${path}" must be less than or equal to ${schema.maximum}.`,
        });
      }
      if (schema.enum && !schema.enum.includes(value)) {
        errors.push({
          path,
          code: 'invalid_enum',
          message: `Field "${path}" must be one of: ${schema.enum.join(', ')}.`,
        });
      }
      return;
    }
    case 'boolean': {
      if (typeof value !== 'boolean') {
        errors.push({
          path,
          code: 'invalid_type',
          message: `Field "${path}" must be a boolean.`,
        });
      }
      return;
    }
    case 'array': {
      if (!Array.isArray(value)) {
        errors.push({
          path,
          code: 'invalid_type',
          message: `Field "${path}" must be an array.`,
        });
        return;
      }
      if (schema.items) {
        value.forEach((item, index) => {
          validateValue(item, schema.items as FieldSchema, `${path}[${index}]`, errors);
        });
      }
      return;
    }
    case 'object': {
      if (!isPlainObject(value)) {
        errors.push({
          path,
          code: 'invalid_type',
          message: `Field "${path}" must be an object.`,
        });
        return;
      }
      const properties = schema.properties ?? {};
      for (const [key, propertySchema] of Object.entries(properties)) {
        const childPath = path ? `${path}.${key}` : key;
        validateValue(value[key], propertySchema, childPath, errors);
      }
      if (schema.additionalProperties === false) {
        for (const key of Object.keys(value)) {
          if (!(key in properties)) {
            const childPath = path ? `${path}.${key}` : key;
            errors.push({
              path: childPath,
              code: 'additional_property',
              message: `Field "${childPath}" is not allowed.`,
            });
          }
        }
      }
      return;
    }
    default:
      return;
  }
}

export function isSupportedWebhookEventType(type: unknown): type is WebhookEventType {
  return typeof type === 'string' && (WEBHOOK_EVENT_TYPES as readonly string[]).includes(type);
}

/**
 * Validate an emitted webhook event against the shared, versioned schema.
 *
 * Returns a structured result rather than throwing so callers (the webhook
 * service and tests) can inspect individual field-level errors.
 */
export function validateWebhookEvent(event: unknown): WebhookEventValidationResult {
  const errors: WebhookEventValidationError[] = [];

  if (!isPlainObject(event)) {
    errors.push({
      path: '',
      code: 'invalid_type',
      message: 'Webhook event must be an object.',
    });
    return { valid: false, errors };
  }

  validateValue(event, envelopeSchema, '', errors);

  if (typeof event.schemaVersion === 'string' && event.schemaVersion !== WEBHOOK_EVENT_SCHEMA_VERSION) {
    errors.push({
      path: 'schemaVersion',
      code: 'unsupported_schema_version',
      message: `Unsupported schema version "${event.schemaVersion}". Expected "${WEBHOOK_EVENT_SCHEMA_VERSION}".`,
    });
  }

  if (isSupportedWebhookEventType(event.type)) {
    const dataSchema = WEBHOOK_EVENT_DATA_SCHEMAS[event.type];
    validateValue(event.data, { type: 'object', required: true, ...dataSchema }, 'data', errors);
  } else if (typeof event.type === 'string') {
    errors.push({
      path: 'type',
      code: 'unsupported_event_type',
      message: `Unsupported webhook event type "${event.type}".`,
    });
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Assert that an event is valid, throwing an Error containing all validation
 * failures. Useful for producers that must never emit an invalid payload.
 */
export function assertValidWebhookEvent(
  event: unknown,
): asserts event is WebhookEventEnvelope {
  const result = validateWebhookEvent(event);
  if (!result.valid) {
    const details = result.errors
      .map((error) => `${error.path || '<root>'}: ${error.message} (${error.code})`)
      .join('; ');
    throw new Error(`Invalid webhook event: ${details}`);
  }
}

export default validateWebhookEvent;