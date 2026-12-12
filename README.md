<p align="center">
  <img src="public/brand/banner.svg" alt="PTM: Project and Task Management for teams" width="100%">
</p>

**Project & Task Management for teams.** The power of a structured project tracker with the simplicity of a personal to-do list: plan work in Workspaces, break it into projects and tasks, and keep everyone in sync in real time. Works as well for one person as for a team.

> **Status:** pre-release. The core product is built and running; see [Features](#features).

## Features

**Organise work**
- **Workspaces** as the top-level unit. Solo use is simply a Workspace of one. Roles: Owner, Admin and Member.
- **Projects** with **Sections** and **Phases** (stages with optional dates and progress), readable task keys (`WEB-12`), favorites, archive and restore, plus **project templates** and duplicating a project.
- **Tasks** with rich-text descriptions, status, priority, assignee, due date, labels, repeating (recurring) schedules and one level of subtasks.
- **Comments** with `@mentions`, and a full **activity history** for every task.

**Move quickly**
- **List** (compact one-line rows), **Board** (equal-height cards, drag between columns, reorder), **Calendar** (month and week of due dates, drag to reschedule) and **My Tasks** (My Day, Today, Upcoming, Overdue) views, with filtering, grouping and display options remembered per project.
- **Search** across titles, descriptions and comments, and private **reminders**.
- **Quick-add** that understands `#project`, `+person`, `@label`, `/section`, priorities (`p1`–`p4`) and plain dates such as "tomorrow".
- **Command palette** (`Ctrl/Cmd + K`) and keyboard shortcuts throughout.
- **Real-time updates**: changes made by teammates appear without reloading.

**Collaborate**
- **Invitations** by link or email, role management, ownership transfer.
- **Notifications** in an in-app inbox, plus optional email for mentions and assignments.
- Email (invitations, password reset, verification, mentions and assignments) is sent through one SMTP server set in the host environment.

**Built for every screen**
- Responsive layouts for phone, tablet and desktop, with touch gestures (swipe to complete, long-press to drag) and a phone-first bottom bar.
- Light and dark themes.

**Run it yourself**
- Email and password accounts with email verification, password reset and optional **two-factor authentication** (authenticator app plus recovery codes).
- **Workspace settings** and **Account settings**, each split into one page per section.
- **Sign-up control**: open, restricted to chosen email domains, or invitation only.
- Trash with restore, Workspace deletion with a 30-day restore window, a **data export** (a zip with one folder per project, or JSON and CSV) with an **import** of it back as new projects, and database **backup** and **restore** scripts.
- Terms of Use and Privacy Policy pages, branded error pages, JSON error logs and a health endpoint.

## How work is organised

```
Workspace
  └─ Project            (key such as WEB, so tasks read WEB-12)
       ├─ Section       optional named group inside a project
       ├─ Phase         optional stage with dates and progress
       └─ Task
            └─ Subtask  one level only
```

- **Workspace:** the top-level unit: its own people, projects, labels and settings. Solo use is a Workspace of one. Roles: Owner, Admin and Member.
- **Project:** a body of work with its own tasks, statuses, sections and phases. Projects can be private, archived, duplicated or made from a template.
- **Task:** the unit of work. It has a title, rich-text description, status, priority, assignees, due date, labels, an optional repeat schedule and comments. A task belongs to exactly one project.
- **Subtask:** a checklist-style step under a task. Subtasks go one level deep and carry the same fields as tasks.

Labels cut across everything: a label is shared by the whole Workspace and can be put on tasks in any project.

### Status, Section or Phase?

Each answers a different question about a task, and one task can have all three.

| | Answers | Changes | Example values |
|---|---|---|---|
| **Status** | Where is this task in its life? | Constantly, as work moves | To do, In progress, In review, Done |
| **Section** | What part or topic of the project is it? | Rarely | Design, Backend, Marketing, Admin |
| **Phase** | When or in which stage is it planned? | Occasionally, when the plan shifts | Q3 2026, Beta, Launch week |

- **Status** tracks progress. Every task has one, the Board columns are statuses, and Done and Canceled mean finished.
- **Section** organises by area. It is optional, has no order of work and no dates. Use it when a project has distinct parts, such as a renovation split into Kitchen, Bathroom and Garden.
- **Phase** plans over time. It is optional, can have start and end dates, and shows progress as its tasks finish. Use it for stages such as Discovery, Build, Launch, or Q1, Q2, Q3.

For example, "Write launch post" could be *In progress* (status), under *Marketing* (section), in the *Launch week* phase.

Rules of thumb:
- A small or solo project needs only statuses; skip sections and phases.
- Many tasks in distinct areas: add sections.
- A timeline or milestones: add phases. Do not use a section for "Q3": it gives no dates or progress.

Where to find them: **Group by** and **Filter** in the project header work on all three. A task's panel has a pill for each, and quick-add understands `/section` and `^phase`. Statuses are managed in project settings, sections from their headings in the List (grouped by Section), and phases on the project's Phases page.

## Tech stack

| Layer | Choice |
|---|---|
| Framework | [Next.js](https://nextjs.org) (App Router, React Server Components), React, TypeScript |
| UI | [Tailwind CSS](https://tailwindcss.com), [Base UI](https://base-ui.com) primitives, [Tiptap](https://tiptap.dev) editor, [dnd-kit](https://dndkit.com) |
| Data | PostgreSQL with [Drizzle ORM](https://orm.drizzle.team) and SQL migrations |
| Auth | [Better Auth](https://www.better-auth.com) (email and password) |
| Real-time | PostgreSQL `LISTEN`/`NOTIFY` streamed to browsers over Server-Sent Events |
| Email | [Nodemailer](https://nodemailer.com) with one installation-wide SMTP server |
| Hosting | A single container (`Dockerfile`), suitable for Coolify or any Docker host |

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org) 24 or newer and [pnpm](https://pnpm.io) (`npm i -g pnpm`)
- [Docker](https://www.docker.com) for the local PostgreSQL database

### Run it locally

```bash
pnpm install
cp .env.example .env.local     # then set BETTER_AUTH_SECRET (see below)
pnpm db:up                     # start PostgreSQL in Docker
pnpm db:migrate                # create the tables
pnpm dev                       # http://localhost:3000
```

Generate the auth secret with `openssl rand -base64 32` and paste it into `.env.local`. Then open the app and create an account; signing up creates your first Workspace with a default project.

### Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Start the development server |
| `pnpm build` / `pnpm start` | Production build and server |
| `pnpm lint` | Lint the code |
| `pnpm exec tsc --noEmit` | Type-check (run after a build so Next's generated types exist) |
| `pnpm db:up` / `pnpm db:down` | Start or stop the local database |
| `pnpm db:generate` | Generate a migration after changing the schema |
| `pnpm db:migrate` | Apply migrations |
| `pnpm db:studio` | Browse the database |
| `pnpm db:backup` | Back up the database (`pg_dump` custom format, newest 14 kept) |
| `pnpm db:restore <file> [db name]` | Restore a backup into a **new** database |
| `pnpm db:purge` | Permanently erase Workspaces and Trash items deleted more than 30 days ago (`-- --dry-run` to preview) |

## Configuration

Settings are read from the environment (`.env.local` in development, the host's variables in production). `.env.example` lists them all.

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string for the app's restricted login (`ptm_app`). Use a direct connection, not a pooler (real-time updates rely on `LISTEN`). |
| `DATABASE_ADMIN_URL` | yes | The database owner's connection string, used for migrations and a few Workspace-crossing jobs. Must differ from `DATABASE_URL`. |
| `APP_DB_PASSWORD` | first run | Password the migration sets on the `ptm_app` login. |
| `BETTER_AUTH_URL` | yes | The public address of the app, for example `https://tasks.example.com` (must be `https` in production). |
| `BETTER_AUTH_SECRET` | yes | At least 32 random characters. Never change it after launch; sessions and two-factor secrets depend on it. |
| `SIGNUP_MODE` | no | `open` (default) lets anyone sign up; `invite` allows only invited email addresses. The first account on an empty installation is always allowed. |
| `SIGNUP_ALLOWED_DOMAINS` | no | In `open` mode, comma-separated email domains that may sign up without an invitation. |
| `SMTP_HOST`, `SMTP_FROM` | with open sign-up | The installation's mail server and sender address. While set, new accounts must confirm their email. Optional: `SMTP_PORT`, `SMTP_SECURITY` (`starttls`, `tls`, `none`), `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM_NAME`. |
| `LEGAL_OPERATOR_NAME` | no | Who runs this installation, shown on the Terms and Privacy pages. |
| `LEGAL_CONTACT_EMAIL` | no | Contact address for privacy requests, shown on the same pages. |
| `PTM_BACKUP_URL`, `BACKUP_KEEP`, `BACKUP_DIR` | no | Options for `pnpm db:backup`. |

Email is configured only through the `SMTP_*` variables; there is no email setting inside the app. Without it, invitations are shared as a link and notices stay in the app's inbox.

## Deployment

PTM ships as one container. The image applies database migrations on start, then runs the app, and refuses to start with a clear message if a required variable is missing or invalid.

```bash
docker build -t ptm .
docker run -p 3000:3000 \
  -e DATABASE_URL=postgres://user:password@db-host:5432/ptm \
  -e BETTER_AUTH_URL=https://tasks.example.com \
  -e BETTER_AUTH_SECRET="$(openssl rand -base64 32)" \
  ptm
```

- **Platform:** any Docker host works. On [Coolify](https://coolify.io), create the app with the **Dockerfile** build pack, add a separate PostgreSQL service, set the variables above and expose port `3000`.
- **Instances:** run one. Rate limits are kept in memory and each process holds one `LISTEN` connection.
- **Proxy:** it must pass Server-Sent Events through unbuffered (`/api/events`) for real-time updates.
- **Health check:** `GET /api/health` returns `200` when the database answers and `503` when it does not.
- **Logs:** unhandled errors are written as single JSON lines (`request_error`, with a digest that matches the reference shown on the error page).
- **Backups:** schedule database backups at the platform level, and keep `BETTER_AUTH_SECRET` somewhere safe.
- **Cleanup:** deleted Workspaces and Trash items can be restored for 30 days. Schedule `node /migrate/purge.mjs` daily in the container to erase older ones.

## Project structure

```
src/
  app/          Routes and layouts: signed-in app, auth pages, legal pages, API routes
  features/     Screens and interactive UI, grouped by feature (tasks, projects, shell, ...)
  components/   Shared UI primitives
  server/       Data access and business logic, always scoped to a Workspace
  lib/          Pure helpers shared by client and server
scripts/        Backup, restore, migration, purge and container entrypoint scripts
```

## Security notes

- Every database query is scoped to a Workspace, and permissions are checked on the server for each action.
- Public identifiers are random UUIDs; internal numeric ids never leave the server.
- Passwords are stored as one-way hashes, sessions can be reviewed and ended per device, and sign-in and sign-up attempts are rate limited.
