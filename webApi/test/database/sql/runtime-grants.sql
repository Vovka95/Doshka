GRANT SELECT, INSERT, UPDATE ON TABLE public."user", public.user_token, public.auth_session
    TO fixture_runtime;
GRANT DELETE ON TABLE public.user_token, public.auth_session TO fixture_runtime;
