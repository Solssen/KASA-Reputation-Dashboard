import { auth } from "@clerk/nextjs/server";
import { isClerkConfigured } from "@/lib/auth-config";

const LOCAL_DEV_USER_ID = "local-dev-user";

export class AuthRequiredError extends Error {
  constructor() {
    super("Authentication required");
    this.name = "AuthRequiredError";
  }
}

export async function requireCurrentUserId() {
  if (!isClerkConfigured()) {
    return LOCAL_DEV_USER_ID;
  }

  const { userId } = await auth();
  if (!userId) {
    throw new AuthRequiredError();
  }

  return userId;
}

