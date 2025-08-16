// app/[locale]/admin/settings/page.tsx
import { useTranslations } from "next-intl";
import Link from "next/link";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";

export default function SettingsPage() {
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
    {
      key: "shiftTypes",
      href: "/admin/manage-hospital/shift-types",
    },
  ] as const;

  return (
    <div className="px-4 sm:px-8 md:px-16 lg:px-32 xl:px-40 space-y-8">
      <h1 className="text-3xl font-bold">{t("title")}</h1>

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
