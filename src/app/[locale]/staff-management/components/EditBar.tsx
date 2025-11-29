// app/[locale]/staff-management/components/EditBar.tsx
"use client";

import { Button } from "@/components/ui/button";
import React from "react";

interface EditBarProps {
  saveEdit: () => void;
  cancelEdit: () => void;
  selectedCount: number;
  t: (key: string) => string;
  isPending: boolean;
}

export function EditBar({ saveEdit, cancelEdit, t, isPending }: EditBarProps) {
  return (
    <div className="sticky bottom-3 z-10 mt-3 flex gap-2">
      <Button variant="outline" onClick={cancelEdit}>
        {t("actions.cancel")}
      </Button>
      <Button onClick={saveEdit} disabled={isPending}>
        {isPending ? t("saving") : t("actions.save")}
      </Button>
    </div>
  );
}
