# Design Document

An expense report API. People create reports with line items (flights, hotels, office stuff), attach receipts, submit them for approval, and eventually archive them. Think of it like the backend for an internal tool at a mid-size company.

The prompt left a lot of details open on purpose, so I had to make calls on what a "report" actually looks like, what fields matter, how permissions work, etc. I'll walk through each decision below.

## My assumptions

The prompt didn't spell out what a Report contains or how the workflow goes, so here's what I went with:

A report has a title, description, department, and a `businessKey` (like `RPT-2024-0042`) that acts as a human readable unique identifier. Every report needs at least one line item each line item has a description, amount, currency, category (travel/supplies/services/equipment/other), priority level, and a date.

Reports move through four stages: **draft → submitted → approved → archived**. You can send a submitted report back to draft if it needs revisions, but once it's approved, the only way forward is archiving it. Archived is the end of the road.

I picked this lifecycle because it's realistic for financial documents you draft something, send it up for review, someone signs off, and then it gets filed away. The one-way nature of approval/archival is intentional (more on that in the business rule section).

For roles, I went with three: readers can only look at stuff, editors can create and modify reports, and admins have full control. Download links for attachments last 15 minutes and work for anyone who has the link no extra auth check, similar to how S3 pre-signed URLs work.

## How the data is structured

The report is the main document. Line items, comments, and file attachments all live inside it as nested arrays. I didn't normalize them into separate collections because you almost always want the whole report at once splitting things up would just mean more lookups for no real benefit.

```
Report
├── reportId (UUID)
├── title, description, businessKey, department
├── currentStatus (draft/submitted/approved/archived)
├── ownerId (who created it)
├── lineItems[] — the actual expense entries
├── discussion[] — comments/notes from reviewers
├── files[] — uploaded receipts, PDFs, etc.
├── labels[] — freeform tags
├── revision — goes up by 1 every time someone edits
└── createdAt, updatedAt
```

There are two "indexes" in the in-memory store: one by `reportId` (the primary lookup) and one by `businessKey` (so we can quickly check for duplicates without scanning everything). In a real database like Mongo or Dynamo, these would be actual indexes/GSIs.

## Auth approach

I went with JWT because it's stateless the token carries the user's ID and role right in it, so the server doesn't need to hit a database or session store on every request. That matters if you ever want to run multiple instances behind a load balancer.

In this project, there's a `/api/auth/token` endpoint with three hardcoded test users. Obviously in production you'd swap this for Cognito or Auth0 or whatever your company uses. The middleware just verifies the token signature and checks the role claim.

## Handling concurrent edits

Every report has a `revision` number. When you fetch a report, you see `revision: 3` (or whatever). When you send an update, you include `If-Match: 3` in the header. If someone else edited the report in the meantime and bumped it to revision 4, your update gets rejected with a 409 conflict. You re-fetch, see the new state, and try again.

