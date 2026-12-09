BEGIN;

ALTER TABLE public.users
    ADD COLUMN auth0_subject text,
    ADD CONSTRAINT users_auth0_subject_unique UNIQUE (auth0_subject);

COMMIT;
