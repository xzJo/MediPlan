// app/_components/CloseOverlaysOnRouteChange.tsx
"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function CloseOverlaysOnRouteChange() {
  const pathname = usePathname();

  useEffect(() => {
    // 1. Close overlays normally by triggering their close buttons
    document
      .querySelectorAll<HTMLElement>(
        '[data-radix-aria-hidden="true"], [data-state="open"]'
      )
      .forEach((el) => {
        const btn = el.querySelector<HTMLElement>(
          "[data-close], [data-radix-close]"
        );
        if (btn) btn.click();
      });

    // 2. As a last-resort, *remove* stray portals entirely
    document
      .querySelectorAll<HTMLElement>("body > .radix-portal")
      .forEach((el) => {
        el.remove();
      });
  }, [pathname]);

  return null;
}
