ALTER TABLE "users" ADD COLUMN "onboarding_dismissed_at" timestamp with time zone;--> statement-breakpoint
-- Accounts that already exist have found their way around: start them with the checklist closed.
UPDATE "users" SET "onboarding_dismissed_at" = now() WHERE "onboarding_dismissed_at" IS NULL;
