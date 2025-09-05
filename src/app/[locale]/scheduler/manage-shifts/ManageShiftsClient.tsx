"use client";

import {
  useEffect,
  useState,
  useTransition,
  useCallback,
  useMemo,
} from "react";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogOverlay,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Pencil } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Loader } from "@/components/Loader";

type Department = {
  id: string;
  name: string;
};

type ShiftTemplate = {
  id: string;
  departmentId: string;
  code: string;
  startMinute: number;
  endMinute: number;
  isNight: boolean;
  createdAt: string;
  updatedAt: string;
};

type ShiftDemand = {
  id: string;
  departmentId: string;
  date: string;
  templateId: string;
  required: number;
  createdAt: string;
  updatedAt: string;
};

export default function ManageShiftsClient({
  departmentId,
}: {
  departmentId: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("ManageShifts");

  const [departments, setDepartments] = useState<Department[]>([]);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [, startTransition] = useTransition();

  // Initialize selected department from URL or default
  useEffect(() => {
    const deptId = searchParams.get("departmentId") || departmentId;
    setSelectedDepartmentId(deptId);
  }, [searchParams, departmentId]);

  // Load departments
  useEffect(() => {
    const loadDepartments = async () => {
      try {
        const res = await fetch("/api/departments");
        if (!res.ok) throw new Error("Failed to load departments");
        const data = await res.json();
        setDepartments(data.departments || []);
      } catch (error) {
        console.error(error);
        toast.error(t("common.error"));
      } finally {
        setLoading(false);
      }
    };

    loadDepartments();
  }, [t]);

  // Update URL when department changes
  const handleDepartmentChange = (value: string) => {
    setSelectedDepartmentId(value);
    const params = new URLSearchParams(searchParams.toString());
    params.set("departmentId", value);
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  if (loading) {
    return (
      <div className="w-full max-w-7xl mx-auto p-4 space-y-6">
        <div className="flex justify-center">
          <Loader fullscreen />
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-7xl mx-auto p-4 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
      </div>

      {/* Department Selector */}
      <Card>
        <CardHeader>
          <CardTitle>{t("selectDepartment")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Select
            value={selectedDepartmentId}
            onValueChange={handleDepartmentChange}
          >
            <SelectTrigger
              className="w-full max-w-md"
              aria-label={t("selectDepartment")}
            >
              <SelectValue placeholder={t("selectDepartment")} />
            </SelectTrigger>
            <SelectContent>
              {departments.map((dept) => (
                <SelectItem key={dept.id} value={dept.id}>
                  {dept.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Content */}
      {selectedDepartmentId ? (
        <Tabs defaultValue="templates" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="templates">{t("tabs.templates")}</TabsTrigger>
            <TabsTrigger value="demands">{t("tabs.demands")}</TabsTrigger>
          </TabsList>

          <TabsContent value="templates" className="space-y-4">
            <ShiftTemplatesTab departmentId={selectedDepartmentId} />
          </TabsContent>

          <TabsContent value="demands" className="space-y-4">
            <ShiftDemandsTab departmentId={selectedDepartmentId} />
          </TabsContent>
        </Tabs>
      ) : (
        <Card>
          <CardContent className="flex items-center justify-center py-8">
            <p className="text-muted-foreground">{t("noDepartment")}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// Shift Templates Tab
function ShiftTemplatesTab({ departmentId }: { departmentId: string }) {
  const t = useTranslations("ManageShifts");
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [cascadeModal, setCascadeModal] = useState<{
    show: boolean;
    templateId: string | null;
    counts?: {
      demands: number;
      assignments: number;
      unavailabilities: number;
    };
    message?: string;
  }>({ show: false, templateId: null });

  const loadTemplates = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(
        `/api/shift-templates?departmentId=${departmentId}`
      );
      if (!res.ok) throw new Error("Failed to load templates");
      const data = await res.json();
      setTemplates(data.templates || []);
    } catch (error) {
      console.error(error);
      toast.error(t("common.error"));
    } finally {
      setLoading(false);
    }
  }, [departmentId, t]);

  // Load templates
  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  const handleCascadeDelete = async (
    templateId: string,
    cascadeAll?: boolean
  ) => {
    try {
      const qs = cascadeAll
        ? "?cascadeDemands=true&cascadeAll=true"
        : "?cascadeDemands=true";
      const res = await fetch(`/api/shift-templates/${templateId}${qs}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const errorData = await res.json();
        const msg =
          errorData.error ||
          errorData.message ||
          "Failed to delete template with cascade";
        toast.error(msg);
        throw new Error(msg);
      }
      await loadTemplates();
      setCascadeModal({ show: false, templateId: null });
      toast.success(t("common.success"));
    } catch (error) {
      console.error(error);
      if (
        error instanceof Error &&
        !error.message.includes("Failed to delete")
      ) {
        toast.error(t("common.error"));
      }
    }
  };

  const filteredTemplates = templates.filter((template) =>
    template.code.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-4">
      {/* Header with search and create button */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <CardTitle>{t("templates.title")}</CardTitle>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                placeholder={t("templates.search")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-md text-sm"
                aria-label={t("templates.search")}
              />
              <Button onClick={() => setIsCreating(true)}>
                {t("templates.create")}
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Templates Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center">
              <Loader />
              <p className="mt-2 text-muted-foreground">
                {t("templates.loading")}
              </p>
            </div>
          ) : filteredTemplates.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-muted-foreground">
                {t("templates.noTemplates")}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table
                className="w-full text-sm border-collapse"
                role="table"
                aria-label={t("demands.title")}
              >
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-3 px-4 font-medium">
                      {t("templates.code")}
                    </th>
                    <th className="text-left py-3 px-4 font-medium">
                      {t("templates.startTime")}
                    </th>
                    <th className="text-left py-3 px-4 font-medium">
                      {t("templates.endTime")}
                    </th>
                    <th className="text-center py-3 px-4 font-medium">
                      {t("templates.isNight")}
                    </th>
                    <th className="text-left py-3 px-4 font-medium">
                      {t("templates.actions")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTemplates.map((template) => (
                    <ShiftTemplateRow
                      key={template.id}
                      template={template}
                      isEditing={editingId === template.id}
                      onEdit={() => setEditingId(template.id)}
                      onCancel={() => setEditingId(null)}
                      onSave={async (updatedTemplate) => {
                        try {
                          const res = await fetch(
                            `/api/shift-templates/${template.id}`,
                            {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify(updatedTemplate),
                            }
                          );
                          if (!res.ok) {
                            const errorData = await res.json();
                            if (res.status === 400) {
                              console.log(
                                "Server error details for 400:",
                                errorData
                              );
                            }
                            const msg =
                              errorData.error ||
                              errorData.message ||
                              "Failed to update template";
                            toast.error(msg);
                            throw new Error(msg);
                          }
                          await loadTemplates();
                          setEditingId(null);
                          toast.success(t("common.success"));
                        } catch (error) {
                          console.error(error);
                          if (
                            error instanceof Error &&
                            !error.message.includes("Failed to update")
                          ) {
                            toast.error(t("common.error"));
                          }
                        }
                      }}
                      onDelete={async () => {
                        if (!confirm(t("templates.confirmDelete"))) return;
                        try {
                          // First attempt without cascade
                          const res = await fetch(
                            `/api/shift-templates/${template.id}`,
                            {
                              method: "DELETE",
                            }
                          );

                          if (res.status === 409) {
                            const errorData = await res.json();
                            // Check if it has dependent counts
                            if (
                              errorData.demands !== undefined ||
                              errorData.assignments !== undefined
                            ) {
                              // Show detailed cascade modal with counts
                              setCascadeModal({
                                show: true,
                                templateId: template.id,
                                counts: {
                                  demands: errorData.demands || 0,
                                  assignments: errorData.assignments || 0,
                                  unavailabilities:
                                    errorData.unavailabilities || 0,
                                },
                                message: errorData.message,
                              });
                              return;
                            } else {
                              // Show simple cascade modal for legacy demands-only case
                              setCascadeModal({
                                show: true,
                                templateId: template.id,
                              });
                              return;
                            }
                          }

                          if (!res.ok) {
                            const errorData = await res.json();
                            const msg =
                              errorData.error ||
                              errorData.message ||
                              "Failed to delete template";
                            toast.error(msg);
                            throw new Error(msg);
                          }

                          await loadTemplates();
                          toast.success(t("common.success"));
                        } catch (error) {
                          console.error(error);
                          if (
                            error instanceof Error &&
                            !error.message.includes("Failed to delete")
                          ) {
                            toast.error(t("common.error"));
                          }
                        }
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create Dialog */}
      {isCreating && (
        <CreateTemplateDialog
          departmentId={departmentId}
          onClose={() => setIsCreating(false)}
          onSave={async (newTemplate) => {
            try {
              const res = await fetch("/api/shift-templates", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(newTemplate),
              });
              if (!res.ok) {
                const errorData = await res.json();
                const msg =
                  errorData.error ||
                  errorData.message ||
                  "Failed to create template";
                toast.error(msg);
                throw new Error(msg);
              }
              await loadTemplates();
              setIsCreating(false);
              toast.success(t("common.success"));
            } catch (error) {
              console.error(error);
              if (
                error instanceof Error &&
                !error.message.includes("Failed to create")
              ) {
                toast.error(t("common.error"));
              }
            }
          }}
        />
      )}

      {/* Cascade Delete Modal */}
      {cascadeModal.show && cascadeModal.templateId && (
        <CascadeDeleteModal
          onClose={() => setCascadeModal({ show: false, templateId: null })}
          onConfirm={(cascadeAll) =>
            handleCascadeDelete(cascadeModal.templateId!, cascadeAll)
          }
          counts={cascadeModal.counts}
          message={cascadeModal.message}
        />
      )}
    </div>
  );
}

function ShiftDemandsTab({ departmentId }: { departmentId: string }) {
  const t = useTranslations("ManageShifts");
  const [demands, setDemands] = useState<ShiftDemand[]>([]);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [startDate, setStartDate] = useState(() => {
    const today = new Date();
    return today.toISOString().split("T")[0];
  });
  const [endDate, setEndDate] = useState(() => {
    const future = new Date();
    future.setDate(future.getDate() + 6);
    return future.toISOString().split("T")[0];
  });
  const [selectedTemplateId, setSelectedTemplateId] = useState<
    string | undefined
  >(undefined);
  const [optimisticUpdates, setOptimisticUpdates] = useState<
    Record<string, number>
  >({});
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(
    null
  );

  // edit mode per row: "idle" | "row" | "cells"
  type RowEditMode = "idle" | "row" | "cells";
  const [rowMode, setRowMode] = useState<Record<string, RowEditMode>>({});
  const [rowApplying, setRowApplying] = useState<Record<string, boolean>>({});
  const [rowValue, setRowValue] = useState<Record<string, number>>({});

  // drafts for cell editing per row: templateId -> { [date]: number }
  const [rowDrafts, setRowDrafts] = useState<
    Record<string, Record<string, number>>
  >({});
  const [rowSaving, setRowSaving] = useState<Record<string, boolean>>({});

  // current display for a cell (honors optimisticUpdates)
  const currentDisplayFor = (date: string, templateId: string) => {
    const key = `${date}-${templateId}`;
    const demand = getDemandForDateAndTemplate(date, templateId);
    const optimisticValue = optimisticUpdates[key];
    return optimisticValue !== undefined
      ? optimisticValue
      : demand?.required || 0;
  };

  // open "edit whole row" mode
  const startRowEdit = (templateId: string) => {
    setEditingTemplateId(templateId);
    setRowMode((m) => ({ ...m, [templateId]: "row" }));
    if (rowValue[templateId] === undefined) {
      setRowValue((v) => ({ ...v, [templateId]: 0 }));
    }
  };

  // open "edit cells" mode – seed drafts from current view
  const startCellEdit = (templateId: string) => {
    setEditingTemplateId(templateId);
    const seeded: Record<string, number> = {};
    for (const d of dates) seeded[d] = currentDisplayFor(d, templateId);
    setRowDrafts((prev) => ({ ...prev, [templateId]: seeded }));
    setRowMode((m) => ({ ...m, [templateId]: "cells" }));
  };

  // cancel any edit for the row
  const cancelRowEdit = (templateId: string) => {
    setRowMode((m) => ({ ...m, [templateId]: "idle" }));
    setRowApplying((a) => ({ ...a, [templateId]: false }));
    setRowSaving((s) => ({ ...s, [templateId]: false }));
    setRowDrafts((prev) => {
      const { [templateId]: _rm, ...rest } = prev;
      return rest;
    });
    setRowValue((prev) => {
      const { [templateId]: _rv, ...rest } = prev;
      return rest;
    });

    setEditingTemplateId((cur) => (cur === templateId ? null : cur));
  };

  // apply one value to entire row (reuses your server calls)
  const applyRowValue = async (templateId: string) => {
    const value = Number.isFinite(rowValue[templateId])
      ? rowValue[templateId]
      : 0;
    try {
      setRowApplying((prev) => ({ ...prev, [templateId]: true }));
      await Promise.all(
        dates.map((date) => handleDemandChange(date, templateId, value))
      );
      toast.success(t("common.success"));
      cancelRowEdit(templateId);
    } catch {
      // handleDemandChange already toasts on error
    }
  };

  // save cell drafts for a row (only changed cells)
  const saveCellEdits = async (templateId: string) => {
    try {
      setRowSaving((s) => ({ ...s, [templateId]: true }));
      const drafts = rowDrafts[templateId] || {};
      const changes = dates.filter(
        (d) => drafts[d] !== currentDisplayFor(d, templateId)
      );

      await Promise.all(
        changes.map((d) => handleDemandChange(d, templateId, drafts[d] ?? 0))
      );

      toast.success(t("common.success"));
      cancelRowEdit(templateId);
    } catch {
      // handleDemandChange already toasts on error
    } finally {
      setRowSaving((s) => ({ ...s, [templateId]: false }));
    }
  };

  const demandByKey = useMemo(() => {
    const m: Record<string, ShiftDemand> = {};
    for (const d of demands) {
      const key = `${new Date(d.date).toISOString().slice(0, 10)}|${d.templateId}`;
      m[key] = d;
    }
    return m;
  }, [demands]);

  const startEditRow = (templateId: string) => {
    const draft: Record<string, number> = {};
    dates.forEach((date) => {
      const ex = demandByKey[`${date}|${templateId}`];
      draft[date] = ex?.required ?? 0;
    });
    setRowDrafts((prev) => ({ ...prev, [templateId]: draft }));
    setEditingTemplateId(templateId);
  };

  const cancelEditRow = () => {
    if (!editingTemplateId) return;
    setRowDrafts((prev) => {
      const { [editingTemplateId]: _, ...rest } = prev;
      return rest;
    });
    setEditingTemplateId(null);
  };

  const saveRow = async (templateId: string) => {
    const draft = rowDrafts[templateId];
    if (!draft) return;

    try {
      const ops: Promise<Response>[] = [];

      for (const date of dates) {
        const val = draft[date] ?? 0;
        const existing = demandByKey[`${date}|${templateId}`];

        if (existing) {
          if (existing.required !== val) {
            ops.push(
              fetch(`/api/shift-demands/${existing.id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ required: val }),
              })
            );
          }
        } else if (val > 0) {
          // create only if > 0 to avoid cluttering zeros
          ops.push(
            fetch(`/api/shift-demands`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                departmentId,
                date,
                templateId,
                required: val,
              }),
            })
          );
        }
      }

      const res = await Promise.all(ops);
      const bad = res.find((r) => !r.ok);
      if (bad) {
        const data = await bad.json().catch(() => ({}));
        throw new Error(data.error || "Failed to save row");
      }

      await loadData();
      // clear editing state
      setRowDrafts((prev) => {
        const { [templateId]: _, ...rest } = prev;
        return rest;
      });
      setEditingTemplateId(null);
      toast.success(t("common.success"));
    } catch (e) {
      console.error(e);
      toast.error(t("common.error"));
    }
  };
  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [demandsRes, templatesRes] = await Promise.all([
        fetch(
          `/api/shift-demands?departmentId=${departmentId}&dateFrom=${startDate}&dateTo=${endDate}`
        ),
        fetch(`/api/shift-templates?departmentId=${departmentId}`),
      ]);

      if (!demandsRes.ok || !templatesRes.ok)
        throw new Error("Failed to load data");

      const demandsData = await demandsRes.json();
      const templatesData = await templatesRes.json();

      setDemands(
        (demandsData.demands || []).map((d: ShiftDemand) => ({
          ...d,
          date: new Date(d.date).toISOString().slice(0, 10),
        }))
      );
      setTemplates(templatesData.templates || []);
    } catch (error) {
      console.error(error);
      toast.error(t("common.error"));
    } finally {
      setLoading(false);
    }
  }, [departmentId, startDate, endDate, t, selectedTemplateId]);

  // Load data
  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredTemplates = selectedTemplateId
    ? templates.filter((t) => t.id === selectedTemplateId)
    : templates;

  const dates: string[] = [];
  const start = new Date(startDate);
  const end = new Date(endDate);
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    dates.push(d.toISOString().split("T")[0]);
  }

  const toYMD = (input: string) => new Date(input).toISOString().slice(0, 10);

  const getDemandForDateAndTemplate = (date: string, templateId: string) => {
    return demands.find(
      (d) => toYMD(d.date) === date && d.templateId === templateId
    );
  };

  const handleDemandChange = async (
    date: string,
    templateId: string,
    required: number
  ) => {
    const key = `${date}-${templateId}`;
    const existing = getDemandForDateAndTemplate(date, templateId);

    // Optimistic update
    setOptimisticUpdates((prev) => ({ ...prev, [key]: required }));

    try {
      if (existing) {
        // Update existing
        const res = await fetch(`/api/shift-demands/${existing.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ required }),
        });
        if (!res.ok) throw new Error("Failed to update demand");

        setDemands((prev) =>
          prev.map((d) => (d.id === existing.id ? { ...d, required } : d))
        );
      } else {
        // Create new
        const res = await fetch("/api/shift-demands", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            departmentId,
            date,
            templateId,
            required,
          }),
        });
        if (res.status === 409) {
          // If it already exists (due to race/normalization), try updating instead
          const existingNow = getDemandForDateAndTemplate(date, templateId);
          if (existingNow) {
            const up = await fetch(`/api/shift-demands/${existingNow.id}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ required }),
            });
            if (!up.ok) throw new Error("Failed to update demand after 409");
            setDemands((prev) =>
              prev.map((d) =>
                d.id === existingNow.id ? { ...d, required } : d
              )
            );
          } else {
            throw new Error(
              "Demand already exists (409) but not found locally."
            );
          }
        } else if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || "Failed to create demand");
        } else {
          const { demand } = await res.json();
          // normalize date defensive
          demand.date = new Date(demand.date).toISOString().slice(0, 10);
          setDemands((prev) => [...prev, demand]);
        }
      }
    } catch (error) {
      console.error(error);
      toast.error(t("common.error"));
      // Revert optimistic update
      setOptimisticUpdates((prev) => {
        const updated = { ...prev };
        delete updated[key];
        return updated;
      });
    } finally {
      // Clear optimistic update after debounce
      setTimeout(() => {
        setOptimisticUpdates((prev) => {
          const updated = { ...prev };
          delete updated[key];
          return updated;
        });
      }, 1000);
    }
  };

  return (
    <div className="space-y-4">
      {/* Controls */}
      <Card>
        <CardHeader>
          <CardTitle>{t("demands.title")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium mb-2">
                {t("demands.dateRange")}
              </label>
              <div className="flex gap-2">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm"
                />
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">
                {t("demands.templateFilter")}
              </label>
              <Select
                value={selectedTemplateId ?? undefined}
                onValueChange={(v) =>
                  setSelectedTemplateId(v === "__ALL__" ? undefined : v)
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("demands.allTemplates")} />
                </SelectTrigger>
                <SelectContent>
                  {/* Use a non-empty sentinel instead of "" */}
                  <SelectItem value="__ALL__">
                    {t("demands.allTemplates")}
                  </SelectItem>
                  {templates.map((template) => (
                    <SelectItem key={template.id} value={template.id}>
                      {template.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Demands Grid */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center">
              <Loader />
              <p className="mt-2 text-muted-foreground">
                {t("demands.loading")}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table
                className="w-full text-sm border-collapse"
                role="table"
                aria-label={t("templates.title")}
              >
                <thead>
                  <tr className="border-b">
                    {/* First column: shift/code + edit UI */}
                    <th className="text-left py-3 px-4 font-medium min-w-[140px]">
                      {t("demands.shift")}
                    </th>

                    {/* Date columns */}
                    {dates.map((date) => (
                      <th
                        key={date}
                        className="text-center py-3 px-2 font-medium min-w-[60px]"
                      >
                        {new Date(date).toLocaleDateString("en-US", {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                        })}
                      </th>
                    ))}

                    {/* Last column: row actions for cells mode */}
                    <th className="text-right py-3 px-4 font-medium w-[160px]">
                      {t("common.actions")}
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {filteredTemplates.map((template) => {
                    const isEditing = editingTemplateId === template.id;
                    const row = isEditing ? rowDrafts[template.id] : undefined;

                    return (
                      <tr
                        key={template.id}
                        className="border-b hover:bg-gray-50"
                      >
                        {/* 1) First cell: code + edit menu + row-mode UI */}
                        <td className="py-3 px-4 font-medium">
                          <div className="flex items-center gap-2">
                            {/* edit trigger */}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  aria-label={t("demands.edit")}
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start">
                                <DropdownMenuItem
                                  onClick={() => startRowEdit(template.id)}
                                >
                                  {t("demands.editRow")}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => startCellEdit(template.id)}
                                >
                                  {t("demands.editCells")}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>

                            {/* template code */}
                            <span className="min-w-[56px]">
                              {template.code}
                            </span>

                            {/* ROW MODE: whole-row input + apply/cancel */}
                            {rowMode[template.id] === "row" && (
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min={0}
                                  max={99}
                                  value={rowValue[template.id] ?? 0}
                                  onChange={(e) =>
                                    setRowValue((prev) => ({
                                      ...prev,
                                      [template.id]: Math.max(
                                        0,
                                        Math.min(
                                          99,
                                          parseInt(e.target.value) || 0
                                        )
                                      ),
                                    }))
                                  }
                                  className="w-16 text-center px-2 py-1 border border-gray-300 rounded text-sm"
                                  aria-label={`${template.code} ${t("demands.required")}`}
                                />
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={!!rowApplying[template.id]}
                                  onClick={() => applyRowValue(template.id)}
                                >
                                  {t("demands.applyRow")}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => cancelRowEdit(template.id)}
                                >
                                  {t("common.cancel")}
                                </Button>
                              </div>
                            )}

                            {/* CELLS MODE badge */}
                            {rowMode[template.id] === "cells" && (
                              <span className="text-xs text-muted-foreground">
                                {t("demands.editingCells")}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* 2) Date cells (ONLY these are inside the map) */}
                        {dates.map((date) => {
                          // CELLS EDIT MODE: show number inputs
                          if (
                            editingTemplateId === template.id &&
                            rowMode[template.id] === "cells"
                          ) {
                            const v =
                              rowDrafts[template.id]?.[date] ??
                              currentDisplayFor(date, template.id) ??
                              0;

                            return (
                              <td key={date} className="text-center py-3 px-2">
                                <input
                                  type="number"
                                  min={0}
                                  max={99}
                                  value={v}
                                  onChange={(e) => {
                                    const n = Math.max(
                                      0,
                                      Math.min(
                                        99,
                                        parseInt(e.target.value) || 0
                                      )
                                    );
                                    setRowDrafts((prev) => ({
                                      ...prev,
                                      [template.id]: {
                                        ...(prev[template.id] || {}),
                                        [date]: n,
                                      },
                                    }));
                                  }}
                                  className="w-12 text-center px-1 py-1 border border-gray-300 rounded text-sm"
                                />
                              </td>
                            );
                          }

                          // VIEW (non-edit) MODE: show numbers
                          return (
                            <td key={date} className="text-center py-3 px-2">
                              {currentDisplayFor(date, template.id)}
                            </td>
                          );
                        })}

                        {/* 3) Last cell: actions for cells mode (outside the dates loop) */}
                        <td className="py-3 px-4">
                          {rowMode[template.id] === "cells" && (
                            <div className="flex gap-2 justify-end">
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={!!rowSaving[template.id]}
                                onClick={() => saveCellEdits(template.id)}
                              >
                                {t("common.save")}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => cancelRowEdit(template.id)}
                              >
                                {t("common.cancel")}
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// Shift Template Row Component
function ShiftTemplateRow({
  template,
  isEditing,
  onEdit,
  onCancel,
  onSave,
  onDelete,
}: {
  template: ShiftTemplate;
  isEditing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: (updated: Partial<ShiftTemplate>) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const t = useTranslations("ManageShifts");
  const [formData, setFormData] = useState({
    code: template.code,
    startMinute: template.startMinute,
    endMinute: template.endMinute,
    isNight: template.isNight,
  });

  const formatTime = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hours.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}`;
  };

  const parseTime = (timeStr: string) => {
    const [hours, minutes] = timeStr.split(":").map(Number);
    return hours * 60 + minutes;
  };

  const handleSave = () => {
    const startMinute = formData.startMinute;
    const endMinute = formData.endMinute;

    // Validation
    if (!formData.code.trim()) {
      toast.error(t("templates.validation.codeRequired"));
      return;
    }

    if (!formData.isNight && endMinute <= startMinute) {
      toast.error(t("templates.validation.endAfterStart"));
      return;
    }

    // Build payload from dirty fields only
    const payload: Partial<ShiftTemplate> = {};
    if (formData.code.trim() !== template.code)
      payload.code = formData.code.trim();
    if (startMinute !== template.startMinute) payload.startMinute = startMinute;
    if (endMinute !== template.endMinute) payload.endMinute = endMinute;
    if (formData.isNight !== template.isNight)
      payload.isNight = formData.isNight;

    onSave(payload);
  };

  if (isEditing) {
    return (
      <tr className="border-b">
        <td className="py-3 px-4">
          <input
            type="text"
            value={formData.code}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, code: e.target.value }))
            }
            className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
          />
        </td>
        <td className="py-3 px-4">
          <input
            type="time"
            value={formatTime(formData.startMinute)}
            onChange={(e) =>
              setFormData((prev) => ({
                ...prev,
                startMinute: parseTime(e.target.value),
              }))
            }
            className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
          />
        </td>
        <td className="py-3 px-4">
          <input
            type="time"
            value={formatTime(formData.endMinute)}
            onChange={(e) =>
              setFormData((prev) => ({
                ...prev,
                endMinute: parseTime(e.target.value),
              }))
            }
            className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
          />
        </td>
        <td className="py-3 px-4 text-center">
          <input
            type="checkbox"
            checked={formData.isNight}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, isNight: e.target.checked }))
            }
            className="w-4 h-4"
          />
        </td>
        <td className="py-3 px-4">
          <div className="flex gap-2">
            <Button size="sm" onClick={handleSave}>
              {t("templates.save")}
            </Button>
            <Button size="sm" variant="outline" onClick={onCancel}>
              {t("templates.cancel")}
            </Button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <tr className="border-b hover:bg-gray-50">
      <td className="py-3 px-4 font-medium">{template.code}</td>
      <td className="py-3 px-4">{formatTime(template.startMinute)}</td>
      <td className="py-3 px-4">{formatTime(template.endMinute)}</td>
      <td className="py-3 px-4 text-center">{template.isNight ? "✓" : ""}</td>
      <td className="py-3 px-4">
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={onEdit}>
            {t("templates.edit")}
          </Button>
          <Button size="sm" variant="destructive" onClick={onDelete}>
            {t("templates.delete")}
          </Button>
        </div>
      </td>
    </tr>
  );
}

// Create Template Dialog Component
function CreateTemplateDialog({
  departmentId,
  onClose,
  onSave,
}: {
  departmentId: string;
  onClose: () => void;
  onSave: (
    template: Omit<ShiftTemplate, "id" | "createdAt" | "updatedAt">
  ) => Promise<void>;
}) {
  const t = useTranslations("ManageShifts");
  const [formData, setFormData] = useState({
    code: "",
    startMinute: 480, // 8:00
    endMinute: 1020, // 17:00
    isNight: false,
  });

  const formatTime = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hours.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}`;
  };

  const parseTime = (timeStr: string) => {
    const [hours, minutes] = timeStr.split(":").map(Number);
    return hours * 60 + minutes;
  };

  const handleSave = () => {
    // Validation
    if (!formData.code.trim()) {
      toast.error(t("templates.validation.codeRequired"));
      return;
    }

    if (!formData.isNight && formData.endMinute <= formData.startMinute) {
      toast.error(t("templates.validation.endAfterStart"));
      return;
    }

    onSave({
      departmentId,
      code: formData.code.trim(),
      startMinute: formData.startMinute,
      endMinute: formData.endMinute,
      isNight: formData.isNight,
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      {/* Optional: override overlay look */}
      <DialogOverlay className="bg-black/40 backdrop-blur-sm" />

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("templates.create")}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Code */}
          <div>
            <label className="block text-sm font-medium mb-1">
              {t("templates.code")}
            </label>
            <input
              type="text"
              value={formData.code}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, code: e.target.value }))
              }
              className="w-full px-3 py-2 border border-gray-300 rounded-md"
              placeholder="e.g., DAY"
            />
          </div>

          {/* Start time */}
          <div>
            <label className="block text-sm font-medium mb-1">
              {t("templates.startTime")}
            </label>
            <input
              type="time"
              value={formatTime(formData.startMinute)}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  startMinute: parseTime(e.target.value),
                }))
              }
              className="w-full px-3 py-2 border border-gray-300 rounded-md"
            />
          </div>

          {/* End time */}
          <div>
            <label className="block text-sm font-medium mb-1">
              {t("templates.endTime")}
            </label>
            <input
              type="time"
              value={formatTime(formData.endMinute)}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  endMinute: parseTime(e.target.value),
                }))
              }
              className="w-full px-3 py-2 border border-gray-300 rounded-md"
            />
          </div>

          {/* Night */}
          <div className="flex items-center">
            <input
              type="checkbox"
              id="isNight"
              checked={formData.isNight}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, isNight: e.target.checked }))
              }
              className="w-4 h-4 mr-2"
            />
            <label htmlFor="isNight" className="text-sm font-medium">
              {t("templates.isNight")}
            </label>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>
            {t("templates.cancel")}
          </Button>
          <Button onClick={handleSave}>{t("templates.save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Cascade Delete Modal Component
function CascadeDeleteModal({
  onClose,
  onConfirm,
  counts,
  message,
}: {
  onClose: () => void;
  onConfirm: (cascadeAll?: boolean) => void;
  counts?: {
    demands: number;
    assignments: number;
    unavailabilities: number;
  };
  message?: string;
}) {
  const t = useTranslations("ManageShifts");

  const hasCounts =
    counts &&
    (counts.demands > 0 ||
      counts.assignments > 0 ||
      counts.unavailabilities > 0);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogOverlay className="bg-black/40 backdrop-blur-sm" />

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("templates.cascadeDeleteTitle") || "Delete Template"}
          </DialogTitle>
        </DialogHeader>

        {message && (
          <p className="text-sm text-amber-600 mb-4 p-3 bg-amber-50 rounded">
            {message}
          </p>
        )}

        {hasCounts && (
          <div className="text-sm text-gray-600 mb-4">
            <p className="mb-2">
              This template has the following dependent records:
            </p>
            <ul className="list-disc list-inside space-y-1">
              {counts!.demands > 0 && (
                <li>
                  {counts!.demands} shift demand
                  {counts!.demands !== 1 ? "s" : ""}
                </li>
              )}
              {counts!.assignments > 0 && (
                <li>
                  {counts!.assignments} assignment
                  {counts!.assignments !== 1 ? "s" : ""}
                </li>
              )}
              {counts!.unavailabilities > 0 && (
                <li>
                  {counts!.unavailabilities} unavailabilit
                  {counts!.unavailabilities !== 1 ? "ies" : "y"}
                </li>
              )}
            </ul>
          </div>
        )}

        <p className="text-sm text-gray-600 mb-6">
          {hasCounts
            ? "Do you want to delete this template and all its dependent records?"
            : t("templates.cascadeDeleteMessage") ||
              "This template has associated shift demands. Do you want to delete it and all related demands?"}
        </p>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>
            {t("templates.cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              const cascadeAll =
                hasCounts &&
                (counts!.assignments > 0 || counts!.unavailabilities > 0);
              onConfirm(cascadeAll);
            }}
          >
            {hasCounts &&
            (counts!.assignments > 0 || counts!.unavailabilities > 0)
              ? "Delete All Records"
              : t("templates.deleteWithCascade") || "Delete with Demands"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
