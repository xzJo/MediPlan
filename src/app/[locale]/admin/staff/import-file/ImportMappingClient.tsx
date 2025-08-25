"use client";

import { useEffect, useMemo, useState } from "react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

// ---------- Types ----------
type Option = { id: string; name: string };

const ALLOWED_ROLES = ["STAFF", "SCHEDULER"] as const;
type AllowedRole = (typeof ALLOWED_ROLES)[number];

const TARGET_FIELDS = [
  { value: "name", label: "Name" },
  { value: "department", label: "Department" }, // by name
  { value: "departmentId", label: "Department ID" }, // by ID
  { value: "role", label: "Role" }, // STAFF / SCHEDULER
  { value: "staffId", label: "Staff ID" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "experience", label: "Experience (years)" },
  { value: "level", label: "Level" }, // by name
  { value: "levelId", label: "Level ID" }, // by ID
  { value: "__skip__", label: "Select field" }, // default/unassigned (UI avoids "ignore")
] as const;

type TargetField = (typeof TARGET_FIELDS)[number]["value"];

type Props = {
  signedUrl: string;
  fileExt: ".csv" | ".xls" | ".xlsx" | "";
  departments: Option[];
  levels: Option[];
};

type Column = {
  index: number; // 0-based file column index
  sample: string[]; // preview values
};

type ResolvePayload = {
  department?: Record<
    string,
    { type: "existing"; id: string } | { type: "new"; name: string }
  >;
  level?: Record<
    string,
    { type: "existing"; id: string } | { type: "new"; name: string }
  >;
  role?: Record<string, AllowedRole>;
};

// ---------- Helpers ----------
const safeString = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "string") return v;
  try {
    return String(v);
  } catch {
    return "";
  }
};

const renderCell = (v: unknown) => {
  if (v == null || v === "") return "—";
  const s = safeString(v);
  return <span className="break-all line-clamp-3">{s}</span>;
};

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

const indexByNorm = (opts: Option[]) => {
  const map = new Map<string, Option>();
  opts.forEach((o) => map.set(norm(o.name), o));
  return map;
};

const colLabel = (i: number) => {
  // Excel-like: A, B, ..., Z, AA, AB...
  let n = i;
  let s = "";
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return `Column ${s}`;
};

