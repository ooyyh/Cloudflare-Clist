# CList External API

All endpoints are under `/api/v1` and require a token created by an administrator. Send the token in the request header:

```http
Authorization: Bearer cl_your_token
```

Each token can be restricted to one or more storage IDs and directory prefixes. Paths are relative to the storage's configured root. A prefix such as `team/reports` includes that directory and its descendants, but not sibling paths. Token edits take effect immediately; revoked or expired tokens stop working. Full token values are only returned when created.

## Endpoints

| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/storages` | Any token scope | List storage metadata for scoped storage IDs |
| `GET` | `/api/v1/storages/{id}/files/{path}?action=list` | `list` | List files and directories at a path |
| `GET` | `/api/v1/storages/{id}/files/{path}` | `read` | Download a file as a streamed response |
| `GET` | `/api/v1/storages/{id}/files/{path}?action=info` | `read` | Read file metadata |
| `PUT` | `/api/v1/storages/{id}/files/{path}` | `upload` | Create or replace a file; send the file bytes as the request body |
| `POST` | `/api/v1/storages/{id}/files/{path}?action=mkdir` | `create` | Create a directory |
| `PATCH` | `/api/v1/storages/{id}/files/{path}` | `update` | Rename/move with a JSON body |
| `DELETE` | `/api/v1/storages/{id}/files/{path}` | `delete` | Delete one file |
| `DELETE` | `/api/v1/storages/{id}/files/{path}?recursive=true` | `delete` | Recursively delete a directory |
| `POST` | `/api/v1/shares` | `share` | Create a public share URL and QR image |

List a directory:

```bash
curl -H "Authorization: Bearer cl_your_token" \
  "https://example.com/api/v1/storages/1/files/team/reports?action=list"
```

Upload, download, and delete a file:

```bash
curl -X PUT -H "Authorization: Bearer cl_your_token" \
  -H "Content-Type: application/pdf" --data-binary @report.pdf \
  "https://example.com/api/v1/storages/1/files/team/reports/report.pdf"

curl -H "Authorization: Bearer cl_your_token" \
  "https://example.com/api/v1/storages/1/files/team/reports/report.pdf" -o report.pdf

curl -X DELETE -H "Authorization: Bearer cl_your_token" \
  "https://example.com/api/v1/storages/1/files/team/reports/report.pdf"
```

Rename/move a file or directory with `PATCH`. `action` is `rename` with `newName`, or `move` with a `destPath` relative to the storage root. Add `?directory=1` when renaming or moving a directory.

Create a share:

```http
POST /api/v1/shares
Authorization: Bearer cl_your_token
Content-Type: application/json

{"storageId":1,"filePath":"team/reports/report.pdf","isDirectory":false,"expiresAt":"2027-01-01T00:00:00.000Z","password":"optional"}
```

The response includes `shareUrl` and a `qrCode` SVG data URL that can be embedded directly in an `<img src="...">`. Omit `expiresAt` for a share without an expiry and omit `password` for an unprotected share.

All API responses are JSON except successful file downloads, which stream the file body. Cross-origin requests are supported for browser clients.
