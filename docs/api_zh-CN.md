# CList 开放 API

所有接口位于 `/api/v1` 之下，需要管理员发放的令牌。请求时通过请求头携带令牌：

```http
Authorization: Bearer cl_your_token
```

每个令牌可以限定一个或多个存储 ID 与目录前缀。路径相对于存储在配置中设置的根路径。前缀 `team/reports` 包含该目录及其所有子级，但不含兄弟路径。令牌的编辑即时生效；被撤销或已过期的令牌会立即失效。完整令牌值仅在创建时返回一次。

> 站点「设置 → API 令牌」中可发放与管理令牌；站点内也可直接访问 `https://your-domain/docs/api` 查看可视化文档。

## 接口一览

| 方法 | 路径 | 所需权限 | 说明 |
| --- | --- | --- | --- |
| `GET` | `/api/v1/storages` | 任意令牌范围 | 列出当前令牌被授权的存储元数据 |
| `GET` | `/api/v1/storages/{id}/files/{path}?action=list` | `list` | 列出指定路径下的文件与目录 |
| `GET` | `/api/v1/storages/{id}/files/{path}` | `read` | 以流式响应下载文件 |
| `GET` | `/api/v1/storages/{id}/files/{path}?action=info` | `read` | 获取文件元数据 |
| `PUT` | `/api/v1/storages/{id}/files/{path}` | `upload` | 创建或覆盖文件；请求体为文件字节 |
| `POST` | `/api/v1/storages/{id}/files/{path}?action=mkdir` | `create` | 创建目录 |
| `PATCH` | `/api/v1/storages/{id}/files/{path}` | `update` | 以 JSON 请求体重命名或移动 |
| `DELETE` | `/api/v1/storages/{id}/files/{path}` | `delete` | 删除单个文件 |
| `DELETE` | `/api/v1/storages/{id}/files/{path}?recursive=true` | `delete` | 递归删除目录 |
| `POST` | `/api/v1/shares` | `share` | 创建公开分享链接及二维码 |

列出目录：

```bash
curl -H "Authorization: Bearer cl_your_token" \
  "https://example.com/api/v1/storages/1/files/team/reports?action=list"
```

上传、下载与删除文件：

```bash
curl -X PUT -H "Authorization: Bearer cl_your_token" \
  -H "Content-Type: application/pdf" --data-binary @report.pdf \
  "https://example.com/api/v1/storages/1/files/team/reports/report.pdf"

curl -H "Authorization: Bearer cl_your_token" \
  "https://example.com/api/v1/storages/1/files/team/reports/report.pdf" -o report.pdf

curl -X DELETE -H "Authorization: Bearer cl_your_token" \
  "https://example.com/api/v1/storages/1/files/team/reports/report.pdf"
```

用 `PATCH` 重命名或移动文件/目录。`action` 为 `rename` 时需带 `newName`；为 `move` 时需带相对于存储根的 `destPath`。重命名或移动目录时追加 `?directory=1`。

创建分享：

```http
POST /api/v1/shares
Authorization: Bearer cl_your_token
Content-Type: application/json

{"storageId":1,"filePath":"team/reports/report.pdf","isDirectory":false,"expiresAt":"2027-01-01T00:00:00.000Z","password":"optional"}
```

响应包含 `shareUrl` 和一个 `qrCode`（SVG 的 data URL，可直接放入 `<img src="...">`）。省略 `expiresAt` 表示分享不过期，省略 `password` 表示分享无密码。

除成功的文件下载外，所有接口响应均为 JSON。开放 API 支持跨域（CORS），可在浏览器中直接调用。