I picked optimistic locking over pessimistic (where you'd actually lock the record) because:
- Reads are never blocked. Nobody's waiting around for a lock to release.
- It works fine across multiple server instances no need for a distributed lock manager.
- For a report system where reads vastly outnumber writes, conflicts are rare anyway.

There's also an `Idempotency-Key` header for the PUT endpoint. If a client sends the same key twice (say, because of a network retry), the server just replays the cached response instead of applying the update again. In production you'd store this cache in Redis with a TTL so it works across instances.

## File uploads and downloads

Files go through memory storage, get validated for type and size, then get written to disk with a UUID-based filename never the original filename, to avoid path traversal issues.

The storage layer is its own module (`fileStorage.ts`). Right now it writes to `./uploads/` on local disk. If you wanted to switch to S3, you'd only change that one file the routes and services don't know or care where files actually end up.

For downloads, I generate HMAC-signed tokens that encode the report ID, attachment ID, and an expiration timestamp. The token gets base64url-encoded and stuck in a query parameter. When someone hits the download URL, the server checks the signature and expiry. No Bearer token needed the signed URL is the authorization. This is basically how S3 pre-signed URLs work, just simplified.

PDF, PNG, JPEG, CSV, XLSX. Max file size: 10 MB.

If this were production, I'd add a virus scanning step upload goes to a quarantine folder first, an async job runs ClamAV (or a managed scanning service) on it, and only after it passes does the file become downloadable. Didn't implement that here since it would need external tooling, but the async job infrastructure is already in place to support it.

## Background jobs

When you create a report, the API fires off a notification in the background (simulated it just logs a message). The key thing is that it doesn't block the HTTP response. The job gets queued and processed asynchronously.

If the job fails, it retries with exponential backoff 1 second, then 2, then 4. After three failures it gets moved to a "dead letter" status where someone can inspect it and decide what to do. The notification handler has a 10% simulated failure rate so you can actually see the retry logic in action.

In production this would be SQS or BullMQ instead of an in-memory queue, but the interface (`scheduleTask` / `onTaskType`) would stay the same. That was the whole point of abstracting it.

## The custom business rule: Approval Lock

Here's the rule I came up with: once a report is approved, it's frozen. Editors can't touch it at all. Admins can only do one thing change the status to "archived." No editing the title, no adding entries, no changing the department. Just archive it and move on.

Why? Because in any system that deals with money, you need a clear line between "this was reviewed and approved" and "someone went back and changed the numbers after the fact." The approval lock creates that boundary. If you need to fix something after approval, the proper workflow would be to create a new report (though I didn't implement that it's a business process decision).

What this means in practice:
- An editor tries to PUT an approved report → they get a `403 APPROVAL_LOCK` error
- An admin tries to change the title on an approved report → `422`, only status changes allowed
- An admin sends `{"currentStatus": "archived"}` → works fine, report is now archived
- Anyone tries to edit an archived report → `422 REPORT_ARCHIVED`, it's done

The revision number still increments when an admin archives an approved report, so the optimistic locking chain stays intact.

## Code quality stuff

**TypeScript**: Strict mode is on with all the extra checks `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters`. There are zero `any` types in the codebase.

**Validation**: Zod handles all input validation. The nice thing about Zod is that the schema doubles as the TypeScript type definition (via `z.infer`), so there's no drift between what the validator checks and what the code expects.

**Linting**: ESLint with the TypeScript plugin. `no-explicit-any` is an error, not a warning. `explicit-function-return-type` is a warning to nudge toward documenting return types without being annoying about it.

**Structure**: Routes are thin they parse the request, call the service, and send the response. Business logic lives in the service layer. The store is the only stateful thing. Middleware handles cross-cutting stuff (auth, logging, error formatting). Utils are pure functions with no side effects (except the file storage one, obviously).

**Testing**: I didn't write tests for this submission, but the architecture is set up for it. Services can be tested by just calling the functions with a fresh store. Routes can be tested with supertest. Middleware can be tested with mock request/response objects. If I had more time, I'd add unit tests for the service layer and integration tests for the full request cycle.

**Error handling**: Every error goes through a single handler that normalizes it into a consistent JSON shape. Zod errors become 400s with per-field details. `RouteError` instances carry their own status code. Anything unexpected becomes a 500 with a trace ID so you can find it in the logs.

## Scaling considerations

The app itself is stateles all the mutable data lives in the store module. If you swapped the in-memory Maps for a real database, you could run as many instances as you want behind a load balancer without any coordination.

JWT auth is stateless by design (no session store). The idempotency cache would need to move to Redis. File storage would move to S3. The job queue would become SQS or BullMQ. None of these changes would touch the route handlers or service logic that's the whole point of the abstractions.

For observability, every request gets a trace ID (generated or forwarded from `X-Request-Id`), and all logs are structured JSON with that ID included. In production I'd add OpenTelemetry for distributed tracing and Prometheus/CloudWatch for metrics. You'd also want alerting on the dead letter queue depth and error rates.

## How this handles change

I tried to build this so that adding new stuff doesn't require touching a bunch of files:

- New metric? Add it to `deriveMetrics()`. Nothing else changes.
- New view format? Add an enum value to the query schema and a branch in `fetchReport()`.
- New line item field? Add it to the Zod schema — the TypeScript type updates automatically.
- New role? Add it to the `UserRole` type and update the `requireRole()` calls on the relevant routes.
- New allowed file type? One line in `appSettings.fileUpload.acceptedTypes`.
- New background job? Register a runner with `onTaskType()` and call `scheduleTask()` wherever you need it.
- New status transition? Update the `legalTransitions` map.

The general idea is that each concern lives behind a clear boundary, so changes stay local instead of rippling across the whole codebase.