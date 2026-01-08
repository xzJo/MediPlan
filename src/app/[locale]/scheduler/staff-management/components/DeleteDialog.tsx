// app/[locale]/staff-management/components/DeleteDialog.tsx
"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import React from "react";
import { useTranslations } from "next-intl";

type TFn = ReturnType<typeof useTranslations>;

interface DeleteDialogProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  confirmDelete: () => void;
  count: number;
  t: TFn;
  isPending: boolean;
}

export function DeleteDialog({
  open,
  setOpen,
  confirmDelete,
  count,
  t,
  isPending,
}: DeleteDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && !isPending) {
          setOpen(false);
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dialogs.delete.title")}</DialogTitle>
          <DialogDescription>
            {count === 1
              ? t("dialogs.delete.descOne")
              : t("dialogs.delete.descN", { count })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            {t("actions.cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={confirmDelete}
            disabled={isPending}
          >
            {isPending ? t("deleting") : t("actions.delete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
