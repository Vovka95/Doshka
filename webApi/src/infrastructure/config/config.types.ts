export type Environment = 'local' | 'test' | 'production';
export type EnvironmentInputs = Readonly<Record<string, string | undefined>>;

// Only reviewed setting names may appear in configuration diagnostics.
export type Setting =
    | 'APP_ENV'
    | 'NODE_ENV'
    | 'PORT'
    | 'FRONTEND_ORIGIN'
    | 'FRONTEND_ORIGIN_WWW'
    | 'DATABASE_URL'
    | 'MIGRATION_DATABASE_URL'
    | 'DATABASE_SSL'
    | 'DATABASE_SYNCHRONIZE'
    | 'JWT_SECRET'
    | 'JWT_REFRESH_SECRET'
    | 'JWT_EXPIRES_IN'
    | 'JWT_REFRESH_EXPIRES_IN'
    | 'COOKIE_SECURE'
    | 'COOKIE_DOMAIN'
    | 'MAIL_MODE'
    | 'RESEND_API_KEY'
    | 'RESEND_BASE_URL'
    | 'RESEND_USER_AGENT'
    | 'EMAIL_FROM';
