type LogLevel = "info" | "warn" | "error";

type LogPayload = {
  event: string;
  message?: string;
  [key: string]: unknown;
};

function redactValue(value: unknown): unknown {
  if (typeof value !== "string") {
    return value;
  }

  if (/sk-[a-z0-9_-]{10,}/i.test(value)) {
    return "[redacted-openai-key]";
  }

  if (/token=[^&\s]+/i.test(value)) {
    return value.replace(/token=[^&\s]+/gi, "token=[redacted]");
  }

  return value;
}

function sanitize(payload: LogPayload) {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      output[key] = Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([nestedKey, nestedValue]) => [
          nestedKey,
          redactValue(nestedValue),
        ]),
      );
      continue;
    }

    output[key] = redactValue(value);
  }
  return output;
}

function write(level: LogLevel, payload: LogPayload) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    ...sanitize(payload),
  });

  if (level === "error") {
    console.error(line);
    return;
  }

  if (level === "warn") {
    console.warn(line);
    return;
  }

  console.log(line);
}

export function logInfo(payload: LogPayload) {
  write("info", payload);
}

export function logWarn(payload: LogPayload) {
  write("warn", payload);
}

export function logError(payload: LogPayload) {
  write("error", payload);
}

