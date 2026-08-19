import * as vscode from "vscode";
import * as https from "https";

export const OPENAI_API_KEY_SECRET = "resume-intelligence.openai-api-key";

const OPENAI_MODELS = ["gpt-4o-mini", "gpt-4o"];
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY = 2000;

export type OpenAIErrorCode =
  | "NO_KEY"
  | "AUTH"
  | "RATE_LIMIT"
  | "ACCESS"
  | "NOT_FOUND"
  | "NETWORK"
  | "UNKNOWN";

export class OpenAIServiceError extends Error {
  constructor(
    public readonly code: OpenAIErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "OpenAIServiceError";
  }
}

interface OpenAIRequestError extends Error {
  statusCode?: number;
  isRateLimit?: boolean;
  isAuthError?: boolean;
  isNotFound?: boolean;
}

/** Retrieve the user's key from VS Code's encrypted SecretStorage. */
export async function getStoredApiKey(
  context: vscode.ExtensionContext,
): Promise<string | undefined> {
  const key = await context.secrets.get(OPENAI_API_KEY_SECRET);
  return key?.trim() || undefined;
}

/** Securely configure or replace the user's OpenAI key. */
export async function configureApiKey(
  context: vscode.ExtensionContext,
  mode: "configure" | "update" = "configure",
): Promise<boolean> {
  const key = await vscode.window.showInputBox({
    title:
      mode === "update" ? "Update OpenAI API Key" : "Configure OpenAI API Key",
    prompt: "Enter your OpenAI API key. It will be stored securely by VS Code.",
    password: true,
    placeHolder: "sk-...",
    ignoreFocusOut: true,
    validateInput: (value) =>
      value.trim().length > 0 ? undefined : "Enter a non-empty API key.",
  });

  const trimmedKey = key?.trim();
  if (!trimmedKey) {
    return false;
  }

  await context.secrets.store(OPENAI_API_KEY_SECRET, trimmedKey);
  vscode.window.showInformationMessage(
    mode === "update"
      ? "OpenAI API key updated securely."
      : "OpenAI API key configured securely.",
  );
  return true;
}

/** Tell the user how to configure BYOK without revealing any secret. */
export async function promptToConfigureApiKey(
  context: vscode.ExtensionContext,
): Promise<boolean> {
  const choice = await vscode.window.showWarningMessage(
    "Resume Intelligence requires your own OpenAI API key to use AI features.",
    "Configure API Key",
  );
  if (choice !== "Configure API Key") {
    return false;
  }
  return configureApiKey(context);
}

/** Ensure a key exists, prompting through the safe notification flow if needed. */
export async function requireApiKey(
  context: vscode.ExtensionContext,
): Promise<string> {
  let key = await getStoredApiKey(context);
  if (!key) {
    const configured = await promptToConfigureApiKey(context);
    if (configured) {
      key = await getStoredApiKey(context);
    }
  }

  if (!key) {
    throw new OpenAIServiceError(
      "NO_KEY",
      "Resume Intelligence requires your own OpenAI API key to use AI features.",
    );
  }
  return key;
}

/** Delete the user's stored key. */
export async function removeApiKey(
  context: vscode.ExtensionContext,
): Promise<void> {
  await context.secrets.delete(OPENAI_API_KEY_SECRET);
  vscode.window.showInformationMessage("OpenAI API key removed.");
}

/** Make a minimal authenticated request to verify the user's connection. */
export async function testOpenAIConnection(
  context: vscode.ExtensionContext,
): Promise<void> {
  let key: string;
  try {
    key = await requireApiKey(context);
  } catch (error) {
    showConnectionError(error);
    return;
  }

  try {
    await requestOpenAI(key, "GET", "/v1/models");
    vscode.window.showInformationMessage("OpenAI connection successful.");
  } catch (error) {
    showConnectionError(error);
  }
}

function showConnectionError(error: unknown): void {
  const serviceError =
    error instanceof OpenAIServiceError ? error : toServiceError(error);
  const message =
    serviceError.code === "AUTH"
      ? "Authentication failed. Check that your OpenAI API key is valid."
      : serviceError.code === "ACCESS"
        ? "Your OpenAI account does not have access to this API."
        : serviceError.code === "RATE_LIMIT"
          ? "OpenAI rate limit or quota reached. Check your OpenAI usage and try again later."
          : serviceError.code === "NO_KEY"
            ? serviceError.message
            : `OpenAI connection failed: ${serviceError.message}`;
  vscode.window.showErrorMessage(message);
}

