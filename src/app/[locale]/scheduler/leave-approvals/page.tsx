"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useTranslations } from "next-intl";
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
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ChangeEvent } from "react";
import { toast } from "sonner";
import { Loader } from "@/components/Loader";
import { supabase } from "@/lib/supabaseClient";
import { LeaveStatus } from "@/lib/schemas/leaveRequests";
import { CheckCircle, XCircle, Calendar, Clock, Filter } from "lucide-react";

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

type Department = {
  id: string;
  name: string;
};

export default function LeaveApprovalsPage() {
  const t = useTranslations("LeaveRequests");

  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasNextPage, setHasNextPage] = useState(false);

  // Filters
  const [departmentFilter, setDepartmentFilter] = useState<string>("all");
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

        const res = await fetch(`/api/schedule/leave-requests?${params}`);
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
        setError(null);
      } catch (err) {
        console.error(err);
        setError(
          err instanceof Error ? err.message : "Failed to load requests"
        );
        toast.error(t("loadFailed"));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [t]
  );

  const loadDepartments = useCallback(async () => {
    try {
      const res = await fetch("/api/departments");
      if (!res.ok) throw new Error("Failed to load departments");
      const data = await res.json();
      setDepartments(data.departments || []);
    } catch (err) {
      console.error(err);
      toast.error("Failed to load departments");
    }
  }, []);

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
    const optimisticStatus = action === "approve" ? "APPROVED" : "REJECTED";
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
        `/api/schedule/leave-requests/${requestId}/decision`,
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

      toast.success(`Request ${action}d successfully`);
      // Remove from list if approved/rejected
      setRequests((prev) => prev.filter((req) => req.id !== requestId));
    } catch (err) {
      console.error(err);
      // Revert optimistic update
      setOptimisticUpdates((prev) => {
        const newUpdates = { ...prev };
        delete newUpdates[requestId];
        return newUpdates;
      });
      toast.error(
        err instanceof Error ? err.message : `Failed to ${action} request`
      );
    }
  };

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      const matchesDepartment =
        departmentFilter === "all" ||
        req.staff.department?.name === departmentFilter;
      const matchesStatus =
        statusFilter === "all" ||
        (optimisticUpdates[req.id]?.status || req.status) === statusFilter;
      return matchesDepartment && matchesStatus;
    });
  }, [requests, departmentFilter, statusFilter, optimisticUpdates]);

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
    <div className="w-full max-w-7xl mx-auto p-4 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-2xl font-semibold">Leave Approvals</h1>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Filter className="w-5 h-5" />
            Filters
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="department-filter">Department</Label>
              <Select
                value={departmentFilter}
                onValueChange={setDepartmentFilter}
              >
                <SelectTrigger>
                  <SelectValue placeholder="All departments" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All departments</SelectItem>
                  {departments.map((dept) => (
                    <SelectItem key={dept.id} value={dept.name}>
                      {dept.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="status-filter">Status</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="PENDING">Pending</SelectItem>
                  <SelectItem value="APPROVED">Approved</SelectItem>
                  <SelectItem value="REJECTED">Rejected</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Requests Table */}
      <Card>
        <CardContent className="p-0">
          {filteredRequests.length === 0 ? (
            <div className="flex items-center justify-center py-8">
              <p className="text-muted-foreground">No requests found</p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse" role="table">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-3 px-4 font-medium">Staff</th>
                      <th className="text-left py-3 px-4 font-medium">
                        Department
                      </th>
                      <th className="text-left py-3 px-4 font-medium">Type</th>
                      <th className="text-left py-3 px-4 font-medium">Dates</th>
                      <th className="text-left py-3 px-4 font-medium">
                        Status
                      </th>
                      <th className="text-left py-3 px-4 font-medium">
                        Reason
                      </th>
                      <th className="text-left py-3 px-4 font-medium">
                        Actions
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
                          className="border-b hover:bg-gray-50"
                        >
                          <td className="py-3 px-4">
                            <div>
                              <div className="font-medium">
                                {request.staff.name}
                              </div>
                              <div className="text-sm text-muted-foreground">
                                {request.staff.email}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            {request.staff.department?.name || "-"}
                          </td>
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
                              className={`font-medium ${getStatusColor(currentStatus)}`}
                            >
                              {t(`statuses.${currentStatus}`)}
                            </span>
                          </td>
                          <td className="py-3 px-4">{request.reason || "-"}</td>
                          <td className="py-3 px-4">
                            {currentStatus === "PENDING" && (
                              <div className="flex gap-2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setDecisionDialog({
                                      open: true,
                                      requestId: request.id,
                                      action: "approve",
                                      reason: "",
                                    })
                                  }
                                  className="text-green-600 hover:text-green-700"
                                >
                                  <CheckCircle className="w-4 h-4 mr-1" />
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setDecisionDialog({
                                      open: true,
                                      requestId: request.id,
                                      action: "reject",
                                      reason: "",
                                    })
                                  }
                                  className="text-red-600 hover:text-red-700"
                                >
                                  <XCircle className="w-4 h-4 mr-1" />
                                  Reject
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

              {/* Load More */}
              {hasNextPage && (
                <div className="p-4 border-t">
                  <Button
                    onClick={() => loadRequests(nextCursor!, true)}
                    disabled={loadingMore}
                    className="w-full"
                  >
                    {loadingMore ? "Loading..." : "Load More"}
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
                ? "Approve Request"
                : "Reject Request"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="decision-reason">Reason (optional)</Label>
              <textarea
                id="decision-reason"
                value={decisionDialog.reason}
                onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
                  setDecisionDialog((prev) => ({
                    ...prev,
                    reason: e.target.value,
                  }))
                }
                placeholder="Optional reason for your decision"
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
              Cancel
            </Button>
            <Button onClick={handleDecision}>
              {decisionDialog.action === "approve" ? "Approve" : "Reject"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
