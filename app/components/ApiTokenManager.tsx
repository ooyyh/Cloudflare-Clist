import { useCallback, useEffect, useState } from "react";
import { Copy, Plus, X } from "~/components/icons";

interface StorageOption {
  id: number;
  name: string;
  bucket?: string;
}

type Permission = "list" | "read" | "upload" | "create" | "update" | "delete" | "share";
interface Scope {
  storageId: number;
  prefix: string;
  permissions: Permission[];
}
interface TokenItem {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: Scope[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  revokedAt: string | null;
}

const permissionLabels: Array<{ id: Permission; label: string }> = [
  { id: "list", label: "浏览" }, { id: "read", label: "读取/下载" },
  { id: "upload", label: "上传/覆盖文件" }, { id: "create", label: "新建目录" },
  { id: "update", label: "重命名/移动" }, { id: "delete", label: "删除" },
  { id: "share", label: "创建分享" },
];

const emptyScope = (storageId: number): Scope => ({ storageId, prefix: "", permissions: ["list", "read"] });

export function ApiTokenManager({ storages }: { storages: StorageOption[] }) {
  const [tokens, setTokens] = useState<TokenItem[]>([]);
  const [name, setName] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [scopes, setScopes] = useState<Scope[]>(() => storages.length ? [emptyScope(storages[0].id)] : []);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [createdSecret, setCreatedSecret] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/tokens");
      const data = await response.json() as { tokens?: TokenItem[]; error?: string };
      if (!response.ok) throw new Error(data.error || "读取令牌失败");
      setTokens(data.tokens || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "读取令牌失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const resetForm = () => {
    setName("");
    setExpiresAt("");
    setScopes(storages.length ? [emptyScope(storages[0].id)] : []);
    setEditingId(null);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!name.trim() || scopes.length === 0 || scopes.some((scope) => scope.permissions.length === 0)) {
      setError("请填写名称，并为每个存储范围至少选择一项权限");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/tokens", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          name: name.trim(), scopes,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        }),
      });
      const data = await response.json() as { token?: TokenItem; secret?: string; error?: string };
      if (!response.ok) throw new Error(data.error || "保存令牌失败");
      if (data.secret) setCreatedSecret(data.secret);
      resetForm();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存令牌失败");
    } finally {
      setLoading(false);
    }
  };

  const editToken = (token: TokenItem) => {
    setEditingId(token.id);
    setName(token.name);
    setScopes(token.scopes.map((scope) => ({ ...scope, permissions: [...scope.permissions] })));
    setExpiresAt(token.expiresAt ? new Date(new Date(token.expiresAt).getTime() - new Date(token.expiresAt).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "");
    setCreatedSecret("");
  };

  const revokeToken = async (token: TokenItem) => {
    if (!confirm(`撤销“${token.name}”？使用该令牌的请求将立即失效。`)) return;
    setError("");
    try {
      const response = await fetch(`/api/tokens?id=${encodeURIComponent(token.id)}`, { method: "DELETE" });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "撤销令牌失败");
      if (editingId === token.id) resetForm();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "撤销令牌失败");
    }
  };

  const updateScope = (index: number, patch: Partial<Scope>) => {
    setScopes((current) => current.map((scope, scopeIndex) => scopeIndex === index ? { ...scope, ...patch } : scope));
  };

  return (
    <div className="space-y-4">
      <div className="rounded border border-blue-200 bg-blue-50 p-3 text-xs leading-relaxed text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
        外部 API 使用 Bearer 令牌认证。每个令牌可以限定多个存储和目录前缀，并独立配置读写权限；完整令牌仅在创建时显示。
        <div className="mt-2 font-mono">GET /api/v1/storages</div>
        <div className="font-mono">GET /api/v1/storages/:id/files/:path</div>
        <a href="/docs/api" target="_self" className="mt-2 inline-block text-blue-700 underline hover:text-blue-900 dark:text-blue-300 dark:hover:text-blue-100">📖 查看完整 API 文档</a>
      </div>

      {createdSecret && (
        <div className="rounded border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30">
          <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">令牌已创建，请立即复制保存</div>
          <div className="mt-2 flex gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-white p-2 text-xs text-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">{createdSecret}</code>
            <button type="button" onClick={() => void navigator.clipboard.writeText(createdSecret)} className="icon-btn h-9 w-9 shrink-0" aria-label="复制令牌"><Copy /></button>
          </div>
          <button type="button" onClick={() => setCreatedSecret("")} className="mt-2 text-xs text-amber-800 underline dark:text-amber-300">我已保存，关闭</button>
        </div>
      )}

      <form onSubmit={submit} className="space-y-3 rounded border border-zinc-200 p-3 dark:border-zinc-700">
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{editingId ? "编辑令牌" : "发放新令牌"}</div>
          {editingId && <button type="button" onClick={resetForm} className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">取消编辑</button>}
        </div>
        <div>
          <label className="mb-1 block text-xs text-zinc-500">令牌名称</label>
          <input value={name} onChange={(event) => setName(event.target.value)} className="field w-full" maxLength={100} placeholder="例如：备份机器人" required />
        </div>
        <div>
          <label className="mb-1 block text-xs text-zinc-500">有效期（留空表示长期有效）</label>
          <input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} className="field w-full" />
        </div>

        {scopes.map((scope, index) => (
          <div key={index} className="space-y-2 rounded border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-700 dark:bg-zinc-800/60">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">范围 {index + 1}</div>
              {scopes.length > 1 && <button type="button" onClick={() => setScopes((current) => current.filter((_, i) => i !== index))} className="icon-btn h-7 w-7" aria-label="移除范围"><X className="h-4 w-4" /></button>}
            </div>
            <select value={scope.storageId} onChange={(event) => updateScope(index, { storageId: Number(event.target.value) })} className="field w-full" required>
              {storages.map((storage) => <option key={storage.id} value={storage.id}>{storage.name}{storage.bucket ? ` · ${storage.bucket}` : ""}</option>)}
            </select>
            <input value={scope.prefix} onChange={(event) => updateScope(index, { prefix: event.target.value })} className="field w-full" placeholder="目录前缀，留空表示整个存储，例如 documents/team" />
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-4">
              {permissionLabels.map((permission) => (
                <label key={permission.id} className="flex min-h-8 cursor-pointer items-center gap-1.5 text-[11px] text-zinc-700 dark:text-zinc-300">
                  <input type="checkbox" checked={scope.permissions.includes(permission.id)} onChange={(event) => updateScope(index, { permissions: event.target.checked ? [...scope.permissions, permission.id] : scope.permissions.filter((item) => item !== permission.id) })} className="h-4 w-4 rounded border-zinc-300" />
                  {permission.label}
                </label>
              ))}
            </div>
          </div>
        ))}

        <div className="flex gap-2">
          <button type="button" onClick={() => storages.length && setScopes((current) => [...current, emptyScope(storages[0].id)])} disabled={!storages.length} className="flex min-h-10 flex-1 items-center justify-center gap-1 rounded border border-zinc-300 text-xs text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"><Plus className="h-4 w-4" />添加存储范围</button>
          <button type="submit" disabled={loading || storages.length === 0} className="min-h-10 flex-1 rounded bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50">{loading ? "保存中…" : editingId ? "保存修改" : "创建令牌"}</button>
        </div>
      </form>

      {error && <div role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</div>}

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">已发放令牌</div>
          <button type="button" onClick={() => void refresh()} disabled={loading} className="text-xs text-blue-600 hover:text-blue-500 disabled:opacity-50">刷新</button>
        </div>
        {tokens.length === 0 && !loading && <div className="rounded border border-dashed border-zinc-300 p-4 text-center text-xs text-zinc-500 dark:border-zinc-700">尚未发放 API 令牌</div>}
        {tokens.map((token) => (
          <div key={token.id} className={`rounded border p-3 ${token.revokedAt ? "border-zinc-200 opacity-60 dark:border-zinc-800" : "border-zinc-200 dark:border-zinc-700"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{token.name}</div>
                <code className="text-[11px] text-zinc-500">{token.tokenPrefix}…</code>
              </div>
              <span className={`rounded px-2 py-1 text-[10px] ${token.revokedAt ? "bg-zinc-100 text-zinc-500 dark:bg-zinc-800" : token.expiresAt && Date.parse(token.expiresAt) < Date.now() ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"}`}>
                {token.revokedAt ? "已撤销" : token.expiresAt && Date.parse(token.expiresAt) < Date.now() ? "已过期" : "有效"}
              </span>
            </div>
            <div className="mt-2 space-y-1">
              {token.scopes.map((scope, index) => {
                const storage = storages.find((item) => item.id === scope.storageId);
                return <div key={index} className="text-[11px] text-zinc-500">{storage?.name || `存储 #${scope.storageId}`} / {scope.prefix || "（整个存储）"} · {scope.permissions.map((permission) => permissionLabels.find((item) => item.id === permission)?.label || permission).join("、")}</div>;
              })}
            </div>
            <div className="mt-2 text-[10px] text-zinc-400">创建于 {new Date(token.createdAt).toLocaleString("zh-CN")} · 最近使用 {token.lastUsedAt ? new Date(token.lastUsedAt).toLocaleString("zh-CN") : "从未"}{token.expiresAt ? ` · 到期 ${new Date(token.expiresAt).toLocaleString("zh-CN")}` : ""}</div>
            {!token.revokedAt && <div className="mt-2 flex gap-3"><button type="button" onClick={() => editToken(token)} className="text-xs text-blue-600 hover:text-blue-500">编辑权限</button><button type="button" onClick={() => void revokeToken(token)} className="text-xs text-red-600 hover:text-red-500">撤销</button></div>}
          </div>
        ))}
      </div>
    </div>
  );
}
