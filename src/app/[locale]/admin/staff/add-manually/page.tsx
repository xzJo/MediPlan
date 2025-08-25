// app/[locale]/admin/staff/add-manually/page.tsx

"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import {
  StaffRowSchema,
  StaffBulkSchema,
  type StaffRowInput,
} from "../_shared/schema";
import { fetchDepartmentsAndLevels, createStaffBulk } from "./action";

// shadcn/ui
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";

type Option = { id: string; name: string };

const EMPTY_ROW: StaffRowInput = {
  name: "",
  departmentId: "",
  role: "STAFF", // keep uppercase to match Prisma enum
  staffId: "",
  email: "",
  phone: "",
  levelId: "",
  // experience undefined by default
};

const NONE = "__none__";

export default function AddStaffManuallyPage() {
  const t = useTranslations("AddStaffManually");
  const [deps, setDeps] = useState<Option[]>([]);
  const [levels, setLevels] = useState<Option[]>([]);
  const [rows, setRows] = useState<StaffRowInput[]>([{ ...EMPTY_ROW }]);
  const [isPending, startTransition] = useTransition();
  const [isLoadingMeta, setIsLoadingMeta] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { departments, levels } = await fetchDepartmentsAndLevels();
        if (!active) return;
        setDeps(departments);
        setLevels(levels);
      } catch (err) {
        console.error(err);
        toast.error(t("toasts.loadFailed"));
      } finally {
        if (active) setIsLoadingMeta(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [t]);

  const updateRow = (idx: number, patch: Partial<StaffRowInput>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const addRow = () => setRows((prev) => [...prev, { ...EMPTY_ROW }]);

  const removeRow = (idx: number) => {
    setRows((prev) =>
      prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev
    );
  };

  const saveAll = () => {
    const parsed = StaffBulkSchema.safeParse(rows);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      const key = first?.message;
      const msg =
        key && key.startsWith("validation.")
          ? t(key)
          : t("toasts.validationFailed");
      toast.error(msg);
      return;
    }

    startTransition(async () => {
      const res = await createStaffBulk(rows);
      if (res.ok) {
        toast.success(t("toasts.saved", { count: res.count }));
        setRows([{ ...EMPTY_ROW }]);
      } else {
        toast.error(res.detail ?? t("toasts.saveFailed"));
      }
    });
  };

  return (
    <div className="w-full p-4 lg:max-w-xxl lg:mx-0">
      {/* Header / Actions */}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={addRow}>
            {t("actions.addRow")}
          </Button>
          <Button onClick={saveAll} disabled={isPending || isLoadingMeta}>
            {isPending ? t("actions.saving") : t("actions.saveAll")}
          </Button>
        </div>
      </div>

      {/* Desktop / Tablet TABLE (md and up) */}
      <Card className="hidden md:block w-full">
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-white">
              <tr className="text-left border-b">
                <th className="py-3 pl-2 pr-2"></th>
                <th className="py-3 pr-3">{t("table.name")}</th>
                <th className="py-3 pr-3">{t("table.email")}</th>
                <th className="py-3 pr-3">{t("table.department")}</th>
                <th className="py-3 pr-3">{t("table.role")}</th>
                <th className="py-3 pr-3">{t("table.staffId")}</th>
                <th className="py-3 pr-3">{t("table.phone")}</th>
                <th className="py-3 pr-3">{t("table.experience")}</th>
                <th className="py-3 pr-3">{t("table.level")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={idx} className="border-b last:border-0 align-top">
                  {/* Remove */}
                  <td className="py-3 pl-2 pr-2">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => removeRow(idx)}
                      disabled={rows.length === 1}
                      aria-label={t("table.remove")}
                      title={t("table.remove")}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span className="sr-only">{t("table.remove")}</span>
                    </Button>
                  </td>

                  {/* Name */}
                  <td className="py-3 pr-3 min-w-[200px]">
                    <Input
                      value={r.name}
                      onChange={(e) => updateRow(idx, { name: e.target.value })}
                      placeholder={t("placeholders.fullName")}
                    />
                  </td>

                  {/* Email */}
                  <td className="py-3 pr-3 min-w-[240px]">
                    <Input
                      type="email"
                      value={r.email}
                      onChange={(e) =>
                        updateRow(idx, { email: e.target.value })
                      }
                      placeholder={t("placeholders.email")}
                    />
                  </td>

                  {/* Department */}
                  <td className="py-3 pr-3 min-w-[220px]">
                    <Select
                      value={r.departmentId || undefined}
                      onValueChange={(v) =>
                        updateRow(idx, { departmentId: v === NONE ? "" : v })
                      }
                      disabled={isLoadingMeta}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue
                          placeholder={
                            isLoadingMeta
                              ? t("placeholders.loading")
                              : t("placeholders.departmentOptional")
                          }
                        />
                      </SelectTrigger>
                      <SelectContent className="w-[var(--radix-select-trigger-width)]">
                        <SelectItem value={NONE}>
                          {t("placeholders.none")}
                        </SelectItem>
                        {deps.map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {d.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </td>

                  {/* Role */}
                  <td className="py-3 pr-3 min-w-[140px]">
                    <Select
                      value={r.role}
                      onValueChange={(v) => {
                        const ok = StaffRowSchema.pick({
                          role: true,
                        }).safeParse({ role: v });
                        if (ok.success) {
                          updateRow(idx, { role: v as StaffRowInput["role"] });
                        }
                      }}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="w-[var(--radix-select-trigger-width)]">
                        <SelectItem value="STAFF">{t("role.STAFF")}</SelectItem>
                        <SelectItem value="SCHEDULER">
                          {t("role.SCHEDULER")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </td>

                  {/* Staff ID */}
                  <td className="py-3 pr-3 min-w-[180px]">
                    <Input
                      value={r.staffId ?? ""}
                      onChange={(e) =>
                        updateRow(idx, { staffId: e.target.value })
                      }
                      placeholder={t("placeholders.internalId")}
                    />
                  </td>

                  {/* Phone */}
                  <td className="py-3 pr-3 min-w-[140px]">
                    <Input
                      value={r.phone ?? ""}
                      onChange={(e) =>
                        updateRow(idx, { phone: e.target.value })
                      }
                      placeholder={t("placeholders.phone")}
                    />
                  </td>

                  {/* Experience */}
                  <td className="py-3 pr-3 min-w-[120px]">
                    <Input
                      type="number"
                      step="0.1"
                      value={
                        typeof r.experience === "number"
                          ? String(r.experience)
                          : ""
                      }
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        updateRow(idx, {
                          experience:
                            val === ""
                              ? undefined
                              : Number.isFinite(Number(val))
                                ? Number(val)
                                : undefined,
                        });
                      }}
                      placeholder={t("placeholders.experience")}
                    />
                  </td>

                  {/* Level */}
                  <td className="py-3 pr-3 min-w-[120px]">
                    <Select
                      value={r.levelId || undefined}
                      onValueChange={(v) =>
                        updateRow(idx, { levelId: v === NONE ? "" : v })
                      }
                      disabled={isLoadingMeta}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue
                          placeholder={
                            isLoadingMeta
                              ? t("placeholders.loading")
                              : t("placeholders.levelOptional")
                          }
                        />
                      </SelectTrigger>
                      <SelectContent className="w-[var(--radix-select-trigger-width)]">
                        <SelectItem value={NONE}>
                          {t("placeholders.none")}
                        </SelectItem>
                        {levels.map((l) => (
                          <SelectItem key={l.id} value={l.id}>
                            {l.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Mobile CARDS (below md) */}
      <div className="md:hidden space-y-3">
        {rows.map((r, idx) => (
          <Card key={idx} className="p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-medium">
                {t("mobile.row", { index: idx + 1 })}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => removeRow(idx)}
                disabled={rows.length === 1}
              >
                {t("table.remove")}
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-3">
              <Input
                value={r.name}
                onChange={(e) => updateRow(idx, { name: e.target.value })}
                placeholder={t("placeholders.fullName")}
              />

              <Select
                value={r.role}
                onValueChange={(v) => {
                  const ok = StaffRowSchema.pick({ role: true }).safeParse({
                    role: v,
                  });
                  if (ok.success) {
                    updateRow(idx, { role: v as StaffRowInput["role"] });
                  }
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={t("table.role")} />
                </SelectTrigger>
                <SelectContent className="w-[var(--radix-select-trigger-width)]">
                  <SelectItem value="STAFF">{t("role.STAFF")}</SelectItem>
                  <SelectItem value="SCHEDULER">
                    {t("role.SCHEDULER")}
                  </SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={r.departmentId ?? ""}
                onValueChange={(v) =>
                  updateRow(idx, { departmentId: v === NONE ? "" : v })
                }
                disabled={isLoadingMeta}
              >
                <SelectTrigger className="w-full">
                  <SelectValue
                    placeholder={
                      isLoadingMeta
                        ? t("placeholders.loading")
                        : t("placeholders.departmentOptional")
                    }
                  />
                </SelectTrigger>
                <SelectContent className="w-[var(--radix-select-trigger-width)]">
                  {deps.length === 0 && (
                    <SelectItem value={NONE}>
                      {t("placeholders.none")}
                    </SelectItem>
                  )}
                  {deps.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Input
                value={r.staffId ?? ""}
                onChange={(e) => updateRow(idx, { staffId: e.target.value })}
                placeholder={t("placeholders.internalId")}
              />

              <Input
                type="email"
                value={r.email}
                onChange={(e) => updateRow(idx, { email: e.target.value })}
                placeholder={t("placeholders.email")}
              />

              <Input
                value={r.phone ?? ""}
                onChange={(e) => updateRow(idx, { phone: e.target.value })}
                placeholder={t("placeholders.phone")}
              />

              <Input
                type="number"
                step="0.1"
                value={
                  typeof r.experience === "number" ? String(r.experience) : ""
                }
                onChange={(e) => {
                  const val = e.target.value.trim();
                  updateRow(idx, {
                    experience:
                      val === ""
                        ? undefined
                        : Number.isFinite(Number(val))
                          ? Number(val)
                          : undefined,
                  });
                }}
                placeholder={t("table.experience")}
              />

              <Select
                value={r.levelId ?? ""}
                onValueChange={(v) =>
                  updateRow(idx, { levelId: v === NONE ? "" : v })
                }
                disabled={isLoadingMeta}
              >
                <SelectTrigger className="w-full">
                  <SelectValue
                    placeholder={
                      isLoadingMeta
                        ? t("placeholders.loading")
                        : t("placeholders.levelOptional")
                    }
                  />
                </SelectTrigger>
                <SelectContent className="w-[var(--radix-select-trigger-width)]">
                  {deps.length === 0 && (
                    <SelectItem value={NONE}>
                      {t("placeholders.none")}
                    </SelectItem>
                  )}
                  {levels.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </Card>
        ))}

        {/* Mobile action bar */}
        <div className="sticky bottom-3 z-10 mt-2 flex gap-2">
          <Button className="flex-1" variant="secondary" onClick={addRow}>
            {t("actions.addRow")}
          </Button>
          <Button
            className="flex-1"
            onClick={saveAll}
            disabled={isPending || isLoadingMeta}
          >
            {isPending ? t("actions.saving") : t("actions.saveAll")}
          </Button>
        </div>
      </div>
    </div>
  );
}
