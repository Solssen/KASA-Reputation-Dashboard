import { SignUp } from "@clerk/nextjs";
import { isClerkConfigured } from "@/lib/auth-config";

export const dynamic = "force-dynamic";

export default function SignUpPage() {
  if (!isClerkConfigured()) {
    return (
      <section className="grid">
        <article className="card">
          <h1>Sign Up</h1>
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
        <SignUp path="/sign-up" routing="path" signInUrl="/sign-in" forceRedirectUrl="/properties" />
      </article>
    </section>
  );
}
