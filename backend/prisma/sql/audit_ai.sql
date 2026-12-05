SELECT 'table' AS kind, c.relname AS name, jsonb_build_object('rls', c.relrowsecurity) AS definition
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('ai_conversations', 'ai_messages', 'ai_attachments') AND c.relkind IN ('r', 'p')
UNION ALL
SELECT 'column', table_name || '.' || column_name,
  jsonb_build_object('type', udt_name, 'length', character_maximum_length, 'nullable', is_nullable,
    'default', column_default, 'identity', identity_generation, 'ordinal', ordinal_position)
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name IN ('ai_conversations', 'ai_messages', 'ai_attachments')
UNION ALL
SELECT 'constraint', c.relname || '.' || k.conname, to_jsonb(pg_get_constraintdef(k.oid))
FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('ai_conversations', 'ai_messages', 'ai_attachments')
UNION ALL
SELECT 'index', tablename || '.' || indexname, to_jsonb(indexdef)
FROM pg_indexes WHERE schemaname = 'public' AND tablename IN ('ai_conversations', 'ai_messages', 'ai_attachments')
UNION ALL
SELECT 'trigger', c.relname || '.' || t.tgname,
  jsonb_build_object('enabled', t.tgenabled, 'trigger', pg_get_triggerdef(t.oid), 'function', pg_get_functiondef(t.tgfoid))
FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('ai_conversations', 'ai_messages', 'ai_attachments') AND NOT t.tgisinternal
UNION ALL
SELECT 'enum', a.udt_name, jsonb_agg(e.enumlabel ORDER BY e.enumsortorder)
FROM (SELECT DISTINCT udt_schema, udt_name FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name IN ('ai_conversations', 'ai_messages', 'ai_attachments')) a
JOIN pg_namespace n ON n.nspname = a.udt_schema
JOIN pg_type t ON t.typnamespace = n.oid AND t.typname = a.udt_name
JOIN pg_enum e ON e.enumtypid = t.oid
GROUP BY a.udt_name
UNION ALL
SELECT 'identity', 'ai_messages.sequence_no',
  jsonb_build_object('sequence', s.seqrelid::regclass::text, 'increment', s.seqincrement, 'cache', s.seqcache)
FROM pg_sequence s
WHERE s.seqrelid = pg_get_serial_sequence(to_regclass('public.ai_messages')::text, 'sequence_no')::regclass
UNION ALL
SELECT 'database', 'default_collation',
  jsonb_build_object('collation', datcollate, 'provider', datlocprovider, 'vietnamese_ilike', 'Tiêu đề' ILIKE 'tiÊu đề')
FROM pg_database WHERE datname = current_database()
ORDER BY kind, name;
