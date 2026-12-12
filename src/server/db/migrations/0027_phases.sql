CREATE TABLE "phases" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "phases_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" bigint NOT NULL,
	"project_id" bigint NOT NULL,
	"name" text NOT NULL,
	"start_date" date,
	"target_date" date,
	"completed_at" timestamp with time zone,
	"position" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "phases_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "phases_id_project_unique" UNIQUE("id","project_id"),
	CONSTRAINT "phases_position_finite" CHECK ("phases"."position" < 'Infinity' and "phases"."position" > '-Infinity'),
	CONSTRAINT "phases_name_length" CHECK (char_length(btrim("phases"."name")) between 1 and 80),
	CONSTRAINT "phases_dates_ordered" CHECK ("phases"."start_date" is null or "phases"."target_date" is null or "phases"."start_date" <= "phases"."target_date")
);
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "phase_id" bigint;--> statement-breakpoint
ALTER TABLE "phases" ADD CONSTRAINT "phases_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phases" ADD CONSTRAINT "phases_project_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "public"."projects"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "phases_project_name_lower_unique" ON "phases" USING btree ("project_id",lower("name"));--> statement-breakpoint
CREATE INDEX "phases_project_idx" ON "phases" USING btree ("workspace_id","project_id","position");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_phase_fk" FOREIGN KEY ("phase_id","project_id") REFERENCES "public"."phases"("id","project_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tasks_phase_idx" ON "tasks" USING btree ("phase_id");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_subtask_no_phase" CHECK ("tasks"."parent_task_id" is null or "tasks"."phase_id" is null);--> statement-breakpoint
CREATE TRIGGER phases_set_updated_at BEFORE UPDATE ON phases FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER ptm_realtime_phases AFTER INSERT OR UPDATE OR DELETE ON "phases" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();--> statement-breakpoint
-- Row-level security, like every table with a workspace_id (see 0018).
ALTER TABLE "phases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY workspace_isolation ON "phases" TO ptm_app USING (workspace_id = (SELECT ptm_ws())) WITH CHECK (workspace_id = (SELECT ptm_ws()));
