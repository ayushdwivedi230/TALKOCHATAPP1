-- Talko Phase 3 Migration (0003)
-- Adds support for 'saved' personal conversations and call_logs persistence.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'conversations'
      AND constraint_name = 'chk_conversations_type'
  ) THEN
    ALTER TABLE public.conversations DROP CONSTRAINT chk_conversations_type;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'conversations'
      AND constraint_name = 'chk_conversations_dm_key'
  ) THEN
    ALTER TABLE public.conversations DROP CONSTRAINT chk_conversations_dm_key;
  END IF;

  ALTER TABLE public.conversations
    ADD CONSTRAINT chk_conversations_type CHECK (type IN ('private', 'group', 'saved'));

  ALTER TABLE public.conversations
    ADD CONSTRAINT chk_conversations_dm_key CHECK (
      ((type IN ('private', 'saved')) AND dm_key IS NOT NULL) OR
      (type = 'group' AND dm_key IS NULL)
    );
END $$;

CREATE TABLE IF NOT EXISTS public.call_logs (
  id serial PRIMARY KEY,
  call_id varchar(64) NOT NULL UNIQUE,
  conversation_id integer NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  caller_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  callee_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  media_kind varchar(16) NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'ringing',
  started_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz,
  ended_at timestamptz,
  duration_seconds integer
);

CREATE INDEX IF NOT EXISTS idx_call_logs_caller_id ON public.call_logs(caller_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_call_logs_callee_id ON public.call_logs(callee_id, started_at DESC);
