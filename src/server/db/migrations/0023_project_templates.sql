CREATE TABLE "project_templates" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "project_templates_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" bigint NOT NULL,
	"name" text NOT NULL,
	"data" jsonb NOT NULL,
	"created_by_member_id" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_templates_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "project_templates_name_length" CHECK (char_length(btrim("project_templates"."name")) between 1 and 80),
	CONSTRAINT "project_templates_data_size" CHECK (char_length("project_templates"."data"::text) <= 1000000)
);
--> statement-breakpoint
ALTER TABLE "project_templates" ADD CONSTRAINT "project_templates_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_templates" ADD CONSTRAINT "project_templates_member_fk" FOREIGN KEY ("created_by_member_id","workspace_id") REFERENCES "public"."workspace_members"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_templates_name_lower_unique" ON "project_templates" USING btree ("workspace_id",lower("name"));--> statement-breakpoint
CREATE INDEX "project_templates_workspace_idx" ON "project_templates" USING btree ("workspace_id");--> statement-breakpoint
-- Row-level security, like every table with a workspace_id (see 0018).
ALTER TABLE "project_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY workspace_isolation ON "project_templates" TO ptm_app USING (workspace_id = (SELECT ptm_ws()))  WITH CHECK (workspace_id = (SELECT ptm_ws()));
