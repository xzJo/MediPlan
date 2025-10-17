// components/BackButton.tsx
"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

interface BackButtonProps {
  fallback?: string;
  label?: string;
}

export default function BackButton({
  fallback,
  label = "Back",
}: BackButtonProps) {
  const router = useRouter();

  const handleBack = () => {
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push(fallback || `/`);
    }
  };

  return (
    <button
      onClick={handleBack}
      className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
      aria-label={label}
    >
      <ArrowLeft className="w-4 h-4" />
    </button>
  );
}
