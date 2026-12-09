BEGIN;

CREATE TABLE IF NOT EXISTS public.job_applications (
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    id uuid NOT NULL,
    details jsonb NOT NULL,
    saved_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS job_applications_user_saved_idx
    ON public.job_applications (user_id, saved_at DESC, id);

COMMIT;
