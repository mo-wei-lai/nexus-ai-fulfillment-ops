"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type View =
  | "overview"
  | "orders"
  | "inventory"
  | "tickets"
  | "knowledge"
  | "ai"
  | "audit";

type Order = {
  id: string;
  customer: string;
  product_id: string;
  product_name: string;
  quantity: number;
  amount_cents: number;
  status: string;
  risk_level: string;
  channel: string;
  created_at: string;
};

type Product = {
  id: string;
  sku: string;
  name: string;
  category: string;
  price_cents: number;
  stock_available: number;
  stock_locked: number;
  reorder_level: number;
  updated_at: string;
};

type Ticket = {
  id: string;
  order_id: string | null;
  customer: string;
  category: string;
  priority: string;
  status: string;
  ai_summary: string;
  sop_title: string;
  confidence: number;
  created_at: string;
};

type KnowledgeDocument = {
  id: string;
  title: string;
  source: string;
  version: string;
  status: string;
  chunk_count: number;
  owner: string;
  updated_at: string;
};

type AiRun = {
  id: string;
  agent: string;
  task: string;
  status: string;
  model: string;
  latency_ms: number;
  tokens: number;
  confidence: number;
  created_at: string;
};

type AuditLog = {
  id: number;
  actor: string;
  action: string;
  target_type: string;
  target_id: string;
  detail: string;
  created_at: string;
};

type ConsoleData = {
  stats: {
    products: number;
    orders: number;
    pendingApprovals: number;
    openTickets: number;
    knowledgePending: number;
    revenueCents: number;
  };
  orders: Order[];
  products: Product[];
  tickets: Ticket[];
  knowledge: KnowledgeDocument[];
  aiRuns: AiRun[];
  audits: AuditLog[];
};

const viewMeta: Record<View, { label: string; eyebrow: string; title: string }> = {
  overview: {
    label: "运营总览",
    eyebrow: "Operations overview",
    title: "今天，先处理真正重要的事",
  },
  orders: {
    label: "订单履约",
    eyebrow: "Order lifecycle",
    title: "订单从创建到履约，每一步都可追踪",
  },
  inventory: {
    label: "商品库存",
    eyebrow: "Inventory control",
    title: "可用、锁定与补货状态一目了然",
  },
  tickets: {
    label: "售后工单",
    eyebrow: "Human in the loop",
    title: "AI 先理解问题，人工做最终决定",
  },
  knowledge: {
    label: "知识治理",
    eyebrow: "Trusted knowledge",
    title: "先审核再发布，让前台回答有据可依",
  },
  ai: {
    label: "AI 运行中心",
    eyebrow: "AI observability",
    title: "追踪每一次 Agent 调用的质量与成本",
  },
  audit: {
    label: "审计日志",
    eyebrow: "Audit trail",
    title: "业务状态变化都有责任人和证据",
  },
};

const statusMap: Record<string, { label: string; tone: string }> = {
  pending_approval: { label: "待审批", tone: "amber" },
  approved: { label: "已批准", tone: "blue" },
  fulfilling: { label: "履约中", tone: "purple" },
  completed: { label: "已完成", tone: "green" },
  open: { label: "待处理", tone: "red" },
  processing: { label: "处理中", tone: "blue" },
  resolved: { label: "已解决", tone: "green" },
  published: { label: "已发布", tone: "green" },
  review: { label: "待审核", tone: "amber" },
  draft: { label: "草稿", tone: "gray" },
  success: { label: "成功", tone: "green" },
  needs_review: { label: "需复核", tone: "amber" },
};

const navItems: Array<{ id: View; mark: string }> = [
  { id: "overview", mark: "总" },
  { id: "orders", mark: "单" },
  { id: "inventory", mark: "存" },
  { id: "tickets", mark: "服" },
  { id: "knowledge", mark: "知" },
  { id: "ai", mark: "AI" },
  { id: "audit", mark: "审" },
];

function formatMoney(cents: number) {
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency: "CNY",
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value.replace(" ", "T") + "+08:00"));
}

