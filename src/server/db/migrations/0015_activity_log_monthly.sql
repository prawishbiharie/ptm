-- The activity log is append-only and the largest table, so it is stored in monthly partitions (by created_at, UTC):
-- old months can later be detached, moved or dropped in one cheap step instead of a huge DELETE. Converting now,
-- while it is small. Drizzle cannot express partitioning, so this file is written by hand; the schema snapshot
-- only knows the new primary key (id, created_at), which partitioning requires.

-- 1. Move the old table (and the names its index-backed constraints and sequence hold) out of the way.
ALTER TABLE "activity_log" RENAME TO "activity_log_old";--> statement-breakpoint
ALTER INDEX "activity_log_pkey" RENAME TO "activity_log_old_pkey";--> statement-breakpoint
ALTER INDEX "activity_log_entity_idx" RENAME TO "activity_log_old_entity_idx";--> statement-breakpoint
ALTER INDEX "activity_log_actor_idx" RENAME TO "activity_log_old_actor_idx";--> statement-breakpoint
ALTER SEQUENCE "activity_log_id_seq" RENAME TO "activity_log_old_id_seq";--> statement-breakpoint

-- 2. The partitioned table, with the same columns, checks, foreign keys and indexes.
CREATE TABLE "activity_log" (
	"id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
	"workspace_id" bigint NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" bigint NOT NULL,
	"actor_member_id" bigint NOT NULL,
	"action" text NOT NULL,
	"changes" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_log_pkey" PRIMARY KEY ("id", "created_at"),
	CONSTRAINT "activity_log_entity_type_known" CHECK ("entity_type" in ('task', 'project', 'workspace')),
	CONSTRAINT "activity_log_action_shape" CHECK ("action" ~ '^[a-z]+[.][a-z_]+$'),
	CONSTRAINT "activity_log_changes_size" CHECK ("changes" is null or char_length("changes"::text) <= 20000)
) PARTITION BY RANGE ("created_at");--> statement-breakpoint
ALTER TABLE "activity_log" ADD CONSTRAINT "activity_log_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id");--> statement-breakpoint
ALTER TABLE "activity_log" ADD CONSTRAINT "activity_log_actor_fk" FOREIGN KEY ("actor_member_id", "workspace_id") REFERENCES "public"."workspace_members"("id", "workspace_id");--> statement-breakpoint
CREATE INDEX "activity_log_entity_idx" ON "activity_log" USING btree ("workspace_id", "entity_type", "entity_id", "created_at");--> statement-breakpoint
CREATE INDEX "activity_log_actor_idx" ON "activity_log" USING btree ("actor_member_id");--> statement-breakpoint

-- 3. A catch-all partition, so a write never fails when a month was not created in time (the daily job creates them
--    ahead). Rows that land here stay readable; that month's partition just cannot be created while it holds some.
CREATE TABLE "activity_log_default" PARTITION OF "activity_log" DEFAULT;--> statement-breakpoint

-- 4. Creates the monthly partitions from `from_month` up to `months_ahead` months after the current one. Safe to run
--    again; called by the migration and by scripts/purge.mjs every day.
CREATE OR REPLACE FUNCTION "ensure_activity_log_partitions"(from_month timestamptz DEFAULT now(), months_ahead integer DEFAULT 3)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
	month_start timestamptz := date_trunc('month', from_month AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
	last_start timestamptz := (date_trunc('month', now() AT TIME ZONE 'UTC') + make_interval(months => months_ahead)) AT TIME ZONE 'UTC';
	part text;
	created integer := 0;
BEGIN
	WHILE month_start <= last_start LOOP
		part := 'activity_log_' || to_char(month_start AT TIME ZONE 'UTC', 'YYYY_MM');
		IF to_regclass(part) IS NULL THEN
			BEGIN
				EXECUTE format('CREATE TABLE %I PARTITION OF activity_log FOR VALUES FROM (%L) TO (%L)',
					part, month_start, month_start + interval '1 month');
				created := created + 1;
			EXCEPTION WHEN check_violation THEN
				-- The default partition already holds rows of this month; leave them there.
				RAISE WARNING 'activity_log: % not created, the default partition has rows for that month', part;
			END;
		END IF;
		month_start := ((month_start AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC';
	END LOOP;
	RETURN created;
END
$$;--> statement-breakpoint

-- 5. Partitions for every month that has history, then the rows (ids kept), then the id counter.
SELECT "ensure_activity_log_partitions"(coalesce((SELECT min("created_at") FROM "activity_log_old"), now()), 3);--> statement-breakpoint
INSERT INTO "activity_log" ("id", "workspace_id", "entity_type", "entity_id", "actor_member_id", "action", "changes", "created_at")
	OVERRIDING SYSTEM VALUE
	SELECT "id", "workspace_id", "entity_type", "entity_id", "actor_member_id", "action", "changes", "created_at" FROM "activity_log_old";--> statement-breakpoint
SELECT setval(pg_get_serial_sequence('"activity_log"', 'id'), coalesce((SELECT max("id") FROM "activity_log"), 0) + 1, false);--> statement-breakpoint
DROP TABLE "activity_log_old";
