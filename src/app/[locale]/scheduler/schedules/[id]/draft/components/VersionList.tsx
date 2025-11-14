// apps/mediplan/app/schedules/[id]/draft/components/VersionList.tsx
"use client";
import React from "react";
import { apiPost } from "@/lib/scheduleClient";
import type { ScheduleVersion } from "@/types/schedule";

export default function VersionList({
  scheduleId,
  versions = [],
}: {
  scheduleId: string;
  versions?: ScheduleVersion[];
}) {
  async function onPublish(versionId: string) {
    try {
      await apiPost(`/api/schedules/${scheduleId}/publish`, { versionId });
      alert("Publish requested.");
    } catch (err: unknown) {
      // eslint-disable-next-line no-console
      console.error(err);
      alert("Failed to publish version");
    }
  }

  if (!versions || versions.length === 0)
    return (
      <div className="text-sm text-muted-foreground">No versions yet.</div>
    );

  return (
    <div className="space-y-2">
      {versions.map((v) => (
        <div
          key={v.id}
          className="p-2 border rounded flex justify-between items-center"
        >
          <div className="text-sm">
            <div>{v.name ?? new Date(v.createdAt).toLocaleString()}</div>
            <div className="text-xs text-muted-foreground">
              Objective: {v.objectiveValue ?? "-"}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              className="px-2 py-1 border rounded"
              onClick={() => onPublish(v.id)}
              disabled={v.isPublished}
            >
              {v.isPublished ? "Published" : "Publish"}
            </button>
            <a
              className="px-2 py-1 border rounded"
              href={v.snapshotPath ?? "#"}
            >
              Download
            </a>
          </div>
        </div>
      ))}
    </div>
  );
}
