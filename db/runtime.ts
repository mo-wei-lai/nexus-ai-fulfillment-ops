import { env } from "cloudflare:workers";

let initialized = false;

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    sku TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    price_cents INTEGER NOT NULL,
    stock_available INTEGER NOT NULL DEFAULT 0,
    stock_locked INTEGER NOT NULL DEFAULT 0,
    reorder_level INTEGER NOT NULL DEFAULT 5,
    status TEXT NOT NULL DEFAULT 'active',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  "CREATE INDEX IF NOT EXISTS products_status_idx ON products(status)",
  `CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    customer TEXT NOT NULL,
    product_id TEXT NOT NULL REFERENCES products(id),
    product_name TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    amount_cents INTEGER NOT NULL,
    status TEXT NOT NULL,
    risk_level TEXT NOT NULL DEFAULT 'low',
    channel TEXT NOT NULL DEFAULT 'AI客服',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  "CREATE INDEX IF NOT EXISTS orders_status_idx ON orders(status)",
  "CREATE INDEX IF NOT EXISTS orders_created_at_idx ON orders(created_at)",
  `CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY,
    order_id TEXT,
    customer TEXT NOT NULL,
    category TEXT NOT NULL,
    priority TEXT NOT NULL,
    status TEXT NOT NULL,
    ai_summary TEXT NOT NULL,
    sop_title TEXT NOT NULL,
    confidence INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  "CREATE INDEX IF NOT EXISTS tickets_status_idx ON tickets(status)",
  "CREATE INDEX IF NOT EXISTS tickets_priority_idx ON tickets(priority)",
  `CREATE TABLE IF NOT EXISTS knowledge_documents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    source TEXT NOT NULL,
    version TEXT NOT NULL,
    status TEXT NOT NULL,
    chunk_count INTEGER NOT NULL DEFAULT 0,
    owner TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  "CREATE INDEX IF NOT EXISTS knowledge_status_idx ON knowledge_documents(status)",
  `CREATE TABLE IF NOT EXISTS ai_runs (
    id TEXT PRIMARY KEY,
    agent TEXT NOT NULL,
    task TEXT NOT NULL,
    status TEXT NOT NULL,
    model TEXT NOT NULL,
    latency_ms INTEGER NOT NULL,
    tokens INTEGER NOT NULL,
    confidence INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  "CREATE INDEX IF NOT EXISTS ai_runs_created_at_idx ON ai_runs(created_at)",
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    detail TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  "CREATE INDEX IF NOT EXISTS audit_created_at_idx ON audit_logs(created_at)",
];

type D1 = D1Database;

export async function getDatabase(): Promise<D1> {
  const database = env.DB;
  if (!database) {
    throw new Error("D1 数据库未绑定，请确认 .openai/hosting.json 中 d1 为 DB。");
  }

  if (!initialized) {
    await database.batch(
      schemaStatements.map((statement) => database.prepare(statement)),
    );
    await seedDatabase(database);
    initialized = true;
  }

  return database;
}

