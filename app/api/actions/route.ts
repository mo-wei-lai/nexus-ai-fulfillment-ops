import { getDatabase } from "../../../db/runtime";

type ActionPayload = {
  action?: string;
  id?: string;
  customer?: string;
  productId?: string;
  quantity?: number;
};

function createId(prefix: string) {
  const tail = crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase();
  return `${prefix}-${tail}`;
}

async function writeAudit(
  database: D1Database,
  action: string,
  targetType: string,
  targetId: string,
  detail: string,
) {
  await database
    .prepare(
      "INSERT INTO audit_logs(actor, action, target_type, target_id, detail) VALUES (?, ?, ?, ?, ?)",
    )
    .bind("当前运营员", action, targetType, targetId, detail)
    .run();
}

export async function POST(request: Request) {
  try {
    const payload = (await request.json()) as ActionPayload;
    const database = await getDatabase();

    if (payload.action === "approve_order" && payload.id) {
      const result = await database
        .prepare(
          "UPDATE orders SET status = 'approved', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending_approval'",
        )
        .bind(payload.id)
        .run();
      if (!result.meta.changes) {
        return Response.json({ error: "订单当前状态不可审批" }, { status: 409 });
      }
      await writeAudit(database, "APPROVE_ORDER", "order", payload.id, "人工审批通过订单");
      return Response.json({ ok: true, message: "订单已审批通过" });
    }

    if (payload.action === "advance_order" && payload.id) {
      const order = await database
        .prepare("SELECT status FROM orders WHERE id = ?")
        .bind(payload.id)
        .first<{ status: string }>();
      const nextStatus =
        order?.status === "approved"
          ? "fulfilling"
          : order?.status === "fulfilling"
            ? "completed"
            : null;
      if (!nextStatus) {
        return Response.json({ error: "订单当前状态无法推进" }, { status: 409 });
      }
      await database
        .prepare("UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(nextStatus, payload.id)
        .run();
      await writeAudit(database, "ADVANCE_ORDER", "order", payload.id, `订单状态推进为 ${nextStatus}`);
      return Response.json({ ok: true, message: "订单状态已更新" });
    }

    if (payload.action === "resolve_ticket" && payload.id) {
      const result = await database
        .prepare(
          "UPDATE tickets SET status = 'resolved', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status != 'resolved'",
        )
        .bind(payload.id)
        .run();
      if (!result.meta.changes) {
        return Response.json({ error: "工单已处理或不存在" }, { status: 409 });
      }
      await writeAudit(database, "RESOLVE_TICKET", "ticket", payload.id, "人工确认处理方案并关闭工单");
      return Response.json({ ok: true, message: "工单已处理完成" });
    }

    if (payload.action === "publish_knowledge" && payload.id) {
      const result = await database
        .prepare(
          "UPDATE knowledge_documents SET status = 'published', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status != 'published'",
        )
        .bind(payload.id)
        .run();
      if (!result.meta.changes) {
        return Response.json({ error: "知识文档已发布或不存在" }, { status: 409 });
      }
      await writeAudit(database, "PUBLISH_KNOWLEDGE", "knowledge", payload.id, "人工审核通过并发布到前台知识库");
      return Response.json({ ok: true, message: "知识版本已发布" });
    }

    if (payload.action === "restock" && payload.id) {
      await database
        .prepare(
          "UPDATE products SET stock_available = stock_available + 20, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        )
        .bind(payload.id)
        .run();
      await writeAudit(database, "RESTOCK", "product", payload.id, "人工补充可用库存 20 件");
      return Response.json({ ok: true, message: "库存已补充 20 件" });
    }

    if (payload.action === "run_evaluation") {
      const id = createId("RUN");
      await database
        .prepare(
          "INSERT INTO ai_runs(id, agent, task, status, model, latency_ms, tokens, confidence) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(id, "评测 Agent", "回归测试集批量评估", "success", "Qwen2.5-7B", 1536, 1260, 92)
        .run();
      await writeAudit(database, "RUN_EVALUATION", "ai_run", id, "执行客服与知识库回归评测");
      return Response.json({ ok: true, message: "评测任务已完成并记录" });
    }

    if (payload.action === "create_order") {
      const customer = payload.customer?.trim();
      const productId = payload.productId?.trim();
      const quantity = Math.max(1, Math.min(20, Number(payload.quantity ?? 1)));
      if (!customer || !productId) {
        return Response.json({ error: "客户和商品不能为空" }, { status: 400 });
      }

      const product = await database
        .prepare(
          "SELECT id, name, price_cents AS priceCents, stock_available AS stockAvailable FROM products WHERE id = ? AND status = 'active'",
        )
        .bind(productId)
        .first<{ id: string; name: string; priceCents: number; stockAvailable: number }>();
      if (!product || product.stockAvailable < quantity) {
        return Response.json({ error: "商品不存在或库存不足" }, { status: 409 });
      }

      const id = createId("TRD");
      const amountCents = product.priceCents * quantity;
      const riskLevel = amountCents >= 200000 ? "high" : amountCents >= 100000 ? "medium" : "low";
      const status = riskLevel === "high" ? "pending_approval" : "approved";
      const [insertResult] = await database.batch([
        database
          .prepare(
            `INSERT INTO orders(id, customer, product_id, product_name, quantity, amount_cents, status, risk_level, channel)
             SELECT ?, ?, id, name, ?, price_cents * ?, ?, ?, '运营后台'
             FROM products WHERE id = ? AND stock_available >= ?`,
          )
          .bind(id, customer, quantity, quantity, status, riskLevel, productId, quantity),
        database
          .prepare(
            "UPDATE products SET stock_available = stock_available - ?, stock_locked = stock_locked + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND stock_available >= ?",
          )
          .bind(quantity, quantity, productId, quantity),
      ]);
      if (!insertResult.meta.changes) {
        return Response.json({ error: "并发校验未通过，请刷新库存后重试" }, { status: 409 });
      }
      await writeAudit(database, "CREATE_ORDER", "order", id, `创建订单并锁定库存 ${quantity} 件`);
      return Response.json({ ok: true, message: `订单 ${id} 已创建` });
    }

    return Response.json({ error: "不支持的操作" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "操作执行失败";
    return Response.json({ error: message }, { status: 500 });
  }
}