// ---------- Component ----------
export default function ImportMappingClient({
  signedUrl,
  fileExt,
  departments,
  levels,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<string[][]>([]);
  const [columns, setColumns] = useState<Column[]>([]);
  const [mapping, setMapping] = useState<Record<number, TargetField>>({}); // colIndex -> field

  // Reconcile dialog state
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [unknownDepartments, setUnknownDepartments] = useState<string[]>([]);
  const [unknownLevels, setUnknownLevels] = useState<string[]>([]);
  const [unknownRoles, setUnknownRoles] = useState<string[]>([]);
  const [deptChoice, setDeptChoice] = useState<
    Record<string, { mode: "existing" | "new"; id?: string }>
  >({});
  const [levelChoice, setLevelChoice] = useState<
    Record<string, { mode: "existing" | "new"; id?: string }>
  >({});
  const [roleChoice, setRoleChoice] = useState<Record<string, AllowedRole>>({});
  const [isSaving, setIsSaving] = useState(false);

  // Results dialog (per-row reasons)
  const [resultsOpen, setResultsOpen] = useState(false);
  const [results, setResults] = useState<{
    inserted: number;
    skippedDetails: {
      index: number;
      email?: string | null;
      staffId?: string | null;
      phone?: string | null;
      reasons: string[];
    }[];
  } | null>(null);

  const deptIndex = useMemo(() => indexByNorm(departments), [departments]);
  const levelIndex = useMemo(() => indexByNorm(levels), [levels]);

  // Load & parse WITHOUT using first row as header
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        const res = await fetch(signedUrl);
        if (!res.ok) throw new Error("Failed to download uploaded file");
        const buf = await res.arrayBuffer();

        let matrix: string[][];

        if (fileExt === ".csv" || fileExt === "") {
          const text = new TextDecoder("utf-8").decode(new Uint8Array(buf));
          const parsed = Papa.parse<string[]>(text, {
            header: false, // treat first row as data
            skipEmptyLines: true,
          });
          if (parsed.errors?.length) {
            console.warn("CSV parse errors:", parsed.errors);
          }
          matrix = (parsed.data || []).map((row) => row.map(safeString));
        } else {
          const wb = XLSX.read(buf, { type: "array" });
          const sheet = wb.Sheets[wb.SheetNames[0]];
          const aoa = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, {
            header: 1,
            defval: "",
            raw: false,
          }) as (string | number)[][];
          matrix = aoa.map((row) => row.map(safeString));
        }

        // drop fully-empty rows
        matrix = matrix.filter((r) => r.some((cell) => cell.trim() !== ""));

        if (!alive) return;

        const colCount = matrix.reduce((max, r) => Math.max(max, r.length), 0);
        const cols: Column[] = Array.from({ length: colCount }, (_, i) => ({
          index: i,
          sample: matrix.slice(0, 5).map((r) => safeString(r[i])),
        }));

        setRows(matrix);
        setColumns(cols);
      } catch (e: unknown) {
        toast.error(e instanceof Error ? e.message : "Failed to load file");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [signedUrl, fileExt]);

  // Column & row removal
  const dropColumn = (colIndex: number) => {
    setColumns((prev) => prev.filter((c) => c.index !== colIndex));
    setMapping((prev) => {
      const next = { ...prev };
      delete next[colIndex];
      return next;
    });
  };
  const dropRow = (rowIndex: number) => {
    setRows((prev) => prev.filter((_, i) => i !== rowIndex));
  };

  // Ensure unique mapping (no two columns map to same target, except __skip__)
  const setFieldFor = (colIndex: number, target: TargetField) => {
    setMapping((prev) => {
      const next = { ...prev, [colIndex]: target };
      if (target !== "__skip__") {
        Object.entries(next).forEach(([k, v]) => {
          const kNum = Number(k);
          if (kNum !== colIndex && v === target) next[kNum] = "__skip__";
        });
      }
      return next;
    });
  };

  // helper to humanize reasons
  function reasonText(reasons: string[]) {
    const map: Record<string, string> = {
      missing_required: "Missing required fields (name or email)",
      duplicate_in_file_email: "Duplicate email in uploaded file",
      duplicate_in_file_staffId: "Duplicate staff ID in uploaded file",
      duplicate_in_file_phone: "Duplicate phone number in uploaded file",
      existing_email: "Email already exists in staff list",
      existing_staffId: "Staff ID already exists in staff list",
      existing_phone: "Phone number already exists in staff list",
    };
    return reasons.map((r) => map[r] ?? r).join("; ");
  }

  // Server commit
  async function commitToServer(resolve?: ResolvePayload) {
    if (!Object.values(mapping).some((v) => v && v !== "__skip__")) {
      toast.error("Please map at least one column");
      return;
    }
    setIsSaving(true);
    try {
      const res = await fetch("/api/imports/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows,
          mapping,
          resolve: resolve ?? {},
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        // Friendly message for 409 (conflict/duplicates) or generic error
        const msg =
          data?.error ||
          (res.status === 409
            ? "Some values already exist and were not imported."
            : "Import failed");
        toast.error(msg);
        return;
      }

      // Prefer new API shape (with per-row details)
      const inserted: number = Number(data?.inserted ?? 0);
      const skippedDetails: {
        index: number;
        email?: string | null;
        staffId?: string | null;
        phone?: string | null;
        reasons: string[];
      }[] = Array.isArray(data?.skippedDetails) ? data.skippedDetails : [];

      if (skippedDetails.length > 0) {
        // Open results dialog with row-by-row reasons
        setResults({ inserted, skippedDetails });
        setResultsOpen(true);
      }

      // Build a friendly toast message
      if (skippedDetails.length > 0 && inserted === 0) {
        toast.error("No new staff records added. See details.");
      } else if (skippedDetails.length > 0 && inserted > 0) {
        toast.success(`Added ${inserted} staff. Some rows were skipped.`);
      } else if (inserted > 0) {
        toast.success(`Added ${inserted} staff`);
      } else {
        // Backward-compat: if the API returns old summary fields
        const skippedExisting = Number(data?.skippedExisting ?? 0);
        const duplicateInFile = Number(data?.duplicateInFile ?? 0);
        const parts: string[] = [];
        if (inserted > 0) parts.push(`Added ${inserted} staff`);
        if (skippedExisting > 0) {
          parts.push(
            `${skippedExisting} of the email${
              skippedExisting === 1 ? "" : "s"
            } you tried to add ${
              skippedExisting === 1 ? "already exists" : "already exist"
            } in your staff list and ${
              skippedExisting === 1 ? "was" : "were"
            } skipped`
          );
        }
        if (duplicateInFile > 0)
          parts.push(
            `${duplicateInFile} duplicate${
              duplicateInFile === 1 ? "" : "s"
            } in the file skipped`
          );
        const msg = parts.join(". ") || "Import complete";
        if (inserted === 0 && (skippedExisting > 0 || duplicateInFile > 0)) {
          toast.error(msg);
        } else {
          toast.success(msg);
        }
      }

      // Optionally navigate back:
      // router.push(`/${locale}/admin/staff`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Import failed";
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  }

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  return (
    <Card className="w-full">
      <CardContent className="overflow-x-auto p-0">
        {loading ? (
          <div className="p-4 text-center text-muted-foreground">Loading…</div>
        ) : rows.length === 0 || columns.length === 0 ? (
          <div className="p-4 text-center text-muted-foreground">
            No rows found in the uploaded file.
          </div>
        ) : (
          <table className="w-full text-sm">
            {/* Header: trash spacer + mapping selects */}
            <thead className="sticky top-0 z-10 bg-white">
              <tr className="text-left border-b">
                <th className="py-2 px-3 w-10" />
                {columns.map((c) => (
                  <th
                    key={c.index}
                    className="py-2 px-3 min-w-[180px] align-bottom"
                  >
                    <div className="flex items-center gap-2">
                      <Select
                        value={mapping[c.index] ?? "__skip__"}
                        onValueChange={(v) =>
                          setFieldFor(c.index, v as TargetField)
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Select field" />
                        </SelectTrigger>
                        <SelectContent>
                          {TARGET_FIELDS.map((f) => (
                            <SelectItem key={f.value} value={f.value}>
                              {f.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="shrink-0"
                        onClick={() => dropColumn(c.index)}
                        aria-label={`Remove ${colLabel(c.index)}`}
                        title={`Remove ${colLabel(c.index)}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground break-all">
                      <span className="font-medium">{colLabel(c.index)}</span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            {/* Rows with leading row-trash */}
            <tbody>
              {rows.slice(0, 50).map((row, i) => (
                <tr key={i} className="border-b last:border-0">
                  <td className="py-2 px-3 align-top">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => dropRow(i)}
                      aria-label={`Delete row ${i + 1}`}
                      title={`Delete row ${i + 1}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </td>
                  {columns.map((c) => (
                    <td key={c.index} className="py-2 px-3 align-top">
                      {renderCell(row[c.index])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>

      {/* Footer actions */}
      <div className="p-3 flex items-center justify-end gap-2">
        <Button
          variant="outline"
          onClick={() => {
            setMapping({});
            toast.message("Cleared selections");
          }}
          disabled={isSaving}
        >
          Clear selections
        </Button>
        <Button
          onClick={() => {
            // Extract which columns map to department/level/role (by name or id)
            const colFor = (target: TargetField) =>
              Object.entries(mapping).find(([, v]) => v === target)?.[0];

            const deptColByName = Number(colFor("department")); // may be NaN if absent
            const deptColById = Number(colFor("departmentId"));
            const levelColByName = Number(colFor("level"));
            const levelColById = Number(colFor("levelId"));
            const roleCol = Number(colFor("role"));

            // Collect unique values
            const uniq = (vals: (string | undefined)[]) =>
              Array.from(
                new Set(vals.filter((v): v is string => !!v && v.trim() !== ""))
              );

            const getColVals = (idx: number) =>
              Number.isFinite(idx) ? rows.map((r) => safeString(r[idx])) : [];

            // Departments
            let unknownDept: string[] = [];
            if (Number.isFinite(deptColById)) {
              // by ID: anything not matching an existing id is unknown
              const ids = new Set(departments.map((d) => d.id));
              unknownDept = uniq(
                getColVals(deptColById).filter((v) => !ids.has(v))
              );
            } else if (Number.isFinite(deptColByName)) {
              unknownDept = uniq(
                getColVals(deptColByName).filter((v) => !deptIndex.has(norm(v)))
              );
            }

            // Levels
            let unknownLvl: string[] = [];
            if (Number.isFinite(levelColById)) {
              const ids = new Set(levels.map((l) => l.id));
              unknownLvl = uniq(
                getColVals(levelColById).filter((v) => !ids.has(v))
              );
            } else if (Number.isFinite(levelColByName)) {
              unknownLvl = uniq(
                getColVals(levelColByName).filter(
                  (v) => !levelIndex.has(norm(v))
                )
              );
            }

            // Roles (must match allowed enum; cannot create)
            let unknownR: string[] = [];
            if (Number.isFinite(roleCol)) {
              const allowed = new Set(ALLOWED_ROLES);
              unknownR = uniq(
                getColVals(roleCol).filter(
                  (v) => !allowed.has(v.toUpperCase() as AllowedRole)
                )
              );
            }

            if (
              (unknownDept && unknownDept.length) ||
              (unknownLvl && unknownLvl.length) ||
              (unknownR && unknownR.length)
            ) {
              setUnknownDepartments(unknownDept);
              setUnknownLevels(unknownLvl);
              setUnknownRoles(unknownR);

              // Pre-fill choices: try best-guess (case-insensitive) for names
              const initDept: typeof deptChoice = {};
              unknownDept.forEach((src) => {
                const hit = deptIndex.get(norm(src));
                if (hit) initDept[src] = { mode: "existing", id: hit.id };
              });
              setDeptChoice(initDept);

              const initLevel: typeof levelChoice = {};
              unknownLvl.forEach((src) => {
                const hit = levelIndex.get(norm(src));
                if (hit) initLevel[src] = { mode: "existing", id: hit.id };
              });
              setLevelChoice(initLevel);

              const initRole: typeof roleChoice = {};
              unknownR.forEach((src) => {
                const up = src.toUpperCase() as AllowedRole;
                if ((ALLOWED_ROLES as readonly string[]).includes(up))
                  initRole[src] = up;
              });
              setRoleChoice(initRole);

              setReconcileOpen(true);
              return;
            }

            // No unknowns -> commit directly
            void commitToServer();
          }}
          disabled={isSaving}
        >
          {isSaving ? "Saving…" : "Continue"}
        </Button>
      </div>

      {/* Reconcile dialog */}
      <Dialog open={reconcileOpen} onOpenChange={setReconcileOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Review unmatched values</DialogTitle>
          </DialogHeader>

          <div className="space-y-6">
            {/* Departments */}
            {unknownDepartments.length > 0 && (
              <section>
                <h3 className="font-medium mb-2">Departments</h3>
                <div className="space-y-2">
                  {unknownDepartments.map((src) => (
                    <div key={src} className="flex items-center gap-2">
                      <div
                        className="text-sm shrink-0 w-48 truncate"
                        title={src}
                      >
                        “{src}”
                      </div>
                      <Select
                        value={
                          deptChoice[src]?.mode === "existing"
                            ? deptChoice[src]?.id ?? ""
                            : deptChoice[src]?.mode === "new"
                              ? "__create__"
                              : ""
                        }
                        onValueChange={(v) => {
                          if (v === "__create__") {
                            setDeptChoice((p) => ({
                              ...p,
                              [src]: { mode: "new" },
                            }));
                          } else {
                            setDeptChoice((p) => ({
                              ...p,
                              [src]: { mode: "existing", id: v },
                            }));
                          }
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Map to…" />
                        </SelectTrigger>
                        <SelectContent>
                          {departments.map((d) => (
                            <SelectItem key={d.id} value={d.id}>
                              {d.name}
                            </SelectItem>
                          ))}
                          <SelectItem value="__create__">
                            Create new “{src}”
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Levels */}
            {unknownLevels.length > 0 && (
              <section>
                <h3 className="font-medium mb-2">Levels</h3>
                <div className="space-y-2">
                  {unknownLevels.map((src) => (
                    <div key={src} className="flex items-center gap-2">
                      <div
                        className="text-sm shrink-0 w-48 truncate"
                        title={src}
                      >
                        “{src}”
                      </div>
                      <Select
                        value={
                          levelChoice[src]?.mode === "existing"
                            ? levelChoice[src]?.id ?? ""
                            : levelChoice[src]?.mode === "new"
                              ? "__create__"
                              : ""
                        }
                        onValueChange={(v) => {
                          if (v === "__create__") {
                            setLevelChoice((p) => ({
                              ...p,
                              [src]: { mode: "new" },
                            }));
                          } else {
                            setLevelChoice((p) => ({
                              ...p,
                              [src]: { mode: "existing", id: v },
                            }));
                          }
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Map to…" />
                        </SelectTrigger>
                        <SelectContent>
                          {levels.map((l) => (
                            <SelectItem key={l.id} value={l.id}>
                              {l.name}
                            </SelectItem>
                          ))}
                          <SelectItem value="__create__">
                            Create new “{src}”
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Roles */}
            {unknownRoles.length > 0 && (
              <section>
                <h3 className="font-medium mb-2">Roles</h3>
                <div className="space-y-2">
                  {unknownRoles.map((src) => (
                    <div key={src} className="flex items-center gap-2">
                      <div
                        className="text-sm shrink-0 w-48 truncate"
                        title={src}
                      >
                        “{src}”
                      </div>
                      <Select
                        value={roleChoice[src] ?? ""}
                        onValueChange={(v) =>
                          setRoleChoice((p) => ({
                            ...p,
                            [src]: v as AllowedRole,
                          }))
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Map to…" />
                        </SelectTrigger>
                        <SelectContent>
                          {ALLOWED_ROLES.map((r) => (
                            <SelectItem key={r} value={r}>
                              {r}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setReconcileOpen(false)}
              disabled={isSaving}
            >
              Back
            </Button>
            <Button
              onClick={async () => {
                // Validate role selections if any
                if (unknownRoles.length) {
                  const missing = unknownRoles.find((src) => !roleChoice[src]);
                  if (missing) {
                    toast.error(`Choose a role for “${missing}”`);
                    return;
                  }
                }

                const payload: ResolvePayload = {
                  department: Object.fromEntries(
                    unknownDepartments.map((src) => {
                      const choice = deptChoice[src];
                      return [
                        src,
                        choice?.mode === "existing"
                          ? { type: "existing", id: choice.id! }
                          : { type: "new", name: src },
                      ];
                    })
                  ),
                  level: Object.fromEntries(
                    unknownLevels.map((src) => {
                      const choice = levelChoice[src];
                      return [
                        src,
                        choice?.mode === "existing"
                          ? { type: "existing", id: choice.id! }
                          : { type: "new", name: src },
                      ];
                    })
                  ),
                  role: Object.fromEntries(
                    unknownRoles.map((src) => [src, roleChoice[src]!])
                  ),
                };

                await commitToServer(payload);
                setReconcileOpen(false);
              }}
              disabled={isSaving}
            >
              {isSaving ? "Saving…" : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Results dialog: per-row reasons */}
      <Dialog open={resultsOpen} onOpenChange={setResultsOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Import results</DialogTitle>
          </DialogHeader>

          {!results ? (
            <div className="text-sm text-muted-foreground">No details.</div>
          ) : results.skippedDetails.length === 0 ? (
            <div className="text-sm">
              Added {results.inserted} staff. No rows were skipped.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="text-sm">
                Added <span className="font-medium">{results.inserted}</span>{" "}
                staff. Skipped{" "}
                <span className="font-medium">
                  {results.skippedDetails.length}
                </span>{" "}
                row{results.skippedDetails.length === 1 ? "" : "s"}:
              </div>

              <div className="rounded-md border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr className="text-left">
                      <th className="py-2 px-3 w-20">Row</th>
                      <th className="py-2 px-3">Email</th>
                      <th className="py-2 px-3">Staff ID</th>
                      <th className="py-2 px-3">Phone</th>
                      <th className="py-2 px-3">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.skippedDetails.map((s, i) => (
                      <tr key={i} className="border-t">
                        <td className="py-2 px-3">{s.index + 1}</td>
                        <td className="py-2 px-3 break-all">
                          {s.email || "—"}
                        </td>
                        <td className="py-2 px-3 break-all">
                          {s.staffId || "—"}
                        </td>
                        <td className="py-2 px-3 break-all">
                          {s.phone || "—"}
                        </td>
                        <td className="py-2 px-3">{reasonText(s.reasons)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="text-xs text-muted-foreground">
                Row numbers correspond to the file rows you see on this page
                (after any deletions).
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setResultsOpen(false)}>Close</Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
