import type { Route } from "./+types/api.tokens";
import { requireAuth } from "~/lib/auth";
import { createApiToken, listApiTokens, normalizeScopes, revokeApiToken, updateApiToken } from "~/lib/api-tokens";
import { getRequestMeta, logAudit } from "~/lib/audit";
import { getStorageById, initDatabase } from "~/lib/storage";

async function requireAdmin(request: Request, db: D1Database): Promise<boolean> {
  return (await requireAuth(request, db, "admin")).isAdmin;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const db = context.cloudflare.env.DB;
  await initDatabase(db);
  if (!(await requireAdmin(request, db))) return Response.json({ error: "仅管理员可管理 API 令牌" }, { status: 403 });
  return Response.json({ tokens: await listApiTokens(db) });
}

export async function action({ request, context }: Route.ActionArgs) {
  const db = context.cloudflare.env.DB;
  await initDatabase(db);
  if (!(await requireAdmin(request, db))) return Response.json({ error: "仅管理员可管理 API 令牌" }, { status: 403 });
  const meta = getRequestMeta(request);
  const url = new URL(request.url);

  if (request.method === "POST") {
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 100) return Response.json({ error: "名称为必填项，最多 100 个字符" }, { status: 400 });
    try {
      const scopes = normalizeScopes(body.scopes);
      for (const scope of scopes) {
        if (!(await getStorageById(db, scope.storageId))) return Response.json({ error: `存储 ${scope.storageId} 不存在` }, { status: 400 });
      }
      const expiresAt = body.expiresAt ? new Date(String(body.expiresAt)).toISOString() : null;
      if (expiresAt && Date.parse(expiresAt) <= Date.now()) return Response.json({ error: "过期时间必须晚于当前时间" }, { status: 400 });
      const result = await createApiToken(db, name, scopes, expiresAt);
      await logAudit(db, { action: "api_token.create", userType: "admin", ip: meta.ip, userAgent: meta.userAgent, detail: { id: result.token.id, name, scopes } });
      return Response.json(result, { status: 201 });
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : "创建令牌失败" }, { status: 400 });
    }
  }

  if (request.method === "PUT") {
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!id || !name || name.length > 100) return Response.json({ error: "id 和有效名称为必填项" }, { status: 400 });
    try {
      const scopes = normalizeScopes(body.scopes);
      for (const scope of scopes) {
        if (!(await getStorageById(db, scope.storageId))) return Response.json({ error: `存储 ${scope.storageId} 不存在` }, { status: 400 });
      }
      const expiresAt = body.expiresAt ? new Date(String(body.expiresAt)).toISOString() : null;
      if (expiresAt && Date.parse(expiresAt) <= Date.now()) return Response.json({ error: "过期时间必须晚于当前时间" }, { status: 400 });
      const token = await updateApiToken(db, id, { name, scopes, expiresAt });
      if (!token) return Response.json({ error: "令牌不存在或已撤销" }, { status: 404 });
      await logAudit(db, { action: "api_token.update", userType: "admin", ip: meta.ip, userAgent: meta.userAgent, detail: { id, name, scopes } });
      return Response.json({ token });
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : "更新令牌失败" }, { status: 400 });
    }
  }

  if (request.method === "DELETE") {
    const id = url.searchParams.get("id") || "";
    if (!id) return Response.json({ error: "id 为必填项" }, { status: 400 });
    const revoked = await revokeApiToken(db, id);
    if (!revoked) return Response.json({ error: "令牌不存在或已撤销" }, { status: 404 });
    await logAudit(db, { action: "api_token.revoke", userType: "admin", ip: meta.ip, userAgent: meta.userAgent, detail: { id } });
    return Response.json({ success: true });
  }

  return Response.json({ error: "Method not allowed" }, { status: 405 });
}
