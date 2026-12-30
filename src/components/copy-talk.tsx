"use client";

import { useState } from "react";

export function CopyTalk({
  text,
  label = "Copy trash talk",
}: {
  text: string;
  label?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <button className="button" onClick={copy} type="button">
      <span aria-live="polite">
        {state === "copied"
          ? "Copied"
          : state === "failed"
            ? "Copy failed, select the text instead"
            : label}
      </span>
    </button>
  );
}
