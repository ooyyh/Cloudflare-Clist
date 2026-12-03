import { useState } from "react";
import type { Route } from "./+types/docs.api";
import { Copy, Check, ArrowLeft, ShieldCheck, KeyRound } from "~/components/icons";

export function meta() {
  return [
    { title: "API 文档 - CList" },
    { name: "description", content: "CList 开放 API 参考文档" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const origin = new URL(request.url).origin;
  return { origin };
}

interface DocItem {
  method: string;
  path: string;
  permission: string;
  description: string;
  curl?: string;
}

const endpoints: DocItem[] = [
  {
    method: "GET",
    path: "/api/v1/storages",
    permission: "任意令牌",
    description: "列出当前令牌被授权的存储及其元数据。",
    curl: "curl -H \"Authorization: Bearer <token>\" {origin}/api/v1/storages",
  },
  {
    method: "GET",
    path: "/api/v1/storages/{id}/files/{path}?action=list",
    permission: "list",
    description: "列出目录下的文件与子目录（不递归）。",
    curl: "curl -H \"Authorization: Bearer <token>\" \"{origin}/api/v1/storages/1/files/docs?action=list\"",
  },
  {
    method: "GET",
    path: "/api/v1/storages/{id}/files/{path}",
    permission: "read",
    description: "流式下载文件内容。",
    curl: "curl -H \"Authorization: Bearer <token>\" \"{origin}/api/v1/storages/1/files/docs/report.pdf\" -o report.pdf",
  },
  {
    method: "GET",
    path: "/api/v1/storages/{id}/files/{path}?action=info",
    permission: "read",
    description: "获取文件元数据（大小、类型、修改时间）。",
    curl: "curl -H \"Authorization: Bearer <token>\" \"{origin}/api/v1/storages/1/files/docs/report.pdf?action=info\"",
  },
  {
    method: "PUT",
    path: "/api/v1/storages/{id}/files/{path}",
    permission: "upload",
    description: "上传或覆盖文件，请求体为文件字节流。",
    curl: "curl -X PUT -H \"Authorization: Bearer <token>\" -H \"Content-Type: application/pdf\" --data-binary @report.pdf \"{origin}/api/v1/storages/1/files/docs/report.pdf\"",
  },
  {
    method: "POST",
    path: "/api/v1/storages/{id}/files/{path}?action=mkdir",
    permission: "create",
    description: "创建目录。",
    curl: "curl -X POST -H \"Authorization: Bearer <token>\" \"{origin}/api/v1/storages/1/files/new-folder?action=mkdir\"",
  },
  {
    method: "PATCH",
    path: "/api/v1/storages/{id}/files/{path}",
    permission: "update",
    description: "重命名或移动文件/目录。body: {\"action\":\"rename\"|\"move\", \"newName\" 或 \"destPath\"}",
    curl: "curl -X PATCH -H \"Authorization: Bearer <token>\" -H \"Content-Type: application/json\" -d '{\"action\":\"rename\",\"newName\":\"new.pdf\"}' \"{origin}/api/v1/storages/1/files/docs/report.pdf\"",
  },
  {
    method: "DELETE",
    path: "/api/v1/storages/{id}/files/{path}",
    permission: "delete",
    description: "删除单个文件。",
    curl: "curl -X DELETE -H \"Authorization: Bearer <token>\" \"{origin}/api/v1/storages/1/files/docs/report.pdf\"",
  },
  {
    method: "DELETE",
    path: "/api/v1/storages/{id}/files/{path}?recursive=true",
    permission: "delete",
    description: "递归删除整个目录及其内容。",
    curl: "curl -X DELETE -H \"Authorization: Bearer <token>\" \"{origin}/api/v1/storages/1/files/docs?recursive=true\"",
  },
  {
    method: "POST",
    path: "/api/v1/shares",
    permission: "share",
    description: "创建分享链接，返回链接地址与二维码（SVG data URL）。",
    curl: "curl -X POST -H \"Authorization: Bearer <token>\" -H \"Content-Type: application/json\" -d '{\"storageId\":1,\"filePath\":\"docs/report.pdf\",\"isDirectory\":false}' \"{origin}/api/v1/shares\"",
  },
];

const methodColors: Record<string, string> = {
  GET: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  POST: "bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300",
  PUT: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  PATCH: "bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300",
  DELETE: "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300",
};

export default function DocsPage({ loaderData }: Route.ComponentProps) {
  const { origin } = loaderData;
  const [copied, setCopied] = useState<string | null>(null);
  const exampleToken = "cl_your_token";
  const exampleHeaders = "Authorization: Bearer cl_your_token";

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* ignore */
    }
  };

  const CodeBlock = ({ id, code }: { id: string; code: string }) => (
    <div className="group relative mt-2 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
      <pre className="overflow-x-auto p-3 text-[11px] leading-relaxed text-zinc-200">
        <code>{code}</code>
      </pre>
      <button
        onClick={() => void copyText(code, id)}
        className="absolute right-2 top-2 inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] text-zinc-400 opacity-0 transition hover:bg-zinc-800 hover:text-white group-hover:opacity-100"
        aria-label="复制"
      >
        {copied === id ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
        {copied === id ? "已复制" : "复制"}
      </button>
    </div>
  );

  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <a href="/" className="inline-flex items-center gap-1.5 text-sm text-zinc-500 transition hover:text-blue-600 dark:hover:text-blue-400">
          <ArrowLeft className="h-4 w-4" /> 返回首页
        </a>

        <div className="mt-6 flex items-start gap-3">
          <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-600 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300">
            <KeyRound className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-2xl font-bold">CList 开放 API 文档</h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              通过 <code className="rounded bg-zinc-200/70 px-1 py-0.5 text-xs dark:bg-zinc-800">Authorization: Bearer &lt;token&gt;</code> 认证，
              由管理员发放的令牌决定可访问的存储、目录范围与操作权限。
            </p>
          </div>
        </div>

        <section className="mt-8">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <ShieldCheck className="h-5 w-5 text-blue-500" /> 一、认证方式
          </h2>
          <div className="mt-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-sm text-zinc-600 dark:text-zinc-300">
              管理员在站点<b>设置 → API 令牌</b>中发放令牌。每个令牌可以绑定多个存储桶与目录前缀，并独立勾选
              <b className="mx-1">浏览 / 读取 / 上传 / 新建文件夹 / 重命名移动 / 删除 / 创建分享</b>权限。
            </p>
            <ul className="mt-3 space-y-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              <li>• 完整密钥仅在创建时展示一次，请立即保存；数据库只存 SHA-256 摘要。</li>
              <li>• 令牌可随时被管理员编辑（调整范围/权限/有效期）或撤销，即时生效。</li>
              <li>• 请求时携带请求头：</li>
            </ul>
            <CodeBlock id="auth" code={exampleHeaders} />
            <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
              目录前缀限制：指定 <code className="rounded bg-zinc-200/70 px-1 dark:bg-zinc-800">reports</code> 时，令牌可访问
              <code className="mx-1 rounded bg-zinc-200/70 px-1 dark:bg-zinc-800">reports</code> 及其所有子级，但不可访问兄弟目录。留空表示整个存储。
            </p>
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-semibold">二、接口一览</h2>
          <div className="mt-3 space-y-4">
            {endpoints.map((endpoint, index) => (
              <div key={index} className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center rounded px-2 py-0.5 font-mono text-xs font-semibold ${methodColors[endpoint.method]}`}>
                    {endpoint.method}
                  </span>
                  <code className="flex-1 break-all font-mono text-sm text-zinc-800 dark:text-zinc-200">{endpoint.path}</code>
                  <span className="inline-flex items-center rounded border border-zinc-200 px-2 py-0.5 text-[11px] text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
                    需权限：{endpoint.permission}
                  </span>
                </div>
                <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">{endpoint.description}</p>
                {endpoint.curl && <CodeBlock id={`ep-${index}`} code={endpoint.curl.replaceAll("{origin}", origin).replaceAll("<token>", exampleToken)} />}
              </div>
            ))}
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-semibold">三、创建分享</h2>
          <div className="mt-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-sm text-zinc-600 dark:text-zinc-300">
              需要 <b>share</b> 权限。请求体支持 <code className="mx-1 rounded bg-zinc-200/70 px-1 dark:bg-zinc-800">expiresAt</code>（过期时间）和
              <code className="mx-1 rounded bg-zinc-200/70 px-1 dark:bg-zinc-800">password</code>（访问密码，可选）。
            </p>
            <CodeBlock id="share-curl" code={`curl -X POST -H "Authorization: Bearer ${exampleToken}" -H "Content-Type: application/json" -d '{"storageId":1,"filePath":"docs/report.pdf","isDirectory":false,"expiresAt":"2027-12-31T23:59:59.000Z","password":"mypass"}' "${origin}/api/v1/shares"`} />
            <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">响应示例：</p>
            <CodeBlock id="share-resp" code={`{
  "share": {
    "id": "share_...",
    "shareToken": "AbCdEfG...",
    "storageId": 1,
    "filePath": "docs/report.pdf",
    "expiresAt": "2027-12-31T23:59:59.000Z"
  },
  "shareUrl": "${origin}/share?token=AbCdEfG...",
  "qrCode": "data:image/svg+xml;base64,..."
}`} />
            <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
              其中 <code className="rounded bg-zinc-200/70 px-1 dark:bg-zinc-800">qrCode</code> 为二维码 SVG 的 data URL，可直接放入
              <code className="mx-1 rounded bg-zinc-200/70 px-1 dark:bg-zinc-800">&lt;img src="..."&gt;</code> 展示或下载。
            </p>
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-semibold">四、错误处理与提示</h2>
          <div className="mt-3 rounded-xl border border-zinc-200 bg-white p-4 text-sm text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
            <ul className="space-y-1.5 text-xs">
              <li>• 未携带或携带无效令牌 → <code className="font-mono text-zinc-500">401</code></li>
              <li>• 令牌无某目录/操作权限 → <code className="font-mono text-zinc-500">403</code></li>
              <li>• 存储或文件不存在 → <code className="font-mono text-zinc-500">404</code></li>
              <li>• 参数缺失或非法 → <code className="font-mono text-zinc-500">400</code></li>
              <li>• 除文件下载外的接口均返回 JSON，错误结构为 <code className="font-mono text-zinc-500">{"{ \"error\": \"...\" }"}</code></li>
              <li>• 全部接口支持跨域（CORS），可在浏览器中直接调用。</li>
            </ul>
          </div>
        </section>

        <footer className="mt-12 border-t border-zinc-200 pb-8 pt-6 text-center text-xs text-zinc-400 dark:border-zinc-800">
          CList · Powered by Cloudflare Workers
        </footer>
      </div>
    </main>
  );
}
