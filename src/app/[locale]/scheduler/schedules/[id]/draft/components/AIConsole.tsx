// apps/mediplan/app/schedules/[id]/draft/components/AIConsole.tsx
"use client";
import React, { useState } from "react";
import { apiPost } from "@/lib/scheduleClient";
import { useQueryClient } from "@tanstack/react-query";

export default function AIConsole({ scheduleId }: { scheduleId: string }) {
  const [text, setText] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const qc = useQueryClient();

  async function onSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!text.trim()) return;
    setLoading(true);
    try {
      await apiPost(`/api/schedules/${scheduleId}/constraints/nlp`, { text });
      setText("");
      // invalidate so new constraint appears in list
      qc.invalidateQueries({
        queryKey: ["schedule", scheduleId, "constraints"],
      });
      qc.invalidateQueries({ queryKey: ["schedule", scheduleId, "jobs"] });
    } catch (err: unknown) {
      // eslint-disable-next-line no-console
      console.error(err);
      alert("Failed to submit constraint");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="e.g. No nurse should work more than 4 night shifts per week"
        className="w-full border rounded p-2 min-h-[96px]"
      />
      <div className="flex gap-2">
        <button
          type="submit"
          className="px-3 py-1 rounded bg-sky-600 text-white"
          disabled={loading || !text.trim()}
        >
          {loading ? "Interpreting…" : "Interpret"}
        </button>
        <button
          type="button"
          className="px-3 py-1 border rounded"
          onClick={() =>
            setText("Limit night shifts to max 4 per nurse per week.")
          }
        >
          Example
        </button>
      </div>
    </form>
  );
}
