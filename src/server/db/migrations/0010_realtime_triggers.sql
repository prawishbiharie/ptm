-- Real-time updates: tell listening servers that something changed in a Workspace.
-- The signal carries only the Workspace id (never data), so it cannot leak anything; each client then
-- refetches what it is allowed to see. Identical signals inside one transaction are delivered once.
CREATE OR REPLACE FUNCTION ptm_notify_workspace_change() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM pg_notify('ptm_changes', OLD.workspace_id::text);
  ELSE
    PERFORM pg_notify('ptm_changes', NEW.workspace_id::text);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION ptm_notify_workspace_row_change() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify('ptm_changes', NEW.id::text);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER ptm_realtime_tasks AFTER INSERT OR UPDATE OR DELETE ON "tasks" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();
--> statement-breakpoint
CREATE TRIGGER ptm_realtime_comments AFTER INSERT OR UPDATE OR DELETE ON "comments" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();
--> statement-breakpoint
CREATE TRIGGER ptm_realtime_sections AFTER INSERT OR UPDATE OR DELETE ON "sections" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();
--> statement-breakpoint
CREATE TRIGGER ptm_realtime_labels AFTER INSERT OR UPDATE OR DELETE ON "labels" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();
--> statement-breakpoint
CREATE TRIGGER ptm_realtime_task_labels AFTER INSERT OR UPDATE OR DELETE ON "task_labels" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();
--> statement-breakpoint
CREATE TRIGGER ptm_realtime_statuses AFTER INSERT OR UPDATE OR DELETE ON "statuses" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();
--> statement-breakpoint
CREATE TRIGGER ptm_realtime_projects AFTER INSERT OR UPDATE OR DELETE ON "projects" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();
--> statement-breakpoint
CREATE TRIGGER ptm_realtime_project_members AFTER INSERT OR UPDATE OR DELETE ON "project_members" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();
--> statement-breakpoint
CREATE TRIGGER ptm_realtime_project_key_aliases AFTER INSERT OR UPDATE OR DELETE ON "project_key_aliases" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();
--> statement-breakpoint
CREATE TRIGGER ptm_realtime_task_key_aliases AFTER INSERT OR UPDATE OR DELETE ON "task_key_aliases" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();
--> statement-breakpoint
CREATE TRIGGER ptm_realtime_workspace_members AFTER INSERT OR UPDATE OR DELETE ON "workspace_members" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();
--> statement-breakpoint
CREATE TRIGGER ptm_realtime_invitations AFTER INSERT OR UPDATE OR DELETE ON "invitations" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();
--> statement-breakpoint
CREATE TRIGGER ptm_realtime_notifications AFTER INSERT OR UPDATE OR DELETE ON "notifications" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();
--> statement-breakpoint
CREATE TRIGGER ptm_realtime_workspaces AFTER INSERT OR UPDATE ON "workspaces" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_row_change();
