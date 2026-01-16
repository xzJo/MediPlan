"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useQuery, useQueryClient, QueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { Pencil, Loader2, AlertTriangle } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Loader } from "@/components/Loader";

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

interface ManageShiftsClientProps {
  departmentId: string;
  initialTemplates: ShiftTemplate[];
  initialDemands: ShiftDemand[];
  initialDateRange: { from: string; to: string };
}
export default function ManageShiftsClient({
  departmentId,
  initialTemplates,
  initialDemands,
  initialDateRange,
}: ManageShiftsClientProps) {
  const t = useTranslations("ManageShifts");
  const qc = useQueryClient();

  return (
    <div className="w-full lg:max-w-xxl lg:mx-0">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
      </div>

      <Tabs defaultValue="templates" className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="templates">{t("tabs.templates")}</TabsTrigger>
          <TabsTrigger value="demands">{t("tabs.demands")}</TabsTrigger>
        </TabsList>

        <TabsContent value="templates" className="space-y-4">
          <ShiftTemplatesTab
            departmentId={departmentId}
            qc={qc}
            initialTemplates={initialTemplates}
          />
        </TabsContent>

        <TabsContent value="demands" className="space-y-4">
          <ShiftDemandsTab
            departmentId={departmentId}
            qc={qc}
            initialDemands={initialDemands}
            initialDateRange={initialDateRange}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// Shift Templates Tab
function ShiftTemplatesTab({
  departmentId,
  qc,
  initialTemplates,
}: {
  departmentId: string;
  qc: QueryClient;
  initialTemplates: ShiftTemplate[];
}) {
  const t = useTranslations("ManageShifts");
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
  const [simpleDelete, setSimpleDelete] = useState<{
    show: boolean;
    templateId: string | null;
  }>({ show: false, templateId: null });

  const { data: templates = [], isLoading: loading } = useQuery<
    ShiftTemplate[]
  >({
    queryKey: ["shift-templates", departmentId],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("departmentId", departmentId);

      const res = await fetch(`/api/shift-templates?${params}`);

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to load shift templates");
      }
      const data: unknown = await res.json();

      if (Array.isArray(data)) {
        return data;
      }

      if (
        typeof data === "object" &&
        data !== null &&
        "templates" in data &&
        Array.isArray((data as { templates: unknown }).templates)
      ) {
        return (data as { templates: ShiftTemplate[] }).templates;
      }

      console.error("Unexpected shift-templates response:", data);
      return [];
    },
    initialData: initialTemplates.length > 0 ? initialTemplates : undefined,
    staleTime: 5 * 60 * 1000,
    retry: 2,
  });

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
        toast.error(t("templates.deleteError"));
        throw new Error(msg);
      }
      await qc.invalidateQueries({
        queryKey: ["shift-templates", departmentId],
      });
      await qc.invalidateQueries({ queryKey: ["schedules"] });
      await qc.invalidateQueries({ queryKey: ["schedule"] });
      setCascadeModal({ show: false, templateId: null });
      toast.success(t("templates.deleteSuccess"));
    } catch (error) {
      console.error(error);
      if (
        error instanceof Error &&
        !error.message.includes("Failed to delete")
      ) {
        toast.error(t("templates.deleteError"));
      }
    }
  };

  const filteredTemplates = templates;

  return (
    <div className="space-y-4">
      {/* Templates Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 flex items-center justify-center">
              <Loader />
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
                className="w-full table-fixed text-sm border-collapse"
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
                  {filteredTemplates.map((template: ShiftTemplate) => (
                    <ShiftTemplateRow
                      key={template.id}
                      template={template}
                      isEditing={editingId === template.id}
                      onEdit={() => setEditingId(template.id)}
                      onCancel={() => setEditingId(null)}
                      onSave={async (updatedFields) => {
                        try {
                          const res = await fetch(
                            `/api/shift-templates/${template.id}`,
                            {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify(updatedFields),
                            }
                          );

                          if (!res.ok) {
                            const errorData = await res.json();
                            if (res.status === 409) {
                              toast.error(errorData.error);
                              throw new Error(errorData.error);
                            }
                            throw new Error("Failed to update");
                          }

                          const updatedItem = await res.json();

                          qc.setQueryData(
                            ["shift-templates", departmentId],
                            (oldData: ShiftTemplate[] | undefined) => {
                              if (!oldData) return [];

                              const newList = oldData.map((t) =>
                                t.id === updatedItem.id ? updatedItem : t
                              );

                              return newList.sort((a, b) =>
                                a.code.localeCompare(b.code)
                              );
                            }
                          );

                          setEditingId(null);
                          toast.success(t("templates.updateSuccess"));
                        } catch (error) {
                          console.error(error);
                          toast.error(t("templates.updateError"));
                        }
                      }}
                      onDelete={() => {
                        setSimpleDelete({
                          show: true,
                          templateId: template.id,
                        });
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-end sm:flex-row gap-2">
        <Button onClick={() => setIsCreating(true)}>
          {t("templates.create")}
        </Button>
      </div>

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
                throw new Error(errorData.error || t("templates.createError"));
              }
              const createdItem = await res.json();
              qc.setQueryData(
                ["shift-templates", departmentId],
                (oldData: ShiftTemplate[] | undefined) => {
                  const current = oldData || [];
                  // Add new item and resort by code (A-Z) to keep table order
                  return [...current, createdItem].sort((a, b) =>
                    a.code.localeCompare(b.code)
                  );
                }
              );
              setIsCreating(false);
              toast.success(t("templates.createSuccess"));
            } catch (error) {
              console.error(error);
              toast.error(t("templates.createError"));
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

      {/* Simple Delete Modal - Now makes the API call on confirm */}
      {simpleDelete.show && simpleDelete.templateId && (
        <SimpleDeleteModal
          onClose={() => setSimpleDelete({ show: false, templateId: null })}
          onConfirm={async () => {
            const targetId = simpleDelete.templateId;
            if (!targetId) return;
            try {
              const res = await fetch(`/api/shift-templates/${targetId}`, {
                method: "DELETE",
              });

              // Check for dependencies (409 conflict)
              if (res.status === 409) {
                const errorData = await res.json();
                setSimpleDelete({ show: false, templateId: null });
                setCascadeModal({
                  show: true,
                  templateId: simpleDelete.templateId,
                  counts: {
                    demands: errorData.demands || 0,
                    assignments: errorData.assignments || 0,
                    unavailabilities: errorData.unavailabilities || 0,
                  },
                  message: errorData.message,
                });
                return;
              }

              if (!res.ok) {
                throw new Error("Failed to delete template");
              }

              qc.setQueryData(
                ["shift-templates", departmentId],
                (old: ShiftTemplate[] | undefined) => {
                  return (old || []).filter((t) => t.id !== targetId);
                }
              );
              await qc.invalidateQueries({ queryKey: ["schedules"] });
              await qc.invalidateQueries({ queryKey: ["schedule"] });
              toast.success(t("templates.deleteSuccess"));
            } catch {
              toast.error(t("templates.deleteError"));
            } finally {
              setSimpleDelete({ show: false, templateId: null });
            }
          }}
        />
      )}
    </div>
  );
}

