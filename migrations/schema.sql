-- S3 存储连接信息表
CREATE TABLE IF NOT EXISTS storages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL DEFAULT 's3',
    endpoint TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT 'us-east-1',
    access_key_id TEXT NOT NULL,
    secret_access_key TEXT NOT NULL,
    bucket TEXT NOT NULL,
    base_path TEXT DEFAULT '',
    config_json TEXT DEFAULT '{}',
    saving_json TEXT DEFAULT '{}',
    is_public INTEGER DEFAULT 0,
    guest_list INTEGER DEFAULT 1,
    guest_download INTEGER DEFAULT 1,
    guest_upload INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 会话表
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_type TEXT NOT NULL DEFAULT 'guest',
    created_at TEXT DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
);

-- 外部 API 访问令牌（只保存摘要）
CREATE TABLE IF NOT EXISTS api_tokens (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    token_prefix TEXT NOT NULL,
    scopes_json TEXT NOT NULL DEFAULT '[]',
    expires_at TEXT,
    last_used_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    revoked_at TEXT
);

-- 分享链接表
CREATE TABLE IF NOT EXISTS shares (
    id TEXT PRIMARY KEY,
    storage_id INTEGER NOT NULL,
    file_path TEXT NOT NULL,
    is_directory INTEGER DEFAULT 0,
    share_token TEXT NOT NULL UNIQUE,
    expires_at TEXT,
    password_hash TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (storage_id) REFERENCES storages(id) ON DELETE CASCADE
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_storages_is_public ON storages(is_public);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_api_tokens_hash ON api_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_api_tokens_revoked ON api_tokens(revoked_at);
CREATE INDEX IF NOT EXISTS idx_shares_token ON shares(share_token);
CREATE INDEX IF NOT EXISTS idx_shares_storage_id ON shares(storage_id);

-- 审计日志表
CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    storage_id INTEGER,
    path TEXT,
    user_type TEXT NOT NULL DEFAULT 'guest',
    ip TEXT,
    user_agent TEXT,
    detail TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (storage_id) REFERENCES storages(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_storage_id ON audit_logs(storage_id);
