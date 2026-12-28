"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { copyToClipboard } from "../lib/clipboard";

/** One command on a dark strip with a copy button that says what happened. */
export default function CopyCommand({ children: text }: { children: string }) {
  const [result, setResult] = useState("");
  return (
    <div className="relative my-3">
      <pre className="command pr-28!" tabIndex={0}>
        {text}
      </pre>
      <button
        type="button"
        onClick={() =>
          void copyToClipboard(text)
            .then(() => setResult("Copied"), () => setResult("Press Ctrl+C"))
            .then(() => window.setTimeout(() => setResult(""), 2500))
        }
        className="absolute top-1 right-1 flex h-10 items-center gap-1.5 rounded-lg px-3 text-[13px] text-white/80 hover:bg-white/10 hover:text-white"
      >
        {result === "Copied" ? <CheckIcon size={15} aria-hidden="true" /> : <CopyIcon size={15} aria-hidden="true" />}
        <span role="status">{result || "Copy"}</span>
      </button>
    </div>
  );
}
