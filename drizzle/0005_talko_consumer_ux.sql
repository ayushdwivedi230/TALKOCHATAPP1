-- Talko Consumer UX & Personalization Migration (0005)
-- Adds persistent theme/wallpaper preferences, per-user message deletions,
-- clear-chat/hidden conversation markers, and contact removal without deleting peer accounts.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS theme_mode varchar(16) NOT NULL DEFAULT 'light',
  ADD COLUMN IF NOT EXISTS wallpaper_id varchar(64) NOT NULL DEFAULT 'botanical-ivory',
  ADD COLUMN IF NOT EXISTS wallpaper_custom_url text,
  ADD COLUMN IF NOT EXISTS wallpaper_opacity integer NOT NULL DEFAULT 85;

ALTER TABLE public.conversation_members
  ADD COLUMN IF NOT EXISTS cleared_before_message_id integer,
  ADD COLUMN IF NOT EXISTS hidden_at timestamptz;

CREATE TABLE IF NOT EXISTS public.message_hidden_for_users (
  id serial PRIMARY KEY,
  message_id integer NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  hidden_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_message_hidden_msg_user
  ON public.message_hidden_for_users(message_id, user_id);
CREATE INDEX IF NOT EXISTS idx_message_hidden_user_id
  ON public.message_hidden_for_users(user_id);

CREATE TABLE IF NOT EXISTS public.hidden_contacts (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  contact_user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_hidden_contacts_no_self CHECK (user_id <> contact_user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_hidden_contacts_pair
  ON public.hidden_contacts(user_id, contact_user_id);
CREATE INDEX IF NOT EXISTS idx_hidden_contacts_user_id
  ON public.hidden_contacts(user_id);
