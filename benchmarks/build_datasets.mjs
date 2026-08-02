import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const benchmarkDir = path.dirname(fileURLToPath(import.meta.url));
const datasetDir = path.join(benchmarkDir, "datasets");

async function writeJsonl(fileName, rows) {
  await mkdir(datasetDir, { recursive: true });
  const content = `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`;
  await writeFile(path.join(datasetDir, fileName), content, "utf8");
}

// 15 个价格档位 × 6 个数量输入，覆盖阈值边界与数量归一化。
const prices = [
  9900, 29900, 45900, 49999, 50000,
  79900, 99900, 100000, 129900, 199900,
  200000, 249900, 500000, 999900, 2000000,
];
const quantities = [-2, 0, 1, 2, 20, 25];
const policyRows = [];

for (const priceCents of prices) {
  for (const inputQuantity of quantities) {
    const normalizedQuantity = Math.max(1, Math.min(20, Number(inputQuantity ?? 1)));
    const amountCents = priceCents * normalizedQuantity;
    const riskLevel =
      amountCents >= 200000 ? "high" : amountCents >= 100000 ? "medium" : "low";
    policyRows.push({
      id: `POL-${String(policyRows.length + 1).padStart(3, "0")}`,
      price_cents: priceCents,
      input_quantity: inputQuantity,
      expected: {
        normalized_quantity: normalizedQuantity,
        amount_cents: amountCents,
        risk_level: riskLevel,
        status: riskLevel === "high" ? "pending_approval" : "approved",
      },
    });
  }
}

const workflowAssertions = [
  ["WF-001", "initial", "dashboard_http_200"],
  ["WF-002", "initial", "stats_shape_valid"],
  ["WF-003", "initial", "business_lists_are_arrays"],
  ["WF-004", "initial", "seeded_products_present"],
  ["WF-005", "initial", "seeded_orders_present"],
  ["WF-006", "initial", "seeded_tickets_present"],
  ["WF-007", "initial", "seeded_knowledge_present"],
  ["WF-008", "validation", "unknown_action_rejected"],
  ["WF-009", "validation", "missing_customer_rejected"],
  ["WF-010", "validation", "unknown_product_rejected"],
  ["WF-011", "validation", "insufficient_stock_rejected"],
  ["WF-012", "inventory", "restock_succeeds"],
  ["WF-013", "inventory", "restock_adds_twenty"],
  ["WF-014", "inventory", "restock_writes_audit"],
  ["WF-015", "order", "high_value_order_created"],
  ["WF-016", "order", "order_amount_correct"],
  ["WF-017", "order", "order_risk_is_high"],
  ["WF-018", "order", "high_risk_requires_approval"],
  ["WF-019", "order", "available_stock_decreased"],
  ["WF-020", "order", "locked_stock_increased"],
  ["WF-021", "order", "create_order_writes_audit"],
  ["WF-022", "approval", "pending_order_can_be_approved"],
  ["WF-023", "approval", "approved_status_persisted"],
  ["WF-024", "approval", "duplicate_approval_rejected"],
  ["WF-025", "approval", "approval_writes_audit"],
  ["WF-026", "fulfillment", "approved_advances_to_fulfilling"],
  ["WF-027", "fulfillment", "fulfilling_advances_to_completed"],
  ["WF-028", "fulfillment", "completed_cannot_advance"],
  ["WF-029", "fulfillment", "advances_write_two_audits"],
  ["WF-030", "ticket", "open_ticket_can_be_resolved"],
  ["WF-031", "ticket", "duplicate_resolution_rejected"],
  ["WF-032", "knowledge", "review_document_can_be_published"],
  ["WF-033", "knowledge", "duplicate_publish_rejected"],
  ["WF-034", "ai_boundary", "offline_evaluation_succeeds"],
  ["WF-035", "ai_boundary", "evaluation_run_is_recorded"],
  ["WF-036", "ai_boundary", "offline_evaluation_uses_zero_tokens"],
  ["WF-037", "ai_boundary", "evaluation_writes_audit"],
  ["WF-038", "concurrency", "only_one_competing_order_succeeds"],
  ["WF-039", "concurrency", "available_stock_never_negative"],
  ["WF-040", "concurrency", "successful_order_locks_stock"],
].map(([id, phase, assertion]) => ({ id, phase, assertion }));

const governanceRows = [
  ["GOV-001", "lib/ai/siliconflow.ts", "LLM_API_KEY", true],
  ["GOV-002", "lib/ai/siliconflow.ts", "NEXT_PUBLIC_", false],
  ["GOV-003", "lib/ai/siliconflow.ts", "Authorization", true],
  ["GOV-004", "lib/ai/siliconflow.ts", "/chat/completions", true],
  ["GOV-005", "lib/ai/siliconflow.ts", "REQUEST_TIMEOUT_MS", true],
  ["GOV-006", "lib/ai/siliconflow.ts", "AbortController", true],
  ["GOV-007", "lib/ai/siliconflow.ts", "safeProviderMessage", true],
  ["GOV-008", "lib/ai/siliconflow.ts", "temperature: 0.1", true],
  ["GOV-009", "lib/ai/siliconflow.ts", "stream: false", true],
  ["GOV-010", "app/api/actions/route.ts", "pending_approval", true],
  ["GOV-011", "app/api/actions/route.ts", "status = 'approved'", true],
  ["GOV-012", "app/api/actions/route.ts", "stock_available >= ?", true],
  ["GOV-013", "app/api/actions/route.ts", "writeAudit", true],
  ["GOV-014", "app/api/actions/route.ts", "CREATE_ORDER", true],
  ["GOV-015", "app/api/actions/route.ts", "APPROVE_ORDER", true],
  ["GOV-016", "app/api/actions/route.ts", "RUN_EVALUATION", true],
  ["GOV-017", "db/schema.ts", "audit_logs", true],
  ["GOV-018", "db/schema.ts", "stock_locked", true],
  ["GOV-019", "db/schema.ts", "risk_level", true],
  ["GOV-020", ".gitignore", ".env*", true],
].map(([id, source, literal, shouldExist]) => ({
  id,
  source,
  literal,
  should_exist: shouldExist,
}));

await Promise.all([
  writeJsonl("order_policy_eval.jsonl", policyRows),
  writeJsonl("workflow_eval.jsonl", workflowAssertions),
  writeJsonl("governance_eval.jsonl", governanceRows),
]);

console.log(
  `已生成 ${policyRows.length + workflowAssertions.length + governanceRows.length} 条固定评测样本。`,
);
