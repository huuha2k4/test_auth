-- For an isolated test database with users(id uuid). The six tables and indexes mirror the Neon audit.
CREATE TABLE planner_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name varchar(100) NOT NULL,
  color varchar(20) NOT NULL DEFAULT '#2563eb',
  icon varchar(50) DEFAULT 'folder',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id),
  UNIQUE (user_id, name)
);

CREATE TABLE planner_daily_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_date date NOT NULL,
  main_focus text,
  daily_note text,
  reflection text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, plan_date)
);

CREATE TABLE planner_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id uuid,
  title varchar(255) NOT NULL,
  description text,
  planned_date date NOT NULL,
  start_time time,
  end_time time,
  due_at timestamptz,
  status varchar(20) NOT NULL DEFAULT 'TODO' CHECK (status IN ('TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED')),
  priority varchar(20) NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
  sort_order integer NOT NULL DEFAULT 0,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  recurrence_id uuid,
  occurrence_date date,
  FOREIGN KEY (category_id, user_id) REFERENCES planner_categories(id, user_id) ON DELETE SET NULL (category_id),
  CHECK (end_time IS NULL OR start_time IS NULL OR end_time >= start_time),
  CHECK ((status = 'DONE') = (completed_at IS NOT NULL))
);

CREATE TABLE planner_subtasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES planner_tasks(id) ON DELETE CASCADE,
  title varchar(255) NOT NULL,
  is_completed boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE planner_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES planner_tasks(id) ON DELETE CASCADE,
  remind_at timestamptz NOT NULL,
  channel varchar(20) NOT NULL DEFAULT 'IN_APP' CHECK (channel IN ('IN_APP', 'EMAIL', 'PUSH')),
  status varchar(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SENT', 'FAILED', 'CANCELLED')),
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_id, remind_at, channel)
);

CREATE TABLE planner_recurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL UNIQUE REFERENCES planner_tasks(id) ON DELETE CASCADE,
  frequency varchar(20) NOT NULL CHECK (frequency IN ('DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY')),
  repeat_interval integer NOT NULL DEFAULT 1 CHECK (repeat_interval > 0),
  days_of_week smallint[] CHECK (days_of_week <@ ARRAY[1,2,3,4,5,6,7]::smallint[]),
  end_date date,
  next_run_at timestamptz,
  timezone varchar(100) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE planner_tasks ADD FOREIGN KEY (recurrence_id) REFERENCES planner_recurrences(id) ON DELETE SET NULL;
CREATE INDEX idx_planner_tasks_user_date ON planner_tasks (user_id, planned_date);
CREATE INDEX idx_planner_tasks_user_status_date ON planner_tasks (user_id, status, planned_date);
CREATE INDEX idx_planner_tasks_user_due ON planner_tasks (user_id, due_at) WHERE due_at IS NOT NULL;
CREATE INDEX idx_planner_tasks_category ON planner_tasks (category_id);
CREATE UNIQUE INDEX uq_planner_task_occurrence ON planner_tasks (recurrence_id, occurrence_date) WHERE recurrence_id IS NOT NULL;
CREATE INDEX idx_planner_subtasks_task ON planner_subtasks (task_id, sort_order);
CREATE INDEX idx_planner_reminders_task ON planner_reminders (task_id);
CREATE INDEX idx_planner_reminders_pending ON planner_reminders (remind_at) WHERE status = 'PENDING';
CREATE INDEX idx_planner_recurrences_next_run ON planner_recurrences (next_run_at) WHERE is_active = true;

CREATE FUNCTION planner_set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_planner_updated_at BEFORE UPDATE ON planner_categories FOR EACH ROW EXECUTE FUNCTION planner_set_updated_at();
CREATE TRIGGER trg_planner_updated_at BEFORE UPDATE ON planner_daily_plans FOR EACH ROW EXECUTE FUNCTION planner_set_updated_at();
CREATE TRIGGER trg_planner_updated_at BEFORE UPDATE ON planner_tasks FOR EACH ROW EXECUTE FUNCTION planner_set_updated_at();
CREATE TRIGGER trg_planner_updated_at BEFORE UPDATE ON planner_subtasks FOR EACH ROW EXECUTE FUNCTION planner_set_updated_at();
CREATE TRIGGER trg_planner_updated_at BEFORE UPDATE ON planner_reminders FOR EACH ROW EXECUTE FUNCTION planner_set_updated_at();
CREATE TRIGGER trg_planner_updated_at BEFORE UPDATE ON planner_recurrences FOR EACH ROW EXECUTE FUNCTION planner_set_updated_at();
