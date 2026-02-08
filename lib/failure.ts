export type FailureCode =
  | "INVALID_URL"
  | "RATE_LIMIT"
  | "BLOCKED"
  | "PARSER_EMPTY"
  | "ACTOR_ERROR"
  | "RESOLVE_ERROR"
  | "NETWORK_ERROR"
  | "UNKNOWN";

export class AppFailure extends Error {
  code: FailureCode;
  retryable: boolean;
  details?: Record<string, unknown>;

  constructor(params: {
    message: string;
    code: FailureCode;
    retryable?: boolean;
    details?: Record<string, unknown>;
  }) {
    super(params.message);
    this.name = "AppFailure";
    this.code = params.code;
    this.retryable = params.retryable ?? false;
    this.details = params.details;
  }
}

export function toFailure(error: unknown, fallbackCode: FailureCode = "UNKNOWN") {
  if (error instanceof AppFailure) {
    return error;
  }

  const message = error instanceof Error ? error.message : "Unexpected error";
  return new AppFailure({
    message,
    code: fallbackCode,
  });
}

function includesAny(text: string, patterns: string[]) {
  const lowered = text.toLowerCase();
  return patterns.some((pattern) => lowered.includes(pattern));
}

export function classifyApifyError(error: unknown) {
  const failure = toFailure(error, "ACTOR_ERROR");
  const message = failure.message.toLowerCase();

  if (includesAny(message, ["input.starturls", "valid urls", "invalid url", "missing or not a valid http"])) {
    return new AppFailure({
      message: failure.message,
      code: "INVALID_URL",
      retryable: false,
    });
  }

  if (includesAny(message, ["429", "rate limit", "too many requests"])) {
    return new AppFailure({
      message: failure.message,
      code: "RATE_LIMIT",
      retryable: true,
    });
  }

  if (includesAny(message, ["forbidden", "403", "captcha", "blocked", "denied"])) {
    return new AppFailure({
      message: failure.message,
      code: "BLOCKED",
      retryable: true,
    });
  }

  if (includesAny(message, ["network", "fetch failed", "econnreset", "etimedout", "timeout"])) {
    return new AppFailure({
      message: failure.message,
      code: "NETWORK_ERROR",
      retryable: true,
    });
  }

  if (includesAny(message, ["dataset payload is not an array", "no dataset id"])) {
    return new AppFailure({
      message: failure.message,
      code: "PARSER_EMPTY",
      retryable: true,
    });
  }

  return new AppFailure({
    message: failure.message,
    code: "ACTOR_ERROR",
    retryable: true,
  });
}

export function classifyResolveError(error: unknown) {
  const failure = toFailure(error, "RESOLVE_ERROR");
  const message = failure.message.toLowerCase();

  if (includesAny(message, ["429", "rate limit", "too many requests"])) {
    return new AppFailure({
      message: failure.message,
      code: "RATE_LIMIT",
      retryable: true,
    });
  }

  if (includesAny(message, ["fetch failed", "network", "timeout"])) {
    return new AppFailure({
      message: failure.message,
      code: "NETWORK_ERROR",
      retryable: true,
    });
  }

  if (includesAny(message, ["invalid url"])) {
    return new AppFailure({
      message: failure.message,
      code: "INVALID_URL",
      retryable: false,
    });
  }

  return new AppFailure({
    message: failure.message,
    code: "RESOLVE_ERROR",
    retryable: true,
  });
}

