-- Talko Database Modernization Migration (0001)
-- Safe, idempotent migration that preserves all existing users and messages.

-- 1. Users table (preserve existing rows, add lifecycle columns)
CREATE TABLE IF NOT EXISTS public.users (
  id serial PRIMARY KEY,
  username varchar(50) NOT NULL UNIQUE,
  password text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'created_at'
      AND data_type = 'timestamp without time zone'
  ) THEN
    ALTER TABLE public.users
      ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';
  END IF;
END $$;

-- 2. User Profiles table
CREATE TABLE IF NOT EXISTS public.user_profiles (
  user_id integer PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  display_name varchar(80),
  bio varchar(300),
  avatar_url text,
  status_text varchar(100),
  last_seen_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Backfill profiles for existing users
INSERT INTO public.user_profiles (user_id, display_name)
SELECT u.id, u.username
FROM public.users u
ON CONFLICT (user_id) DO NOTHING;

-- 3. Sessions table (rotating refresh token store)
CREATE TABLE IF NOT EXISTS public.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  refresh_token_hash text NOT NULL UNIQUE,
  token_family uuid NOT NULL,
  user_agent varchar(512),
  ip_address varchar(64),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  replaced_by_session_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON public.sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_family ON public.sessions(token_family);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON public.sessions(expires_at);

-- 4. Conversations table
CREATE TABLE IF NOT EXISTS public.conversations (
  id serial PRIMARY KEY,
  type varchar(16) NOT NULL,
  name varchar(120),
  description text,
  dm_key varchar(64) UNIQUE,
  is_default boolean NOT NULL DEFAULT false,
  created_by integer REFERENCES public.users(id) ON DELETE SET NULL,
  last_message_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_conversations_type CHECK (type IN ('private', 'group')),
  CONSTRAINT chk_conversations_dm_key CHECK (
    (type = 'private' AND dm_key IS NOT NULL) OR
    (type = 'group' AND dm_key IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_conversations_type ON public.conversations(type);
CREATE INDEX IF NOT EXISTS idx_conversations_last_message_at ON public.conversations(last_message_at);

-- 5. Conversation Members table
CREATE TABLE IF NOT EXISTS public.conversation_members (
  id serial PRIMARY KEY,
  conversation_id integer NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role varchar(16) NOT NULL DEFAULT 'member',
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_read_message_id integer,
  last_read_at timestamptz,
  muted_until timestamptz,
  CONSTRAINT chk_conversation_members_role CHECK (role IN ('owner', 'admin', 'member'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_conversation_members_conv_user
  ON public.conversation_members(conversation_id, user_id);
CREATE INDEX IF NOT EXISTS idx_conversation_members_user_id
  ON public.conversation_members(user_id);
CREATE INDEX IF NOT EXISTS idx_conversation_members_conv_id
  ON public.conversation_members(conversation_id);

-- 6. Messages table (create fresh OR migrate legacy messages table preserving every row)
CREATE TABLE IF NOT EXISTS public.messages (
  id serial PRIMARY KEY,
  conversation_id integer NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  text text NOT NULL,
  client_message_id varchar(64),
  reply_to_message_id integer REFERENCES public.messages(id) ON DELETE SET NULL,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Migrate legacy columns if messages table pre-existed without conversation_id
DO $$
DECLARE
  has_conversation_id boolean;
  has_recipient_id boolean;
  has_legacy_timestamp boolean;
  default_conv_id integer;
  first_user_id integer;
  dm_pair record;
  dm_conv_id integer;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'conversation_id'
  ) INTO has_conversation_id;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'recipient_id'
  ) INTO has_recipient_id;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'timestamp'
  ) INTO has_legacy_timestamp;

  IF NOT has_conversation_id THEN
    ALTER TABLE public.messages
      ADD COLUMN conversation_id integer REFERENCES public.conversations(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS client_message_id varchar(64),
      ADD COLUMN IF NOT EXISTS reply_to_message_id integer REFERENCES public.messages(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS edited_at timestamptz,
      ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
      ADD COLUMN IF NOT EXISTS created_at timestamptz;

    IF has_legacy_timestamp THEN
      UPDATE public.messages
      SET created_at = COALESCE("timestamp" AT TIME ZONE 'UTC', now())
      WHERE created_at IS NULL;
    ELSE
      UPDATE public.messages
      SET created_at = now()
      WHERE created_at IS NULL;
    END IF;

    ALTER TABLE public.messages
      ALTER COLUMN created_at SET NOT NULL,
      ALTER COLUMN created_at SET DEFAULT now();

    -- Ensure a default General group conversation exists for legacy global messages & existing users
    SELECT id INTO default_conv_id
    FROM public.conversations
    WHERE is_default = true AND type = 'group'
    LIMIT 1;

    IF default_conv_id IS NULL THEN
      SELECT id INTO first_user_id FROM public.users ORDER BY id ASC LIMIT 1;

      INSERT INTO public.conversations (type, name, description, is_default, created_by)
      VALUES ('group', 'General', 'Default workspace channel', true, first_user_id)
      RETURNING id INTO default_conv_id;
    END IF;

    -- Add all existing users as members of the General group conversation
    INSERT INTO public.conversation_members (conversation_id, user_id, role)
    SELECT
      default_conv_id,
      u.id,
      CASE WHEN u.id = first_user_id THEN 'owner' ELSE 'member' END
    FROM public.users u
    ON CONFLICT (conversation_id, user_id) DO NOTHING;

    IF has_recipient_id THEN
      -- Backfill legacy global group messages (recipient_id IS NULL)
      UPDATE public.messages
      SET conversation_id = default_conv_id
      WHERE recipient_id IS NULL AND conversation_id IS NULL;

      -- Backfill legacy direct messages into deduplicated private conversations
      FOR dm_pair IN
        SELECT DISTINCT
          LEAST(sender_id, recipient_id) AS u1,
          GREATEST(sender_id, recipient_id) AS u2
        FROM public.messages
        WHERE recipient_id IS NOT NULL AND conversation_id IS NULL
      LOOP
        INSERT INTO public.conversations (type, dm_key, created_by)
        VALUES ('private', dm_pair.u1::text || ':' || dm_pair.u2::text, dm_pair.u1)
        ON CONFLICT (dm_key) DO NOTHING;

        SELECT id INTO dm_conv_id
        FROM public.conversations
        WHERE dm_key = dm_pair.u1::text || ':' || dm_pair.u2::text;

        INSERT INTO public.conversation_members (conversation_id, user_id, role)
        VALUES (dm_conv_id, dm_pair.u1, 'member')
        ON CONFLICT (conversation_id, user_id) DO NOTHING;

        IF dm_pair.u2 <> dm_pair.u1 THEN
          INSERT INTO public.conversation_members (conversation_id, user_id, role)
          VALUES (dm_conv_id, dm_pair.u2, 'member')
          ON CONFLICT (conversation_id, user_id) DO NOTHING;
        END IF;

        UPDATE public.messages
        SET conversation_id = dm_conv_id
        WHERE conversation_id IS NULL
          AND recipient_id IS NOT NULL
          AND LEAST(sender_id, recipient_id) = dm_pair.u1
          AND GREATEST(sender_id, recipient_id) = dm_pair.u2;
      END LOOP;

      ALTER TABLE public.messages DROP COLUMN recipient_id;
    ELSE
      UPDATE public.messages
      SET conversation_id = default_conv_id
      WHERE conversation_id IS NULL;
    END IF;

    IF has_legacy_timestamp THEN
      ALTER TABLE public.messages DROP COLUMN "timestamp";
    END IF;

    ALTER TABLE public.messages
      ALTER COLUMN conversation_id SET NOT NULL;

    -- Update last_message_at for all conversations
    UPDATE public.conversations c
    SET last_message_at = sub.max_created_at
    FROM (
      SELECT conversation_id, MAX(created_at) AS max_created_at
      FROM public.messages
      GROUP BY conversation_id
    ) sub
    WHERE c.id = sub.conversation_id;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_messages_conversation_id_id
  ON public.messages(conversation_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_messages_sender_id
  ON public.messages(sender_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_messages_idempotency
  ON public.messages(conversation_id, sender_id, client_message_id)
  WHERE client_message_id IS NOT NULL;

-- 7. Attachments table
CREATE TABLE IF NOT EXISTS public.attachments (
  id serial PRIMARY KEY,
  message_id integer NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  uploader_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  file_name varchar(255) NOT NULL,
  mime_type varchar(127) NOT NULL,
  size_bytes integer NOT NULL,
  storage_key text NOT NULL,
  url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attachments_message_id ON public.attachments(message_id);

-- 8. Reactions table
CREATE TABLE IF NOT EXISTS public.reactions (
  id serial PRIMARY KEY,
  message_id integer NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  emoji varchar(32) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_reactions_msg_user_emoji
  ON public.reactions(message_id, user_id, emoji);
CREATE INDEX IF NOT EXISTS idx_reactions_message_id ON public.reactions(message_id);

-- 9. Message Receipts table
CREATE TABLE IF NOT EXISTS public.message_receipts (
  id serial PRIMARY KEY,
  message_id integer NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status varchar(16) NOT NULL,
  delivered_at timestamptz,
  read_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_message_receipts_status CHECK (status IN ('delivered', 'read'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_message_receipts_msg_user
  ON public.message_receipts(message_id, user_id);
CREATE INDEX IF NOT EXISTS idx_message_receipts_message_id ON public.message_receipts(message_id);
CREATE INDEX IF NOT EXISTS idx_message_receipts_user_id ON public.message_receipts(user_id);
