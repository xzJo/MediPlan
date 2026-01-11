// app/[locale]/staff-management/components/ImportDialog.tsx
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useParams, useRouter } from "next/navigation";

type TFn = ReturnType<typeof useTranslations>;

interface ImportDialogProps {
  open: boolean;
  setOpen: (b: boolean) => void;
  fileToImport: File | null;
  setFileToImport: (f: File | null) => void;
  isUploading: boolean;
  setIsUploading: (b: boolean) => void;
  t: TFn;
}

export function ImportDialog({
  open,
  setOpen,
  fileToImport,
  setFileToImport,
  isUploading,
  setIsUploading,
  t,
}: ImportDialogProps) {
  const router = useRouter();
  const params = useParams();
  const locale = params?.locale as string;

  const onImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    if (!f) return;

    const okTypes = [
      "text/csv",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ];
    const okExt = [".csv", ".xls", ".xlsx"];
    const typeOk = okTypes.includes(f.type);
    const extOk = okExt.some((ext) => f.name.toLowerCase().endsWith(ext));

    if (!typeOk && !extOk) {
      toast.error(t("unsupportedFileType") || "Unsupported file type");
      e.currentTarget.value = "";
      return;
    }
    setFileToImport(f);
  };

  const onUploadImport = async () => {
    if (!fileToImport) return;
    try {
      setIsUploading(true);
      const fd = new FormData();
      fd.append("file", fileToImport);

      const res = await fetch("/api/imports", { method: "POST", body: fd });
      if (!res.ok) {
        const msg = await res.text();
        throw new Error(msg || "Upload failed");
      }
      const data = (await res.json()) as { uploadId: string };
      toast.success(t("uploadSuccess") || "Upload successful");
      setOpen(false);
      setFileToImport(null);

      router.push(
        `/${locale}/scheduler/staff-management/import-file?uploadId=${data.uploadId}`
      );
    } catch (e: unknown) {
      if (e instanceof Error) {
        toast.error(e.message);
      } else {
        toast.error("Upload failed");
      }
    } finally {
      setIsUploading(false);
    }
  };

  const CSV_TEMPLATE_URL =
    "https://docs.google.com/spreadsheets/d/1GrOhY2g4fv3dCvbVjq0ami7vaF3BH6plk8BJwMSesAg/edit?usp=sharing";

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && !isUploading) {
          setOpen(false);
          setFileToImport(null);
        } else {
          setOpen(o);
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("importDialogTitle") || "Import staff"}</DialogTitle>
          <DialogDescription>
            {t("importDialogHelp") ||
              "Upload a CSV or Excel file (.csv, .xls, .xlsx). You’ll map the columns on the next screen."}
            <button
              type="button"
              onClick={() => window.open(CSV_TEMPLATE_URL, "_blank")}
              className="text-sm font-medium text-primary underline underline-offset-4"
            >
              {t("viewCsvTemplate") || "View CSV template (Google Sheets)"}
            </button>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Input
            type="file"
            accept=".csv,.xls,.xlsx"
            onChange={onImportFileChange}
            disabled={isUploading}
          />
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              if (!isUploading) {
                setOpen(false);
                setFileToImport(null);
              }
            }}
            disabled={isUploading}
          >
            {t("actions.cancel") || "Cancel"}
          </Button>
          <Button
            onClick={onUploadImport}
            disabled={!fileToImport || isUploading}
          >
            {isUploading
              ? t("uploading") || "Uploading…"
              : t("upload") || "Upload"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
