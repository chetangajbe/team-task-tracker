# Team Task Tracker API

A REST API for managing tasks within a team — with JWT auth, role-based access control, Redis caching, and Docker support.

## Stack

- **Runtime:** Node.js + Express
- **Database:** PostgreSQL 15
- **Cache:** Redis 7
- **Auth:** JWT (access token + refresh token rotation)
- **Docs:** Swagger UI at `/docs`

---

## Getting Started

```bash
git clone <repo-url>
cd team-task-tracker
cp .env.example .env   # defaults work out of the box with docker-compose
docker compose up
```

That's it. The API will be available at `http://localhost:3000`.  
Swagger docs: `http://localhost:3000/docs`

---

## API Overview

| Method | Route | Auth | Role |
|--------|-------|------|------|
| POST | /auth/register | — | — |
| POST | /auth/login | — | — |
| POST | /auth/refresh | — | — |
| POST | /auth/logout | Bearer | any |
| GET | /users/me | Bearer | any |
| GET | /users | Bearer | ADMIN |
| PATCH | /users/:id/role | Bearer | ADMIN |
| DELETE | /users/:id | Bearer | ADMIN |
| GET | /tasks | Bearer | any |
| POST | /tasks | Bearer | ADMIN, MANAGER |
| GET | /tasks/:id | Bearer | any |
| PATCH | /tasks/:id | Bearer | any |
| PATCH | /tasks/:id/status | Bearer | assignee, MANAGER, ADMIN |
| DELETE | /tasks/:id | Bearer | ADMIN, MANAGER |
| GET | /analytics/overdue | Bearer | ADMIN, MANAGER |

### Roles
- **ADMIN** — full access: manage users, projects, tasks
- **MANAGER** — manage projects and tasks, assign members
- **MEMBER** — view and update only tasks assigned to them

### Status Transitions
```
TODO → IN_PROGRESS → IN_REVIEW → DONE
         ↘ BLOCKED (reachable from any active state)
```
Transitions are enforced server-side. Invalid transitions return a `400 INVALID_TRANSITION` error.

---

## Caching Strategy

Task list queries filtered by `assignee_id` are cached in Redis with a **60-second TTL**.

**Invalidation** happens on any write that affects a task's assignee:
- Creating a task → invalidates the assignee's cache key
- Updating a task → invalidates both old and new assignee keys (in case assignee changed)
- Status transition → invalidates the assignee's key
- Deleting a task → invalidates the assignee's key

Cache key format: `tasks:assignee:<uuid>`

The app degrades gracefully if Redis is unavailable — it just hits the database directly.

---

## Database Design Decision

I indexed `status`, `assignee_id`, and `due_date` on the tasks table because these are the three most common filter fields in the list endpoint. Without indexes, a growing task table would force full scans on every paginated request.

I chose `assignee_id` as a foreign key to `users` (with `ON DELETE SET NULL`) rather than cascading deletes, so tasks aren't lost when a user is removed from the organization — they just become unassigned. This felt like the right tradeoff for an enterprise context where audit trails matter.

I also kept `org_id` on the tasks table directly (denormalized from the project) so tenant isolation queries don't require a join to the projects table on every request.

---

## Error Format

All errors follow a consistent shape:

```json
{
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "due_date must be a future date"
}
```

---

## Running Tests

```bash
# requires the docker-compose stack to be running
npm test
```

Tests cover: auth flow (register, login, token errors) and task status transitions (valid + invalid).

---

## What I'd Improve Given More Time

- **WebSocket notifications** — real-time push when a task's status changes (partially designed, skipped to keep core solid)
- **Project management endpoints** — currently tasks can reference a project_id but there's no full CRUD for projects
- **Rate limiting** on auth endpoints to prevent brute force
- **Refresh token family tracking** — detect token reuse attacks (currently just single rotation)
- **More test coverage** — especially for RBAC edge cases and cache invalidation
- **Pagination metadata** in list responses (`total`, `hasNextPage`)
