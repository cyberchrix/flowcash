"use client";

import { useEffect, useState } from "react";

export function DemoLink({ title, hint, copyLabel, copiedLabel }: { title: string; hint: string; copyLabel: string; copiedLabel: string }) {
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setUrl(`${window.location.origin}/demo`);
  }, []);

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div>
      <h2 className="text-xs font-semibold uppercase text-gray-900 dark:text-white/50">{title}</h2>
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{hint}</p>
      <div className="mt-4 flex gap-2">
        <input readOnly value={url} aria-label={title} className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-white/15 dark:bg-white/5 dark:text-white" />
        <button type="button" onClick={copy} className="shrink-0 rounded-lg bg-[#6D4AFF] px-3 py-2 text-sm font-semibold text-white">
          {copied ? copiedLabel : copyLabel}
        </button>
      </div>
    </div>
  );
}
