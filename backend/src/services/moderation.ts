import { generateAiText, getActiveAiProvider } from "./ai";

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  source: "rule" | "ai" | "clean";
}

// Fast deterministic guardrail so obvious abuse is always blocked (even without an API key).
const BLOCKED_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(kill\s+yourself|go\s+die|kys|i\s+will\s+kill\s+you|murder\s+you)\b/i,
    reason: "Threats or self-harm encouragement are not allowed",
  },
  {
    pattern:
      /\b(f+[\W_]*u+[\W_]*c+[\W_]*k+\w*|b+[\W_]*i+[\W_]*t+[\W_]*c+[\W_]*h+\w*|a+[\W_]*s+[\W_]*s+[\W_]*h+[\W_]*o+[\W_]*l+[\W_]*e+\w*|b+a+s+t+a+r+d+\w*|m+o+t+h+e+r+f+u+c+k\w*|s+h+[\W_]*i+[\W_]*t+\w*|c+u+n+t+\w*)\b/i,
    reason: "Profanity or abusive language is not allowed",
  },
  {
    pattern:
      /\b(madarchod|bhenchod|behenchod|chutiya|harami|randi|gandu|bhosdike|mc|bc|slur)\b/i,
    reason: "Abusive language is not allowed",
  },
  {
    pattern: /\b(retard|idiot|moron|stupid\s+(?:fan|player|umpire)|loser\s+go\s+home)\b/i,
    reason: "Personal insults and harassment are not allowed",
  },
  {
    pattern: /\b(nigger|nigga|faggot|kike|chink|paki)\b/i,
    reason: "Hate speech or slurs are not allowed",
  },
];

function normalizeText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/\$/g, "s")
    .replace(/@/g, "a")
    .replace(/\s+/g, " ")
    .trim();
}

export function checkDeterministicModeration(text: string): ModerationResult {
  const normalized = normalizeText(text);
  for (const rule of BLOCKED_PATTERNS) {
    if (rule.pattern.test(text) || rule.pattern.test(normalized)) {
      return {
        allowed: false,
        reason: rule.reason,
        source: "rule",
      };
    }
  }
  return { allowed: true, source: "clean" };
}

// Safe single-word/cheer reactions already cleared by deterministic rules above (skip slow LLM roundtrip).
const SAFE_FAST_PATH = new Set([
  "a", "hi", "hey", "hello", "yo", "yes", "no", "ok", "okay", "gg", "wp", "nice", "wow",
  "four", "six", "wicket", "out", "dot", "wide", "great over", "what a shot", "what a ball",
  "well played", "well bowled", "lets go", "let's go", "come on", "brilliant", "superb", "boom",
]);

function isSafeFastPath(text: string): boolean {
  const cleaned = text.toLowerCase().replace(/[!?.]+$/g, "").replace(/\s+/g, " ").trim();
  if (cleaned.length <= 1) return true;
  return SAFE_FAST_PATH.has(cleaned);
}

export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  const ruleResult = checkDeterministicModeration(text);
  if (!ruleResult.allowed) {
    return ruleResult;
  }

  if (isSafeFastPath(text) || !getActiveAiProvider()) {
    return ruleResult;
  }

  const aiResponse = await generateAiText(
    `Classify this live cricket fan chat message for abuse.\nMessage: ${JSON.stringify(text)}\n\nReply ONLY with JSON: {"abusive": true|false, "reason": "short reason if abusive, else empty string"}`,
    {
      system:
        "You are a strict but fair sports-chat moderator. Flag harassment, hate speech, slurs, profanity, threats, sexual abuse, or personal attacks as abusive=true. Allow normal cricket excitement and fair criticism like 'bad shot', 'what a yorker', 'bumrah destroyed the stumps', or 'india will chase this'.",
      temperature: 0,
      maxTokens: 60,
      jsonMode: true,
      timeoutMs: 1200,
    },
  );

  if (!aiResponse) {
    return { allowed: true, source: "clean" };
  }

  try {
    const parsed = JSON.parse(aiResponse) as { abusive?: boolean; reason?: string };
    if (parsed.abusive === true) {
      return {
        allowed: false,
        reason: parsed.reason?.trim() || "Message flagged as abusive by AI moderation",
        source: "ai",
      };
    }
    return { allowed: true, source: "ai" };
  } catch {
    return { allowed: true, source: "clean" };
  }
}