function StatusBadge({ status }: { status: string }) {
  const mapped = statusMap[status] ?? { label: status, tone: "gray" };
  return <span className={`status status-${mapped.tone}`}>{mapped.label}</span>;
}

export function OperationsConsole() {
  const [view, setView] = useState<View>("overview");
  const [data, setData] = useState<ConsoleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [orderModal, setOrderModal] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const response = await fetch("/api/dashboard", { cache: "no-store" });
      const body = (await response.json()) as ConsoleData & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "数据加载失败");
      setData(body);
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "数据加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/dashboard", { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json()) as ConsoleData & { error?: string };
        if (!response.ok) throw new Error(body.error ?? "数据加载失败");
        return body;
      })
      .then((body) => {
        if (cancelled) return;
        setData(body);
        setError("");
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        setError(loadError instanceof Error ? loadError.message : "数据加载失败");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function runAction(
    action: string,
    id?: string,
    extra?: Record<string, unknown>,
  ) {
    const key = `${action}-${id ?? "global"}`;
    setBusy(key);
    try {
      const response = await fetch("/api/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, id, ...extra }),
      });
      const body = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) throw new Error(body.error ?? "操作失败");
      setToast(body.message ?? "操作成功");
      await loadData();
      return true;
    } catch (actionError) {
      setToast(actionError instanceof Error ? actionError.message : "操作失败");
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function handleCreateOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const ok = await runAction("create_order", undefined, {
      customer: form.get("customer"),
      productId: form.get("productId"),
      quantity: Number(form.get("quantity")),
    });
    if (ok) setOrderModal(false);
  }

  const pendingTasks = useMemo(() => {
    if (!data) return 0;
    return (
      data.stats.pendingApprovals +
      data.stats.openTickets +
      data.stats.knowledgePending
    );
  }, [data]);

  const meta = viewMeta[view];

  return (
    <div className="console-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">N</span>
          <div>
            <strong>Nexus Ops</strong>
            <small>AI 运营控制台</small>
          </div>
        </div>

        <nav aria-label="后台模块">
          <p className="nav-caption">工作台</p>
          {navItems.map((item) => (
            <button
              className={view === item.id ? "nav-item active" : "nav-item"}
              key={item.id}
              onClick={() => setView(item.id)}
              type="button"
            >
              <span className="nav-mark">{item.mark}</span>
              <span>{viewMeta[item.id].label}</span>
              {item.id === "tickets" && data && data.stats.openTickets > 0 ? (
                <span className="nav-count">{data.stats.openTickets}</span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="sidebar-bridge">
          <span className="pulse-dot" />
          <div>
            <strong>前台连接正常</strong>
            <small>客服 Agent API · 28ms</small>
          </div>
        </div>

        <div className="operator">
          <span className="avatar">邢</span>
          <div>
            <strong>邢政</strong>
            <small>运营管理员</small>
          </div>
          <span className="operator-more">•••</span>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="mobile-brand">
            <span className="brand-mark">N</span>
            <strong>Nexus Ops</strong>
          </div>
          <label className="search">
            <span>⌕</span>
            <input
              aria-label="全局搜索"
              placeholder="搜索订单、客户或工单"
            />
            <kbd>⌘ K</kbd>
          </label>
          <div className="top-actions">
            <button className="icon-button" aria-label="通知" type="button">
              ◌
              <span className="notification-dot" />
            </button>
            <button
              className="primary-button compact"
              onClick={() => setOrderModal(true)}
              type="button"
            >
              <span>＋</span> 新建订单
            </button>
          </div>
        </header>

        <div className="page">
          <section className="page-heading">
            <div>
              <p className="eyebrow">{meta.eyebrow}</p>
              <h1>{meta.title}</h1>
            </div>
            <div className="heading-actions">
              <span className="sync-note">
                <span className="pulse-dot" /> 数据已实时同步
              </span>
              <button className="secondary-button" onClick={() => void loadData()} type="button">
                刷新数据
              </button>
            </div>
          </section>

          {loading ? <LoadingState /> : null}
          {error ? (
            <div className="error-state">
              <strong>后台暂时没有准备好</strong>
              <p>{error}</p>
              <button className="primary-button" onClick={() => void loadData()} type="button">
                重新加载
              </button>
            </div>
          ) : null}

          {!loading && !error && data ? (
            <>
              {view === "overview" ? (
                <Overview
                  data={data}
                  pendingTasks={pendingTasks}
                  busy={busy}
                  onAction={runAction}
                  onView={setView}
                />
              ) : null}
              {view === "orders" ? (
                <OrdersView data={data} busy={busy} onAction={runAction} />
              ) : null}
              {view === "inventory" ? (
                <InventoryView data={data} busy={busy} onAction={runAction} />
              ) : null}
              {view === "tickets" ? (
                <TicketsView data={data} busy={busy} onAction={runAction} />
              ) : null}
              {view === "knowledge" ? (
                <KnowledgeView data={data} busy={busy} onAction={runAction} />
              ) : null}
              {view === "ai" ? (
                <AiView data={data} busy={busy} onAction={runAction} />
              ) : null}
              {view === "audit" ? <AuditView data={data} /> : null}
            </>
          ) : null}
        </div>
      </main>

      <nav className="mobile-nav" aria-label="移动端模块">
        {navItems.slice(0, 6).map((item) => (
          <button
            className={view === item.id ? "active" : ""}
            key={item.id}
            onClick={() => setView(item.id)}
            type="button"
          >
            <span>{item.mark}</span>
            <small>{viewMeta[item.id].label.replace("运营", "")}</small>
          </button>
        ))}
      </nav>

      {orderModal && data ? (
        <div className="modal-backdrop" role="presentation">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="new-order-title">
            <div className="modal-header">
              <div>
                <p className="eyebrow">Create order</p>
                <h2 id="new-order-title">创建并锁定库存</h2>
              </div>
              <button
                className="icon-button"
                onClick={() => setOrderModal(false)}
                aria-label="关闭"
                type="button"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleCreateOrder}>
              <label className="field">
                <span>客户名称</span>
                <input name="customer" placeholder="例如：山屿设计工作室" required />
              </label>
              <label className="field">
                <span>选择商品</span>
                <select name="productId" required>
                  {data.products.map((product) => (
                    <option value={product.id} key={product.id}>
                      {product.name} · 可用 {product.stock_available}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>购买数量</span>
                <input name="quantity" type="number" min="1" max="20" defaultValue="1" required />
              </label>
              <div className="form-notice">
                系统将校验库存并生成审计记录；大额订单会自动进入人工审批。
              </div>
              <div className="modal-actions">
                <button className="secondary-button" onClick={() => setOrderModal(false)} type="button">
                  取消
                </button>
                <button className="primary-button" disabled={busy === "create_order-global"} type="submit">
                  {busy === "create_order-global" ? "正在创建…" : "确认创建"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  );
}

function LoadingState() {
  return (
    <div className="loading-grid" aria-label="正在加载">
      <div />
      <div />
      <div />
      <div className="wide" />
    </div>
  );
}

function Overview({
  data,
  pendingTasks,
  busy,
  onAction,
  onView,
}: {
  data: ConsoleData;
  pendingTasks: number;
  busy: string | null;
  onAction: (action: string, id?: string) => Promise<boolean>;
  onView: (view: View) => void;
}) {
  const urgentTicket = data.tickets.find((ticket) => ticket.priority === "urgent" && ticket.status !== "resolved");
  const pendingOrder = data.orders.find((order) => order.status === "pending_approval");

  return (
    <div className="dashboard-stack">
      <section className="focus-card">
        <div className="focus-copy">
          <span className="focus-kicker">今日运营焦点</span>
          <h2>
            还有 <em>{pendingTasks}</em> 项需要人工判断
          </h2>
          <p>
            AI 已完成分类、摘要与规则预检。你只需要处理审批、异常售后和知识发布。
          </p>
          <div className="focus-actions">
            <button className="light-button" onClick={() => onView("tickets")} type="button">
              开始处理
            </button>
            <span>自动化覆盖率 72%</span>
          </div>
        </div>
        <div className="focus-steps" aria-label="今日任务构成">
          <div>
            <span className="step-icon amber">审</span>
            <p><strong>{data.stats.pendingApprovals}</strong><small>订单待审批</small></p>
          </div>
          <div>
            <span className="step-icon red">服</span>
            <p><strong>{data.stats.openTickets}</strong><small>售后待处理</small></p>
          </div>
          <div>
            <span className="step-icon purple">知</span>
            <p><strong>{data.stats.knowledgePending}</strong><small>知识待发布</small></p>
          </div>
        </div>
      </section>

      <section className="stats-grid">
        <StatCard label="履约订单" value={String(data.stats.orders)} note="本周 +12.8%" tone="mint" />
        <StatCard label="已确认交易额" value={formatMoney(data.stats.revenueCents)} note="目标完成 68%" tone="cream" />
        <StatCard label="开放工单" value={String(data.stats.openTickets)} note="1 项紧急" tone="rose" />
        <StatCard label="AI 平均置信度" value={`${Math.round(data.aiRuns.reduce((sum, run) => sum + run.confidence, 0) / Math.max(1, data.aiRuns.length))}%`} note="较上版 +3.2%" tone="lavender" />
      </section>

      <section className="content-grid">
        <div className="panel span-2">
          <PanelHeader eyebrow="Live orders" title="订单履约队列" action="查看全部" onAction={() => onView("orders")} />
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>订单 / 客户</th><th>商品</th><th>金额</th><th>风险</th><th>状态</th></tr>
              </thead>
              <tbody>
                {data.orders.slice(0, 4).map((order) => (
                  <tr key={order.id}>
                    <td><strong>{order.id}</strong><small>{order.customer}</small></td>
                    <td>{order.product_name}<small>{order.quantity} 件 · {order.channel}</small></td>
                    <td className="money">{formatMoney(order.amount_cents)}</td>
                    <td><Risk risk={order.risk_level} /></td>
                    <td><StatusBadge status={order.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel attention-panel">
          <PanelHeader eyebrow="Needs attention" title="需要你的判断" />
          {urgentTicket ? (
            <article className="attention-item">
              <div className="attention-top">
                <span className="priority-mark">紧急</span>
                <small>{urgentTicket.id}</small>
              </div>
              <h3>{urgentTicket.category} · {urgentTicket.customer}</h3>
              <p>{urgentTicket.ai_summary}</p>
              <div className="ai-evidence">
                <span>AI</span>
                <div><strong>{urgentTicket.sop_title}</strong><small>推荐置信度 {urgentTicket.confidence}%</small></div>
              </div>
              <button
                className="primary-button full"
                disabled={busy === `resolve_ticket-${urgentTicket.id}`}
                onClick={() => void onAction("resolve_ticket", urgentTicket.id)}
                type="button"
              >
                {busy === `resolve_ticket-${urgentTicket.id}` ? "正在处理…" : "采纳方案并关闭"}
              </button>
            </article>
          ) : <EmptyState text="紧急工单已全部处理" />}
        </div>
      </section>

      <section className="content-grid bottom-grid">
        <div className="panel">
          <PanelHeader eyebrow="AI health" title="智能体运行健康度" action="运行评测" onAction={() => void onAction("run_evaluation")} />
          <div className="health-list">
            <HealthItem label="路由准确率" value={96} color="green" />
            <HealthItem label="知识引用完整率" value={91} color="purple" />
            <HealthItem label="工具调用成功率" value={98} color="blue" />
          </div>
          <div className="mini-metrics">
            <div><small>P95 延迟</small><strong>1.74s</strong></div>
            <div><small>今日 Token</small><strong>18.6k</strong></div>
            <div><small>人工接管</small><strong>8.2%</strong></div>
          </div>
        </div>

        <div className="panel">
          <PanelHeader eyebrow="Audit stream" title="最近业务动态" action="审计日志" onAction={() => onView("audit")} />
          <div className="activity-list">
            {data.audits.slice(0, 4).map((audit) => (
              <div className="activity" key={audit.id}>
                <span className="activity-dot" />
                <div><strong>{audit.detail}</strong><small>{audit.actor} · {formatDate(audit.created_at)}</small></div>
              </div>
            ))}
          </div>
        </div>

        <div className="panel approval-card">
          <PanelHeader eyebrow="Approval" title="高风险订单" />
          {pendingOrder ? (
            <>
              <div className="approval-amount">{formatMoney(pendingOrder.amount_cents)}</div>
              <p>{pendingOrder.customer} · {pendingOrder.product_name} × {pendingOrder.quantity}</p>
              <div className="rule-list">
                <span>✓ 库存已锁定</span>
                <span>✓ 客户信息完整</span>
                <span className="warning">! 金额超过人工审批阈值</span>
              </div>
              <button
                className="dark-button full"
                disabled={busy === `approve_order-${pendingOrder.id}`}
                onClick={() => void onAction("approve_order", pendingOrder.id)}
                type="button"
              >
                {busy === `approve_order-${pendingOrder.id}` ? "正在审批…" : "人工确认通过"}
              </button>
            </>
          ) : <EmptyState text="没有待审批订单" />}
        </div>
      </section>
    </div>
  );
}

function OrdersView({
  data,
  busy,
  onAction,
}: {
  data: ConsoleData;
  busy: string | null;
  onAction: (action: string, id?: string) => Promise<boolean>;
}) {
  return (
    <div className="panel page-panel">
      <div className="view-toolbar">
        <div className="filter-pills"><button className="active">全部 {data.orders.length}</button><button>待审批</button><button>履约中</button><button>已完成</button></div>
        <span className="helper-text">状态迁移由业务规则控制，AI 无权直接修改</span>
      </div>
      <div className="table-wrap large-table">
        <table>
          <thead><tr><th>订单</th><th>客户</th><th>商品</th><th>交易金额</th><th>风险</th><th>创建时间</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            {data.orders.map((order) => {
              const action =
                order.status === "pending_approval" ? "approve_order" :
                order.status === "approved" || order.status === "fulfilling" ? "advance_order" : null;
              const label =
                order.status === "pending_approval" ? "审批通过" :
                order.status === "approved" ? "开始履约" :
                order.status === "fulfilling" ? "确认完成" : "已归档";
              return (
                <tr key={order.id}>
                  <td><strong>{order.id}</strong><small>{order.channel}</small></td>
                  <td>{order.customer}</td>
                  <td>{order.product_name}<small>{order.quantity} 件</small></td>
                  <td className="money">{formatMoney(order.amount_cents)}</td>
                  <td><Risk risk={order.risk_level} /></td>
                  <td>{formatDate(order.created_at)}</td>
                  <td><StatusBadge status={order.status} /></td>
                  <td>
                    <button
                      className="table-action"
                      disabled={!action || busy === `${action}-${order.id}`}
                      onClick={() => action && void onAction(action, order.id)}
                      type="button"
                    >
                      {busy === `${action}-${order.id}` ? "处理中…" : label}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function InventoryView({
  data,
  busy,
  onAction,
}: {
  data: ConsoleData;
  busy: string | null;
  onAction: (action: string, id?: string) => Promise<boolean>;
}) {
  return (
    <div className="card-grid">
      {data.products.map((product) => {
        const low = product.stock_available <= product.reorder_level;
        const total = product.stock_available + product.stock_locked;
        const ratio = Math.min(100, Math.round((product.stock_available / Math.max(total, 1)) * 100));
        return (
          <article className="product-card" key={product.id}>
            <div className="product-head">
              <span className="product-glyph">{product.name.slice(0, 1)}</span>
              {low ? <span className="status status-red">库存预警</span> : <span className="status status-green">库存正常</span>}
            </div>
            <p className="eyebrow">{product.sku} · {product.category}</p>
            <h2>{product.name}</h2>
            <div className="stock-number"><strong>{product.stock_available}</strong><span>件可用</span></div>
            <div className="stock-bar"><span style={{ width: `${ratio}%` }} /></div>
            <div className="stock-meta">
              <div><small>锁定库存</small><strong>{product.stock_locked}</strong></div>
              <div><small>补货阈值</small><strong>{product.reorder_level}</strong></div>
              <div><small>销售价</small><strong>{formatMoney(product.price_cents)}</strong></div>
            </div>
            <button
              className={low ? "primary-button full" : "secondary-button full"}
              disabled={busy === `restock-${product.id}`}
              onClick={() => void onAction("restock", product.id)}
              type="button"
            >
              {busy === `restock-${product.id}` ? "正在入库…" : "模拟补货 20 件"}
            </button>
          </article>
        );
      })}
    </div>
  );
}

function TicketsView({
  data,
  busy,
  onAction,
}: {
  data: ConsoleData;
  busy: string | null;
  onAction: (action: string, id?: string) => Promise<boolean>;
}) {
  return (
    <div className="ticket-list">
      {data.tickets.map((ticket) => (
        <article className={`ticket-card priority-${ticket.priority}`} key={ticket.id}>
          <div className="ticket-main">
            <div className="ticket-title-row">
              <span className={`priority-label ${ticket.priority}`}>{ticket.priority === "urgent" ? "紧急" : ticket.priority === "high" ? "高优先级" : "普通"}</span>
              <span>{ticket.id}</span>
              <StatusBadge status={ticket.status} />
            </div>
            <h2>{ticket.category} · {ticket.customer}</h2>
            <p>{ticket.ai_summary}</p>
            <div className="ticket-meta"><span>关联订单 {ticket.order_id ?? "尚未创建"}</span><span>创建于 {formatDate(ticket.created_at)}</span></div>
          </div>
          <aside className="sop-card">
            <div className="ai-tag">AI 推荐</div>
            <strong>{ticket.sop_title}</strong>
            <div className="confidence-row"><span>匹配置信度</span><b>{ticket.confidence}%</b></div>
            <div className="confidence-track"><span style={{ width: `${ticket.confidence}%` }} /></div>
            <button
              className="dark-button full"
              disabled={ticket.status === "resolved" || busy === `resolve_ticket-${ticket.id}`}
              onClick={() => void onAction("resolve_ticket", ticket.id)}
              type="button"
            >
              {ticket.status === "resolved" ? "已完成处理" : busy === `resolve_ticket-${ticket.id}` ? "正在处理…" : "人工确认并关闭"}
            </button>
          </aside>
        </article>
      ))}
    </div>
  );
}

function KnowledgeView({
  data,
  busy,
  onAction,
}: {
  data: ConsoleData;
  busy: string | null;
  onAction: (action: string, id?: string) => Promise<boolean>;
}) {
  return (
    <div className="panel page-panel">
      <div className="knowledge-summary">
        <div><strong>{data.knowledge.filter((doc) => doc.status === "published").length}</strong><span>已发布版本</span></div>
        <div><strong>{data.knowledge.filter((doc) => doc.status === "review").length}</strong><span>等待人工审核</span></div>
        <div><strong>{data.knowledge.reduce((sum, doc) => sum + doc.chunk_count, 0)}</strong><span>可信知识分块</span></div>
        <div><strong>100%</strong><span>来源可追踪</span></div>
      </div>
      <div className="document-list">
        {data.knowledge.map((doc) => (
          <article className="document-row" key={doc.id}>
            <span className="document-icon">文</span>
            <div className="document-name"><strong>{doc.title}</strong><small>{doc.id} · {doc.source}</small></div>
            <div><small>当前版本</small><strong>{doc.version}</strong></div>
            <div><small>知识分块</small><strong>{doc.chunk_count}</strong></div>
            <div><small>负责人</small><strong>{doc.owner}</strong></div>
            <StatusBadge status={doc.status} />
            <button
              className="table-action"
              disabled={doc.status === "published" || busy === `publish_knowledge-${doc.id}`}
              onClick={() => void onAction("publish_knowledge", doc.id)}
              type="button"
            >
              {doc.status === "published" ? "前台使用中" : busy === `publish_knowledge-${doc.id}` ? "发布中…" : "审核并发布"}
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}

function AiView({
  data,
  busy,
  onAction,
}: {
  data: ConsoleData;
  busy: string | null;
  onAction: (action: string, id?: string) => Promise<boolean>;
}) {
  const avgLatency = Math.round(data.aiRuns.reduce((sum, run) => sum + run.latency_ms, 0) / Math.max(1, data.aiRuns.length));
  const totalTokens = data.aiRuns.reduce((sum, run) => sum + run.tokens, 0);
  return (
    <div className="dashboard-stack">
      <section className="ai-overview">
        <div>
          <p className="eyebrow">Quality gate</p>
          <h2>AI 只能建议，不能越权执行</h2>
          <p>所有高风险结果进入人工复核，模型输出先经过结构校验和业务规则检查。</p>
        </div>
        <button
          className="light-button"
          disabled={busy === "run_evaluation-global"}
          onClick={() => void onAction("run_evaluation")}
          type="button"
        >
          {busy === "run_evaluation-global" ? "评测运行中…" : "运行回归评测"}
        </button>
      </section>
      <section className="stats-grid three">
        <StatCard label="平均调用延迟" value={`${avgLatency}ms`} note="P95 1.74s" tone="mint" />
        <StatCard label="记录 Token" value={totalTokens.toLocaleString()} note="含输入与输出" tone="cream" />
        <StatCard label="需人工复核" value={`${data.aiRuns.filter((run) => run.status === "needs_review").length}`} note="低置信度自动降级" tone="lavender" />
      </section>
      <div className="panel page-panel">
        <div className="table-wrap large-table">
          <table>
            <thead><tr><th>运行编号</th><th>智能体</th><th>任务</th><th>模型</th><th>延迟</th><th>Token</th><th>置信度</th><th>结果</th></tr></thead>
            <tbody>
              {data.aiRuns.map((run) => (
                <tr key={run.id}>
                  <td><strong>{run.id}</strong><small>{formatDate(run.created_at)}</small></td>
                  <td>{run.agent}</td>
                  <td>{run.task}</td>
                  <td><span className="model-chip">{run.model}</span></td>
                  <td>{run.latency_ms}ms</td>
                  <td>{run.tokens.toLocaleString()}</td>
                  <td><strong>{run.confidence}%</strong></td>
                  <td><StatusBadge status={run.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function AuditView({ data }: { data: ConsoleData }) {
  return (
    <div className="panel page-panel audit-panel">
      <div className="audit-intro">
        <div><span className="audit-shield">✓</span><div><strong>审计链完整</strong><small>每一次业务状态变化均记录操作人、对象和结果</small></div></div>
        <button className="secondary-button" type="button">导出审计记录</button>
      </div>
      <div className="audit-timeline">
        {data.audits.map((audit) => (
          <article key={audit.id}>
            <span className="timeline-dot" />
            <div className="timeline-time">{formatDate(audit.created_at)}</div>
            <div className="timeline-card">
              <div><strong>{audit.detail}</strong><StatusBadge status={audit.action.includes("AI") ? "needs_review" : "success"} /></div>
              <p>{audit.actor} 对 {audit.target_type}「{audit.target_id}」执行了 {audit.action}</p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  tone: string;
}) {
  return (
    <article className={`stat-card ${tone}`}>
      <span className="stat-spark">↗</span>
      <p>{label}</p>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  );
}

function PanelHeader({
  eyebrow,
  title,
  action,
  onAction,
}: {
  eyebrow: string;
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="panel-header">
      <div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2></div>
      {action ? <button onClick={onAction} type="button">{action} →</button> : null}
    </div>
  );
}

function Risk({ risk }: { risk: string }) {
  const label = risk === "high" ? "高风险" : risk === "medium" ? "需关注" : "低风险";
  return <span className={`risk risk-${risk}`}><i />{label}</span>;
}

function HealthItem({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div className="health-item">
      <div><span>{label}</span><strong>{value}%</strong></div>
      <div className="health-track"><span className={color} style={{ width: `${value}%` }} /></div>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-state"><span>✓</span><p>{text}</p></div>;
}