async function seedDatabase(database: D1) {
  const count = await database
    .prepare("SELECT COUNT(*) AS count FROM products")
    .first<{ count: number }>();
  if ((count?.count ?? 0) > 0) return;

  const statements = [
    database
      .prepare("INSERT INTO products VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("PRD-001", "NT-ANC-01", "Nova Pro 降噪耳机", "智能音频", 129900, 24, 4, 8, "active", "2026-07-29 09:12:00"),
    database
      .prepare("INSERT INTO products VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("PRD-002", "AT-RTR-02", "Atlas Mini 路由器", "网络设备", 45900, 7, 2, 6, "active", "2026-07-29 10:08:00"),
    database
      .prepare("INSERT INTO products VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("PRD-003", "LM-DESK-03", "Lumina 智能台灯", "智能家居", 32900, 3, 1, 5, "active", "2026-07-29 11:20:00"),
    database
      .prepare("INSERT INTO products VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("PRD-004", "EC-SPK-04", "Echo 智能音箱", "智能家居", 79900, 18, 0, 6, "active", "2026-07-29 08:45:00"),
    database
      .prepare("INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("TRD-1042", "林屿科技", "PRD-001", "Nova Pro 降噪耳机", 2, 259800, "pending_approval", "high", "AI客服", "2026-07-29 11:42:00", "2026-07-29 11:42:00"),
    database
      .prepare("INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("TRD-1039", "青禾设计", "PRD-004", "Echo 智能音箱", 3, 239700, "approved", "low", "销售录入", "2026-07-29 10:26:00", "2026-07-29 11:03:00"),
    database
      .prepare("INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("TRD-1036", "孟先生", "PRD-002", "Atlas Mini 路由器", 1, 45900, "fulfilling", "medium", "AI客服", "2026-07-29 09:18:00", "2026-07-29 10:02:00"),
    database
      .prepare("INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("TRD-1028", "北辰工作室", "PRD-003", "Lumina 智能台灯", 4, 131600, "completed", "low", "销售录入", "2026-07-28 16:35:00", "2026-07-29 08:15:00"),
    database
      .prepare("INSERT INTO tickets VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("TKT-0729-08", "TRD-1036", "孟先生", "物流异常", "urgent", "open", "客户反馈物流停滞 36 小时，情绪焦急，希望今天得到明确进度。", "物流异常升级处理 SOP", 94, "2026-07-29 11:16:00", "2026-07-29 11:16:00"),
    database
      .prepare("INSERT INTO tickets VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("TKT-0729-05", "TRD-1028", "北辰工作室", "退款申请", "high", "processing", "4 盏台灯中有 1 盏触控失灵，客户倾向换货，可先进行远程故障确认。", "智能硬件换货 SOP", 89, "2026-07-29 10:34:00", "2026-07-29 10:48:00"),
    database
      .prepare("INSERT INTO tickets VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("TKT-0728-21", null, "周女士", "商品咨询", "normal", "open", "客户正在比较 Nova Pro 与同价位产品，重点关注通勤降噪和佩戴舒适度。", "高意向导购跟进 SOP", 91, "2026-07-28 17:40:00", "2026-07-29 09:20:00"),
    database
      .prepare("INSERT INTO knowledge_documents VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("KB-018", "售后退款与换货处理规范", "运营中心", "v2.4", "published", 42, "唐悦", "2026-07-29 10:30:00"),
    database
      .prepare("INSERT INTO knowledge_documents VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("KB-021", "Nova Pro 产品销售手册", "商品运营", "v1.7", "review", 31, "陈言", "2026-07-29 11:18:00"),
    database
      .prepare("INSERT INTO knowledge_documents VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("KB-023", "物流异常升级处理 SOP", "客服中心", "v1.2", "draft", 18, "周宁", "2026-07-29 09:55:00"),
    database
      .prepare("INSERT INTO knowledge_documents VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("KB-014", "企业客户大额订单审批规范", "风险管理", "v3.1", "published", 27, "沈墨", "2026-07-28 16:10:00"),
    database
      .prepare("INSERT INTO ai_runs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("RUN-3108", "售后工单 Agent", "投诉摘要与 SOP 推荐", "success", "Qwen2.5-7B", 1284, 892, 94, "2026-07-29 11:16:04"),
    database
      .prepare("INSERT INTO ai_runs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("RUN-3107", "订单风控 Agent", "大额订单风险识别", "needs_review", "Qwen2.5-7B", 963, 614, 78, "2026-07-29 11:12:18"),
    database
      .prepare("INSERT INTO ai_runs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("RUN-3106", "知识质量 Agent", "文档引用完整性检查", "success", "Qwen2.5-7B", 1742, 1104, 91, "2026-07-29 11:03:42"),
    database
      .prepare("INSERT INTO ai_runs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind("RUN-3105", "线索分类 Agent", "高意向客户识别", "success", "Qwen2.5-7B", 842, 488, 88, "2026-07-29 10:54:27"),
    database
      .prepare("INSERT INTO audit_logs(actor, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind("系统", "AI_RISK_REVIEW", "order", "TRD-1042", "订单被标记为高风险，等待人工审批", "2026-07-29 11:42:03"),
    database
      .prepare("INSERT INTO audit_logs(actor, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind("客服 Agent", "CREATE_TICKET", "ticket", "TKT-0729-08", "由前台对话自动创建物流异常工单", "2026-07-29 11:16:02"),
    database
      .prepare("INSERT INTO audit_logs(actor, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind("唐悦", "PUBLISH_KNOWLEDGE", "knowledge", "KB-018", "发布售后规范 v2.4", "2026-07-29 10:30:00"),
  ];

  await database.batch(statements);
}
