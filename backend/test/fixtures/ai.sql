-- Isolated PostgreSQL fixture matching the Neon metadata audit.
CREATE TABLE ai_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title varchar(255) NOT NULL DEFAULT 'Cuộc trò chuyện mới',
  model varchar(100) NOT NULL,
  is_pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_conversations_title_check CHECK (length(trim(title)) > 0)
);
CREATE INDEX idx_ai_conversations_user ON ai_conversations (user_id, is_pinned DESC, updated_at DESC);

CREATE TABLE ai_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
  sequence_no bigint GENERATED ALWAYS AS IDENTITY (START WITH 9007199254740993),
  role varchar(20) NOT NULL,
  content text NOT NULL DEFAULT '',
  model varchar(100),
  status varchar(20) NOT NULL DEFAULT 'completed',
  input_tokens integer,
  output_tokens integer,
  response_time_ms integer,
  error_code varchar(100),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_messages_role_check CHECK (role IN ('user', 'model')),
  CONSTRAINT ai_messages_status_check CHECK (status IN ('pending', 'completed', 'failed')),
  CONSTRAINT ai_messages_metrics_check CHECK (input_tokens >= 0 AND output_tokens >= 0 AND response_time_ms >= 0)
);
CREATE INDEX idx_ai_messages_conversation ON ai_messages (conversation_id, sequence_no);

CREATE TABLE ai_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES ai_messages(id) ON DELETE CASCADE,
  object_key text NOT NULL UNIQUE,
  file_name varchar(255) NOT NULL,
  mime_type varchar(100) NOT NULL,
  file_size bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_attachments_size_check CHECK (file_size > 0)
);
CREATE INDEX idx_ai_attachments_message ON ai_attachments (message_id);

CREATE FUNCTION ai_touch_conversation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE ai_conversations SET updated_at = now() WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_ai_message_activity AFTER INSERT OR UPDATE OF content, status
ON ai_messages FOR EACH ROW EXECUTE FUNCTION ai_touch_conversation();
