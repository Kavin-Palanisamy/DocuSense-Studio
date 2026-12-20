-- Run as schema owner (e.g., docusense_owner) after initial `prisma migrate deploy`
-- Replace :app_password with a strong generated secret before executing.
CREATE ROLE docusense_app WITH LOGIN PASSWORD 'CHANGE_ME_STRONG_APP_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE;

GRANT CONNECT ON DATABASE docusense TO docusense_app;
GRANT USAGE ON SCHEMA public TO docusense_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO docusense_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO docusense_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO docusense_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO docusense_app;
