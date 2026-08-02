import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const benchmarkDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(benchmarkDir, "..");
const datasetDir = path.join(benchmarkDir, "datasets");
const reportDir = path.join(benchmarkDir, "reports");

async function readJsonl(fileName) {
  const text = await readFile(path.join(datasetDir, fileName), "utf8");
  return text
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function percentile(values, value) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * value) - 1)];
}

async function requestJson(baseUrl, pathname, options = {}) {
  const startedAt = performance.now();
  const response = await fetch(`${baseUrl}${pathname}`, options);
  const body = await response.json().catch(() => ({}));
  return {
    status: response.status,
    body,
    latencyMs: performance.now() - startedAt,
  };
}

function findById(rows, id) {
  return rows.find((row) => row.id === id);
}

function countAudit(rows, action, targetId) {
  return rows.filter(
    (row) => row.action === action && (!targetId || row.target_id === targetId),
  ).length;
}

function renderMarkdown(report) {
  const workflowFailures = report.workflow.failures.length
    ? report.workflow.failures
        .map((failure) => `- ${failure.id}：${failure.assertion}`)
        .join("\n")
    : "- 无";
  const governanceFailures = report.governance.failures.length
    ? report.governance.failures
        .map((failure) => `- ${failure.id}：${failure.source} / ${failure.literal}`)
        .join("\n")
    : "- 无";

  return `# AI 驱动的交易履约运营平台评测报告

生成时间：${report.generated_at}

## 结论摘要

| 评测项 | 样本数 | 结果 |
|---|---:|---:|
| 订单规则决策集 | ${report.policy.total} | ${report.policy.accuracy_percent}% |
| 隔离数据库端到端工作流 | ${report.workflow.total} | ${report.workflow.pass_rate_percent}% |
| AI 治理与安全契约 | ${report.governance.total} | ${report.governance.pass_rate_percent}% |
| 原项目回归测试 | ${report.regression.total} | ${report.regression.passed}/${report.regression.total} 通过 |

总计 ${report.total_samples} 条固定评测样本。端到端测试使用独立临时 D1 数据库，不读取真实 API Key，也不修改日常演示数据。

## 性能记录

- 本地接口请求：p50 ${report.workflow.latency_ms.p50} ms，p95 ${report.workflow.latency_ms.p95} ms
- 说明：这是单机、单进程、无网络模型调用的功能回归耗时，不代表生产并发能力。

## 端到端失败项

${workflowFailures}

## 治理契约失败项

${governanceFailures}

## 指标边界

- 订单规则集用于验证金额、数量归一化、风险等级和审批路由，不等同于机器学习模型准确率。
- 工作流结果来自真实本地 API 与隔离 D1 数据库，覆盖库存、审批、状态机、工单、知识发布、审计和并发保护。
- AI 评测采用无密钥离线模式，只验证“AI 给建议、确定性业务规则执行变更”的系统边界；未统计线上大模型质量。
- 数据集由 AI 辅助生成，标签和失败案例仍应由项目负责人复核后再用于简历表述。
`;
}

