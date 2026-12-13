-- Talko Phase 4 Performance & Integrity Migration (0004)
-- Ensures messages_sender_id_users_id_fk cascades on user deletion and adds covering indexes.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'messages'
      AND constraint_name = 'messages_sender_id_users_id_fk'
  ) THEN
    ALTER TABLE public.messages DROP CONSTRAINT messages_sender_id_users_id_fk;
  END IF;

  ALTER TABLE public.messages
    ADD CONSTRAINT messages_sender_id_users_id_fk
    FOREIGN KEY (sender_id) REFERENCES public.users(id) ON DELETE CASCADE;
END $$;

-- Partial index to speed up unread count aggregation per conversation
CREATE INDEX IF NOT EXISTS idx_messages_conv_active_id
  ON public.messages(conversation_id, id)
  WHERE deleted_at IS NULL;
