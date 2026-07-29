import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const products = sqliteTable(
  "products",
  {
    id: text("id").primaryKey(),
    sku: text("sku").notNull().unique(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    priceCents: integer("price_cents").notNull(),
    stockAvailable: integer("stock_available").notNull().default(0),
    stockLocked: integer("stock_locked").notNull().default(0),
    reorderLevel: integer("reorder_level").notNull().default(5),
    status: text("status").notNull().default("active"),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("products_status_idx").on(table.status)],
);

export const orders = sqliteTable(
  "orders",
  {
    id: text("id").primaryKey(),
    customer: text("customer").notNull(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    productName: text("product_name").notNull(),
    quantity: integer("quantity").notNull(),
    amountCents: integer("amount_cents").notNull(),
    status: text("status").notNull(),
    riskLevel: text("risk_level").notNull().default("low"),
    channel: text("channel").notNull().default("AI客服"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index("orders_status_idx").on(table.status),
    index("orders_created_at_idx").on(table.createdAt),
  ],
);

export const tickets = sqliteTable(
  "tickets",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id"),
    customer: text("customer").notNull(),
    category: text("category").notNull(),
    priority: text("priority").notNull(),
    status: text("status").notNull(),
    aiSummary: text("ai_summary").notNull(),
    sopTitle: text("sop_title").notNull(),
    confidence: integer("confidence").notNull(),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index("tickets_status_idx").on(table.status),
    index("tickets_priority_idx").on(table.priority),
  ],
);

export const knowledgeDocuments = sqliteTable(
  "knowledge_documents",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    source: text("source").notNull(),
    version: text("version").notNull(),
    status: text("status").notNull(),
    chunkCount: integer("chunk_count").notNull().default(0),
    owner: text("owner").notNull(),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("knowledge_status_idx").on(table.status)],
);

export const aiRuns = sqliteTable(
  "ai_runs",
  {
    id: text("id").primaryKey(),
    agent: text("agent").notNull(),
    task: text("task").notNull(),
    status: text("status").notNull(),
    model: text("model").notNull(),
    latencyMs: integer("latency_ms").notNull(),
    tokens: integer("tokens").notNull(),
    confidence: integer("confidence").notNull(),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("ai_runs_created_at_idx").on(table.createdAt)],
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    actor: text("actor").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    detail: text("detail").notNull(),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("audit_created_at_idx").on(table.createdAt)],
);
