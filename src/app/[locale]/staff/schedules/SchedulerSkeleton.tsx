"use client";

import React from "react";
import { cn } from "@/lib/utils";

type SchedulerSkeletonProps = {
  rows?: number; // staff rows
  days?: number; // default 7
  shiftsPerDay?: number; // visual density only
};

export default function SchedulerSkeleton({
  rows = 6,
  days = 7,
  shiftsPerDay = 3,
}: SchedulerSkeletonProps) {
  return (
    <div className="w-full border rounded-md overflow-hidden py-0">
      {/* Header: days */}
      <div
        className="grid border-b bg-muted/40"
        style={{ gridTemplateColumns: `160px repeat(${days}, 1fr)` }}
      >
        <div className="p-3" />
        {Array.from({ length: days }).map((_, i) => (
          <div key={i} className="p-3">
            <div className="h-4 w-20 bg-muted rounded" />
          </div>
        ))}
      </div>

      {/* Body */}
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <div
          key={rowIdx}
          className="grid border-b last:border-b-0"
          style={{ gridTemplateColumns: `160px repeat(${days}, 1fr)` }}
        >
          {/* Staff name */}
          <div className="p-3">
            <div className="h-4 w-24 bg-muted rounded" />
          </div>

          {/* Cells */}
          {Array.from({ length: days }).map((_, colIdx) => (
            <div key={colIdx} className="p-2 space-y-1">
              {Array.from({ length: shiftsPerDay }).map((_, sIdx) => (
                <div
                  key={sIdx}
                  className={cn(
                    "h-5 rounded bg-muted",
                    sIdx === 0 && "w-full",
                    sIdx === 1 && "w-3/4",
                    sIdx === 2 && "w-1/2"
                  )}
                />
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
