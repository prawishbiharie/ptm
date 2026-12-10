CREATE TABLE "task_assignees" (
	"workspace_id" bigint NOT NULL,
	"task_id" bigint NOT NULL,
	"member_id" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_assignees_pk" PRIMARY KEY("task_id","member_id")
);
--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_assignee_fk";
--> statement-breakpoint
DROP INDEX "tasks_assignee_due_idx";--> statement-breakpoint
ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_task_fk" FOREIGN KEY ("task_id","workspace_id") REFERENCES "public"."tasks"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_member_fk" FOREIGN KEY ("member_id","workspace_id") REFERENCES "public"."workspace_members"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "task_assignees_member_idx" ON "task_assignees" USING btree ("workspace_id","member_id");--> statement-breakpoint
-- Carry every existing assignment over before the old column goes (the foreign keys above have just checked nothing).
INSERT INTO "task_assignees" ("workspace_id", "task_id", "member_id", "created_at")
	SELECT "workspace_id", "id", "assignee_member_id", "updated_at" FROM "tasks" WHERE "assignee_member_id" IS NOT NULL;--> statement-breakpoint
-- Changes to assignees reach other people's open pages like every other task change (see 0010_realtime_triggers).
CREATE TRIGGER ptm_realtime_task_assignees AFTER INSERT OR UPDATE OR DELETE ON "task_assignees" FOR EACH ROW EXECUTE FUNCTION ptm_notify_workspace_change();--> statement-breakpoint
ALTER TABLE "tasks" DROP COLUMN "assignee_member_id";