// app/[locale]/admin/manage-hospital/ManageHospitalClient.tsx
"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";

export default function ManageHospitalClient() {
  const t = useTranslations("ManageHospital");

  const options = [
    {
      key: "departments",
      href: "/admin/manage-hospital/departments",
    },
    {
      key: "levels",
      href: "/admin/manage-hospital/levels",
    },
  ] as const;

  return (
    <div className="w-full lg:max-w-xxl lg:mx-0">
      <h1 className="text-2xl font-bold mb-4">{t("title")}</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {options.map((opt) => (
          <Link key={opt.key} href={opt.href}>
            <Card className="cursor-pointer hover:shadow-md transition-shadow">
              <CardHeader>
                <CardTitle>{t(`options.${opt.key}.title`)}</CardTitle>
                <CardDescription>
                  {t(`options.${opt.key}.description`)}
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
