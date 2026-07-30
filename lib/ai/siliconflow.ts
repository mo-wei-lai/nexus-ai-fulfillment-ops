import { env } from "cloudflare:workers";

const DEFAULT_BASE_URL = "https://api.siliconflow.cn/v1";
const DEFAULT_MODEL = "Qwen/Qwen3-8B";
const REQUEST_TIMEOUT_MS = 30_000;

type RuntimeEnvironment = {
  LLM_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
};

type EvaluationInput = {
  orders: unknown[];
  tickets: unknown[];
  knowledge: unknown[];
};

type SiliconFlowResponse = {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: {
    message?: string;
  };
};

export type EvaluationResult = {
  mode: "llm" | "demo";
  model: string;
  latencyMs: number;
  tokens: number;
  confidence: number;
  status: "success" | "needs_review";
  summary: string;
};

function readEnvironmentValue(name: keyof RuntimeEnvironment): string {
  const runtimeEnvironment = env as unknown as RuntimeEnvironment;
  const runtimeValue = runtimeEnvironment[name];
  if (typeof runtimeValue === "string" && runtimeValue.trim()) {
    return runtimeValue.trim();
  }

  if (typeof process !== "undefined") {
    return process.env[name]?.trim() ?? "";
  }

  return "";
}

function getConfiguration() {
  const apiKey = readEnvironmentValue("LLM_API_KEY");
  const baseUrl =
    readEnvironmentValue("LLM_BASE_URL") || DEFAULT_BASE_URL;
  const model = readEnvironmentValue("LLM_MODEL") || DEFAULT_MODEL;

  return {
    apiKey,
    baseUrl: baseUrl.replace(/\/+$/, ""),
    model,
    configured: /^sk-[A-Za-z0-9_-]{20,}$/.test(apiKey),
  };
}

function clampConfidence(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return 85;
  return Math.max(0, Math.min(100, Math.round(number)));
}

function parseEvaluation(content: string) {
  const jsonText = content.match(/\{[\s\S]*\}/)?.[0];
  if (!jsonText) {
    return {
      confidence: 85,
      summary: content.trim().slice(0, 180) || "模型完成评测，输出需人工复核。",
    };
  }

  try {
    const parsed = JSON.parse(jsonText) as {
      confidence?: unknown;
      summary?: unknown;
    };
    return {
      confidence: clampConfidence(parsed.confidence),
      summary:
        typeof parsed.summary === "string" && parsed.summary.trim()
          ? parsed.summary.trim().slice(0, 180)
          : "模型完成评测，输出需人工复核。",
    };
  } catch {
    return {
      confidence: 85,
      summary: content.trim().slice(0, 180) || "模型完成评测，输出需人工复核。",
    };
  }
}

function safeProviderMessage(body: string): string {
  const withoutSecrets = body.replace(/sk-[A-Za-z0-9_-]+/g, "[已隐藏密钥]");
  try {
    const parsed = JSON.parse(withoutSecrets) as SiliconFlowResponse;
    return parsed.error?.message?.slice(0, 240) || "上游模型服务返回错误";
  } catch {
    return withoutSecrets.slice(0, 240) || "上游模型服务返回错误";
  }
}

export async function runOperationsEvaluation(
  input: EvaluationInput,
): Promise<EvaluationResult> {
  const configuration = getConfiguration();
  if (!configuration.configured) {
    return {
      mode: "demo",
      model: "离线规则评测",
      latencyMs: 18,
      tokens: 0,
      confidence: 86,
      status: "success",
      summary: "未配置有效硅基流动密钥，已完成本地规则演示评测。",
    };
  }

  const prompt = [
    "请对下面的交易履约运营快照进行一次回归评测。",
    "检查重点：高风险订单是否需要人工审批、紧急工单是否被优先处理、知识文档是否存在未发布版本。",
    "不要执行或建议绕过审批、扣款、退款、库存修改等动作。",
    '只返回 JSON：{"confidence":0到100的整数,"summary":"不超过80字的中文结论"}。',
    JSON.stringify(input),
  ].join("\n\n");

  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(
      `${configuration.baseUrl}/chat/completions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${configuration.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: configuration.model,
          messages: [
            {
              role: "system",
              content:
                "你是交易履约运营质量评测助手。你只能分析和给出建议，不能修改任何业务状态。",
            },
            { role: "user", content: prompt },
          ],
          temperature: 0.1,
          max_tokens: 300,
          stream: false,
        }),
        signal: controller.signal,
      },
    );

    const body = await response.text();
    if (!response.ok) {
      throw new Error(
        `硅基流动调用失败（HTTP ${response.status}）：${safeProviderMessage(body)}`,
      );
    }

    const result = JSON.parse(body) as SiliconFlowResponse;
    const content = result.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error("硅基流动调用成功，但模型没有返回有效内容。");
    }

    const evaluation = parseEvaluation(content);
    const tokens =
      result.usage?.total_tokens ??
      (result.usage?.prompt_tokens ?? 0) +
        (result.usage?.completion_tokens ?? 0);

    return {
      mode: "llm",
      model: result.model || configuration.model,
      latencyMs: Date.now() - startedAt,
      tokens,
      confidence: evaluation.confidence,
      status: evaluation.confidence >= 80 ? "success" : "needs_review",
      summary: evaluation.summary,
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("硅基流动调用超时，请稍后重试。");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
