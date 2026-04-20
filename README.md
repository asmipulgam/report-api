Backend service for managing financial/operational reports with nested line items, file attachments, role-based access control, and async side effects.

Node.js + TypeScript, in memory document store.

## Quick Start

```bash
npm install
npm run build
npm start
```

Runs on `http://localhost:3000`.

## Authentication

```bash
# Editor token (create, edit, upload)
curl -X POST http://localhost:3000/api/auth/token \
  -H "Content-Type: application/json" \
  -d '{"username": "editor", "password": "editor123"}'

# Reader token (view only)
curl -X POST http://localhost:3000/api/auth/token \
  -H "Content-Type: application/json" \
  -d '{"username": "reader", "password": "reader123"}'

# Admin token (full access)
curl -X POST http://localhost:3000/api/auth/token \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "admin123"}'
```

| Username | Password    | Role   | Permissions                                    |
|----------|-------------|--------|------------------------------------------------|
| admin    | admin123    | admin  | Full access, can archive approved reports      |
| editor   | editor123   | editor | Create, update (draft/submitted), upload files |
| reader   | reader123   | reader | Read-only access, download attachments         |

Use: `Authorization: Bearer <token>`

## Endpoints

### POST /api/reports

```bash
curl -X POST http://localhost:3000/api/reports \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <token>" \
  -d '{
    "title": "Q4 Travel Expenses",
    "description": "Engineering team travel costs",
    "businessKey": "RPT-2024-0042",
    "department": "Engineering",
    "lineItems": [
      {
        "description": "Flight to NYC",
        "amount": 450.00,
        "currency": "USD",
        "category": "travel",
        "priority": "high",
        "entryDate": "2024-10-15T00:00:00Z"
      },
      {
        "description": "Hotel 3 nights",
        "amount": 890.00,
        "currency": "USD",
        "category": "travel",
        "priority": "medium",
        "entryDate": "2024-10-15T00:00:00Z"
      }
    ],
    "labels": ["q4", "travel", "engineering"]
  }'
```

Returns `201 Created` with `Location` header.

### GET /api/reports/:id

```bash
# Full view (default)
curl http://localhost:3000/api/reports/<id> -H "Authorization: Bearer <token>"

# Compact summary
curl "http://localhost:3000/api/reports/<id>?view=compact" -H "Authorization: Bearer <token>"

# Selective sections
curl "http://localhost:3000/api/reports/<id>?include=lineItems,metrics" -H "Authorization: Bearer <token>"

# Filtered + sorted + paginated
curl "http://localhost:3000/api/reports/<id>?filterPriority=high&sortBy=amount&sortDirection=desc&itemsPage=1&itemsPerPage=5" \
  -H "Authorization: Bearer <token>"
```

Query params: `view`, `include`, `itemsPage`, `itemsPerPage`, `sortBy`, `sortDirection`, `filterPriority`, `filterCategory`

### PUT /api/reports/:id

```bash
curl -X PUT http://localhost:3000/api/reports/<id> \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <editor_token>" \
  -H "If-Match: 1" \
  -H "Idempotency-Key: unique-key-123" \
  -d '{"title": "Q4 Travel Expenses (Revised)", "currentStatus": "submitted"}'
```

### POST /api/reports/:id/attachment

```bash
curl -X POST http://localhost:3000/api/reports/<id>/attachment \
  -H "Authorization: Bearer <editor_token>" \
  -F "file=@inputreceipt.pdf"
```
PDF, PNG, JPEG, CSV, XLSX are supported with Max 10 MB file size. Returns time limited downloadable URL (15 min limit).

### Download

```bash
curl -o receipt.pdf "http://localhost:3000/api/reports/<id>/attachment/<attachmentId>/download?token=<signedToken>"
```

## Custom Business Rule: Approval Lock

Once a report reaches `approved` status, only `admin` users can modify it, and the only allowed change is transitioning to `archived`. Editors get `403 APPROVAL_LOCK`. Status transitions: `draft → submitted → approved → archived`.

## Error Format

```json
{
  "code": "VALIDATION_ERROR",
  "message": "Request validation failed",
  "fieldErrors": [
    { "fieldPath": "lineItems.0.amount", "reason": "Number must be greater than 0", "errorCode": "too_small" }
  ],
  "requestId": "trace-abc123"
}
```