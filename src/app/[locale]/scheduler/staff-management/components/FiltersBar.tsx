// app/[locale]/staff-management/components/FiltersBar.tsx
// Filters bar include a search bar, departments filter, roles filter and level filter
"use client";

import React from "react";
import { Option } from "../types";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ALL } from "../constants";

interface FiltersBarProps {
  query: string;
  setQuery: (q: string) => void;
  deptFilter: string | null;
  setDeptFilter: (id: string | null) => void;
  roleFilter: "STAFF" | "SCHEDULER" | null;
  setRoleFilter: (role: "STAFF" | "SCHEDULER" | null) => void;
  levelFilter: string | null;
  setLevelFilter: (id: string | null) => void;
  departments: Option[];
  levels: Option[];
  t: (key: string) => string;
}

export function FiltersBar({
  query,
  setQuery,
  deptFilter,
  setDeptFilter,
  roleFilter,
  setRoleFilter,
  levelFilter,
  setLevelFilter,
  departments,
  levels,
  t,
}: FiltersBarProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 flex-1 min-w-0 md:pr-6">
      {/* Search bar */}
      <Input
        type="text"
        placeholder={t("search")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="w-full sm:flex-1 min-w-0"
      />

      {/* Department filter */}
      <Select
        value={deptFilter ?? undefined}
        onValueChange={(v) => setDeptFilter(v === ALL ? null : v)}
      >
        <SelectTrigger className="w-full sm:w-auto md:min-w-[12rem]">
          <SelectValue placeholder={t("filters.department")} />
        </SelectTrigger>
        <SelectContent className="w-[var(--radix-select-trigger-width)]">
          <SelectItem value={ALL}>{t("filters.allDepartments")}</SelectItem>
          {departments.map((d) => (
            <SelectItem key={d.id} value={d.id}>
              {d.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Role filter */}
      <Select
        value={roleFilter ?? undefined}
        onValueChange={(v) =>
          setRoleFilter(v === ALL ? null : (v as "STAFF" | "SCHEDULER"))
        }
      >
        <SelectTrigger className="w-full sm:w-auto md:min-w-[10rem]">
          <SelectValue placeholder={t("filters.role")} />
        </SelectTrigger>
        <SelectContent className="w-[var(--radix-select-trigger-width)]">
          <SelectItem value={ALL}>{t("filters.allRoles")}</SelectItem>
          <SelectItem value="STAFF">{t("role.STAFF")}</SelectItem>
          <SelectItem value="SCHEDULER">{t("role.SCHEDULER")}</SelectItem>
        </SelectContent>
      </Select>

      {/* Level filter */}
      <Select
        value={levelFilter ?? undefined}
        onValueChange={(v) => setLevelFilter(v === ALL ? null : v)}
      >
        <SelectTrigger className="w-full sm:w-auto md:min-w-[12rem]">
          <SelectValue placeholder={t("filters.level")} />
        </SelectTrigger>
        <SelectContent className="w-[var(--radix-select-trigger-width)]">
          <SelectItem value={ALL}>{t("filters.allLevels")}</SelectItem>
          {levels.map((l) => (
            <SelectItem key={l.id} value={l.id}>
              {l.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
