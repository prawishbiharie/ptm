CREATE TABLE "my_day" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "my_day_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"workspace_id" bigint NOT NULL,
	"member_id" bigint NOT NULL,
	"task_id" bigint NOT NULL,
	"plan_date" date NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "my_day_member_task_unique" UNIQUE("member_id","task_id")
);
--> statement-breakpoint
ALTER TABLE "my_day" ADD CONSTRAINT "my_day_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "my_day" ADD CONSTRAINT "my_day_member_fk" FOREIGN KEY ("member_id","workspace_id") REFERENCES "public"."workspace_members"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "my_day" ADD CONSTRAINT "my_day_task_fk" FOREIGN KEY ("task_id","workspace_id") REFERENCES "public"."tasks"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "my_day_member_date_idx" ON "my_day" USING btree ("workspace_id","member_id","plan_date");--> statement-breakpoint
CREATE INDEX "my_day_task_idx" ON "my_day" USING btree ("task_id");--> statement-breakpoint
-- Row-level security, like every table with a workspace_id (see 0018): the app only ever sees its current Workspace's rows.
ALTER TABLE "my_day" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY workspace_isolation ON "my_day" TO ptm_app USING (workspace_id = (SELECT ptm_ws())) WITH CHECK (workspace_id = (SELECT ptm_ws()));
