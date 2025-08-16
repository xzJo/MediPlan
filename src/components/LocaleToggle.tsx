// components/LocaleToggle.tsx
"use client";

import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { useLocale } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";

export default function LocaleToggle() {
  const locale = useLocale(); // 'en' | 'cn'
  const router = useRouter();
  const pathname = usePathname();

  const items = [
    { label: "EN", value: "en" },
    { label: "中", value: "cn" },
  ] as const;

  const handleChange = (next: string) => {
    if (!next || next === locale) return;
    router.replace(pathname, { locale: next });
  };

  return (
    <ToggleGroup.Root
      type="single"
      value={locale}
      onValueChange={handleChange}
      aria-label="Language"
      className="inline-flex items-center rounded-xl bg-muted p-1"
    >
      {items.map((it) => (
        <ToggleGroup.Item
          key={it.value}
          value={it.value}
          className={[
            "px-2 py-1 text-xs rounded-lg transition",
            "data-[state=on]:bg-background data-[state=on]:shadow",
            "data-[state=on]:font-semibold",
            "hover:bg-background/70 focus:outline-none focus:ring-2 focus:ring-ring",
          ].join(" ")}
          aria-label={it.label}
        >
          {it.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
