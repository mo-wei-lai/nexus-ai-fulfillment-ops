import { getDatabase } from "./runtime";

export async function getConsoleData() {
  const database = await getDatabase();

  const [
    productCount,
    orderCount,
    pendingCount,
    ticketCount,
    knowledgeCount,
    revenue,
    ordersResult,
    productsResult,
    ticketsResult,
    knowledgeResult,
    aiRunsResult,
    auditResult,
  ] = await Promise.all([
    database.prepare("SELECT COUNT(*) AS value FROM products WHERE status = 'active'").first<{ value: number }>(),
    database.prepare("SELECT COUNT(*) AS value FROM orders").first<{ value: number }>(),
    database.prepare("SELECT COUNT(*) AS value FROM orders WHERE status = 'pending_approval'").first<{ value: number }>(),
    database.prepare("SELECT COUNT(*) AS value FROM tickets WHERE status != 'resolved'").first<{ value: number }>(),
    database.prepare("SELECT COUNT(*) AS value FROM knowledge_documents WHERE status != 'published'").first<{ value: number }>(),
    database.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS value FROM orders WHERE status IN ('approved', 'fulfilling', 'completed')").first<{ value: number }>(),
    database.prepare("SELECT * FROM orders ORDER BY created_at DESC LIMIT 20").all(),
    database.prepare("SELECT * FROM products ORDER BY stock_available ASC").all(),
    database.prepare("SELECT * FROM tickets ORDER BY CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END, created_at DESC").all(),
    database.prepare("SELECT * FROM knowledge_documents ORDER BY updated_at DESC").all(),
    database.prepare("SELECT * FROM ai_runs ORDER BY created_at DESC LIMIT 20").all(),
    database.prepare("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 20").all(),
  ]);

  return {
    stats: {
      products: productCount?.value ?? 0,
      orders: orderCount?.value ?? 0,
      pendingApprovals: pendingCount?.value ?? 0,
      openTickets: ticketCount?.value ?? 0,
      knowledgePending: knowledgeCount?.value ?? 0,
      revenueCents: revenue?.value ?? 0,
    },
    orders: ordersResult.results,
    products: productsResult.results,
    tickets: ticketsResult.results,
    knowledge: knowledgeResult.results,
    aiRuns: aiRunsResult.results,
    audits: auditResult.results,
  };
}
