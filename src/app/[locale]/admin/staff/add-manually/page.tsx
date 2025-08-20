"use client";

import { useEffect, useState, useTransition } from "react";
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

// optional toast (remove or swap if you use a different notifier)
import { toast } from "sonner";

type Option = { id: string; name: string };

const EMPTY_ROW: StaffRowInput = {
  name: "",
  departmentId: "",
  role: "STAFF", // keep uppercase to match Prisma enum
  staffId: "",
  email: "",
  phone: "",
  // experience undefined by default
  levelId: "",
};

const NONE = "__none__";

export default function AddStaffManuallyPage() {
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
        toast?.error?.("Failed to load departments and levels");
      } finally {
        if (active) setIsLoadingMeta(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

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
      toast?.error?.(first?.message ?? "Validation failed");
      return;
    }

    startTransition(async () => {
      const res = await createStaffBulk(rows);
      if (res.ok) {
        toast?.success?.(`Saved ${res.count} staff`);
        setRows([{ ...EMPTY_ROW }]);
      } else {
        toast?.error?.(res.detail ?? "Save failed");
      }
    });
  };

  return (
    <div className="mx-auto w-full max-w-screen-xl p-4">
      {/* Header / Actions */}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-xl font-semibold">Add Staff Manually</h1>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={addRow}>
            Add row
          </Button>
          <Button onClick={saveAll} disabled={isPending || isLoadingMeta}>
            {isPending ? "Saving..." : "Save all"}
          </Button>
        </div>
      </div>

      {/* Desktop / Tablet TABLE (md and up) */}
      <Card className="hidden md:block">
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-white shadow-sm">
              <tr className="text-left border-b">
                <th className="py-3 pl-4 pr-3">Name</th>
                <th className="py-3 pr-3">Department</th>
                <th className="py-3 pr-3">Role</th>
                <th className="py-3 pr-3">Staff ID</th>
                <th className="py-3 pr-3">Email</th>
                <th className="py-3 pr-3">Phone</th>
                <th className="py-3 pr-3">Experience (yrs)</th>
                <th className="py-3 pr-3">Level</th>
                <th className="py-3 pr-4"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={idx} className="border-b last:border-0 align-top">
                  {/* Name */}
                  <td className="py-3 pl-4 pr-3 min-w-[200px]">
                    <Input
                      value={r.name}
                      onChange={(e) => updateRow(idx, { name: e.target.value })}
                      placeholder="Full name"
                    />
                  </td>

                  {/* Department */}
                  <td className="py-3 pr-3 min-w-[220px]">
                    <Select
                      value={r.departmentId ?? ""}
                      onValueChange={(v) =>
                        updateRow(idx, { departmentId: v === NONE ? "" : v })
                      }
                      disabled={isLoadingMeta}
                    >
                      <SelectTrigger>
                        <SelectValue
                          placeholder={isLoadingMeta ? "Loading..." : "(None)"}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>(None)</SelectItem>
                        {deps.map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {d.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </td>

                  {/* Role */}
                  <td className="py-3 pr-3 min-w-[160px]">
                    <Select
                      value={r.role}
                      onValueChange={(v) => {
                        const ok = StaffRowSchema.pick({
                          role: true,
                        }).safeParse({
                          role: v,
                        });
                        if (ok.success) {
                          updateRow(idx, { role: v as StaffRowInput["role"] });
                        }
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="STAFF">Staff</SelectItem>
                        <SelectItem value="SCHEDULER">Scheduler</SelectItem>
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
                      placeholder="Internal ID (optional)"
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
                      placeholder="name@hospital.com"
                    />
                  </td>

                  {/* Phone */}
                  <td className="py-3 pr-3 min-w-[180px]">
                    <Input
                      value={r.phone ?? ""}
                      onChange={(e) =>
                        updateRow(idx, { phone: e.target.value })
                      }
                      placeholder="+60..."
                    />
                  </td>

                  {/* Experience */}
                  <td className="py-3 pr-3 min-w-[160px]">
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
                      placeholder="0"
                    />
                  </td>

                  {/* Level */}
                  <td className="py-3 pr-3 min-w-[220px]">
                    <Select
                      value={r.levelId ?? ""}
                      onValueChange={(v) =>
                        updateRow(idx, { levelId: v === NONE ? "" : v })
                      }
                      disabled={isLoadingMeta}
                    >
                      <SelectTrigger>
                        <SelectValue
                          placeholder={isLoadingMeta ? "Loading..." : "(None)"}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>(None)</SelectItem>
                        {levels.map((l) => (
                          <SelectItem key={l.id} value={l.id}>
                            {l.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </td>

                  {/* Remove */}
                  <td className="py-3 pr-4">
                    <Button
                      variant="ghost"
                      onClick={() => removeRow(idx)}
                      disabled={rows.length === 1}
                    >
                      Remove
                    </Button>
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
              <span className="font-medium">Row {idx + 1}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => removeRow(idx)}
                disabled={rows.length === 1}
              >
                Remove
              </Button>
            </div>

            {/* Use a responsive grid to make fields align nicely on wider phones */}
            <div className="grid grid-cols-1 gap-3">
              <Input
                value={r.name}
                onChange={(e) => updateRow(idx, { name: e.target.value })}
                placeholder="Full name"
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
                <SelectTrigger>
                  <SelectValue placeholder="Role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="STAFF">Staff</SelectItem>
                  <SelectItem value="SCHEDULER">Scheduler</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={r.departmentId ?? ""}
                onValueChange={(v) =>
                  updateRow(idx, { departmentId: v === NONE ? "" : v })
                }
                disabled={isLoadingMeta}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      isLoadingMeta ? "Loading..." : "Department (optional)"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>(None)</SelectItem>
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
                placeholder="Internal ID (optional)"
              />

              <Input
                type="email"
                value={r.email}
                onChange={(e) => updateRow(idx, { email: e.target.value })}
                placeholder="name@hospital.com"
              />

              <Input
                value={r.phone ?? ""}
                onChange={(e) => updateRow(idx, { phone: e.target.value })}
                placeholder="+60..."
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
                placeholder="Experience (yrs)"
              />

              <Select
                value={r.levelId ?? ""}
                onValueChange={(v) =>
                  updateRow(idx, { levelId: v === NONE ? "" : v })
                }
                disabled={isLoadingMeta}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      isLoadingMeta ? "Loading..." : "Level (optional)"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>(None)</SelectItem>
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
            Add row
          </Button>
          <Button
            className="flex-1"
            onClick={saveAll}
            disabled={isPending || isLoadingMeta}
          >
            {isPending ? "Saving..." : "Save all"}
          </Button>
        </div>
      </div>
    </div>
  );
}
