import type { Route } from "./+types/api.v1.$";
import { getStorageById, getAllStorages, initDatabase, updateStorage } from "~/lib/storage";
import { authenticateApiToken, tokenAllows, type ApiPermission } from "~/lib/api-tokens";
import { getRequestMeta, logAudit } from "~/lib/audit";
import { createShare } from "~/lib/shares";
import { safeQrToSvgDataUrl } from "~/lib/qr";
import { S3Client } from "~/lib/s3-client";
import { WebdevClient } from "~/lib/webdev-client";
import { OneDriveClient } from "~/lib/onedrive-client";
import { GoogleDriveClient } from "~/lib/gdrive-client";
import { AliyunDriveClient } from "~/lib/alicloud-client";
import { BaiduYunClient } from "~/lib/baiduyun-client";

type StorageClient = S3Client | WebdevClient | OneDriveClient | GoogleDriveClient | AliyunDriveClient | BaiduYunClient;
type StatefulClient = { getStateUpdates?: () => { config?: Record<string, unknown>; saving?: Record<string, unknown> } | null };

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
};

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: corsHeaders });
}

function createClient(storage: NonNullable<Awaited<ReturnType<typeof getStorageById>>>): StorageClient {
  if (storage.type === "webdev") {
    return new WebdevClient({ endpoint: storage.endpoint, username: storage.accessKeyId, password: storage.secretAccessKey, basePath: storage.basePath });
  }
  if (storage.type === "onedrive") return new OneDriveClient({ config: storage.config, saving: storage.saving });
  if (storage.type === "gdrive") return new GoogleDriveClient({ config: storage.config, saving: storage.saving });
  if (storage.type === "alicloud") return new AliyunDriveClient({ config: storage.config, saving: storage.saving });
  if (storage.type === "baiduyun") return new BaiduYunClient({ config: storage.config, saving: storage.saving });
  return new S3Client({ endpoint: storage.endpoint, region: storage.region, accessKeyId: storage.accessKeyId, secretAccessKey: storage.secretAccessKey, bucket: storage.bucket, basePath: storage.basePath, forcePathStyle: storage.config?.forcePathStyle === true });
}

async function withClientState<T>(client: StorageClient, db: D1Database, storageId: number, task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } finally {
    const updates = (client as StatefulClient).getStateUpdates?.();
    if (updates) await updateStorage(db, storageId, updates);
  }
}

function cleanPath(value: string): string | null {
  if (value.includes("\\") || value.includes("\0")) return null;
  const parts = value.split("/").filter(Boolean);
  if (parts.some((part) => part === "." || part === "..")) return null;
  return parts.join("/");
}

