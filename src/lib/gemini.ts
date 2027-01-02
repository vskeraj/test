// Thin wrapper around the Google Gemini (Generative Language) REST API. We call
// it directly with fetch so we don't add an SDK dependency.

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const DEFAULT_TIMEOUT_MS = 30000;

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export class GeminiConfigError extends Error {}
export class GeminiRequestError extends Error {}

/**
 * Sends a chat request to Gemini and returns the model's reply text.
 * Throws GeminiConfigError when the API key is missing, or GeminiRequestError on
 * a network/API failure so callers can map them to the right HTTP status.
 */
export async function chatCompletion(
  messages: ChatMessage[],
  opts: { model?: string; maxTokens?: number; temperature?: number; timeoutMs?: number } = {}
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new GeminiConfigError("The chatbot is not configured.");
  }

  const model = opts.model ?? DEFAULT_MODEL;

  // Gemini takes the system prompt separately and uses roles "user"/"model".
  const systemText = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");
  const contents = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature: opts.temperature ?? 0.7,
      maxOutputTokens: opts.maxTokens ?? 500,
    },
  };
  if (systemText) {
    body.systemInstruction = { parts: [{ text: systemText }] };
  }

  // Hard timeout so a congested/hanging model can't block the request for minutes.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/${model}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new GeminiRequestError("Gemini request timed out.");
    }
    throw new GeminiRequestError(
      err instanceof Error ? err.message : "Network error contacting Gemini."
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new GeminiRequestError(
      `Gemini request failed (${res.status})${detail ? `: ${detail.slice(0, 300)}` : ""}`
    );
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    promptFeedback?: { blockReason?: string };
  };

  if (data.promptFeedback?.blockReason) {
    throw new GeminiRequestError(`Gemini blocked the prompt (${data.promptFeedback.blockReason}).`);
  }

  const reply = data.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("")
    .trim();
  if (!reply) {
    throw new GeminiRequestError("Gemini returned an empty response.");
  }
  return reply;
}
