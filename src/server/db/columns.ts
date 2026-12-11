import { bigint, customType, timestamp, uuid } from "drizzle-orm/pg-core";

/** Postgres full-text document. Filled by database triggers (see migration 0026), never by the app. */
export const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

/**
 * Column sets shared by every table (docs/data-model.md, "Conventions for every table").
 * Spread them into a table definition, e.g. `pgTable("projects", { ...idColumn, ...publicId(), ... })`.
 */

/** Internal primary key. Used for joins and foreign keys only; never exposed outside the DB layer. */
export const idColumn = {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
};

/**
 * Public id for entities users can address. The only id shown in URLs and the API.
 * A function, not a shared object: the unique constraint is named after the table it is first
 * used in, so each table needs its own builder.
 */
export const publicId = () => ({
  uuid: uuid().notNull().unique().defaultRandom(),
});

export const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** Soft delete for user content; hard delete happens only in a purge job. */
export const softDelete = {
  deletedAt: timestamp({ withTimezone: true }),
};

/** Archived state (hidden from default views, still recoverable). */
export const archivable = {
  archivedAt: timestamp({ withTimezone: true }),
};