function parseBearer(request: Request): string | null {
  const header = request.headers.get("Authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1]?.trim() || null;
}

function hasPermission(token: NonNullable<Awaited<ReturnType<typeof authenticateApiToken>>>, storageId: number, path: string, permission: ApiPermission): boolean {
  return tokenAllows(token, storageId, path, permission);
}

async function listAllKeys(client: StorageClient, db: D1Database, storageId: number, prefix: string): Promise<string[]> {
  const normalizedPrefix = prefix.replace(/\/+$/, "");
  const keys: string[] = [];
  let continuationToken: string | undefined;
  do {
    const result = await withClientState(client, db, storageId, () => client.listObjects(normalizedPrefix, "", 1000, continuationToken));
    for (const object of result.objects) {
      if (object.key === normalizedPrefix || object.key.startsWith(normalizedPrefix ? `${normalizedPrefix}/` : "")) keys.push(object.key);
    }
    continuationToken = result.nextContinuationToken;
  } while (continuationToken);
  return [...new Set(keys)];
}

export async function loader(args: Route.LoaderArgs) {
  return handleRequest(args.request, args.params["*"] || "", args.context.cloudflare.env.DB);
}

export async function action(args: Route.ActionArgs) {
  return handleRequest(args.request, args.params["*"] || "", args.context.cloudflare.env.DB);
}

async function handleRequest(request: Request, routePath: string, db: D1Database): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  try {
    await initDatabase(db);
    const secret = parseBearer(request);
    if (!secret) return json({ error: "请通过 Authorization: Bearer <token> 提供 API 令牌" }, 401);
    const token = await authenticateApiToken(db, secret);
    if (!token) return json({ error: "API 令牌无效、已过期或已撤销" }, 401);

    const routeParts = routePath.split("/").filter(Boolean);
    if (routeParts.length === 1 && routeParts[0] === "storages" && request.method === "GET") {
      const storages = await getAllStorages(db);
      const ids = [...new Set(token.scopes.map((scope) => scope.storageId))];
      return json({ storages: storages.filter((storage) => ids.includes(storage.id)).map(({ id, name, type, bucket }) => ({ id, name, type, bucket })) });
    }

    if (routeParts[0] === "shares" && routeParts.length === 1 && request.method === "POST") {
      const body = await request.json().catch(() => ({})) as { storageId?: number; filePath?: string; isDirectory?: boolean; expiresAt?: string; password?: string };
      const storageId = Number(body.storageId);
      const filePath = cleanPath(body.filePath || "");
      if (!Number.isInteger(storageId) || !filePath || body.isDirectory === undefined) return json({ error: "storageId、filePath 和 isDirectory 为必填项" }, 400);
      if (!hasPermission(token, storageId, filePath, "share")) return json({ error: "令牌没有此目录的分享权限" }, 403);
      const storage = await getStorageById(db, storageId);
      if (!storage) return json({ error: "存储不存在" }, 404);
      const share = await createShare(db, storageId, filePath, body.isDirectory, body.expiresAt, undefined, body.password);
      const shareUrl = `${new URL(request.url).origin}/share?token=${encodeURIComponent(share.shareToken)}`;
      const qrCode = safeQrToSvgDataUrl(shareUrl, { margin: 2, scale: 6 });
      const meta = getRequestMeta(request);
      await logAudit(db, { action: "share.create", userType: "guest", ip: meta.ip, userAgent: meta.userAgent, storageId, path: filePath, detail: { source: "api_token", tokenId: token.id, expiresAt: body.expiresAt || null } });
      return json({ share: { id: share.id, shareToken: share.shareToken, storageId, filePath, expiresAt: share.expiresAt }, shareUrl, qrCode });
    }

    if (routeParts[0] !== "storages" || routeParts[2] !== "files" || routeParts.length < 3) {
      return json({ error: "接口不存在。请使用 /api/v1/storages 或 /api/v1/storages/{id}/files/{path}" }, 404);
    }

    const storageId = Number(routeParts[1]);
    if (!Number.isInteger(storageId) || storageId < 1) return json({ error: "无效的 storageId" }, 400);
    const requestedPath = cleanPath(routeParts.slice(3).join("/"));
    if (requestedPath === null) return json({ error: "路径格式无效" }, 400);
    const url = new URL(request.url);
    const storage = await getStorageById(db, storageId);
    if (!storage) return json({ error: "存储不存在" }, 404);
    const client = createClient(storage);
    const meta = getRequestMeta(request);
    const method = request.method;

    if (method === "GET") {
      const actionName = url.searchParams.get("action");
      if (!requestedPath || actionName === "list") {
        if (!hasPermission(token, storageId, requestedPath, "list")) return json({ error: "令牌没有此目录的浏览权限" }, 403);
        const result = await withClientState(client, db, storageId, () => client.listObjects(requestedPath));
        await logAudit(db, { action: "api.list", userType: "guest", ip: meta.ip, userAgent: meta.userAgent, storageId, path: requestedPath, detail: { tokenId: token.id } });
        return json({ storage: { id: storage.id, name: storage.name }, path: requestedPath, ...result });
      }
      if (actionName === "info") {
        if (!hasPermission(token, storageId, requestedPath, "read")) return json({ error: "令牌没有此文件的读取权限" }, 403);
        const info = await withClientState(client, db, storageId, () => client.headObject(requestedPath));
        return info ? json(info) : json({ error: "文件不存在" }, 404);
      }
      if (!hasPermission(token, storageId, requestedPath, "read")) return json({ error: "令牌没有此文件的读取权限" }, 403);
      const upstream = await withClientState(client, db, storageId, () => client.getObject(requestedPath));
      if (!upstream.ok) return json({ error: "读取文件失败", status: upstream.status }, upstream.status);
      await logAudit(db, { action: "api.read", userType: "guest", ip: meta.ip, userAgent: meta.userAgent, storageId, path: requestedPath, detail: { tokenId: token.id } });
      const headers = new Headers(corsHeaders);
      headers.set("Content-Type", upstream.headers.get("Content-Type") || "application/octet-stream");
      headers.set("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(requestedPath.split("/").pop() || "download")}`);
      const length = upstream.headers.get("Content-Length");
      if (length) headers.set("Content-Length", length);
      return new Response(upstream.body, { status: 200, headers });
    }

    if (method === "POST" && url.searchParams.get("action") === "mkdir") {
      if (!hasPermission(token, storageId, requestedPath, "create")) return json({ error: "令牌没有此目录的新建权限" }, 403);
      await withClientState(client, db, storageId, () => client.createFolder(requestedPath));
      await logAudit(db, { action: "api.mkdir", userType: "guest", ip: meta.ip, userAgent: meta.userAgent, storageId, path: requestedPath, detail: { tokenId: token.id } });
      return json({ success: true, path: requestedPath }, 201);
    }

    if ((method === "PUT" || method === "POST") && !url.searchParams.has("action")) {
      if (!requestedPath) return json({ error: "上传需要文件路径" }, 400);
      if (!hasPermission(token, storageId, requestedPath, "upload")) return json({ error: "令牌没有此文件的上传/覆盖权限" }, 403);
      if (!request.body) return json({ error: "请求体为空" }, 400);
      const body = await request.arrayBuffer();
      if (body.byteLength === 0) return json({ error: "请求体为空" }, 400);
      await withClientState(client, db, storageId, () => client.putObject(requestedPath, body, request.headers.get("Content-Type") || "application/octet-stream"));
      await logAudit(db, { action: "api.upload", userType: "guest", ip: meta.ip, userAgent: meta.userAgent, storageId, path: requestedPath, detail: { tokenId: token.id, bytes: body.byteLength } });
      return json({ success: true, path: requestedPath }, 201);
    }

    if (method === "PATCH") {
      const body = await request.json().catch(() => ({})) as { action?: string; newName?: string; destPath?: string };
      if (body.action !== "rename" && body.action !== "move") return json({ error: "action 仅支持 rename 或 move" }, 400);
      if (!requestedPath || !hasPermission(token, storageId, requestedPath, "update")) return json({ error: "令牌没有此文件的修改权限" }, 403);
      const isDirectory = url.searchParams.get("directory") === "1" || requestedPath.endsWith("/");
      const oldPath = requestedPath;
      let newPath: string;
      if (body.action === "rename") {
        if (!body.newName || body.newName.includes("/") || body.newName === "." || body.newName === "..") return json({ error: "newName 必须是有效文件名" }, 400);
        const parent = oldPath.includes("/") ? oldPath.slice(0, oldPath.lastIndexOf("/") + 1) : "";
        newPath = `${parent}${body.newName}${isDirectory ? "/" : ""}`;
      } else {
        const destPath = cleanPath(body.destPath || "");
        if (destPath === null) return json({ error: "destPath 格式无效" }, 400);
        const name = oldPath.split("/").filter(Boolean).pop() || "";
        newPath = `${destPath ? `${destPath}/` : ""}${name}${isDirectory ? "/" : ""}`;
      }
      if (!hasPermission(token, storageId, newPath, "update")) return json({ error: "令牌没有目标目录的修改权限" }, 403);
      if (newPath === oldPath || newPath.startsWith(`${oldPath.replace(/\/$/, "")}/`)) return json({ error: "目标路径无效" }, 400);
      const oldKeys = isDirectory ? await listAllKeys(client, db, storageId, `${oldPath.replace(/\/$/, "")}/`) : [oldPath];
      const suffix = isDirectory ? `${oldPath.replace(/\/$/, "")}/` : oldPath;
      for (const key of oldKeys) {
        const target = isDirectory ? `${newPath.replace(/\/$/, "")}/${key.slice(suffix.length)}` : newPath;
        await withClientState(client, db, storageId, () => client.copyObject(key, target));
      }
      for (const key of oldKeys) await withClientState(client, db, storageId, () => client.deleteObject(key));
      return json({ success: true, path: oldPath, newPath });
    }

    if (method === "DELETE") {
      if (!requestedPath || !hasPermission(token, storageId, requestedPath, "delete")) return json({ error: "令牌没有此文件的删除权限" }, 403);
      const recursive = url.searchParams.get("recursive") === "true";
      if (recursive) {
        const keys = await listAllKeys(client, db, storageId, `${requestedPath}/`);
        for (const key of keys) await withClientState(client, db, storageId, () => client.deleteObject(key));
        try { await withClientState(client, db, storageId, () => client.deleteObject(`${requestedPath}/`)); } catch { /* marker may not exist */ }
        await logAudit(db, { action: "api.delete_directory", userType: "guest", ip: meta.ip, userAgent: meta.userAgent, storageId, path: requestedPath, detail: { tokenId: token.id, deleted: keys.length } });
        return json({ success: true, deleted: keys.length });
      }
      await withClientState(client, db, storageId, () => client.deleteObject(requestedPath));
      await logAudit(db, { action: "api.delete", userType: "guest", ip: meta.ip, userAgent: meta.userAgent, storageId, path: requestedPath, detail: { tokenId: token.id } });
      return json({ success: true });
    }

    return json({ error: "Method not allowed" }, 405);
  } catch (error) {
    console.error("[api.v1] request failed:", error);
    return json({ error: error instanceof Error ? error.message : "Internal server error" }, 500);
  }
}
