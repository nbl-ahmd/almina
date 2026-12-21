import { z } from 'zod';
import { isIP } from 'node:net';
import { resolveProxyTrust } from '@almina/config/proxy';

export type EnvironmentSource = Readonly<Record<string, string | undefined>>;
export type AppEnvironment = 'development' | 'staging' | 'production';

export class ConfigurationError extends Error {
  constructor(readonly fields: readonly string[]) {
    super(`Invalid configuration: ${fields.join(', ')}`);
    this.name = 'ConfigurationError';
  }
}

const originSchema = z.string().url().refine((value) => {
  const url = new URL(value);
  return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
    && url.pathname === '/' && !url.search && !url.hash;
}).transform(value => new URL(value).origin);

const commonSchema = z.object({
  APP_ENV: z.enum(['development', 'staging', 'production']),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  WEB_ORIGIN: originSchema,
  LOG_LEVEL: z.enum(['info', 'warn', 'error']).default('info'),
});

function parse<T>(schema: z.ZodType<T>, source: unknown): T {
  const result = schema.safeParse(source);
  if (!result.success) {
    // Zod messages can include submitted values. Only field names may leave this boundary.
    throw new ConfigurationError([...new Set(result.error.issues.map((issue) => issue.path.join('.')))]);
  }
  return result.data;
}

function common(source: EnvironmentSource) {
  if (Object.keys(source).some((key) => key.startsWith('NEXT_PUBLIC_'))) {
    throw new ConfigurationError(['NEXT_PUBLIC_* (no public variables are defined)']);
  }
  const appEnv = source.APP_ENV ?? (source.NODE_ENV === 'production' ? undefined : 'development');
  const value = parse(commonSchema, {
    APP_ENV: appEnv,
    NODE_ENV: source.NODE_ENV,
    WEB_ORIGIN: source.WEB_ORIGIN ?? (appEnv === 'development' ? 'http://localhost:3000' : undefined),
    LOG_LEVEL: source.LOG_LEVEL,
  });
  if (value.APP_ENV !== 'development') {
    if (value.NODE_ENV !== 'production') throw new ConfigurationError(['NODE_ENV']);
    if (new URL(value.WEB_ORIGIN).protocol !== 'https:') throw new ConfigurationError(['WEB_ORIGIN']);
  }
  return value;
}

