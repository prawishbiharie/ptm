ALTER TABLE "comments" ADD COLUMN "search_vector" "tsvector";--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "search_vector" "tsvector";--> statement-breakpoint
CREATE INDEX "comments_search_vector_idx" ON "comments" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "tasks_search_vector_idx" ON "tasks" USING gin ("search_vector");--> statement-breakpoint
-- All text inside a rich-text document (Tiptap JSON), joined with spaces.
CREATE FUNCTION ptm_doc_text(doc jsonb) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT coalesce(string_agg(x, ' '), '')
  FROM jsonb_array_elements_text(coalesce(jsonb_path_query_array(doc, 'strict $.**.text', '{}', true), '[]'::jsonb)) AS x
$$;--> statement-breakpoint
-- The 'simple' configuration (no language-specific stemming) so any language works; the app matches word prefixes.
CREATE FUNCTION tasks_search_vector_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.search_vector := setweight(to_tsvector('simple', NEW.title), 'A') || setweight(to_tsvector('simple', ptm_doc_text(NEW.description)), 'B');
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE FUNCTION comments_search_vector_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.search_vector := to_tsvector('simple', ptm_doc_text(NEW.body));
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER tasks_search_vector BEFORE INSERT OR UPDATE OF title, description ON tasks FOR EACH ROW EXECUTE FUNCTION tasks_search_vector_update();--> statement-breakpoint
CREATE TRIGGER comments_search_vector BEFORE INSERT OR UPDATE OF body ON comments FOR EACH ROW EXECUTE FUNCTION comments_search_vector_update();--> statement-breakpoint
-- Existing rows.
UPDATE tasks SET search_vector = setweight(to_tsvector('simple', title), 'A') || setweight(to_tsvector('simple', ptm_doc_text(description)), 'B');--> statement-breakpoint
UPDATE comments SET search_vector = to_tsvector('simple', ptm_doc_text(body));
