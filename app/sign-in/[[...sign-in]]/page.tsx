import { SignIn } from "@clerk/nextjs";
import { isClerkConfigured } from "@/lib/auth-config";

export const dynamic = "force-dynamic";

export default function SignInPage() {
  if (!isClerkConfigured()) {
    return (
      <section className="grid">
        <article className="card">
          <h1>Sign In</h1>
          <p className="small">
            Clerk is not configured. Add <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and <code>CLERK_SECRET_KEY</code> to
            <code> .env.local</code>.
          </p>
        </article>
      </section>
    );
  }

  return (
    <section className="grid">
      <article className="card auth-card">
        <SignIn path="/sign-in" routing="path" signUpUrl="/sign-up" forceRedirectUrl="/properties" />
      </article>
    </section>
  );
}
