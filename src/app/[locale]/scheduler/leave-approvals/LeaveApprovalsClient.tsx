// app/[locale]/scheduler/leave-approvals/LeaveApprovalsClient.tsx
"use client";

import {
  useEffect,
  useState,
  useCallback,
  useMemo,
  type ChangeEvent,
} from "react";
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
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader } from "@/components/Loader";
import { supabase } from "@/lib/supabaseClient";
import { LeaveStatus } from "@/lib/schemas/leaveRequests";
import { CheckCircle, XCircle } from "lucide-react";

type LeaveRequest = {
  id: string;
  kind: "FULL_DAY" | "PARTIAL";
  status: LeaveStatus;
  startDate: string;
  endDate: string | null;
  reason: string | null;
  createdAt: string;
  staff: {
    name: string;
    email: string;
    department: {
      name: string;
    } | null;
  };
};

export default function LeaveApprovalsClient() {
  const t = useTranslations("LeaveApprovals");

  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasNextPage, setHasNextPage] = useState(false);

  // Filter
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Dialog state
  const [decisionDialog, setDecisionDialog] = useState<{
    open: boolean;
    requestId: string | null;
    action: "approve" | "reject" | null;
    reason: string;
  }>({
    open: false,
    requestId: null,
    action: null,
    reason: "",
  });

  // Optimistic updates
  const [optimisticUpdates, setOptimisticUpdates] = useState<
    Record<string, Partial<LeaveRequest>>
  >({});

  const loadRequests = useCallback(
    async (cursor?: string, append = false) => {
      try {
        if (!append) setLoading(true);
        else setLoadingMore(true);

        const params = new URLSearchParams();
        if (cursor) params.set("cursor", cursor);
        params.set("limit", "20");

        if (statusFilter !== "all") {
          params.set("status", statusFilter);
        }

        const res = await fetch(`/api/schedules/leave-requests?${params}`);
        if (!res.ok) {
          const errorData = await res.json();
          throw new Error(errorData.error || "Failed to load requests");
        }

        const data = await res.json();
        const newRequests = data.requests || [];

        if (append) {
          setRequests((prev) => [...prev, ...newRequests]);
        } else {
          setRequests(newRequests);
        }

        setNextCursor(data.nextCursor);
        setHasNextPage(data.hasNextPage);
      } catch (err) {
        console.error(err);
        toast.error(t("loadFailed"));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [t, statusFilter]
  );

  const loadDepartments = useCallback(async () => {
    try {
      const res = await fetch("/api/departments");
      if (!res.ok) throw new Error("Failed to load departments");
      // If you later use departments, you can set state here.
    } catch (err) {
      console.error(err);
      toast.error(t("departments.loadFailed"));
    }
  }, [t]);

  // Initial load
  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      await Promise.all([loadRequests(), loadDepartments()]);
      setLoading(false);
    };
    loadData();
  }, [loadRequests, loadDepartments]);

  // Get hospital ID for realtime subscription
  const [hospitalId, setHospitalId] = useState<string | null>(null);

  const loadHospitalId = useCallback(async () => {
    try {
      const res = await fetch("/api/whoami");
      if (!res.ok) throw new Error("Failed to get user info");
      const data = await res.json();
      setHospitalId(data.hospitalId);
    } catch (error) {
      console.error(error);
    }
  }, []);

  // Load hospital ID on mount
  useEffect(() => {
    loadHospitalId();
  }, [loadHospitalId]);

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

  const handleDecision = async () => {
    if (!decisionDialog.requestId || !decisionDialog.action) return;

    const requestId = decisionDialog.requestId;
    const action = decisionDialog.action;
    const reason = decisionDialog.reason;

    // Optimistic update
    const optimisticStatus: LeaveStatus =
      action === "approve" ? "APPROVED" : "REJECTED";
    setOptimisticUpdates((prev) => ({
      ...prev,
      [requestId]: { status: optimisticStatus },
    }));

    setDecisionDialog({
      open: false,
      requestId: null,
      action: null,
      reason: "",
    });

    try {
      const res = await fetch(
        `/api/schedules/leave-requests/${requestId}/decision`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: optimisticStatus,
            reason: reason || undefined,
          }),
        }
      );

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || `Failed to ${action} request`);
      }

      const successKey =
        action === "approve" ? "toasts.approveSuccess" : "toasts.rejectSuccess";
      toast.success(t(successKey));

      setRequests((prev) =>
        prev.map((req) =>
          req.id === requestId
            ? {
                ...req,
                status: optimisticStatus,
                // keep existing reason if none provided
                reason: reason || req.reason,
              }
            : req
        )
      );

      // Clear optimistic override now that backend succeeded
      setOptimisticUpdates((prev) => {
        const next = { ...prev };
        delete next[requestId];
        return next;
      });
    } catch (err) {
      console.error(err);

      const errorKey =
        action === "approve" ? "toasts.approveError" : "toasts.rejectError";
      toast.error(t(errorKey));
    }
  };

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      const matchesStatus =
        statusFilter === "all" ||
        (optimisticUpdates[req.id]?.status || req.status) === statusFilter;
      return matchesStatus;
    });
  }, [requests, statusFilter, optimisticUpdates]);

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
        <div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger>
              <SelectValue placeholder={t("filters.status.placeholder")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("filters.status.all")}</SelectItem>
              <SelectItem value="PENDING">{t("statuses.PENDING")}</SelectItem>
              <SelectItem value="APPROVED">{t("statuses.APPROVED")}</SelectItem>
              <SelectItem value="REJECTED">{t("statuses.REJECTED")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Requests Table */}
      <Card>
        <CardContent className="p-0">
          {filteredRequests.length === 0 ? (
            <div className="flex items-center justify-center py-8 px-4">
              <p className="text-muted-foreground">
                {t("emptyState.noRequests")}
              </p>
            </div>
          ) : (
            <>
              {/* Make table horizontally scrollable on narrow screens */}
              <div className="overflow-x-auto">
                <table
                  className="min-w-[640px] w-full text-sm border-collapse"
                  role="table"
                >
                  {/* Column sizing */}
                  <colgroup className="hidden md:table-column-group">
                    <col className="md:w-1/4" /> {/* Staff */}
                    <col className="md:w-1/4" /> {/* Dates */}
                    <col className="md:w-1/6" /> {/* Status */}
                    <col className="md:w-1/3" /> {/* Reason */}
                    {/* Changed fixed width to w-auto so it expands to fit buttons side-by-side */}
                    <col className="w-auto" /> {/* Actions */}
                  </colgroup>

                  {/* Table Header */}
                  <thead className="border-b bg-muted/40">
                    <tr>
                      <th className="text-left py-3 px-4 font-medium">
                        {t("table.staff")}
                      </th>
                      <th className="text-left py-3 px-4 font-medium">
                        {t("table.dates")}
                      </th>
                      <th className="text-left py-3 px-4 font-medium">
                        {t("table.status")}
                      </th>
                      <th className="text-left py-3 px-4 font-medium">
                        {t("table.reason")}
                      </th>
                      <th className="text-right py-3 px-4 font-medium">
                        {t("table.actions")}
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredRequests.map((request) => {
                      const currentStatus =
                        optimisticUpdates[request.id]?.status || request.status;

                      return (
                        <tr
                          key={request.id}
                          className="border-b last:border-b-0 hover:bg-muted/40"
                        >
                          {/* Staff */}
                          <td className="py-3 px-4 align-top">
                            <div className="space-y-1">
                              <div className="font-medium break-words">
                                {request.staff.name}
                              </div>
                              <div className="text-xs text-muted-foreground break-words">
                                {request.staff.email}
                              </div>
                              {/* Mobile-only dates */}
                              <div className="mt-1 text-xs text-muted-foreground sm:hidden">
                                <span className="font-medium">
                                  {formatDate(request.startDate)}
                                </span>
                                {request.endDate &&
                                  request.endDate !== request.startDate && (
                                    <>
                                      {" "}
                                      -{" "}
                                      <span className="font-medium">
                                        {formatDate(request.endDate)}
                                      </span>
                                    </>
                                  )}
                              </div>
                            </div>
                          </td>

                          {/* Dates (Desktop) */}
                          <td className="py-3 px-4 align-top hidden sm:table-cell">
                            <span className="whitespace-nowrap">
                              {formatDate(request.startDate)}
                              {request.endDate &&
                                request.endDate !== request.startDate && (
                                  <> - {formatDate(request.endDate)}</>
                                )}
                            </span>
                          </td>

                          {/* Status */}
                          <td className="py-3 px-4 align-top">
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${getStatusColor(
                                currentStatus
                              )}`}
                            >
                              {t(`statuses.${currentStatus}`)}
                            </span>
                          </td>

                          {/* Reason */}
                          <td className="py-3 px-4 align-top">
                            <p className="text-sm text-muted-foreground break-words line-clamp-3">
                              {request.reason || "-"}
                            </p>
                          </td>

                          {/* Actions */}
                          <td className="py-3 px-4 align-top">
                            <div className="flex justify-end h-full">
                              {currentStatus === "PENDING" && (
                                // UPDATED: flex-col on mobile (stack), lg:flex-row (side-by-side) on large screens
                                <div className="flex flex-col lg:flex-row gap-2 w-full lg:w-auto">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="w-full lg:w-auto" // Full width on mobile for easier tapping
                                    onClick={() =>
                                      setDecisionDialog({
                                        open: true,
                                        requestId: request.id,
                                        action: "approve",
                                        reason: "",
                                      })
                                    }
                                  >
                                    <CheckCircle className="w-4 h-4 mr-1" />
                                    {t("actions.approve")}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="w-full lg:w-auto"
                                    onClick={() =>
                                      setDecisionDialog({
                                        open: true,
                                        requestId: request.id,
                                        action: "reject",
                                        reason: "",
                                      })
                                    }
                                  >
                                    <XCircle className="w-4 h-4 mr-1" />
                                    {t("actions.reject")}
                                  </Button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Load More */}
              {hasNextPage && (
                <div className="p-4 border-t">
                  <Button
                    onClick={() => loadRequests(nextCursor!, true)}
                    disabled={loadingMore}
                    className="w-full sm:w-auto sm:min-w-[160px]"
                  >
                    {loadingMore ? t("actions.loading") : t("actions.loadMore")}
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Decision Dialog */}
      <Dialog
        open={decisionDialog.open}
        onOpenChange={(open) =>
          setDecisionDialog((prev) => ({ ...prev, open }))
        }
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {decisionDialog.action === "approve"
                ? t("dialog.approveTitle")
                : t("dialog.rejectTitle")}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="decision-reason">{t("dialog.reasonLabel")}</Label>
              <textarea
                id="decision-reason"
                value={decisionDialog.reason}
                onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
                  setDecisionDialog((prev) => ({
                    ...prev,
                    reason: e.target.value,
                  }))
                }
                placeholder={t("dialog.reasonPlaceholder")}
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm resize-none"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() =>
                setDecisionDialog({
                  open: false,
                  requestId: null,
                  action: null,
                  reason: "",
                })
              }
            >
              {t("actions.cancel")}
            </Button>
            <Button onClick={handleDecision}>
              {decisionDialog.action === "approve"
                ? t("actions.approve")
                : t("actions.reject")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
