import { env } from "../config/env";

export interface GenerateTextOptions {
  system?: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}

type Provider = "gemini" | "groq";

interface AiCallEntry {
  provider: Provider;
  ok: boolean;
  latencyMs: number;
  error?: string;
  timestamp: string;
}

const AI_HISTORY_LIMIT = 40;
const aiHistory: AiCallEntry[] = [];
let aiTotalCalls = 0;
let aiSuccessCount = 0;
let aiFailureCount = 0;
let aiLastError: string | null = null;
let aiLastCallAt: string | null = null;

function recordAiCall(entry: AiCallEntry): void {
  aiTotalCalls += 1;
  if (entry.ok) aiSuccessCount += 1;
  else {
    aiFailureCount += 1;
    aiLastError = entry.error ?? "Unknown error";
  }
  aiLastCallAt = entry.timestamp;
  aiHistory.unshift(entry);
  if (aiHistory.length > AI_HISTORY_LIMIT) aiHistory.length = AI_HISTORY_LIMIT;
}

export function getAiTelemetry() {
  const activeProvider = resolveProvider();
  const avgLatencyMs =
    aiHistory.length > 0
      ? Math.round(aiHistory.reduce((sum, e) => sum + e.latencyMs, 0) / aiHistory.length)
      : 0;
  return {
    configured: Boolean(activeProvider),
    activeProvider,
    model:
      activeProvider === "groq"
        ? env.groqModel
        : activeProvider === "gemini"
          ? env.geminiModel
          : null,
    totalCalls: aiTotalCalls,
    successCount: aiSuccessCount,
    failureCount: aiFailureCount,
    avgLatencyMs,
    lastError: aiLastError,
    lastCallAt: aiLastCallAt,
    recentCalls: aiHistory.slice(0, 15),
  };
}

function resolveProvider(): Provider | null {
  if (env.aiProvider === "groq" && env.groqApiKey) return "groq";
  if (env.aiProvider === "gemini" && env.geminiApiKey) return "gemini";
  if (env.geminiApiKey) return "gemini";
  if (env.groqApiKey) return "groq";
  return null;
}

export function getActiveAiProvider(): Provider | null {
  return resolveProvider();
}

async function callGemini(
  prompt: string,
  options: GenerateTextOptions,
): Promise<string | null> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.geminiApiKey,
      },
      body: JSON.stringify({
        ...(options.system
          ? { systemInstruction: { parts: [{ text: options.system }] } }
          : {}),
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: options.temperature ?? 0.2,
          maxOutputTokens: options.maxTokens ?? 256,
          ...(options.jsonMode ? { responseMimeType: "application/json" } : {}),
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.warn(`[ai] Gemini error ${res.status}: ${text.slice(0, 200)}`);
      return null;
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const out = data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("")
      .trim();
    return out || null;
  } catch (err) {
    console.warn("[ai] Gemini call failed:", err instanceof Error ? err.message : err);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function callGroq(
  prompt: string,
  options: GenerateTextOptions,
): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);

  try {
    const messages = [
      ...(options.system ? [{ role: "system", content: options.system }] : []),
      { role: "user", content: prompt },
    ];

    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.groqApiKey}`,
      },
      body: JSON.stringify({
        model: env.groqModel,
        messages,
        temperature: options.temperature ?? 0.2,
        max_tokens: options.maxTokens ?? 256,
        ...(options.jsonMode ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.warn(`[ai] Groq error ${res.status}: ${text.slice(0, 200)}`);
      return null;
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const out = data.choices?.[0]?.message?.content?.trim();
    return out || null;
  } catch (err) {
    console.warn("[ai] Groq call failed:", err instanceof Error ? err.message : err);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

const PROVIDER_COOLDOWN_MS = 30_000;
const providerCooldownUntil = new Map<Provider, number>();

function getProviderOrder(): Provider[] {
  const order: Provider[] = [];
  const primary = resolveProvider();
  if (primary) order.push(primary);
  if (primary !== "gemini" && env.geminiApiKey) order.push("gemini");
  if (primary !== "groq" && env.groqApiKey) order.push("groq");

  const now = Date.now();
  const healthy = order.filter((p) => (providerCooldownUntil.get(p) ?? 0) <= now);
  const cooling = order.filter((p) => (providerCooldownUntil.get(p) ?? 0) > now);
  return [...healthy, ...cooling];
}

export async function generateAiText(
  prompt: string,
  options: GenerateTextOptions = {},
): Promise<string | null> {
  const providers = getProviderOrder();
  if (providers.length === 0) return null;

  for (const provider of providers) {
    const startedAt = Date.now();
    const result =
      provider === "groq"
        ? await callGroq(prompt, options)
        : await callGemini(prompt, options);
    recordAiCall({
      provider,
      ok: result !== null,
      latencyMs: Date.now() - startedAt,
      ...(result === null ? { error: `${provider} returned null or timed out` } : {}),
      timestamp: new Date().toISOString(),
    });
    if (result !== null) {
      providerCooldownUntil.delete(provider);
      return result;
    }
    if (providers.length > 1) {
      providerCooldownUntil.set(provider, Date.now() + PROVIDER_COOLDOWN_MS);
    }
  }

  return null;
}
