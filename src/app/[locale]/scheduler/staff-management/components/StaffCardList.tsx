// app/[locale]/staff-management/components/StaffCardList.tsx
"use client";

import React from "react";
import { StaffItem, Option, EditRow } from "../types";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { MoreHorizontal } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { NONE } from "../constants";

interface StaffCardListProps {
  items: StaffItem[];
  selected: Set<string>;
  toggleRowSelect: (id: string, checked: boolean) => void;
  isEditing: boolean;
  editMap: Record<string, EditRow>;
  updateEdit: (id: string, patch: Partial<EditRow>) => void;
  deps: Option[];
  levels: Option[];
  metaLoading: boolean;
  beginEdit: (ids?: string[]) => void;
  inviteOne: (id: string) => void;
  askDelete: (ids: string[]) => void;
  t: (key: string) => string;
}

export function StaffCardList({
  items,
  selected,
  toggleRowSelect,
  isEditing,
  editMap,
  updateEdit,
  deps,
  levels,
  metaLoading,
  beginEdit,
  inviteOne,
  askDelete,
  t,
}: StaffCardListProps) {
  return (
    <div className="md:hidden space-y-3">
      {items.length === 0 ? (
        <Card className="p-3 text-center text-muted-foreground">
          {t("empty")}
        </Card>
      ) : (
        items.map((r) => {
          const isRowEditing = isEditing && !!editMap[r.id];
          const editing = editMap[r.id];

          return (
            <Card key={r.id} className="p-3">
              {/* Top: checkbox + name + menu */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Checkbox
                    checked={!!selected.has(r.id)}
                    onCheckedChange={(ck) => toggleRowSelect(r.id, !!ck)}
                    aria-label={t("selectRow")}
                    disabled={isEditing}
                  />
                  <div className="font-medium">
                    {isRowEditing ? (
                      <Input
                        value={editing.name}
                        onChange={(e) =>
                          updateEdit(r.id, { name: e.target.value })
                        }
                        placeholder={t("table.name")}
                      />
                    ) : (
                      r.name || "—"
                    )}
                  </div>
                </div>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("moreActions")}
                      disabled={isEditing}
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => beginEdit([r.id])}>
                      {t("actions.edit")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => inviteOne(r.id)}>
                      {t("actions.invite")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => askDelete([r.id])}
                      className="text-destructive focus:text-destructive"
                    >
                      {t("actions.delete")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Body: details (view vs edit) */}
              {!isRowEditing ? (
                <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                  <div className="text-muted-foreground">
                    {t("table.department")}
                  </div>
                  <div>{r.departmentName || "—"}</div>

                  <div className="text-muted-foreground">{t("table.role")}</div>
                  <div>{t(`role.${r.role}`)}</div>

                  <div className="text-muted-foreground">
                    {t("table.staffId")}
                  </div>
                  <div>{r.staffId || "—"}</div>

                  <div className="text-muted-foreground">
                    {t("table.email")}
                  </div>
                  <div className="truncate">
                    <a
                      href={`mailto:${r.email}`}
                      className="underline underline-offset-2"
                    >
                      {r.email}
                    </a>
                  </div>

                  <div className="text-muted-foreground">
                    {t("table.phone")}
                  </div>
                  <div>{r.phone || "—"}</div>

                  <div className="text-muted-foreground">
                    {t("table.experience")}
                  </div>
                  <div>
                    {typeof r.experience === "number" ? r.experience : "—"}
                  </div>

                  <div className="text-muted-foreground">
                    {t("table.level")}
                  </div>
                  <div>{r.levelName || "—"}</div>
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-1 gap-2">
                  {/* Department */}
                  <Select
                    value={editing.departmentId || undefined}
                    onValueChange={(v) =>
                      updateEdit(r.id, { departmentId: v === NONE ? "" : v })
                    }
                    disabled={metaLoading}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue
                        placeholder={
                          metaLoading ? t("loading") : t("table.department")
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

                  {/* Role */}
                  <Select
                    value={editing.role}
                    onValueChange={(v) =>
                      updateEdit(r.id, { role: v as EditRow["role"] })
                    }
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

                  {/* Staff ID / Email / Phone / Exp / Level */}
                  <Input
                    value={editing.staffId}
                    onChange={(e) =>
                      updateEdit(r.id, { staffId: e.target.value })
                    }
                    placeholder={t("table.staffId")}
                  />
                  <Input
                    type="email"
                    value={editing.email}
                    onChange={(e) =>
                      updateEdit(r.id, { email: e.target.value })
                    }
                    placeholder={t("table.email")}
                  />
                  <Input
                    value={editing.phone}
                    onChange={(e) =>
                      updateEdit(r.id, { phone: e.target.value })
                    }
                    placeholder={t("table.phone")}
                  />
                  <Input
                    type="number"
                    step="0.1"
                    value={
                      typeof editing.experience === "number"
                        ? String(editing.experience)
                        : editing.experience ?? ""
                    }
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      updateEdit(r.id, {
                        experience:
                          val === ""
                            ? ""
                            : Number.isFinite(Number(val))
                            ? Number(val)
                            : "",
                      });
                    }}
                    placeholder={t("table.experience")}
                  />
                  <Select
                    value={editing.levelId || undefined}
                    onValueChange={(v) =>
                      updateEdit(r.id, { levelId: v === NONE ? "" : v })
                    }
                    disabled={metaLoading}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue
                        placeholder={
                          metaLoading ? t("loading") : t("table.level")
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
                </div>
              )}
            </Card>
          );
        })
      )}
    </div>
  );
}
