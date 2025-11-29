"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useTranslations } from "next-intl";
import { Card, CardContent } from "@/components/ui/card";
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
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  CreatePartialSchema,
  LeaveKind,
  LeaveStatus,
} from "@/lib/schemas/leaveRequests";
import { Pencil, Trash2, Calendar, Clock } from "lucide-react";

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

type ShiftTemplate = {
  id: string;
  code: string;
  startMinute: number;
  endMinute: number;
  isNight: boolean;
};

export default function LeaveTimeOffPage() {
  const t = useTranslations("LeaveRequests");

  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"leave" | "time-off">("leave");
  const [hospitalId, setHospitalId] = useState<string | null>(null);
  const [departmentId, setDepartmentId] = useState<string | null>(null);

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
        departmentId: data.departmentId as string | null,
      };
    } catch (error) {
      console.error(error);
      return { hospitalId: null, departmentId: null };
    }
  }, []);

  // Form state
  const [formData, setFormData] = useState({
    kind: "FULL_DAY" as LeaveKind,
    startDate: "",
    endDate: "",
    reason: "",
    templateId: "",
  });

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

  const loadTemplates = useCallback(async (deptId: string) => {
    try {
      console.log("[LeavePage] Calling /api/shift-templates with:", {
        departmentId: deptId,
      });

      const res = await fetch(`/api/shift-templates?departmentId=${deptId}`);
      console.log("[LeavePage] /api/shift-templates status:", res.status);

      const text = await res.text();
      console.log("[LeavePage] /api/shift-templates raw body:", text);

      if (!res.ok) {
        throw new Error(
          `Failed to load templates: status ${res.status} body: ${text}`
        );
      }

      const data = JSON.parse(text);
      console.log(
        "[LeavePage] Parsed templates data:",
        data.templates,
        "count:",
        data.templates?.length ?? 0
      );

      setTemplates(data.templates || []);
    } catch (error) {
      console.error("[LeavePage] Error in loadTemplates:", error);
      toast.error("Failed to load shift templates");
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadAllData = async () => {
      console.log("[LeavePage] ===== loadAllData START =====");
      setLoading(true);

      // 1. Load User Context (Hospital/Department IDs)
      const userContext = await loadDepartmentAndHospitalId();
      console.log("[LeavePage] userContext:", userContext);

      if (isMounted) {
        setHospitalId(userContext.hospitalId);
        setDepartmentId(userContext.departmentId);
      }

      // 2. Load Requests (doesn't need departmentId)
      console.log("[LeavePage] Loading leave requests...");
      await loadRequests();
      console.log("[LeavePage] Finished loading leave requests");

      // 3. Load Templates (requires departmentId)
      if (userContext.departmentId) {
        console.log(
          "[LeavePage] Loading templates for departmentId:",
          userContext.departmentId
        );
        await loadTemplates(userContext.departmentId);
      } else {
        console.warn(
          "[LeavePage] No departmentId for user, skip loading templates"
        );
      }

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
  }, [loadDepartmentAndHospitalId, loadRequests, loadTemplates]);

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
      kind: "FULL_DAY",
      startDate: "",
      endDate: "",
      reason: "",
      templateId: "",
    });
    setEditingId(null);
  };

  const handleSubmit = async () => {
    try {
      setSubmitting(true);

      if (!formData.startDate) {
        toast.error("Please select a start date");
        return;
      }

      if (activeTab === "leave" && !formData.endDate) {
        toast.error("Please select an end date");
        return;
      }

      if (activeTab === "time-off" && !formData.templateId) {
        toast.error("Please select a shift template");
        return;
      }

      const baseData = {
        startDate: formData.startDate,
        reason: formData.reason || undefined,
      };

      const data =
        activeTab === "leave"
          ? {
              ...baseData,
              kind: "FULL_DAY" as const,
              endDate: formData.endDate,
            }
          : {
              ...baseData,
              kind: "PARTIAL" as const,
              // optional endDate for partial
              ...(formData.endDate ? { endDate: formData.endDate } : {}),
              templateId: formData.templateId, // ✅ required for PARTIAL
            };

      let validationResult;
      if (data.kind === "FULL_DAY") {
        validationResult = CreateFullDaySchema.safeParse(data);
      } else {
        validationResult = CreatePartialSchema.safeParse(data);
      }

      if (!validationResult.success) {
        console.error(
          "[LeavePage] Validation error:",
          validationResult.error.flatten()
        );
        toast.error("Validation failed");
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
        throw new Error(errorData.error || "Failed to submit request");
      }

      toast.success(editingId ? "Request updated" : "Request submitted");
      setShowForm(false);
      resetForm();
      await loadRequests();
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "Failed to submit");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAction = async (id: string, action: "cancel" | "delete") => {
    if (!confirm(`Are you sure you want to ${action} this request?`)) return;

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
        throw new Error(errorData.error || `Failed to ${action} request`);
      }

      toast.success(`Request ${action}ed`);
      await loadRequests();
    } catch (error) {
      console.error(error);
      toast.error(
        error instanceof Error ? error.message : `Failed to ${action}`
      );
    }
  };

  const formatDate = (dateStr: string) => {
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

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      if (activeTab === "leave") return req.kind === "FULL_DAY";
      return req.kind === "PARTIAL";
    });
  }, [requests, activeTab]);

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
        <h1 className="text-2xl font-semibold">Leave & Time Off</h1>
        <Button onClick={() => setShowForm(true)}>
          <Calendar className="w-4 h-4 mr-2" />
          New Request
        </Button>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as "leave" | "time-off")}
      >
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="leave">{t("kinds.FULL_DAY")}</TabsTrigger>
          <TabsTrigger value="time-off">{t("kinds.PARTIAL")}</TabsTrigger>
        </TabsList>

        <TabsContent value="leave" className="space-y-4">
          <LeaveRequestsList
            requests={filteredRequests}
            onEdit={(id) => {
              const req = requests.find((r) => r.id === id);
              if (req) {
                setFormData({
                  kind: req.kind,
                  startDate: req.startDate.split("T")[0],
                  endDate: req.endDate?.split("T")[0] || "",
                  reason: req.reason || "",
                  templateId: "",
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
        </TabsContent>

        <TabsContent value="time-off" className="space-y-4">
          <LeaveRequestsList
            requests={filteredRequests}
            onEdit={(id) => {
              const req = requests.find((r) => r.id === id);
              if (req) {
                setFormData({
                  kind: req.kind,
                  startDate: req.startDate.split("T")[0],
                  endDate: req.endDate?.split("T")[0] || "",
                  reason: req.reason || "",
                  templateId: "",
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
        </TabsContent>
      </Tabs>

      {/* Form Dialog */}
      <Dialog
        open={showForm}
        onOpenChange={(open) => !open && setShowForm(false)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Edit Request" : "New Leave Request"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="startDate">{t("fields.startDate")}</Label>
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

            {activeTab === "leave" && (
              <div>
                <Label htmlFor="endDate">{t("fields.endDate")}</Label>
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
            )}

            {activeTab === "time-off" && (
              <div>
                <Label htmlFor="template">Shift Template</Label>
                <Select
                  value={formData.templateId}
                  onValueChange={(value) =>
                    setFormData((prev) => ({ ...prev, templateId: value }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select template" />
                  </SelectTrigger>
                  <SelectContent>
                    {templates.map((template) => (
                      <SelectItem key={template.id} value={template.id}>
                        {template.code}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div>
              <Label htmlFor="reason">{t("fields.reason")}</Label>
              <textarea
                id="reason"
                value={formData.reason}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                  setFormData((prev) => ({ ...prev, reason: e.target.value }))
                }
                placeholder="Optional reason"
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm resize-none"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
            <Button onClick={handleSubmit} disabled={submitting}>
              {submitting ? "Submitting..." : editingId ? "Update" : "Submit"}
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
          <p className="text-muted-foreground">No requests found</p>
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
                <th className="text-left py-3 px-4 font-medium">Type</th>
                <th className="text-left py-3 px-4 font-medium">Dates</th>
                <th className="text-left py-3 px-4 font-medium">Status</th>
                <th className="text-left py-3 px-4 font-medium">Reason</th>
                <th className="text-left py-3 px-4 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr key={request.id} className="border-b hover:bg-gray-50">
                  <td className="py-3 px-4">
                    {request.kind === "FULL_DAY" ? (
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4" />
                        Full Day
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4" />
                        Partial
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    {formatDate(request.startDate)}
                    {request.endDate &&
                      request.endDate !== request.startDate && (
                        <> - {formatDate(request.endDate)}</>
                      )}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`font-medium ${getStatusColor(
                        request.status
                      )}`}
                    >
                      {t(`statuses.${request.status}`)}
                    </span>
                  </td>
                  <td className="py-3 px-4">{request.reason || "-"}</td>
                  <td className="py-3 px-4">
                    {request.status === "PENDING" && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="sm">
                            Actions
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => onEdit(request.id)}>
                            <Pencil className="w-4 h-4 mr-2" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => onAction(request.id, "cancel")}
                            className="text-orange-600"
                          >
                            Cancel
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => onAction(request.id, "delete")}
                            className="text-red-600"
                          >
                            <Trash2 className="w-4 h-4 mr-2" />
                            Delete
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
