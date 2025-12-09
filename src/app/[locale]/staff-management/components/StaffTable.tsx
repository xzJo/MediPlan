// app/[locale]/staff-management/components/StaffTable.tsx
"use client";

import React from "react";
import { StaffItem, Option, EditRow } from "../types";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { MoreHorizontal } from "lucide-react";
import { NONE } from "../constants";

interface StaffTableProps {
  items: StaffItem[];
  selected: Set<string>;
  toggleRowSelect: (id: string, checked: boolean) => void;
  allSelected: boolean;
  toggleAll: (checked: boolean) => void;
  isEditing: boolean;
  editMap: Record<string, EditRow>;
  updateEdit: (id: string, patch: Partial<EditRow>) => void;
  deps: Option[];
  levels: Option[];
  metaLoading: boolean;
  beginEdit: (ids?: string[]) => void;
  inviteOne: (id: string) => void;
  askDelete: (ids: string[]) => void;
  showInvite: boolean;
  t: (key: string) => string;
}

export function StaffTable({
  items,
  selected,
  toggleRowSelect,
  allSelected,
  toggleAll,
  isEditing,
  editMap,
  updateEdit,
  deps,
  levels,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  metaLoading,
  beginEdit,
  inviteOne,
  askDelete,
  showInvite,
  t,
}: StaffTableProps) {
  return (
    <Card className="md:block lg:block w-full">
      <CardContent className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-white">
            <tr className="text-left border-b">
              <th className="py-2 pl-4 pr-3 w-10">
                <Checkbox
                  checked={
                    allSelected
                      ? true
                      : selected.size > 0
                      ? "indeterminate"
                      : false
                  }
                  onCheckedChange={toggleAll}
                  aria-label={t("selectAll")}
                />
              </th>
              <th className="py-2 pr-3">{t("table.name")}</th>
              <th className="py-2 pr-3">{t("table.department")}</th>
              <th className="py-2 pr-3">{t("table.role")}</th>
              <th className="py-2 pr-3">{t("table.staffId")}</th>
              <th className="py-2 pr-3">{t("table.email")}</th>
              <th className="py-2 pr-3">{t("table.phone")}</th>
              <th className="py-2 pr-3">{t("table.experience")}</th>
              <th className="py-2 pr-3">{t("table.level")}</th>
              <th className="py-2 pr-4 w-8"></th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr className="border-b last:border-0">
                <td
                  colSpan={10}
                  className="py-2 text-center text-muted-foreground"
                >
                  {t("empty")}
                </td>
              </tr>
            ) : (
              items.map((r) => {
                const isRowEditing = isEditing && !!editMap[r.id];
                const editing = editMap[r.id];

                return (
                  <tr
                    key={r.id}
                    className="border-b last:border-0 align-center"
                  >
                    {/* Select box */}
                    <td className="py-2 pl-4 pr-3">
                      <Checkbox
                        checked={!!selected.has(r.id)}
                        onCheckedChange={(ck) => toggleRowSelect(r.id, !!ck)}
                        aria-label={t("selectRow")}
                        disabled={isEditing}
                      />
                    </td>

                    {/* Name */}
                    <td className="py-2 pr-3 min-w-[200px]">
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
                    </td>

                    {/* Department */}
                    <td className="py-2 pr-3 min-w-[200px]">
                      {isRowEditing ? (
                        <Select
                          value={editing.departmentId || undefined}
                          onValueChange={(v) =>
                            updateEdit(r.id, { departmentId: v || "" })
                          }
                          disabled={false}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder={t("table.department")} />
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
                      ) : (
                        r.departmentName || "—"
                      )}
                    </td>

                    {/* Role */}
                    <td className="py-2 pr-3 min-w-[140px]">
                      {isRowEditing ? (
                        <Select
                          value={editing.role}
                          onValueChange={(v) =>
                            updateEdit(r.id, {
                              role: v as "STAFF" | "SCHEDULER",
                            })
                          }
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="w-[var(--radix-select-trigger-width)]">
                            <SelectItem value="STAFF">
                              {t("role.STAFF")}
                            </SelectItem>
                            <SelectItem value="SCHEDULER">
                              {t("role.SCHEDULER")}
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      ) : (
                        t(`role.${r.role}`)
                      )}
                    </td>

                    {/* Staff ID */}
                    <td className="py-2 pr-3 min-w-[140px]">
                      {isRowEditing ? (
                        <Input
                          value={editing.staffId}
                          onChange={(e) =>
                            updateEdit(r.id, { staffId: e.target.value })
                          }
                          placeholder={t("table.staffId")}
                        />
                      ) : (
                        r.staffId || "—"
                      )}
                    </td>

                    {/* Email */}
                    <td className="py-2 pr-3 min-w-[220px]">
                      {isRowEditing ? (
                        <Input
                          type="email"
                          value={editing.email}
                          onChange={(e) =>
                            updateEdit(r.id, { email: e.target.value })
                          }
                          placeholder={t("table.email")}
                        />
                      ) : (
                        <a
                          href={`mailto:${r.email}`}
                          className="underline underline-offset-2"
                        >
                          {r.email}
                        </a>
                      )}
                    </td>

                    {/* Phone */}
                    <td className="py-2 pr-3 min-w-[140px]">
                      {isRowEditing ? (
                        <Input
                          value={editing.phone || ""}
                          onChange={(e) =>
                            updateEdit(r.id, { phone: e.target.value })
                          }
                          placeholder={t("table.phone")}
                        />
                      ) : (
                        r.phone || "—"
                      )}
                    </td>

                    {/* Experience */}
                    <td className="py-2 pr-3 min-w-[100px]">
                      {isRowEditing ? (
                        <Input
                          type="number"
                          step="0.1"
                          value={editing.experience ?? ""}
                          onChange={(e) =>
                            updateEdit(r.id, {
                              experience:
                                e.target.value === ""
                                  ? ""
                                  : Number(e.target.value),
                            })
                          }
                          placeholder={t("table.experience")}
                        />
                      ) : typeof r.experience === "number" ? (
                        r.experience
                      ) : (
                        "—"
                      )}
                    </td>

                    {/* Level */}
                    <td className="py-2 pr-3 min-w-[200px]">
                      {isRowEditing ? (
                        <Select
                          value={editing.levelId || undefined}
                          onValueChange={(v) =>
                            updateEdit(r.id, { levelId: v || "" })
                          }
                          disabled={false}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder={t("table.level")} />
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
                      ) : (
                        r.levelName || "—"
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-2 pr-4">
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
                          {showInvite && (
                            <DropdownMenuItem onClick={() => inviteOne(r.id)}>
                              {t("actions.invite")}
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            onClick={() => askDelete([r.id])}
                            className="text-destructive focus:text-destructive"
                          >
                            {t("actions.delete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
