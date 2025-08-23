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

// The fields your app supports for staff imports.
// Adjust these as needed to match your StaffRowInput schema.
const TARGET_FIELDS = [
  { value: "name", label: "Name" },
  { value: "department", label: "Department" }, // if you're mapping by name
  { value: "departmentId", label: "Department ID" }, // or by ID
  { value: "role", label: "Role" }, // STAFF / SCHEDULER
  { value: "staffId", label: "Staff ID" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "experience", label: "Experience (years)" },
  { value: "level", label: "Level" }, // if mapping by name
  { value: "levelId", label: "Level ID" }, // or by ID
  { value: "__ignore__", label: "— Ignore —" },
] as const;

type TargetField = (typeof TARGET_FIELDS)[number]["value"];

type Props = {
  signedUrl: string;
  fileExt: ".csv" | ".xls" | ".xlsx" | "";
};

type Column = {
  key: string; // source column key (from file header or auto gen)
  sample: string[]; // first few values as preview
};

export default function ImportMappingClient({ signedUrl, fileExt }: Props) {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [columns, setColumns] = useState<Column[]>([]);
  const [mapping, setMapping] = useState<Record<string, TargetField>>({}); // sourceKey -> targetField

  // Load & parse
  useEffect(() => {
    let alive = true;

    async function run() {
      try {
        setLoading(true);
        const res = await fetch(signedUrl);
        if (!res.ok) throw new Error("Failed to download uploaded file");
        const buf = await res.arrayBuffer();

        let parsedRows: Record<string, unknown>[];
        if (fileExt === ".csv" || fileExt === "") {
          const text = new TextDecoder("utf-8").decode(new Uint8Array(buf));
          const parsed = Papa.parse<Record<string, unknown>>(text, {
            header: true,
            skipEmptyLines: true,
          });
          if (parsed.errors?.length) {
            console.warn("CSV parse errors:", parsed.errors);
          }
          parsedRows = (parsed.data || []).filter(Boolean);
        } else {
          const wb = XLSX.read(buf, { type: "array" });
          const sheet = wb.Sheets[wb.SheetNames[0]];
          parsedRows = XLSX.utils.sheet_to_json(sheet, {
            defval: "",
          }) as Record<string, unknown>[];
        }

        if (!alive) return;

        // Build column list
        const colKeys = new Set<string>();
        parsedRows.slice(0, 100).forEach((r) => {
          Object.keys(r).forEach((k) => colKeys.add(k));
        });

        const cols: Column[] = Array.from(colKeys).map((key) => {
          const sample = parsedRows.slice(0, 5).map((r) => safeString(r[key]));
          return { key, sample };
        });

        // If no headers (e.g., pure rows), generate col_0, col_1...
        if (cols.length === 0 && parsedRows.length > 0) {
          const firstRow = parsedRows[0];
          const generated = Object.keys(firstRow).length
            ? Object.keys(firstRow).map((k, idx) => ({
                key: `col_${idx}`,
                sample: [safeString(firstRow[k])],
              }))
            : [];
          setColumns(generated);
        } else {
          setColumns(cols);
        }

        setRows(parsedRows);
      } catch (e: unknown) {
        if (e instanceof Error) {
          toast.error(e.message);
        } else {
          toast.error("Failed to load file");
        }
      } finally {
        if (alive) setLoading(false);
      }
    }

    run();
    return () => {
      alive = false;
    };
  }, [signedUrl, fileExt]);

  // Derived: visible column keys in table
  const visibleKeys = useMemo(() => columns.map((c) => c.key), [columns]);

  // Remove a column (trash)
  const dropColumn = (key: string) => {
    setColumns((prev) => prev.filter((c) => c.key !== key));
    setMapping((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  // Ensure unique mapping (no two columns map to same target, except __ignore__)
  const setFieldFor = (sourceKey: string, target: TargetField) => {
    setMapping((prev) => {
      const next = { ...prev, [sourceKey]: target };
      if (target !== "__ignore__") {
        // remove this target from other columns
        Object.entries(next).forEach(([k, v]) => {
          if (k !== sourceKey && v === target) {
            next[k] = "__ignore__";
          }
        });
      }
      return next;
    });
  };

  // Render
  return (
    <Card className="w-full">
      <CardContent className="overflow-x-auto p-0">
        {loading ? (
          <div className="p-4 text-center text-muted-foreground">Loading…</div>
        ) : rows.length === 0 || visibleKeys.length === 0 ? (
          <div className="p-4 text-center text-muted-foreground">
            No rows found in the uploaded file.
          </div>
        ) : (
          <table className="w-full text-sm">
            {/* Header row: dropdowns to map fields */}
            <thead className="sticky top-0 z-10 bg-white">
              <tr className="text-left border-b">
                {visibleKeys.map((key) => (
                  <th
                    key={key}
                    className="py-2 px-3 min-w-[180px] align-bottom"
                  >
                    <div className="flex items-center gap-2">
                      <Select
                        value={mapping[key] ?? "__ignore__"}
                        onValueChange={(v) =>
                          setFieldFor(key, v as TargetField)
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Select header" />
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
                        onClick={() => dropColumn(key)}
                        aria-label={`Remove ${key}`}
                        title={`Remove ${key}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground break-all">
                      File header: <span className="font-medium">{key}</span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            {/* Sample rows */}
            <tbody>
              {rows.slice(0, 50).map((row, i) => (
                <tr key={i} className="border-b last:border-0">
                  {visibleKeys.map((key) => (
                    <td key={key} className="py-2 px-3 align-top">
                      {/* Show raw value preview */}
                      {renderCell(row[key])}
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
            // reset mappings, not columns
            setMapping({});
            toast.message("Cleared selections");
          }}
        >
          Clear selections
        </Button>
        <Button
          onClick={() => {
            // This is where you’d persist the mapping & proceed.
            // For example, POST to /api/imports/prepare with { mapping, signedUrl }.
            // You could then navigate to a confirmation step or start a server-side transform.
            if (!Object.values(mapping).some((v) => v && v !== "__ignore__")) {
              toast.error("Please map at least one column");
              return;
            }
            console.log("Mapping:", mapping);
            toast.success(
              "Mapping saved (demo). Wire this up to your next step."
            );
          }}
        >
          Continue
        </Button>
      </div>
    </Card>
  );
}

function safeString(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  try {
    return String(v);
  } catch {
    return "";
  }
}

function renderCell(v: unknown) {
  if (v == null || v === "") return "—";
  const s = safeString(v);
  // Keep cells readable
  return <span className="break-all line-clamp-3">{s}</span>;
}