/** Run a reusable chat completion through the user's stored key. */
export async function createChatCompletion(
  context: vscode.ExtensionContext,
  prompt: string,
): Promise<string> {
  const apiKey = await requireApiKey(context);
  let lastError: OpenAIRequestError | undefined;

  for (const model of OPENAI_MODELS) {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        const response = await requestOpenAI(
          apiKey,
          "POST",
          "/v1/chat/completions",
          {
            model,
            messages: [{ role: "user", content: prompt }],
            temperature: 0.7,
            max_tokens: 4096,
            top_p: 0.9,
          },
        );
        const text = response.choices?.[0]?.message?.content || "";
        if (!text) {
          throw new OpenAIServiceError(
            "UNKNOWN",
            "OpenAI returned an empty response.",
          );
        }
        return text;
      } catch (error) {
        lastError = toRequestError(error);
        if (lastError.isAuthError) {
          throw new OpenAIServiceError(
            "AUTH",
            "Authentication failed. Your OpenAI API key may be invalid or revoked.",
          );
        }
        if (lastError.statusCode === 403) {
          throw new OpenAIServiceError(
            "ACCESS",
            "Your OpenAI account does not have access to this API.",
          );
        }
        if (lastError.isNotFound) {
          break;
        }
        if (attempt < MAX_RETRIES - 1) {
          await sleep(RETRY_BASE_DELAY * Math.pow(2, attempt));
        }
      }
    }
  }

  if (lastError?.isRateLimit) {
    throw new OpenAIServiceError(
      "RATE_LIMIT",
      "OpenAI rate limit or quota reached. Check your OpenAI usage.",
    );
  }
  throw toServiceError(lastError);
}

function requestOpenAI(
  apiKey: string,
  method: "GET" | "POST",
  requestPath: string,
  payload?: unknown,
): Promise<any> {
  const body = payload === undefined ? "" : JSON.stringify(payload);
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: "api.openai.com",
        path: requestPath,
        method,
        headers: {
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
          Authorization: `Bearer ${apiKey}`,
          ...(body ? { "Content-Length": Buffer.byteLength(body) } : {}),
        },
      },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => {
          data += chunk;
        });
        res.on("end", () => {
          const statusCode = res.statusCode || 0;
          let json: any;
          try {
            json = data ? JSON.parse(data) : {};
          } catch {
            reject(
              new OpenAIServiceError(
                "UNKNOWN",
                "Invalid response from OpenAI.",
              ),
            );
            return;
          }
          if (statusCode < 200 || statusCode >= 300 || json.error) {
            const error = new Error(
              "OpenAI request failed",
            ) as OpenAIRequestError;
            error.statusCode = statusCode;
            error.isRateLimit = statusCode === 429;
            error.isAuthError = statusCode === 401;
            error.isNotFound = statusCode === 404;
            reject(error);
            return;
          }
          resolve(json);
        });
      },
    );

    req.on("error", () =>
      reject(new OpenAIServiceError("NETWORK", "Network request failed.")),
    );
    req.setTimeout(60000, () => {
      req.destroy();
      reject(new OpenAIServiceError("NETWORK", "OpenAI request timed out."));
    });
    if (body) {
      req.write(body);
    }
    req.end();
  });
}

function toRequestError(error: unknown): OpenAIRequestError {
  if (error instanceof OpenAIServiceError) {
    return error;
  }
  if (error instanceof Error) {
    return error as OpenAIRequestError;
  }
  return new Error("OpenAI request failed") as OpenAIRequestError;
}

function toServiceError(error: unknown): OpenAIServiceError {
  if (error instanceof OpenAIServiceError) {
    return error;
  }
  const requestError = toRequestError(error);
  if (requestError.statusCode === 403) {
    return new OpenAIServiceError("ACCESS", "OpenAI access was denied.");
  }
  if (requestError.statusCode === 401) {
    return new OpenAIServiceError("AUTH", "OpenAI authentication failed.");
  }
  if (requestError.isRateLimit || requestError.statusCode === 429) {
    return new OpenAIServiceError(
      "RATE_LIMIT",
      "OpenAI rate limit or quota reached.",
    );
  }
  return new OpenAIServiceError(
    "UNKNOWN",
    requestError.message || "OpenAI request failed.",
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
