ALTER TABLE "notifications" DROP CONSTRAINT "notifications_comment_id_comments_id_fk";
--> statement-breakpoint
DROP INDEX "activity_log_workspace_time_idx";--> statement-breakpoint
DROP INDEX "projects_name_trgm_idx";--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_id_task_unique" UNIQUE("id","task_id");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_comment_fk" FOREIGN KEY ("comment_id","task_id") REFERENCES "public"."comments"("id","task_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_provider_account_unique" ON "accounts" USING btree ("provider_id","account_id");--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_body_object" CHECK (jsonb_typeof("comments"."body") = 'object');--> statement-breakpoint
ALTER TABLE "project_user_state" ADD CONSTRAINT "project_user_state_view_prefs_object" CHECK (jsonb_typeof("project_user_state"."view_prefs") = 'object');--> statement-breakpoint
ALTER TABLE "sections" ADD CONSTRAINT "sections_position_finite" CHECK ("sections"."position" < 'Infinity' and "sections"."position" > '-Infinity');--> statement-breakpoint
ALTER TABLE "statuses" ADD CONSTRAINT "statuses_position_finite" CHECK ("statuses"."position" < 'Infinity' and "statuses"."position" > '-Infinity');--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_subtask_no_section" CHECK ("tasks"."parent_task_id" is null or "tasks"."section_id" is null);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_date_only_due_at_midnight" CHECK ("tasks"."due_has_time" or "tasks"."due_at" is null or ("tasks"."due_at" at time zone 'UTC')::time = '00:00');--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_position_finite" CHECK ("tasks"."position" < 'Infinity' and "tasks"."position" > '-Infinity');--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_description_object" CHECK ("tasks"."description" is null or jsonb_typeof("tasks"."description") = 'object');--> statement-breakpoint
ALTER TABLE "labels" ADD CONSTRAINT "labels_color_known" CHECK ("labels"."color" in ('accent', 'success', 'warning', 'danger', 'neutral'));--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_email_lower" CHECK ("invitations"."email" = lower("invitations"."email"));