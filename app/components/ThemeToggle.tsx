"use client";

import { useEffect, useState } from "react";

type ThemeMode = "light" | "dark";

function applyTheme(mode: ThemeMode) {
  document.documentElement.setAttribute("data-theme", mode);
  window.localStorage.setItem("theme-mode", mode);
}

export default function ThemeToggle() {
  const [mode, setMode] = useState<ThemeMode>(() => {
    if (typeof window === "undefined") {
      return "light";
    }
    const stored = window.localStorage.getItem("theme-mode");
    return stored === "dark" || stored === "light" ? stored : "light";
  });

  useEffect(() => {
    applyTheme(mode);
  }, [mode]);

  function toggle() {
    const next: ThemeMode = mode === "dark" ? "light" : "dark";
    setMode(next);
    applyTheme(next);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Toggle color mode"
      title={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      className="theme-icon-btn"
    >
      <span aria-hidden="true">{mode === "dark" ? "☀" : "🌙"}</span>
    </button>
  );
}
