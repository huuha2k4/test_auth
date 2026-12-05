-- Schema fixture for isolated PostgreSQL test databases only, reflecting the audited Neon schema.
CREATE TABLE knowledge_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, parent_id uuid,
  name varchar(150) NOT NULL, description text, color varchar(20) DEFAULT '#6366F1',
  sort_order integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_knowledge_folder_owner UNIQUE (id, user_id),
  CONSTRAINT fk_knowledge_folder_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_knowledge_folder_parent FOREIGN KEY (parent_id, user_id) REFERENCES knowledge_folders(id, user_id) ON DELETE RESTRICT,
  CONSTRAINT chk_folder_name CHECK (length(trim(name)) > 0),
  CONSTRAINT chk_folder_not_self_parent CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE TABLE knowledge_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, folder_id uuid,
  title varchar(255) NOT NULL, content jsonb NOT NULL DEFAULT '{"type":"doc","content":[{"type":"paragraph"}]}',
  content_text text NOT NULL DEFAULT '', is_favorite boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0, last_viewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_knowledge_document_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_knowledge_document_folder FOREIGN KEY (folder_id, user_id) REFERENCES knowledge_folders(id, user_id) ON DELETE RESTRICT,
  CONSTRAINT chk_document_title CHECK (length(trim(title)) > 0),
  CONSTRAINT chk_document_content CHECK (jsonb_typeof(content) = 'object')
);
CREATE INDEX idx_kf_user_parent ON knowledge_folders (user_id, parent_id);
CREATE INDEX idx_kf_sort_order ON knowledge_folders (user_id, parent_id, sort_order);
CREATE INDEX idx_kd_user_folder ON knowledge_documents (user_id, folder_id);
CREATE INDEX idx_kd_sort_order ON knowledge_documents (user_id, folder_id, sort_order);
CREATE INDEX idx_kd_updated ON knowledge_documents (user_id, updated_at DESC);
CREATE INDEX idx_kd_favorite ON knowledge_documents (user_id) WHERE is_favorite = true;
CREATE INDEX idx_kd_recent_view ON knowledge_documents (user_id, last_viewed_at DESC NULLS LAST);
CREATE FUNCTION knowledge_set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_knowledge_folders_updated BEFORE UPDATE ON knowledge_folders
FOR EACH ROW EXECUTE FUNCTION knowledge_set_updated_at();
CREATE TRIGGER trg_knowledge_documents_updated BEFORE UPDATE ON knowledge_documents
FOR EACH ROW EXECUTE FUNCTION knowledge_set_updated_at();