export function readWebEnvironment(source: EnvironmentSource) {
  const shared = common(source);
  const value = parse(z.object({
    // A second address staff may use for the admin (admin.example.com). Unset, it is the shop's own address.
    ADMIN_ORIGIN: originSchema,
    // How far the admin has moved to that address; see docs/migration/ADMIN_SUBDOMAIN_PLAN_2026-12-10.md.
    ADMIN_HOST_MODE: z.enum(['shared', 'short', 'moved', 'closed']),
    API_ORIGIN: originSchema,
    GOOGLE_SITE_VERIFICATION: z.string().regex(/^[A-Za-z0-9_-]{8,200}$/).optional(),
    CLOUDINARY_CLOUD_NAME: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/).optional(),
    // Optional analytics. A mistyped value switches measurement off; it must never take the shop down.
    POSTHOG_PROJECT_KEY: z.string().regex(/^phc_[A-Za-z0-9]{20,100}$/).optional().catch(undefined),
    POSTHOG_HOST: originSchema.refine(value => value.startsWith('https://')).catch('https://eu.i.posthog.com'),
    POSTHOG_COOKIELESS_ENABLED: z.enum(['true', 'false']).catch('false').transform(value => value === 'true'),
    // Second analytics destination, used only beside PostHog and only with the shopper's permission.
    GA4_MEASUREMENT_ID: z.string().regex(/^G-[A-Z0-9]{6,20}$/).optional().catch(undefined),
    // `advanced`: before permission (and after a refusal) Google gets cookieless, permission-free pings instead of nothing.
    // Anything else, including a mistyped value, keeps the basic mode: nothing reaches Google without permission.
    GA4_CONSENT_MODE: z.enum(['basic', 'advanced']).catch('basic'),
    // Meta Pixel (dataset) ID. Unset keeps the pixel off. It loads only beside PostHog and only with the shopper's permission.
    META_PIXEL_ID: z.string().regex(/^\d{8,20}$/).optional().catch(undefined),
    // Lets checkout hand a consented purchase to the API for a server-side Meta event. Turn on only after the API change is live and verified.
    META_SERVER_EVENTS_ENABLED: z.enum(['true','false']).default('false').transform(value=>value==='true'),
    CATALOG_FEEDS_ENABLED: z.enum(['true','false']).default('false').transform(value=>value==='true'),
    // The Meta (Facebook and Instagram) catalogue feed has its own switch, so it can be opened without re-opening the Google one.
    META_FEED_ENABLED: z.enum(['true','false']).default('false').transform(value=>value==='true'),
    STRIPE_TEST_ENABLED: z.enum(['true','false']).default('false').transform(value=>value==='true'),
    CHECKOUT_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
    // Switch on only after the API that accepts the field is deployed.
    ORDER_ATTRIBUTION_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
    COMMERCE_TELEMETRY_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
    LEGACY_MEDIA_FALLBACK_ENABLED: z.enum(['true','false']).default('true').transform(value=>value==='true'),
    LEGACY_API_ORIGIN: originSchema,
    STOREFRONT_REDIRECTS_VERIFIED: z.enum(['true', 'false']).default('true').transform(value => value === 'true'),
    STOREFRONT_PRODUCT_REPLACEMENTS: z.string().default('{}').transform((value, ctx) => {
      const schema = z.record(z.string().regex(/^[A-Za-z0-9_-]{1,80}$/), z.string().regex(/^[A-Za-z0-9_-]{1,80}$/))
        .refine(map => Object.keys(map).length <= 1000 && Object.entries(map).every(([from, to]) => from !== to && !(to in map)));
      try {
        const result = schema.safeParse(JSON.parse(value));
        if (result.success) return result.data;
      } catch { /* Report configuration field only. */ }
      ctx.addIssue({ code: 'custom', message: 'Invalid replacement mapping' });
      return z.NEVER;
    }),
  }), {
    ADMIN_ORIGIN: source.ADMIN_ORIGIN || shared.WEB_ORIGIN,
    ADMIN_HOST_MODE: source.ADMIN_HOST_MODE || 'shared',
    API_ORIGIN: source.API_ORIGIN ?? (shared.APP_ENV === 'development' ? 'http://127.0.0.1:4000' : undefined),
    GOOGLE_SITE_VERIFICATION: source.GOOGLE_SITE_VERIFICATION,
    CATALOG_FEEDS_ENABLED: source.CATALOG_FEEDS_ENABLED,
    META_FEED_ENABLED: source.META_FEED_ENABLED,
    STRIPE_TEST_ENABLED: shared.APP_ENV === 'production' ? 'false' : source.STRIPE_TEST_ENABLED,
    CHECKOUT_ENABLED: source.CHECKOUT_ENABLED,
    ORDER_ATTRIBUTION_ENABLED: source.ORDER_ATTRIBUTION_ENABLED,
    COMMERCE_TELEMETRY_ENABLED: source.COMMERCE_TELEMETRY_ENABLED,
    CLOUDINARY_CLOUD_NAME: source.CLOUDINARY_CLOUD_NAME,
    POSTHOG_PROJECT_KEY: source.POSTHOG_PROJECT_KEY,
    POSTHOG_HOST: source.POSTHOG_HOST,
    POSTHOG_COOKIELESS_ENABLED: source.POSTHOG_COOKIELESS_ENABLED,
    GA4_MEASUREMENT_ID: source.GA4_MEASUREMENT_ID,
    GA4_CONSENT_MODE: source.GA4_CONSENT_MODE,
    META_PIXEL_ID: source.META_PIXEL_ID,
    META_SERVER_EVENTS_ENABLED: source.META_SERVER_EVENTS_ENABLED,
    LEGACY_MEDIA_FALLBACK_ENABLED: source.LEGACY_MEDIA_FALLBACK_ENABLED,
    STOREFRONT_REDIRECTS_VERIFIED: source.STOREFRONT_REDIRECTS_VERIFIED,
    STOREFRONT_PRODUCT_REPLACEMENTS: source.STOREFRONT_PRODUCT_REPLACEMENTS,
    LEGACY_API_ORIGIN: source.LEGACY_API_ORIGIN ?? source.API_ORIGIN ?? (shared.APP_ENV === 'development' ? 'http://127.0.0.1:4000' : undefined),
  });
  if (shared.APP_ENV !== 'development') {
    const invalid = (['ADMIN_ORIGIN', 'API_ORIGIN', 'LEGACY_API_ORIGIN'] as const).filter(field => new URL(value[field]).protocol !== 'https:');
    if (invalid.length) throw new ConfigurationError(invalid);
  }
  // Without a second address there is nowhere to move the admin to; failing the build is better than locking staff out.
  if (value.ADMIN_HOST_MODE !== 'shared' && value.ADMIN_ORIGIN === shared.WEB_ORIGIN) throw new ConfigurationError(['ADMIN_HOST_MODE (needs ADMIN_ORIGIN)']);
  return { ...shared, ...value };
}

export function readApiEnvironment(source: EnvironmentSource) {
  const shared = common(source);
  const value = parse(z.object({
    SEARCH_PROVIDER:z.enum(['legacy','atlas']).default('legacy'),
    API_HOST: z.enum(['127.0.0.1', '0.0.0.0']).default(shared.APP_ENV === 'development' ? '127.0.0.1' : '0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATABASE_MODE: z.enum(['disabled', 'enabled']).default('disabled'),
    COMMERCE_TELEMETRY_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
    API_TRUST_PROXY: z.string().default('').transform(value => value ? value.split(',').map(item => item.trim()) : [])
      .refine(values => values.length <= 10 && values.every(value => isIP(value) !== 0))
      .transform(values => resolveProxyTrust(values, source.RENDER === 'true', shared.APP_ENV === 'development')),
  }), source);
  if (value.DATABASE_MODE === 'disabled') {
    // Fail closed if a secret was supplied but the connection mode was forgotten.
    if (source.MONGODB_URI || source.MONGODB_DATABASE || source.DATABASE_ENV) {
      throw new ConfigurationError(['DATABASE_MODE']);
    }
    return { ...shared, ...value, database: { mode: 'disabled' as const } };
  }
  const database = parse(z.object({
    MONGODB_URI: z.string().refine((uri) => /^mongodb(\+srv)?:\/\//.test(uri)),
    MONGODB_DATABASE: z.string().min(1).max(63).regex(/^[A-Za-z0-9_-]+$/),
    DATABASE_ENV: z.enum(['development', 'staging', 'production']),
  }), source);
  if (database.DATABASE_ENV !== shared.APP_ENV) throw new ConfigurationError(['DATABASE_ENV']);
  if (shared.APP_ENV !== 'development' && !database.MONGODB_URI.startsWith('mongodb+srv://')) {
    throw new ConfigurationError(['MONGODB_URI']);
  }
  return {
    ...shared, ...value,
    database: { mode: 'enabled' as const, uri: database.MONGODB_URI, name: database.MONGODB_DATABASE },
  };
}

export type WebEnvironment = ReturnType<typeof readWebEnvironment>;
export type ApiEnvironment = ReturnType<typeof readApiEnvironment>;
