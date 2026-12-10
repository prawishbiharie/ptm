-- Row-level security: the database itself keeps every query inside one Workspace.
--
-- The app connects as `ptm_app`, a role that owns nothing and cannot bypass these policies. Each request tells
-- the database who is acting through two settings, `app.user_id` and `app.workspace_id` (set by the app's
-- connection wrapper, src/server/db/scope.ts). A row is visible and changeable only when its workspace_id equals
-- `app.workspace_id`. With the settings unset, nothing matches and a query sees no rows (it fails closed).
-- The owner role (migrations, backups, the purge job, `systemDb` in the app) is not subject to the policies.
--
-- A new table with a workspace_id column must be added to the loop below in a later migration, the same way.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ptm_app') THEN
    CREATE ROLE ptm_app NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO ptm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ptm_app;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ptm_app;
--> statement-breakpoint
-- Tables and partitions created later (new migrations, the monthly activity partitions) get the same grants.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ptm_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ptm_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION ptm_ws() RETURNS bigint LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.workspace_id', true), '')::bigint $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION ptm_user() RETURNS bigint LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::bigint $$;
--> statement-breakpoint
-- Every table that carries a workspace_id: only that Workspace's rows, for reading and for writing.
-- Partitions of activity_log need nothing of their own: the app always goes through the parent table.
DO $$
DECLARE
  t text;
BEGIN
  FOR t IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'workspace_id' AND NOT a.attisdropped
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relispartition AND c.relname <> 'workspace_members'
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY workspace_isolation ON %I TO ptm_app USING (workspace_id = (SELECT ptm_ws())) WITH CHECK (workspace_id = (SELECT ptm_ws()))',
      t
    );
  END LOOP;
END
$$;
--> statement-breakpoint
-- Memberships: a person can always see their own (that is how the Workspace list is found), but only the
-- current Workspace's members can be added, changed or removed.
ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY members_read ON workspace_members FOR SELECT TO ptm_app
  USING (workspace_id = (SELECT ptm_ws()) OR user_id = (SELECT ptm_user()));
--> statement-breakpoint
CREATE POLICY members_insert ON workspace_members FOR INSERT TO ptm_app WITH CHECK (workspace_id = (SELECT ptm_ws()));
--> statement-breakpoint
CREATE POLICY members_update ON workspace_members FOR UPDATE TO ptm_app
  USING (workspace_id = (SELECT ptm_ws())) WITH CHECK (workspace_id = (SELECT ptm_ws()));
--> statement-breakpoint
CREATE POLICY members_delete ON workspace_members FOR DELETE TO ptm_app USING (workspace_id = (SELECT ptm_ws()));
--> statement-breakpoint
-- Workspaces: visible when current or when the person is a member (the Workspace switcher); only the current one
-- can be changed. Creating and hard-deleting a Workspace has no policy, so the app cannot: those run on the owner connection.
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY workspaces_read ON workspaces FOR SELECT TO ptm_app
  USING (
    id = (SELECT ptm_ws())
    OR EXISTS (SELECT 1 FROM workspace_members m WHERE m.workspace_id = workspaces.id AND m.user_id = (SELECT ptm_user()) AND m.removed_at IS NULL)
  );
--> statement-breakpoint
CREATE POLICY workspaces_update ON workspaces FOR UPDATE TO ptm_app
  USING (id = (SELECT ptm_ws())) WITH CHECK (id = (SELECT ptm_ws()));
