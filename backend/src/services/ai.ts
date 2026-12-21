import { env } from "../config/env";

export interface GenerateTextOptions {
  system?: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}

type Provider = "gemini" | "groq";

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

export async function generateAiText(
  prompt: string,
  options: GenerateTextOptions = {},
): Promise<string | null> {
  const provider = resolveProvider();
  if (!provider) return null;
  return provider === "groq"
    ? callGroq(prompt, options)
    : callGemini(prompt, options);
}
