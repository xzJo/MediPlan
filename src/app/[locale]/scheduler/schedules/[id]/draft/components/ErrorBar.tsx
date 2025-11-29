// apps/mediplan/app/schedules/[id]/draft/components/ErrorBar.tsx
"use client";
import React from "react";

export default function ErrorBar({
  summary,
}: {
  summary?: {
    green?: number;
    amber?: number;
    red?: number;
    messages?: string[];
  };
}) {
  if (!summary) return null;
  return (
    <div className="p-2 rounded border bg-white">
      <div className="flex items-center gap-4 text-sm">
        <div>✅ {summary.green ?? 0} OK</div>
        <div>⚠️ {summary.amber ?? 0} Warning</div>
        <div>❌ {summary.red ?? 0} Issue</div>
      </div>
      {summary.messages && summary.messages.length > 0 && (
        <ul className="mt-2 text-xs list-disc pl-4 text-muted-foreground">
          {summary.messages.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
