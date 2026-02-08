import { config as loadDotenv } from "dotenv";
import { z } from "zod";

// Load base .env first, then force .env.local to win over OS/process env.
loadDotenv({ path: ".env", quiet: true });
loadDotenv({ path: ".env.local", quiet: true, override: true });

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  OPENAI_API_KEY: z.string().min(1, "OPENAI_API_KEY is required"),
  APIFY_TOKEN: z.string().min(1, "APIFY_TOKEN is required"),
  REDIS_URL: z.string().min(1, "REDIS_URL is required"),
  GOOGLE_MAPS_API_KEY: z.string().min(1).optional(),
  GOOGLE_PLACES_API_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_APP_NAME: z.string().min(1).optional(),
  OPENAI_MODEL_RESOLVE: z.string().min(1).optional(),
  OPENAI_MODEL_THEME: z.string().min(1).optional(),
  OPENAI_MODEL_REVIEW_CLASSIFIER: z.string().min(1).optional(),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().min(1).optional(),
  CLERK_SECRET_KEY: z.string().min(1).optional(),
});

type ServerEnv = z.infer<typeof serverEnvSchema> & {
  GOOGLE_MAPS_API_KEY: string;
};

let cachedEnv: ServerEnv | null = null;

export function getEnv() {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const message = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${message}`);
  }

  const googleKey = parsed.data.GOOGLE_MAPS_API_KEY ?? parsed.data.GOOGLE_PLACES_API_KEY;
  if (!googleKey) {
    throw new Error(
      "Invalid environment configuration: GOOGLE_MAPS_API_KEY is required (or use GOOGLE_PLACES_API_KEY alias)",
    );
  }

  cachedEnv = {
    ...parsed.data,
    GOOGLE_MAPS_API_KEY: googleKey,
  };
  return cachedEnv;
}
