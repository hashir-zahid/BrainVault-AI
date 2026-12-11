const apiKey =
  process.env.OPENROUTER_API_KEY || process.env.GEMINI_API_KEY;
const defaultModel =
  process.env.OPENROUTER_MODEL ||
  "nvidia/nemotron-3-ultra-550b-a55b:free";
const fallbackModel = "openrouter/free";

if (!apiKey) {
  throw new Error("OPENROUTER_API_KEY is missing");
}

type GenerateContentRequest = {
  model?: string;
  contents: string;
  config?: {
    temperature?: number;
    responseMimeType?: string;
  };
};

function isTemporaryError(error: unknown) {
  const details = error as {
    code?: number;
    name?: string;
    message?: string;
    error?: { code?: number; status?: string };
  };
  const message = details?.message || "";
  const code = details?.code || details?.error?.code;

  return (
    code === 503 ||
    details?.error?.status === "UNAVAILABLE" ||
    code === 429 ||
    code === 23 ||
    (typeof code === "number" && code >= 500) ||
    details?.name === "TimeoutError" ||
    details?.name === "AbortError" ||
    message.includes("timed out") ||
    message.includes("aborted") ||
    message.includes("high demand") ||
    message.includes("503") ||
    message.includes("429")
  );
}

function isTimeoutError(error: unknown) {
  const details = error as {
    code?: number;
    name?: string;
    message?: string;
  };
  const message = details?.message || "";

  return (
    details?.code === 23 ||
    details?.name === "TimeoutError" ||
    details?.name === "AbortError" ||
    message.includes("timed out") ||
    message.includes("aborted")
  );
}

export async function generateContentWithRetry(
  request: GenerateContentRequest
) {
  const models = [request.model || defaultModel, fallbackModel].filter(
    (model, index, allModels) => allModels.indexOf(model) === index
  );
  let lastError: unknown;

  for (const model of models) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await fetch(
          "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
              "HTTP-Referer": "http://localhost:3000",
              "X-Title": "BrainVault",
            },
            body: JSON.stringify({
              model,
              messages: [
                {
                  role: "user",
                  content: request.contents,
                },
              ],
              temperature: request.config?.temperature,
              ...(request.config?.responseMimeType === "application/json"
                ? { response_format: { type: "json_object" } }
                : {}),
            }),
            signal: AbortSignal.timeout(60000),
          }
        );

        const data = await response.json();

        if (!response.ok) {
          const error = new Error(
            data?.error?.message ||
              `OpenRouter request failed with status ${response.status}.`
          ) as Error & { code?: number; retryAfter?: string | null };
          error.code = response.status;
          error.retryAfter = response.headers.get("retry-after");
          throw error;
        }

        return {
          text: data.choices?.[0]?.message?.content || "",
        };
      } catch (error) {
        lastError = error;

        if (!isTemporaryError(error)) {
          throw error;
        }

        if (isTimeoutError(error)) {
          break;
        }

        if (attempt < 2) {
          await new Promise((resolve) =>
            setTimeout(resolve, 1000 * 2 ** attempt)
          );
        }
      }
    }
  }

  throw lastError || new Error("OpenRouter request failed after multiple attempts.");
}