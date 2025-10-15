"use client";

import { useTranslations } from "next-intl";
import type { AppError } from "@/types/error";

export default function ErrorText({ err }: { err: AppError | null }) {
  const t = useTranslations("Errors");
  if (!err) return null;
  return <span>{t(err.code, err.values)}</span>;
}
