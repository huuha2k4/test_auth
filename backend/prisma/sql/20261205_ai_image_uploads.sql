-- Run manually after approval. Existing conversations, messages and attachments are unchanged.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE public.ai_image_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  object_key text NOT NULL UNIQUE,
  file_name varchar(255) NOT NULL,
  mime_type varchar(100) NOT NULL,
  file_size integer NOT NULL CHECK (file_size > 0),
  state varchar(20) NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'attached', 'cleanup')),
  expires_at timestamptz NOT NULL,
  cleanup_after timestamptz NOT NULL
);

-- Keep object keys after the conversation is deleted so cleanup can be retried.
CREATE INDEX idx_ai_uploads_conversation ON public.ai_image_uploads (conversation_id, user_id);
CREATE INDEX idx_ai_uploads_cleanup ON public.ai_image_uploads (user_id, state, cleanup_after);
COMMIT;
