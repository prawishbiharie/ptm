-- Subtasks are one level only. The composite foreign key on tasks(parent_task_id, project_id)
-- already keeps a subtask in its parent's project; this trigger covers what a foreign key cannot:
-- a parent must not itself be a subtask, and a task that has subtasks must not become one.
CREATE FUNCTION enforce_subtask_depth() RETURNS trigger AS $$
BEGIN
  IF NEW.parent_task_id IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM tasks WHERE id = NEW.parent_task_id AND parent_task_id IS NOT NULL) THEN
      RAISE EXCEPTION 'A subtask cannot have subtasks (subtasks are one level only)'
        USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM tasks WHERE parent_task_id = NEW.id) THEN
      RAISE EXCEPTION 'A task that has subtasks cannot become a subtask'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER tasks_subtask_depth
  BEFORE INSERT OR UPDATE OF parent_task_id ON tasks
  FOR EACH ROW EXECUTE FUNCTION enforce_subtask_depth();
