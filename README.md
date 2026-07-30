# Nexus Ops：AI 交易履约运营平台

Nexus Ops 是“多智能体客服与可信知识库平台”的后台业务系统。前台负责理解客户、回答问题和收集请求；本项目负责保存并推进订单、库存、售后、知识版本和人工审批等确定性业务状态。

当前交付为可独立运行的全栈 MVP，内置演示数据和本地持久化数据库。

## 已实现模块

- 运营总览：待办聚合、交易额、AI 健康度和最近动态。
- 订单履约：创建订单、锁定库存、高风险审批和状态推进。
- 商品库存：展示可用库存、锁定库存、补货阈值和库存预警。
- 售后工单：AI 摘要、SOP 推荐、置信度和人工关闭。
- 知识治理：草稿、审核、发布和版本状态。
- AI 运行中心：Agent 调用、模型、延迟、Token、置信度和回归评测。
- 审计日志：记录操作人、业务对象、动作、结果和时间。

## AI 与业务边界

AI 可以分类、摘要、检索 SOP、识别风险和生成建议，但不能直接修改金额、扣减库存、批准订单或完成退款。高风险结果必须经过结构校验、业务规则和人工确认。

## 本地运行

### 环境要求

- Node.js 22.13 或更高版本
- npm

### 首次启动

在“后台项目”目录打开终端：

```powershell
npm install
npm run dev
```

浏览器打开：

```text
http://localhost:3000
```

首次访问时，系统会自动建立本地数据库并写入演示数据，不需要额外安装数据库。

### 接入硅基流动

项目未配置密钥时使用离线演示评测；配置后，“AI 运行中心 → 运行回归评测”会在服务端调用硅基流动，并记录真实模型名称、延迟、Token 和置信度。

1. 复制 `.env.example` 为 `.env.local`。
2. 只在 `.env.local` 中填写真实密钥：

```dotenv
LLM_API_KEY=sk-你的真实密钥
LLM_BASE_URL=https://api.siliconflow.cn/v1
LLM_MODEL=Qwen/Qwen3-8B
```

3. 完全停止并重新运行 `npm run dev`。

密钥只由服务端读取，不会返回给浏览器；`.env.local`、`.env.production` 和私钥文件均已加入 `.gitignore`，Git 只允许提交不含密钥的 `.env.example`。不要使用 `NEXT_PUBLIC_` 前缀，也不要把真实密钥写入 `.env.example`。线上版本需要在托管环境中单独配置同名变量，本地 `.env.local` 不会自动上传。

### 构建与检查

```powershell
npm run build
npm test
npm run lint
```

### 重置本地演示数据

本地数据保存在项目自己的 `.wrangler` 目录中。如果需要重置，请先停止开发服务，再删除该目录并重新运行 `npm run dev`。此操作只会移除本项目的本地演示数据。

## 主要接口

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/api/dashboard` | 返回运营指标和各模块列表 |
| POST | `/api/actions` | 执行订单、库存、工单、知识和评测操作 |

`/api/actions` 当前支持：

- `create_order`
- `approve_order`
- `advance_order`
- `restock`
- `resolve_ticket`
- `publish_knowledge`
- `run_evaluation`

## 演示顺序

1. 在运营总览查看待审批订单、紧急工单和知识待办。
2. 创建一笔订单，观察库存被锁定以及风险等级自动判断。
3. 对高风险订单执行人工审批，再推进到履约和完成。
4. 在售后工单中查看 AI 摘要、SOP 推荐和置信度，再由人工关闭。
5. 在知识治理中审核并发布知识版本。
6. 在 AI 运行中心运行一次回归评测；配置密钥后会调用真实模型，未配置时会明确显示离线演示模式。
7. 在审计日志中确认上述操作均留下记录。

## 项目结构

```text
后台项目/
├─ app/
│  ├─ api/                 # 服务端业务接口
│  ├─ operations-console.tsx
│  ├─ page.tsx
│  └─ globals.css
├─ db/
│  ├─ schema.ts            # 数据表定义
│  ├─ runtime.ts           # 初始化与演示数据
│  └─ queries.ts           # 后台聚合查询
├─ drizzle/                # 数据库迁移
├─ tests/                  # 自动化检查
├─ ROADMAP.md              # 后续开发路线
└─ README.md
```

## 当前版本的边界

这是第一阶段 MVP，重点是验证完整业务闭环。正式生产版本还需要增加真实用户认证、细粒度 RBAC、PostgreSQL 事务、退款补偿、消息队列、对象存储、监控告警，以及与现有客服前台的正式 API 契约。
