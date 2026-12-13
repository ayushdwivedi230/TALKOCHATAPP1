-- Talko Phase 2 Migration (0002)
-- Safely extends user_profiles, conversations, conversation_members, messages, attachments,
-- and adds user_blocks + staged_uploads without disturbing existing users or messages.

-- 1. User profiles privacy & notification preferences
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS show_online_status boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_last_seen boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS allow_read_receipts boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS allow_calls_from varchar(16) NOT NULL DEFAULT 'everyone',
  ADD COLUMN IF NOT EXISTS notifications_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS sound_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS desktop_notifications boolean NOT NULL DEFAULT true;

-- 2. User blocks
CREATE TABLE IF NOT EXISTS public.user_blocks (
  id serial PRIMARY KEY,
  blocker_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  blocked_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_user_blocks_no_self CHECK (blocker_id <> blocked_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_blocks_pair
  ON public.user_blocks(blocker_id, blocked_id);
CREATE INDEX IF NOT EXISTS idx_user_blocks_blocker
  ON public.user_blocks(blocker_id);
CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked
  ON public.user_blocks(blocked_id);

-- 3. Conversations avatar
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS avatar_url text;

-- 4. Conversation members pin & archive preferences
ALTER TABLE public.conversation_members
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pinned_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false;

-- 5. Messages rich metadata (message_type, forwarding, pinning)
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS message_type varchar(16) NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS forwarded_from_message_id integer REFERENCES public.messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS forwarded_from_username varchar(50),
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pinned_at timestamptz,
  ADD COLUMN IF NOT EXISTS pinned_by integer REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_messages_conversation_pinned
  ON public.messages(conversation_id, is_pinned)
  WHERE is_pinned = true;

CREATE INDEX IF NOT EXISTS idx_messages_text_fts
  ON public.messages USING gin (to_tsvector('english', text));

-- 6. Staged uploads & enriched attachments
CREATE TABLE IF NOT EXISTS public.staged_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  uploader_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  kind varchar(16) NOT NULL,
  file_name varchar(255) NOT NULL,
  mime_type varchar(127) NOT NULL,
  size_bytes integer NOT NULL,
  storage_key text NOT NULL UNIQUE,
  duration_ms integer,
  waveform_json text,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staged_uploads_uploader
  ON public.staged_uploads(uploader_id);

ALTER TABLE public.attachments
  ADD COLUMN IF NOT EXISTS kind varchar(16) NOT NULL DEFAULT 'document',
  ADD COLUMN IF NOT EXISTS duration_ms integer,
  ADD COLUMN IF NOT EXISTS waveform_json text;

-- 7. Update message_receipts check constraint to include 'sent'
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'message_receipts'
      AND constraint_name = 'chk_message_receipts_status'
  ) THEN
    ALTER TABLE public.message_receipts DROP CONSTRAINT chk_message_receipts_status;
  END IF;

  ALTER TABLE public.message_receipts
    ADD CONSTRAINT chk_message_receipts_status CHECK (status IN ('sent', 'delivered', 'read'));
END $$;
