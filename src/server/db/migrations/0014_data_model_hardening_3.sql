ALTER TABLE "users" ADD COLUMN "time_zone" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "description_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "activity_log_actor_idx" ON "activity_log" USING btree ("actor_member_id");--> statement-breakpoint
CREATE INDEX "comments_author_idx" ON "comments" USING btree ("author_member_id");--> statement-breakpoint
CREATE INDEX "project_user_state_project_idx" ON "project_user_state" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "projects_created_by_idx" ON "projects" USING btree ("created_by_member_id");--> statement-breakpoint
CREATE INDEX "tasks_status_idx" ON "tasks" USING btree ("status_id");--> statement-breakpoint
CREATE INDEX "tasks_created_by_idx" ON "tasks" USING btree ("created_by_member_id");--> statement-breakpoint
CREATE INDEX "invitations_invited_by_idx" ON "invitations" USING btree ("invited_by_member_id");--> statement-breakpoint
CREATE INDEX "notifications_task_idx" ON "notifications" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "notifications_actor_idx" ON "notifications" USING btree ("actor_member_id");--> statement-breakpoint
ALTER TABLE "activity_log" ADD CONSTRAINT "activity_log_entity_type_known" CHECK ("activity_log"."entity_type" in ('task', 'project', 'workspace'));--> statement-breakpoint
ALTER TABLE "activity_log" ADD CONSTRAINT "activity_log_action_shape" CHECK ("activity_log"."action" ~ '^[a-z]+[.][a-z_]+$');--> statement-breakpoint
ALTER TABLE "activity_log" ADD CONSTRAINT "activity_log_changes_size" CHECK ("activity_log"."changes" is null or char_length("activity_log"."changes"::text) <= 20000);--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_body_size" CHECK (char_length("comments"."body"::text) <= 30000);--> statement-breakpoint
ALTER TABLE "workspace_email_settings" ADD CONSTRAINT "workspace_email_settings_host_length" CHECK (char_length("workspace_email_settings"."host") between 1 and 253);--> statement-breakpoint
ALTER TABLE "workspace_email_settings" ADD CONSTRAINT "workspace_email_settings_from_email_length" CHECK (char_length("workspace_email_settings"."from_email") between 3 and 254);--> statement-breakpoint
ALTER TABLE "workspace_email_settings" ADD CONSTRAINT "workspace_email_settings_from_name_length" CHECK ("workspace_email_settings"."from_name" is null or char_length("workspace_email_settings"."from_name") <= 100);--> statement-breakpoint
ALTER TABLE "workspace_email_settings" ADD CONSTRAINT "workspace_email_settings_username_length" CHECK ("workspace_email_settings"."username" is null or char_length("workspace_email_settings"."username") <= 254);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_name_length" CHECK (char_length(btrim("users"."name")) between 1 and 80);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_email_shape" CHECK (char_length("users"."email") between 3 and 254 and "users"."email" = lower("users"."email") and position('@' in "users"."email") > 1);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_avatar_url_length" CHECK ("users"."avatar_url" is null or char_length("users"."avatar_url") <= 2048);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_time_zone_shape" CHECK ("users"."time_zone" is null or "users"."time_zone" ~ '^[A-Za-z][A-Za-z0-9_+/-]{0,63}$');--> statement-breakpoint
ALTER TABLE "project_user_state" ADD CONSTRAINT "project_user_state_view_prefs_size" CHECK (char_length("project_user_state"."view_prefs"::text) <= 20000);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_description_length" CHECK ("projects"."description" is null or char_length("projects"."description") <= 2000);--> statement-breakpoint
ALTER TABLE "task_key_aliases" ADD CONSTRAINT "task_key_aliases_key_format" CHECK ("task_key_aliases"."key" ~ '^[A-Z][A-Z0-9]{1,9}$');--> statement-breakpoint
ALTER TABLE "task_key_aliases" ADD CONSTRAINT "task_key_aliases_number_positive" CHECK ("task_key_aliases"."number" >= 1);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_description_size" CHECK ("tasks"."description" is null or char_length("tasks"."description"::text) <= 300000);--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_token_hash_shape" CHECK ("invitations"."token_hash" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_email_length" CHECK (char_length("invitations"."email") between 3 and 254);