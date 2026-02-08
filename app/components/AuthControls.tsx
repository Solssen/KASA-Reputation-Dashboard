"use client";

import Link from "next/link";
import { SignedIn, SignedOut, UserButton } from "@clerk/nextjs";

export default function AuthControls() {
  return (
    <div className="auth-controls">
      <SignedOut>
        <Link href="/sign-in" className="auth-link">
          Sign in
        </Link>
        <Link href="/sign-up" className="auth-link">
          Sign up
        </Link>
      </SignedOut>
      <SignedIn>
        <UserButton afterSignOutUrl="/sign-in" />
      </SignedIn>
    </div>
  );
}

