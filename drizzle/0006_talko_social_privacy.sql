-- Talko Private Social Graph & Privacy Transformation Migration (0006)
-- 1. Enforces case-insensitive normalized username uniqueness while preserving legacy accounts.
-- 2. Archives the legacy universal General group without deleting historical messages.
-- 3. Introduces friend_requests, friendships, group_invitations, and notifications tables.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS username_normalized varchar(50);

WITH ranked AS (
  SELECT
    id,
    LOWER(username) AS base_norm,
    ROW_NUMBER() OVER (PARTITION BY LOWER(username) ORDER BY id ASC) AS rn
  FROM public.users
)
UPDATE public.users u
SET username_normalized = CASE
  WHEN r.rn = 1 THEN r.base_norm
  ELSE LEFT(r.base_norm, 38) || '_' || u.id::text
END
FROM ranked r
WHERE u.id = r.id
  AND (u.username_normalized IS NULL OR u.username_normalized = '');

ALTER TABLE public.users
  ALTER COLUMN username_normalized SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username_normalized
  ON public.users (username_normalized);

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS is_legacy_archived boolean NOT NULL DEFAULT false;

-- Archive any universal default General room while preserving all historical message records
UPDATE public.conversations
SET is_legacy_archived = true,
    is_default = false,
    updated_at = now()
WHERE is_default = true;

CREATE TABLE IF NOT EXISTS public.friend_requests (
  id serial PRIMARY KEY,
  sender_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  receiver_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status varchar(16) NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CONSTRAINT chk_friend_requests_no_self CHECK (sender_id <> receiver_id),
  CONSTRAINT chk_friend_requests_status CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_friend_requests_pending_pair
  ON public.friend_requests (LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id))
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_friend_requests_receiver_status
  ON public.friend_requests (receiver_id, status);
CREATE INDEX IF NOT EXISTS idx_friend_requests_sender_status
  ON public.friend_requests (sender_id, status);

CREATE TABLE IF NOT EXISTS public.friendships (
  id serial PRIMARY KEY,
  user_a_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  user_b_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_friendships_canonical_order CHECK (user_a_id < user_b_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_friendships_pair
  ON public.friendships (user_a_id, user_b_id);
CREATE INDEX IF NOT EXISTS idx_friendships_user_a
  ON public.friendships (user_a_id);
CREATE INDEX IF NOT EXISTS idx_friendships_user_b
  ON public.friendships (user_b_id);

CREATE TABLE IF NOT EXISTS public.group_invitations (
  id serial PRIMARY KEY,
  conversation_id integer NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  inviter_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  invited_user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status varchar(16) NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CONSTRAINT chk_group_invitations_no_self CHECK (inviter_id <> invited_user_id),
  CONSTRAINT chk_group_invitations_status CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_group_invitations_pending
  ON public.group_invitations (conversation_id, invited_user_id)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_group_invitations_invited_status
  ON public.group_invitations (invited_user_id, status);
CREATE INDEX IF NOT EXISTS idx_group_invitations_conv_status
  ON public.group_invitations (conversation_id, status);

CREATE TABLE IF NOT EXISTS public.notifications (
  id serial PRIMARY KEY,
  recipient_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  actor_id integer REFERENCES public.users(id) ON DELETE SET NULL,
  notification_type varchar(48) NOT NULL,
  reference_id integer,
  title varchar(160) NOT NULL,
  body varchar(300) NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created
  ON public.notifications (recipient_id, read_at, created_at DESC);
