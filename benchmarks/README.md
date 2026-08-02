# 独立评测集

本目录用于给“AI 驱动的交易履约运营平台”生成可复现的本地评测数据和报告，不修改业务源码，也不读取真实 API Key。

## 数据组成

- `order_policy_eval.jsonl`：90 条订单金额、数量边界、风险等级和审批路由样本。
- `workflow_eval.jsonl`：40 条真实本地 API 工作流断言，覆盖订单、库存、审批、状态机、工单、知识发布、审计与并发保护。
- `governance_eval.jsonl`：20 条 AI 治理和密钥安全契约。

合计 150 条固定评测样本。

## 运行

```powershell
node benchmarks/build_datasets.mjs
node benchmarks/run_benchmarks.mjs
```

评测会自动启动一个临时本地服务，并将 D1 数据写到系统临时目录。结束后临时数据库会被清理，不影响项目日常演示数据。

结果输出到：

- `benchmarks/reports/benchmark_report.json`
- `benchmarks/reports/benchmark_report.md`

## 指标说明

- 规则准确率表示实现对固定业务规则标签的一致性，不是大模型准确率。
- 工作流通过率来自真实 API 和隔离 D1 数据库。
- 延迟仅用于本地功能回归观察，不代表线上并发或生产性能。
- AI 边界在无密钥离线模式下验证，不会产生模型调用费用。
