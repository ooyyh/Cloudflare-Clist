export const API_PERMISSIONS = [
  "list",
  "read",
  "upload",
  "create",
  "update",
  "delete",
  "share",
] as const;

export type ApiPermission = (typeof API_PERMISSIONS)[number];

export interface ApiTokenScope {
  storageId: number;
  prefix: string;
  permissions: ApiPermission[];
}

export interface ApiToken {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: ApiTokenScope[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  revokedAt: string | null;
}

interface ApiTokenRow {
  id: string;
  name: string;
  token_prefix: string;
  scopes_json: string;
  expires_at: string | null;
  last_used_at: string | null;
  created_at: string;
  revoked_at: string | null;
}

export function normalizeScopes(value: unknown): ApiTokenScope[] {
  if (!Array.isArray(value)) throw new Error("scopes 必须是数组");
  if (value.length < 1 || value.length > 50) throw new Error("至少配置一个权限范围，最多 50 个");
  return value.map((item) => {
    const scope = item as Partial<ApiTokenScope>;
    if (!Number.isInteger(scope.storageId) || (scope.storageId || 0) < 1) {
      throw new Error("每个范围都需要有效的 storageId");
    }
    if (typeof scope.prefix !== "string" || scope.prefix.length > 1024 || scope.prefix.startsWith("/")) {
      throw new Error("目录范围必须是相对路径，且不超过 1024 个字符");
    }
    const prefix = scope.prefix.replace(/\\/g, "/").split("/").filter(Boolean).join("/");
    if (prefix.split("/").some((part) => part === "." || part === "..")) {
      throw new Error("目录范围不能包含 . 或 .. 路径段");
    }
    if (!Array.isArray(scope.permissions) || scope.permissions.length === 0) {
      throw new Error("每个范围至少需要一个操作权限");
    }
    const permissions = [...new Set(scope.permissions)];
    if (permissions.some((permission) => !API_PERMISSIONS.includes(permission as ApiPermission))) {
      throw new Error("包含未知操作权限");
    }
    return { storageId: scope.storageId as number, prefix, permissions: permissions as ApiPermission[] };
  });
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function generateApiToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const encoded = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  return `cl_${encoded}`;
}

function rowToToken(row: ApiTokenRow): ApiToken {
  return {
    id: row.id,
    name: row.name,
    tokenPrefix: row.token_prefix,
    scopes: JSON.parse(row.scopes_json) as ApiTokenScope[],
    expiresAt: row.expires_at,
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at,
    revokedAt: row.revoked_at,
  };
}

export async function listApiTokens(db: D1Database): Promise<ApiToken[]> {
  const rows = await db.prepare(
    "SELECT id, name, token_prefix, scopes_json, expires_at, last_used_at, created_at, revoked_at FROM api_tokens ORDER BY created_at DESC"
  ).all<ApiTokenRow>();
  return (rows.results || []).map(rowToToken);
}

export async function createApiToken(
  db: D1Database,
  name: string,
  scopes: ApiTokenScope[],
  expiresAt: string | null
): Promise<{ token: ApiToken; secret: string }> {
  const secret = generateApiToken();
  const id = crypto.randomUUID();
  const normalized = normalizeScopes(scopes);
  await db.prepare(
    "INSERT INTO api_tokens (id, name, token_hash, token_prefix, scopes_json, expires_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(id, name.trim(), await sha256Hex(secret), secret.slice(0, 11), JSON.stringify(normalized), expiresAt).run();
  const token = (await listApiTokens(db)).find((item) => item.id === id);
  if (!token) throw new Error("创建令牌失败");
  return { token, secret };
}

export async function updateApiToken(
  db: D1Database,
  id: string,
  input: { name: string; scopes: ApiTokenScope[]; expiresAt: string | null }
): Promise<ApiToken | null> {
  const scopes = normalizeScopes(input.scopes);
  const result = await db.prepare(
    "UPDATE api_tokens SET name = ?, scopes_json = ?, expires_at = ?, updated_at = datetime('now') WHERE id = ? AND revoked_at IS NULL"
  ).bind(input.name.trim(), JSON.stringify(scopes), input.expiresAt, id).run();
  if ((result.meta?.changes ?? 0) === 0) return null;
  return (await listApiTokens(db)).find((item) => item.id === id) || null;
}

export async function revokeApiToken(db: D1Database, id: string): Promise<boolean> {
  const result = await db.prepare(
    "UPDATE api_tokens SET revoked_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND revoked_at IS NULL"
  ).bind(id).run();
  return (result.meta?.changes ?? 0) > 0;
}

export async function authenticateApiToken(db: D1Database, secret: string): Promise<ApiToken | null> {
  if (!/^cl_[A-Za-z0-9_-]{40,}$/.test(secret)) return null;
  const hash = await sha256Hex(secret);
  const row = await db.prepare(
    "SELECT * FROM api_tokens WHERE token_hash = ? AND revoked_at IS NULL AND (expires_at IS NULL OR julianday(expires_at) > julianday('now'))"
  ).bind(hash).first<ApiTokenRow & { token_hash: string }>();
  if (!row) return null;
  await db.prepare("UPDATE api_tokens SET last_used_at = datetime('now') WHERE id = ?").bind(row.id).run();
  return rowToToken(row);
}

export function tokenAllows(token: ApiToken, storageId: number, path: string, permission: ApiPermission): boolean {
  const normalizedPath = path.replace(/^\/+|\/+$/g, "");
  return token.scopes.some((scope) => {
    if (scope.storageId !== storageId || !scope.permissions.includes(permission)) return false;
    const prefix = scope.prefix.replace(/^\/+|\/+$/g, "");
    return !prefix || normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`);
  });
}
