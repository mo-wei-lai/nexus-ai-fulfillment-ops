import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("后台包含关键业务动作", async () => {
  const route = await read("../app/api/actions/route.ts");
  for (const action of [
    "create_order",
    "approve_order",
    "advance_order",
    "restock",
    "resolve_ticket",
    "publish_knowledge",
    "run_evaluation",
  ]) {
    assert.match(route, new RegExp(action));
  }
});

test("AI 与确定性业务模块同时存在", async () => {
  const schema = await read("../db/schema.ts");
  for (const table of [
    "products",
    "orders",
    "tickets",
    "knowledge_documents",
    "ai_runs",
    "audit_logs",
  ]) {
    assert.match(schema, new RegExp(table));
  }
});

test("硅基流动密钥只在服务端调用中读取", async () => {
  const client = await read("../lib/ai/siliconflow.ts");
  assert.match(client, /LLM_API_KEY/);
  assert.match(client, /\/chat\/completions/);
  assert.match(client, /Authorization/);
  assert.doesNotMatch(client, /NEXT_PUBLIC_/);
});
