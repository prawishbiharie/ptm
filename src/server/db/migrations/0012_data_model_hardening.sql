-- Trigram search: the command palette matches names and titles with ILIKE '%text%'.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE INDEX "activity_log_workspace_time_idx" ON "activity_log" USING btree ("workspace_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "workspace_members_user_idx" ON "workspace_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "projects_name_trgm_idx" ON "projects" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "sections_project_name_lower_unique" ON "sections" USING btree ("project_id",lower("name"));--> statement-breakpoint
CREATE INDEX "tasks_title_trgm_idx" ON "tasks" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "invitations_email_idx" ON "invitations" USING btree ("email");--> statement-breakpoint
CREATE INDEX "notifications_unread_idx" ON "notifications" USING btree ("workspace_id","recipient_member_id") WHERE "notifications"."read_at" is null;--> statement-breakpoint
ALTER TABLE "workspace_email_settings" ADD CONSTRAINT "workspace_email_settings_security_known" CHECK ("workspace_email_settings"."security" in ('none', 'starttls', 'tls'));--> statement-breakpoint
ALTER TABLE "workspace_email_settings" ADD CONSTRAINT "workspace_email_settings_port_range" CHECK ("workspace_email_settings"."port" between 1 and 65535);--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_name_length" CHECK (char_length(btrim("workspaces"."name")) between 1 and 80);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_name_length" CHECK (char_length(btrim("projects"."name")) between 1 and 80);--> statement-breakpoint
ALTER TABLE "sections" ADD CONSTRAINT "sections_name_length" CHECK (char_length(btrim("sections"."name")) between 1 and 80);--> statement-breakpoint
ALTER TABLE "statuses" ADD CONSTRAINT "statuses_name_length" CHECK (char_length(btrim("statuses"."name")) between 1 and 40);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_title_length" CHECK (char_length(btrim("tasks"."title")) between 1 and 500);--> statement-breakpoint
ALTER TABLE "labels" ADD CONSTRAINT "labels_name_length" CHECK (char_length(btrim("labels"."name")) between 1 and 40);--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_role_invitable" CHECK ("invitations"."role" in ('admin', 'member'));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_known" CHECK ("notifications"."type" in ('mention', 'assignment'));
--> statement-breakpoint
-- updated_at is kept by the database, so a script, a migration or a hand-made fix cannot leave it stale.
CREATE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER accounts_set_updated_at BEFORE UPDATE ON accounts FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER comments_set_updated_at BEFORE UPDATE ON comments FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER labels_set_updated_at BEFORE UPDATE ON labels FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER project_user_state_set_updated_at BEFORE UPDATE ON project_user_state FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER projects_set_updated_at BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER sections_set_updated_at BEFORE UPDATE ON sections FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER sessions_set_updated_at BEFORE UPDATE ON sessions FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER statuses_set_updated_at BEFORE UPDATE ON statuses FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER tasks_set_updated_at BEFORE UPDATE ON tasks FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER verifications_set_updated_at BEFORE UPDATE ON verifications FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER workspace_email_settings_set_updated_at BEFORE UPDATE ON workspace_email_settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER workspace_members_set_updated_at BEFORE UPDATE ON workspace_members FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER workspaces_set_updated_at BEFORE UPDATE ON workspaces FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
-- completed_at follows the status category: set (once) while a task is in a Done status, empty otherwise.
-- Fix any row that already disagrees before the trigger takes over.
UPDATE tasks t SET completed_at = COALESCE(t.completed_at, t.updated_at)
  FROM statuses s WHERE s.id = t.status_id AND s.category = 'done' AND t.completed_at IS NULL;
--> statement-breakpoint
UPDATE tasks t SET completed_at = NULL
  FROM statuses s WHERE s.id = t.status_id AND s.category <> 'done' AND t.completed_at IS NOT NULL;
--> statement-breakpoint
CREATE FUNCTION sync_task_completed_at() RETURNS trigger AS $$
DECLARE
  cat status_category;
BEGIN
  SELECT category INTO cat FROM statuses WHERE id = NEW.status_id;
  IF cat = 'done' THEN
    NEW.completed_at := COALESCE(NEW.completed_at, now());
  ELSE
    NEW.completed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER tasks_sync_completed_at
  BEFORE INSERT OR UPDATE OF status_id, completed_at ON tasks
  FOR EACH ROW EXECUTE FUNCTION sync_task_completed_at();
