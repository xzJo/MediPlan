// app/_components/ClearBodyPointerEventsOnRouteChange.tsx
"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function ClearBodyPointerEventsOnRouteChange() {
  const pathname = usePathname();

  // Clear on first mount
  useEffect(() => {
    if (document.body.style.pointerEvents === "none") {
      document.body.style.pointerEvents = "";
    }
  }, []);

  // Clear on every route change
  useEffect(() => {
    if (document.body.style.pointerEvents === "none") {
      document.body.style.pointerEvents = "";
    }
  }, [pathname]);

  // Dev-only: watch for anything setting it later (e.g., error overlay)
  useEffect(() => {
    const observer = new MutationObserver(() => {
      if (document.body.style.pointerEvents === "none") {
        document.body.style.pointerEvents = "";
      }
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["style"],
    });
    return () => observer.disconnect();
  }, []);

  return null;
}
