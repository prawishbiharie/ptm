DROP INDEX "project_user_state_recent_idx";--> statement-breakpoint
ALTER TABLE "project_user_state" ADD COLUMN "sidebar_position" integer;--> statement-breakpoint
CREATE INDEX "project_user_state_member_idx" ON "project_user_state" USING btree ("workspace_id","workspace_member_id","sidebar_position");--> statement-breakpoint
ALTER TABLE "project_user_state" DROP COLUMN "last_visited_at";