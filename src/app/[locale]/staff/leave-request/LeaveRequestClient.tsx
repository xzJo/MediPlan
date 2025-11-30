"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useTranslations } from "next-intl";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { Loader } from "@/components/Loader";
import { supabase } from "@/lib/supabaseClient";
import {
  CreateFullDaySchema,
  LeaveKind,
  LeaveStatus,
} from "@/lib/schemas/leaveRequests";
import { Pencil, Trash2, MoreVertical } from "lucide-react";

type LeaveRequest = {
  id: string;
  kind: LeaveKind;
  status: LeaveStatus;
  startDate: string;
  endDate: string | null;
  reason: string | null;
  createdAt: string;
  staff: {
    name: string;
    email: string;
  };
};

export default function LeaveRequestClient() {
  const t = useTranslations("LeaveRequests");

  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [hospitalId, setHospitalId] = useState<string | null>(null);

  // Form state – full day only
  const [formData, setFormData] = useState({
    startDate: "",
    endDate: "",
    reason: "",
  });

  const loadDepartmentAndHospitalId = useCallback(async () => {
    try {
      console.log("[LeavePage] Calling /api/whoami...");
      const res = await fetch("/api/whoami");
      console.log("[LeavePage] /api/whoami status:", res.status);
      if (!res.ok) throw new Error("Failed to get user info");
      const data = await res.json();
      console.log("[LeavePage] /api/whoami response:", data);
      return {
        hospitalId: data.hospitalId as string | null,
      };
    } catch (error) {
      console.error(error);
      return { hospitalId: null };
    }
  }, []);

  const loadRequests = useCallback(async () => {
    try {
      const res = await fetch("/api/leave-requests");
      if (!res.ok) throw new Error("Failed to load requests");
      const data = await res.json();
      setRequests(data.requests || []);
    } catch (error) {
      console.error(error);
      toast.error(t("loadFailed"));
    }
  }, [t]);

  useEffect(() => {
    let isMounted = true;

    const loadAllData = async () => {
      console.log("[LeavePage] ===== loadAllData START =====");
      setLoading(true);

      const userContext = await loadDepartmentAndHospitalId();
      console.log("[LeavePage] userContext:", userContext);

      if (isMounted) {
        setHospitalId(userContext.hospitalId);
      }

      console.log("[LeavePage] Loading leave requests...");
      await loadRequests();
      console.log("[LeavePage] Finished loading leave requests");

      if (isMounted) {
        setLoading(false);
        console.log("[LeavePage] setLoading(false)");
      }
      console.log("[LeavePage] ===== loadAllData END =====");
    };

    loadAllData();

    return () => {
      isMounted = false;
    };
  }, [loadDepartmentAndHospitalId, loadRequests]);

  // Realtime subscription
  useEffect(() => {
    if (!hospitalId) return;

    const channel = supabase
      .channel(`leave-requests:hospital-${hospitalId}`)
      .on("broadcast", { event: "*" }, (payload) => {
        console.log("Realtime update:", payload);
        loadRequests(); // Reload data on any change
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadRequests, hospitalId]);

  const resetForm = () => {
    setFormData({
      startDate: "",
      endDate: "",
      reason: "",
    });
    setEditingId(null);
  };

  const handleSubmit = async () => {
    try {
      setSubmitting(true);

      if (!formData.startDate) {
        toast.error(t("errors.missingStartDate"));
        return;
      }

      if (!formData.endDate) {
        toast.error(t("errors.missingEndDate"));
        return;
      }

      const data = {
        kind: "FULL_DAY" as const,
        startDate: formData.startDate,
        endDate: formData.endDate,
        reason: formData.reason || undefined,
      };

      const validationResult = CreateFullDaySchema.safeParse(data);

      if (!validationResult.success) {
        console.error(
          "[LeavePage] Validation error:",
          validationResult.error.flatten()
        );
        toast.error(t("errors.validationFailed"));
        return;
      }

      const method = editingId ? "PATCH" : "POST";
      const url = editingId
        ? `/api/leave-requests/${editingId}`
        : "/api/leave-requests";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validationResult.data),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || t("errors.submitFailed"));
      }

      toast.success(
        editingId ? t("toasts.requestUpdated") : t("toasts.requestSubmitted")
      );
      setShowForm(false);
      resetForm();
      await loadRequests();
    } catch (error) {
      console.error(error);
      toast.error(
        error instanceof Error ? error.message : t("errors.submitFailed")
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAction = async (id: string, action: "cancel" | "delete") => {
    const confirmMessage =
      action === "cancel"
        ? t("actions.confirmCancel")
        : t("actions.confirmDelete");

    if (!confirm(confirmMessage)) return;

    try {
      const method = action === "cancel" ? "PATCH" : "DELETE";
      const body =
        action === "cancel"
          ? JSON.stringify({ status: "CANCELED" })
          : undefined;

      const res = await fetch(`/api/leave-requests/${id}`, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body,
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(
          errorData.error ||
            (action === "cancel"
              ? t("errors.cancelFailed")
              : t("errors.deleteFailed"))
        );
      }

      toast.success(
        action === "cancel"
          ? t("toasts.requestCanceled")
          : t("toasts.requestDeleted")
      );
      await loadRequests();
    } catch (error) {
      console.error(error);
      toast.error(
        error instanceof Error
          ? error.message
          : action === "cancel"
          ? t("errors.cancelFailed")
          : t("errors.deleteFailed")
      );
    }
  };

  const formatDate = (dateStr: string) => {
    // If you need locale-aware formatting per language you can use Intl.DateTimeFormat,
    // but this keeps the behavior identical and lets the browser pick locale.
    return new Date(dateStr).toLocaleDateString();
  };

  const getStatusColor = (status: LeaveStatus) => {
    switch (status) {
      case "PENDING":
        return "text-yellow-600";
      case "APPROVED":
        return "text-green-600";
      case "REJECTED":
        return "text-red-600";
      case "CANCELED":
        return "text-gray-600";
      default:
        return "text-gray-600";
    }
  };

  // only show full-day requests
  const filteredRequests = useMemo(
    () => requests.filter((req) => req.kind === "FULL_DAY"),
    [requests]
  );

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
    <div className="w-full p-4 lg:max-w-xxl lg:mx-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <Button
          onClick={() => {
            resetForm();
            setShowForm(true);
          }}
        >
          {t("newLeaveButton")}
        </Button>
      </div>

      <LeaveRequestsList
        requests={filteredRequests}
        onEdit={(id) => {
          const req = requests.find((r) => r.id === id);
          if (req) {
            setFormData({
              startDate: req.startDate.split("T")[0],
              endDate: req.endDate?.split("T")[0] || "",
              reason: req.reason || "",
            });
            setEditingId(id);
            setShowForm(true);
          }
        }}
        onAction={handleAction}
        formatDate={formatDate}
        getStatusColor={getStatusColor}
        t={t}
      />

      {/* Form Dialog */}
      <Dialog
        open={showForm}
        onOpenChange={(open) => !open && setShowForm(false)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingId ? t("dialog.editTitle") : t("dialog.newTitle")}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="startDate" className="block mb-1">
                {t("fields.startDate")}
              </Label>
              <Input
                id="startDate"
                type="date"
                value={formData.startDate}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    startDate: e.target.value,
                  }))
                }
                min={new Date().toISOString().split("T")[0]}
              />
            </div>

            <div>
              <Label htmlFor="endDate" className="block mb-1">
                {t("fields.endDate")}
              </Label>
              <Input
                id="endDate"
                type="date"
                value={formData.endDate}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    endDate: e.target.value,
                  }))
                }
                min={formData.startDate}
              />
            </div>

            <div>
              <Label htmlFor="reason" className="block mb-1">
                {t("fields.reason")}
              </Label>
              <textarea
                id="reason"
                value={formData.reason}
                onChange={(
                  e: React.ChangeEvent<HTMLTextAreaElement> // keep your original typing
                ) =>
                  setFormData((prev) => ({ ...prev, reason: e.target.value }))
                }
                placeholder={t("placeholders.reason")}
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm resize-none"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowForm(false)}>
              {t("buttons.cancel")}
            </Button>
            <Button onClick={handleSubmit} disabled={submitting}>
              {submitting
                ? t("buttons.submitting")
                : editingId
                ? t("buttons.update")
                : t("buttons.submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LeaveRequestsList({
  requests,
  onEdit,
  onAction,
  formatDate,
  getStatusColor,
  t,
}: {
  requests: LeaveRequest[];
  onEdit: (id: string) => void;
  onAction: (id: string, action: "cancel" | "delete") => void;
  formatDate: (date: string) => string;
  getStatusColor: (status: LeaveStatus) => string;
  t: ReturnType<typeof useTranslations>;
}) {
  if (requests.length === 0) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <p className="text-muted-foreground">{t("table.empty")}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse" role="table">
            <thead>
              <tr className="border-b">
                <th className="text-left py-3 px-4 font-medium">
                  {t("table.dates")}
                </th>
                <th className="text-left py-3 px-4 font-medium">
                  {t("table.status")}
                </th>
                <th className="text-left py-3 px-4 font-medium">
                  {t("table.reason")}
                </th>
                <th className="text-left py-3 px-4 font-medium text-right w-0" />
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr key={request.id} className="border-b hover:bg-gray-50">
                  {/* Dates */}
                  <td className="py-3 px-4">
                    {formatDate(request.startDate)}
                    {request.endDate &&
                      request.endDate !== request.startDate && (
                        <> - {formatDate(request.endDate)}</>
                      )}
                  </td>

                  {/* Status */}
                  <td className="py-3 px-4">
                    <span
                      className={`font-medium ${getStatusColor(
                        request.status
                      )}`}
                    >
                      {t(`statuses.${request.status}`)}
                    </span>
                  </td>

                  {/* Reason with ellipsis */}
                  <td className="py-3 px-4">
                    <div
                      className="max-w-xs truncate"
                      title={request.reason ?? ""}
                    >
                      {request.reason || "-"}
                    </div>
                  </td>

                  {/* Actions: three dots, small column */}
                  <td className="py-3 px-2 text-right w-0">
                    {request.status === "PENDING" && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 p-0"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => onEdit(request.id)}>
                            <Pencil className="w-4 h-4 mr-2" />
                            {t("actions.edit")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => onAction(request.id, "delete")}
                            className="text-red-600"
                          >
                            <Trash2 className="w-4 h-4 mr-2" />
                            {t("actions.delete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
