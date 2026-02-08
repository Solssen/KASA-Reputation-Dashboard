import type { Metadata } from "next";
import Link from "next/link";
import { ClerkProvider } from "@clerk/nextjs";
import AuthControls from "@/app/components/AuthControls";
import ThemeToggle from "@/app/components/ThemeToggle";
import { isClerkConfigured } from "@/lib/auth-config";
import "./globals.css";

export const metadata: Metadata = {
  title: process.env.NEXT_PUBLIC_APP_NAME || "Reputation Dashboard",
  description: "Property reputation dashboard",
};

const NAV_ITEMS = [
  { href: "/properties", label: "Properties" },
  { href: "/history", label: "History" },
  { href: "/reviews", label: "Reviews" },
  { href: "/import", label: "Import" },
  { href: "/human-review", label: "Human Review" },
  { href: "/groups", label: "Groups" },
  { href: "/time-machine", label: "Time Machine" },
  { href: "/themes", label: "Themes" },
  { href: "/ops", label: "Ops" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const hasClerk = isClerkConfigured();
  const bodyContent = (
    <>
      <header className="site-header">
        <div className="container header-shell">
          <div className="brand-lockup">
            <span className="brand-kasa">KASA</span>
            <span className="brand-title">{process.env.NEXT_PUBLIC_APP_NAME || "Reputation Dashboard"}</span>
          </div>
          <div className="header-right">
            <nav className="nav-links">
              {NAV_ITEMS.map((item, index) => (
                <span key={item.href} className="nav-item-wrap">
                  <Link href={item.href}>{item.label}</Link>
                  {index < NAV_ITEMS.length - 1 ? <span className="nav-sep">/</span> : null}
                </span>
              ))}
            </nav>
            <div className="header-actions">
              {hasClerk ? <AuthControls /> : null}
              <ThemeToggle />
            </div>
          </div>
        </div>
      </header>

      <main className="container main-shell">{children}</main>
    </>
  );

  return (
    <html lang="en">
      <body>{hasClerk ? <ClerkProvider>{bodyContent}</ClerkProvider> : bodyContent}</body>
    </html>
  );
}