function ShiftDemandsTab({
  departmentId,
  qc,
  initialDemands,
  initialDateRange,
}: {
  departmentId: string;
  qc: QueryClient;
  initialDemands: ShiftDemand[];
  initialDateRange: { from: string; to: string };
}) {
  const t = useTranslations("ManageShifts");
  const [startDate, setStartDate] = useState(initialDateRange.from);
  const [endDate, setEndDate] = useState(initialDateRange.to);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(
    null
  );

  // edit mode per row: "idle" | "row" | "cells"
  type RowEditMode = "idle" | "row" | "cells";
  const [rowMode, setRowMode] = useState<Record<string, RowEditMode>>({});
  const [rowApplying, setRowApplying] = useState<Record<string, boolean>>({});
  const [rowValue, setRowValue] = useState<Record<string, number>>({});

  const [rowDrafts, setRowDrafts] = useState<
    Record<string, Record<string, number>>
  >({});
  const [rowSaving, setRowSaving] = useState<Record<string, boolean>>({});

  // current display for a cell (honors optimisticUpdates)
  const currentDisplayFor = (date: string, templateId: string) => {
    const demand = getDemandForDateAndTemplate(date, templateId);
    return demand?.required || 0;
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
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { [templateId]: _rm, ...rest } = prev;
      return rest;
    });
    setRowValue((prev) => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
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
    const targetTemplate = templates.find(
      (t: ShiftTemplate) => t.id === templateId
    );
    try {
      setRowApplying((prev) => ({ ...prev, [templateId]: true }));
      const res = await fetch("/api/shift-demands/bulk-upsert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          departmentId,
          items: dates.map((date) => ({
            date,
            templateCode: targetTemplate?.code,
            required: value,
          })),
        }),
      });
      if (!res.ok) {
        throw new Error("Failed to save demand");
      }
      toast.success(t("demands.applyRowSuccess"));
      qc.setQueryData(
        ["shift-demands", departmentId, startDate, endDate],
        (oldData: ShiftDemand[] | undefined) => {
          const current = oldData ? [...oldData] : [];

          dates.forEach((date) => {
            // Check if demand exists
            const existingIdx = current.findIndex(
              (d) => d.date === date && d.templateId === templateId
            );

            if (existingIdx >= 0) {
              // Update existing
              current[existingIdx] = {
                ...current[existingIdx],
                required: value,
              };
            } else {
              // Create new (Optimistic)
              current.push({
                id: `temp-${date}-${templateId}`,
                departmentId,
                templateId,
                date,
                required: value,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              });
            }
          });
          return current;
        }
      );
      qc.invalidateQueries({
        queryKey: ["shift-demands", departmentId, startDate, endDate],
      });
      qc.invalidateQueries({ queryKey: ["schedules"] });
      qc.invalidateQueries({ queryKey: ["schedule"] });
      cancelRowEdit(templateId);
    } catch {
      toast.error(t("demands.applyRowError"));
    } finally {
      setIsSaving(false);
      setRowApplying((prev) => ({ ...prev, [templateId]: false }));
    }
  };

  const [isSaving, setIsSaving] = useState(false);

  // save cell drafts for a row (only changed cells)
  const saveCellEdits = async (templateId: string) => {
    try {
      setRowSaving((s) => ({ ...s, [templateId]: true }));

      const drafts = rowDrafts[templateId] || {};
      const changes = dates.filter(
        (d) => drafts[d] !== currentDisplayFor(d, templateId)
      );

      if (changes.length === 0) {
        // nothing to save
        cancelRowEdit(templateId);
        return;
      }

      const res = await fetch("/api/shift-demands/bulk-upsert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          departmentId,
          mode: "merge",
          items: changes.map((date) => ({
            date,
            templateCode: templates.find(
              (template: ShiftTemplate) => template.id === templateId
            )!.code,
            required: drafts[date] ?? 0,
          })),
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to save cell edits");
      }

      toast.success(t("demands.saveCellsSuccess"));
      qc.setQueryData(
        ["shift-demands", departmentId, startDate, endDate],
        (oldData: ShiftDemand[] | undefined) => {
          const current = oldData ? [...oldData] : [];

          dates.forEach((date) => {
            // Check if demand exists
            const existingIdx = current.findIndex(
              (d) => d.date === date && d.templateId === templateId
            );

            if (existingIdx >= 0) {
              // Update existing
              current[existingIdx] = {
                ...current[existingIdx],
                required: drafts[date] ?? 0,
              };
            } else {
              // Create new (Optimistic)
              current.push({
                id: `temp-${date}-${templateId}`,
                departmentId,
                templateId,
                date,
                required: drafts[date] ?? 0,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              });
            }
          });
          return current;
        }
      );
      qc.invalidateQueries({
        queryKey: ["shift-demands", departmentId, startDate, endDate],
      });
      await qc.invalidateQueries({ queryKey: ["schedules"] });
      await qc.invalidateQueries({ queryKey: ["schedule"] });
      cancelRowEdit(templateId);
    } catch (error) {
      console.error(error);
      toast.error(t("demands.saveCellsError"));
    } finally {
      setIsSaving(false);
      setRowSaving((s) => ({ ...s, [templateId]: false }));
    }
  };

  const { data: templates = [], isLoading: templatesLoading } = useQuery<
    ShiftTemplate[]
  >({
    queryKey: ["shift-templates", departmentId],
    queryFn: async () => {
      const res = await fetch(
        `/api/shift-templates?departmentId=${departmentId}`
      );
      if (!res.ok) throw new Error("Failed to load templates");
      const data = await res.json();
      return data;
    },
    staleTime: 5 * 60 * 1000,
    retry: 2,
  });

  // CHANGE: Simplify enabled condition
  const { data: demands = [], isLoading: demandsLoading } = useQuery<
    ShiftDemand[]
  >({
    queryKey: ["shift-demands", departmentId, startDate, endDate],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("departmentId", departmentId); // CHANGE: Always set it
      params.set("dateFrom", startDate);
      params.set("dateTo", endDate);

      const res = await fetch(`/api/shift-demands?${params}`);
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to load shift demands");
      }
      const data: unknown = await res.json();

      if (Array.isArray(data)) {
        return data;
      }

      if (
        typeof data === "object" &&
        data !== null &&
        "demands" in data &&
        Array.isArray((data as { demands: unknown }).demands)
      ) {
        return (data as { demands: ShiftDemand[] }).demands;
      }

      console.error("Unexpected shift-demands response:", data);
      return [];
    },
    initialData: initialDemands.length > 0 ? initialDemands : undefined,
    staleTime: 2 * 60 * 1000,
    retry: 2,
  });

  const dayCount = Math.max(
    1,
    Math.ceil(
      (new Date(endDate).getTime() - new Date(startDate).getTime()) /
        (1000 * 60 * 60 * 24)
    ) + 1
  );

  const filteredTemplates = templates;

  const dates: string[] = [];
  const start = new Date(startDate);
  const end = new Date(endDate);
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    dates.push(d.toISOString().split("T")[0]);
  }

  const toYMD = (input: string) => new Date(input).toISOString().slice(0, 10);

  const getDemandForDateAndTemplate = (date: string, templateId: string) => {
    return demands.find(
      (d: ShiftDemand) => toYMD(d.date) === date && d.templateId === templateId
    );
  };

  return (
    <div className="space-y-4">
      {/* Controls */}
      <Card>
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
          </div>
        </CardContent>
      </Card>

      {/* Demands Grid */}
      <Card>
        <CardContent className="p-0">
          {demandsLoading || templatesLoading ? (
            <ShiftDemandsSkeleton
              dateCount={dayCount}
              rowCount={templates.length || 5}
            />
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
                  {filteredTemplates.map((template: ShiftTemplate) => {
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
                          {/* ROW MODE: whole-row controls in the Actions column */}
                          {rowMode[template.id] === "row" && (
                            <div className="flex items-center justify-end gap-2">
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
                                aria-label={`${template.code} ${t(
                                  "demands.required"
                                )}`}
                              />
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={async () => {
                                  setIsSaving(true);
                                  await applyRowValue(template.id);
                                }}
                                disabled={isSaving}
                              >
                                {isSaving
                                  ? t("demands.saving")
                                  : t("demands.save")}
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

                          {/* CELLS MODE: save/cancel for cell edits */}
                          {rowMode[template.id] === "cells" && (
                            <div className="flex gap-2 justify-end">
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={!!rowSaving[template.id]}
                                onClick={async () => {
                                  setIsSaving(true);
                                  await saveCellEdits(template.id);
                                }}
                              >
                                {isSaving
                                  ? t("demands.saving")
                                  : t("demands.save")}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={async () => {
                                  setIsSaving(true);
                                  await cancelRowEdit(template.id);
                                }}
                                disabled={isSaving}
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
  onDelete: () => void;
}) {
  const t = useTranslations("ManageShifts");
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    code: template.code,
    startMinute: template.startMinute,
    endMinute: template.endMinute,
    isNight: template.isNight,
  });

  const formatTime = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hours.toString().padStart(2, "0")}:${mins
      .toString()
      .padStart(2, "0")}`;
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
            <Button
              size="sm"
              onClick={async () => {
                setSaving(true);
                await handleSave();
              }}
              disabled={saving}
            >
              {saving ? t("templates.saving") : t("templates.save")}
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
      <td className="py-3 px-4 font-medium w-full">{template.code}</td>
      <td className="py-3 px-4 w-full">{formatTime(template.startMinute)}</td>
      <td className="py-3 px-4 w-full">{formatTime(template.endMinute)}</td>
      <td className="py-3 px-4 text-center w-full">
        {template.isNight ? "✓" : ""}
      </td>
      <td className="py-3 px-4 w-full">
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={onEdit}>
            {t("templates.edit")}
          </Button>
          <Button size="sm" variant="outline" onClick={onDelete}>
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
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState({
    code: "",
    startMinute: 480, // 8:00
    endMinute: 1020, // 17:00
    isNight: false,
  });

  const formatTime = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hours.toString().padStart(2, "0")}:${mins
      .toString()
      .padStart(2, "0")}`;
  };

  const parseTime = (timeStr: string) => {
    const [hours, minutes] = timeStr.split(":").map(Number);
    return hours * 60 + minutes;
  };

  const handleSave = async () => {
    // Validation
    if (!formData.code.trim()) {
      toast.error(t("templates.validation.codeRequired"));
      return;
    }

    if (!formData.isNight && formData.endMinute <= formData.startMinute) {
      toast.error(t("templates.validation.endAfterStart"));
      return;
    }

    try {
      setIsSaving(true);
      await onSave({
        departmentId,
        code: formData.code.trim(),
        startMinute: formData.startMinute,
        endMinute: formData.endMinute,
        isNight: formData.isNight,
      });
      setIsSaving(false);
    } catch (error) {
      console.error(error);
      setIsSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogOverlay className="bg-black/40" />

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
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? "Saving..." : t("templates.save")}
          </Button>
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
  const [isDeleting, setIsDeleting] = useState(false);
  const hasCounts =
    counts &&
    (counts.demands > 0 ||
      counts.assignments > 0 ||
      counts.unavailabilities > 0);

  const isHighRisk =
    counts && (counts.assignments > 0 || counts.unavailabilities > 0);

  const handleDelete = async () => {
    setIsDeleting(true);
    const cascadeAll =
      hasCounts && (counts!.assignments > 0 || counts!.unavailabilities > 0);

    try {
      await onConfirm(cascadeAll);
    } catch (error) {
      console.error(error);
      setIsDeleting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !isDeleting && !open && onClose()}>
      <DialogOverlay className="bg-black/40" />

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {t("templates.cascadeDeleteTitle") || "Delete template"}
          </DialogTitle>
        </DialogHeader>

        {message && (
          <p className="text-sm text-amber-600 mb-4 p-3 bg-amber-50 rounded">
            {message}
          </p>
        )}

        {hasCounts && (
          <div className="text-sm text-gray-600 mb-4">
            <p className="mb-2 font-medium">{t("deleteCascade.title")}</p>
            <ul className="list-disc list-inside space-y-1 ml-1">
              {counts!.demands > 0 && (
                <li className="text-red-600 font-medium">
                  <span className="font-semibold">{counts!.demands}</span>{" "}
                  {t("deleteCascade.shiftDemands")}
                </li>
              )}
              {counts!.assignments > 0 && (
                <li className="text-red-600 font-medium">
                  <span className="font-semibold">{counts!.assignments}</span>{" "}
                  {t("deleteCascade.assignments")}
                </li>
              )}
              {counts!.unavailabilities > 0 && (
                <li className="text-red-600 font-medium">
                  <span className="font-semibold">
                    {counts!.unavailabilities}
                  </span>{" "}
                  {t("deleteCascade.unavailabilities")}
                </li>
              )}
            </ul>
          </div>
        )}

        <p className="text-sm text-gray-600 mb-6">
          {hasCounts
            ? isHighRisk
              ? t("deleteCascade.highRiskWarning")
              : t("deleteCascade.lowRiskWarning")
            : t("templates.cascadeDeleteMessage") ||
              t("deleteCascade.lowRiskWarning")}
        </p>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={isDeleting}>
            {t("templates.cancel")}
          </Button>

          <Button
            variant="destructive"
            onClick={handleDelete}
            disabled={isDeleting}
          >
            {isDeleting ? (
              <>{t("deleteCascade.deleting")}</>
            ) : hasCounts &&
              (counts!.assignments > 0 || counts!.unavailabilities > 0) ? (
              t("deleteCascade.deleteTemplateRecords")
            ) : (
              t("templates.deleteWithCascade") || "Delete Template"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SimpleDeleteModal({
  onClose,
  onConfirm,
}: {
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("ManageShifts");
  const [isDeleting, setIsDeleting] = useState(false);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogOverlay className="bg-black/40" />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("templates.deleteTitle")}</DialogTitle>
        </DialogHeader>

        <p className="text-sm text-gray-600">
          {t("templates.confirmDelete") ||
            "Are you sure you want to delete this template?"}
        </p>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>
            {t("templates.cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={isDeleting}
            onClick={async () => {
              setIsDeleting(true);
              await onConfirm();
            }}
          >
            {isDeleting ? t("templates.deleting") : t("templates.delete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ShiftDemandsSkeleton({ dateCount = 7, rowCount = 5 }) {
  // Create arrays for iteration
  const dates = Array(dateCount).fill(0);
  const rows = Array(rowCount).fill(0);

  return (
    <div className="overflow-x-auto border rounded-md">
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="border-b bg-gray-50/50">
            {/* Shift Column Header */}
            <th className="py-3 px-4 min-w-[140px]">
              <div className="h-4 w-20 bg-gray-200 rounded animate-pulse" />
            </th>
            {/* Date Headers */}
            {dates.map((_, i) => (
              <th key={i} className="py-3 px-2 min-w-[60px]">
                <div className="mx-auto h-8 w-12 bg-gray-200 rounded animate-pulse" />
              </th>
            ))}
            {/* Actions Header */}
            <th className="py-3 px-4 w-[160px]">
              <div className="ml-auto h-4 w-12 bg-gray-200 rounded animate-pulse" />
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((_, i) => (
            <tr key={i} className="border-b">
              {/* Shift Name Cell */}
              <td className="py-3 px-4">
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 rounded bg-gray-200 animate-pulse" />
                  <div className="h-4 w-16 bg-gray-200 rounded animate-pulse" />
                </div>
              </td>
              {/* Date Cells */}
              {dates.map((_, j) => (
                <td key={j} className="py-3 px-2">
                  <div className="mx-auto h-5 w-8 bg-gray-200 rounded animate-pulse" />
                </td>
              ))}
              {/* Action Cell */}
              <td className="py-3 px-4">
                <div className="ml-auto h-8 w-16 bg-gray-200 rounded animate-pulse" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