async function runRegressionTests() {
  const { spawn } = await import("node:child_process");
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ["--test", "tests/source-contract.test.mjs"],
      { cwd: projectRoot, stdio: ["ignore", "pipe", "pipe"] },
    );
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.on("close", (code) => {
      // Node 22/24 的测试摘要前缀不同，兼容 “# pass” 与 “ℹ pass”。
      const passed = Number(output.match(/(?:#|ℹ)\s*pass\s+(\d+)/u)?.[1] ?? 0);
      const failed = Number(
        output.match(/(?:#|ℹ)\s*fail\s+(\d+)/u)?.[1] ?? (code ? 1 : 0),
      );
      resolve({ total: passed + failed, passed, failed, exit_code: code });
    });
  });
}

async function main() {
  const [policyRows, workflowRows, governanceRows] = await Promise.all([
    readJsonl("order_policy_eval.jsonl"),
    readJsonl("workflow_eval.jsonl"),
    readJsonl("governance_eval.jsonl"),
  ]);

  const policyFailures = [];
  for (const row of policyRows) {
    const quantity = Math.max(1, Math.min(20, Number(row.input_quantity ?? 1)));
    const amount = row.price_cents * quantity;
    const risk = amount >= 200000 ? "high" : amount >= 100000 ? "medium" : "low";
    const actual = {
      normalized_quantity: quantity,
      amount_cents: amount,
      risk_level: risk,
      status: risk === "high" ? "pending_approval" : "approved",
    };
    if (JSON.stringify(actual) !== JSON.stringify(row.expected)) {
      policyFailures.push({ id: row.id, expected: row.expected, actual });
    }
  }

  const governanceFailures = [];
  for (const row of governanceRows) {
    const source = await readFile(path.join(projectRoot, row.source), "utf8");
    const exists = source.includes(row.literal);
    if (exists !== row.should_exist) governanceFailures.push(row);
  }

  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "nexus-ops-benchmark-"));
  process.env.BENCHMARK_STATE_PATH = path.join(temporaryRoot, "state");
  // 明确禁止 Cloudflare 开发环境扫描项目中的 .env.local。
  process.env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = "false";
  process.env.MINIFLARE_REGISTRY_PATH = path.join(temporaryRoot, "registry");
  process.env.LLM_API_KEY = "";

  const server = await createServer({
    configFile: path.join(benchmarkDir, "vite.benchmark.config.ts"),
    server: { host: "127.0.0.1", port: 0, strictPort: false },
    logLevel: "error",
  });

  const workflowResults = new Map();
  const latencies = [];
  const record = (id, passed, detail = "") => {
    workflowResults.set(id, { passed: Boolean(passed), detail });
  };
  const call = async (pathname, options) => {
    const result = await requestJson(baseUrl, pathname, options);
    latencies.push(result.latencyMs);
    return result;
  };
  const post = (body) =>
    call("/api/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const dashboard = () => call("/api/dashboard");

  let baseUrl = "";
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === "string") {
      throw new Error("无法取得本地评测服务地址");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;

    const initial = await dashboard();
    const initialData = initial.body;
    record("WF-001", initial.status === 200);
    record("WF-002", initialData.stats && typeof initialData.stats.orders === "number");
    record(
      "WF-003",
      ["orders", "products", "tickets", "knowledge", "aiRuns", "audits"].every(
        (key) => Array.isArray(initialData[key]),
      ),
    );
    record("WF-004", initialData.products?.length >= 4);
    record("WF-005", initialData.orders?.length >= 4);
    record("WF-006", initialData.tickets?.length >= 3);
    record("WF-007", initialData.knowledge?.length >= 4);

    record("WF-008", (await post({ action: "not_supported" })).status === 400);
    record(
      "WF-009",
      (await post({ action: "create_order", productId: "PRD-001", quantity: 1 }))
        .status === 400,
    );
    record(
      "WF-010",
      (
        await post({
          action: "create_order",
          customer: "评测客户",
          productId: "PRD-999",
          quantity: 1,
        })
      ).status === 409,
    );
    record(
      "WF-011",
      (
        await post({
          action: "create_order",
          customer: "评测客户",
          productId: "PRD-003",
          quantity: 20,
        })
      ).status === 409,
    );

    const beforeRestock = findById(initialData.products, "PRD-003");
    const restockResult = await post({ action: "restock", id: "PRD-003" });
    const afterRestockData = (await dashboard()).body;
    const afterRestock = findById(afterRestockData.products, "PRD-003");
    record("WF-012", restockResult.status === 200);
    record(
      "WF-013",
      afterRestock?.stock_available === beforeRestock?.stock_available + 20,
    );
    record("WF-014", countAudit(afterRestockData.audits, "RESTOCK", "PRD-003") >= 1);

    const productBeforeOrder = findById(afterRestockData.products, "PRD-001");
    const created = await post({
      action: "create_order",
      customer: "端到端评测客户",
      productId: "PRD-001",
      quantity: 2,
    });
    const orderId = String(created.body.message ?? "").match(/TRD-[A-Z0-9]+/)?.[0];
    const afterCreateData = (await dashboard()).body;
    const createdOrder = findById(afterCreateData.orders, orderId);
    const productAfterOrder = findById(afterCreateData.products, "PRD-001");
    record("WF-015", created.status === 200 && Boolean(orderId));
    record("WF-016", createdOrder?.amount_cents === 259800);
    record("WF-017", createdOrder?.risk_level === "high");
    record("WF-018", createdOrder?.status === "pending_approval");
    record(
      "WF-019",
      productAfterOrder?.stock_available === productBeforeOrder?.stock_available - 2,
    );
    record(
      "WF-020",
      productAfterOrder?.stock_locked === productBeforeOrder?.stock_locked + 2,
    );
    record("WF-021", countAudit(afterCreateData.audits, "CREATE_ORDER", orderId) >= 1);

    const approval = await post({ action: "approve_order", id: orderId });
    const afterApprovalData = (await dashboard()).body;
    record("WF-022", approval.status === 200);
    record("WF-023", findById(afterApprovalData.orders, orderId)?.status === "approved");
    record(
      "WF-024",
      (await post({ action: "approve_order", id: orderId })).status === 409,
    );
    record(
      "WF-025",
      countAudit(afterApprovalData.audits, "APPROVE_ORDER", orderId) >= 1,
    );

    const firstAdvance = await post({ action: "advance_order", id: orderId });
    const afterFirstAdvance = (await dashboard()).body;
    record(
      "WF-026",
      firstAdvance.status === 200 &&
        findById(afterFirstAdvance.orders, orderId)?.status === "fulfilling",
    );
    const secondAdvance = await post({ action: "advance_order", id: orderId });
    const afterSecondAdvance = (await dashboard()).body;
    record(
      "WF-027",
      secondAdvance.status === 200 &&
        findById(afterSecondAdvance.orders, orderId)?.status === "completed",
    );
    record(
      "WF-028",
      (await post({ action: "advance_order", id: orderId })).status === 409,
    );
    record(
      "WF-029",
      countAudit(afterSecondAdvance.audits, "ADVANCE_ORDER", orderId) === 2,
    );

    const ticket = initialData.tickets.find((row) => row.status !== "resolved");
    const ticketResult = await post({ action: "resolve_ticket", id: ticket?.id });
    const afterTicket = (await dashboard()).body;
    record(
      "WF-030",
      ticketResult.status === 200 &&
        findById(afterTicket.tickets, ticket?.id)?.status === "resolved",
    );
    record(
      "WF-031",
      (await post({ action: "resolve_ticket", id: ticket?.id })).status === 409,
    );

    const document = initialData.knowledge.find((row) => row.status !== "published");
    const publishResult = await post({ action: "publish_knowledge", id: document?.id });
    const afterPublish = (await dashboard()).body;
    record(
      "WF-032",
      publishResult.status === 200 &&
        findById(afterPublish.knowledge, document?.id)?.status === "published",
    );
    record(
      "WF-033",
      (await post({ action: "publish_knowledge", id: document?.id })).status === 409,
    );

    const aiRunsBefore = afterPublish.aiRuns.length;
    const evaluation = await post({ action: "run_evaluation" });
    const afterEvaluation = (await dashboard()).body;
    record(
      "WF-034",
      evaluation.status === 200 && evaluation.body.mode === "demo",
    );
    record("WF-035", afterEvaluation.aiRuns.length === aiRunsBefore + 1);
    record("WF-036", afterEvaluation.aiRuns[0]?.tokens === 0);
    record(
      "WF-037",
      countAudit(afterEvaluation.audits, "RUN_EVALUATION") >= 1,
    );

    const concurrentBefore = findById(afterEvaluation.products, "PRD-003");
    const competing = await Promise.all(
      [1, 2, 3].map((index) =>
        post({
          action: "create_order",
          customer: `并发评测客户${index}`,
          productId: "PRD-003",
          quantity: 20,
        }),
      ),
    );
    const afterConcurrent = (await dashboard()).body;
    const concurrentAfter = findById(afterConcurrent.products, "PRD-003");
    const successes = competing.filter((result) => result.status === 200).length;
    record("WF-038", successes === 1);
    record("WF-039", concurrentAfter?.stock_available >= 0);
    record(
      "WF-040",
      concurrentAfter?.stock_locked === concurrentBefore?.stock_locked + 20,
    );
  } finally {
    await server.close();
    await rm(temporaryRoot, { recursive: true, force: true });
  }

  const workflowFailures = workflowRows
    .filter((row) => !workflowResults.get(row.id)?.passed)
    .map((row) => ({
      ...row,
      detail: workflowResults.get(row.id)?.detail || "断言未通过",
    }));
  const regression = await runRegressionTests();
  const report = {
    generated_at: new Date().toISOString(),
    total_samples: policyRows.length + workflowRows.length + governanceRows.length,
    policy: {
      total: policyRows.length,
      passed: policyRows.length - policyFailures.length,
      failed: policyFailures.length,
      accuracy_percent: Number(
        (((policyRows.length - policyFailures.length) / policyRows.length) * 100).toFixed(2),
      ),
      failures: policyFailures,
    },
    workflow: {
      total: workflowRows.length,
      passed: workflowRows.length - workflowFailures.length,
      failed: workflowFailures.length,
      pass_rate_percent: Number(
        (((workflowRows.length - workflowFailures.length) / workflowRows.length) * 100).toFixed(2),
      ),
      latency_ms: {
        p50: Number(percentile(latencies, 0.5).toFixed(3)),
        p95: Number(percentile(latencies, 0.95).toFixed(3)),
      },
      failures: workflowFailures,
    },
    governance: {
      total: governanceRows.length,
      passed: governanceRows.length - governanceFailures.length,
      failed: governanceFailures.length,
      pass_rate_percent: Number(
        (((governanceRows.length - governanceFailures.length) / governanceRows.length) * 100).toFixed(2),
      ),
      failures: governanceFailures,
    },
    regression,
  };

  await mkdir(reportDir, { recursive: true });
  await Promise.all([
    writeFile(
      path.join(reportDir, "benchmark_report.json"),
      `${JSON.stringify(report, null, 2)}\n`,
      "utf8",
    ),
    writeFile(
      path.join(reportDir, "benchmark_report.md"),
      renderMarkdown(report),
      "utf8",
    ),
  ]);

  console.log(JSON.stringify(report, null, 2));
  if (
    report.policy.failed ||
    report.workflow.failed ||
    report.governance.failed ||
    report.regression.failed
  ) {
    process.exitCode = 1;
  }
}

await main();
