"use client";

import React from "react";
import { usePathname } from "next/navigation";

/**
 * Forces a full remount of the client subtree on every soft navigation.
 * This clears any leftover Radix/shadcn portals, event listeners, and overlay states.
 */
export default function ClientLayoutBoundary({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  return <div key={pathname}>{children}</div>;
}
