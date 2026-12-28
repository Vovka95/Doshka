-- The caller holds the schema advisory lock and table locks, and has just
-- re-read the schema on this connection. ON_ERROR_STOP closes on failure.
SELECT 1 / ((
    :'schema_result'::jsonb = :'approved_state'::jsonb
    AND :'schema_result'::jsonb->>'state' = 'ready'
    AND NOT EXISTS (
        SELECT FROM pg_trigger
        WHERE tgrelid IN ('public."user"'::regclass, 'public.user_token'::regclass, 'public.auth_session'::regclass)
            AND NOT tgisinternal
    )
)::integer) AS verified
\gset reset_

TRUNCATE TABLE ONLY public."user", ONLY public.user_token, ONLY public.auth_session RESTRICT;

DO $$
BEGIN
    IF EXISTS (SELECT FROM public."user") OR EXISTS (SELECT FROM public.user_token)
        OR EXISTS (SELECT FROM public.auth_session) THEN
        RAISE EXCEPTION 'Local application data remains';
    END IF;
END $$;
