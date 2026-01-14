"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { InfiniteData } from "@tanstack/react-query";
import { supabase } from "@/lib/supabaseClient";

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
import { Loader } from "@/components/Loader";
import { toast } from "sonner";
import { CheckCircle, XCircle } from "lucide-react";
import { LeaveStatus } from "@/lib/schemas/leaveRequests";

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
    department: { name: string } | null;
  };
};

type PageResponse = {
  requests: LeaveRequest[];
  nextCursor: string | null;
  hasNextPage: boolean;
};

type LeaveRequestsCache = InfiniteData<PageResponse>;

interface LeaveApprovalsClientProps {
  initialData: InfiniteData<PageResponse>;
  hospitalId: string;
}

export default function LeaveApprovalsClient({
  initialData,
  hospitalId,
}: LeaveApprovalsClientProps) {
  const t = useTranslations("LeaveApprovals");
  const queryClient = useQueryClient();

  /* ---------------- filter ---------------- */
  const [statusFilter, setStatusFilter] = useState<string>("all");

  /* ---------------- decision dialog ---------------- */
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

  /* ---------------- infinite query ---------------- */
  const { data, isLoading, isFetching, fetchNextPage, hasNextPage } =
    useInfiniteQuery<PageResponse>({
      queryKey: ["leave-requests", statusFilter],
      queryFn: async ({ pageParam }) => {
        const params = new URLSearchParams();
        params.set("limit", "20");
        if (pageParam) params.set("cursor", String(pageParam));
        if (statusFilter !== "all") params.set("status", statusFilter);

        const res = await fetch(`/api/schedules/leave-requests?${params}`);
        if (!res.ok) throw new Error("Failed to load leave requests");
        return res.json();
      },
      initialPageParam: undefined,
      getNextPageParam: (lastPage) => lastPage.nextCursor,
      staleTime: 60_000, // 1 minute cache
      initialData: statusFilter === "all" ? initialData : undefined,
    });

  const requests = useMemo(
    () => data?.pages.flatMap((p) => p.requests) ?? [],
    [data]
  );

  /* ---------------- realtime updates ---------------- */
  useEffect(() => {
    const channel = supabase
      .channel(`leave-requests:hospital-${hospitalId}`)
      .on("broadcast", { event: "*" }, () => {
        queryClient.invalidateQueries({
          queryKey: ["leave-requests"],
        });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient, hospitalId]);

  /* ---------------- mutation (approve / reject) ---------------- */
  const decideMutation = useMutation({
    mutationFn: async ({
      requestId,
      status,
      reason,
    }: {
      requestId: string;
      status: LeaveStatus;
      reason?: string;
    }) => {
      const res = await fetch(
        `/api/schedules/leave-requests/${requestId}/decision`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status, reason }),
        }
      );
      if (!res.ok) throw new Error("Decision failed");
    },

    onMutate: async ({ requestId, status }) => {
      await queryClient.cancelQueries({ queryKey: ["leave-requests"] });

      const previous = queryClient.getQueryData<LeaveRequestsCache>([
        "leave-requests",
        statusFilter,
      ]);

      queryClient.setQueryData<LeaveRequestsCache>(
        ["leave-requests", statusFilter],

        (old) => {
          if (!old) return old;

          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              requests: page.requests.map((r) =>
                r.id === requestId ? { ...r, status } : r
              ),
            })),
          };
        }
      );

      return { previous };
    },

    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(
          ["leave-requests", statusFilter],
          ctx.previous
        );
      }
      toast.error(t("toasts.error"));
    },

    onSuccess: (_data, vars) => {
      toast.success(
        vars.status === "APPROVED"
          ? t("toasts.approveSuccess")
          : t("toasts.rejectSuccess")
      );
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["leave-requests"] });
    },
  });

  /* ---------------- helpers ---------------- */
  const formatDate = (d: string) => new Date(d).toLocaleDateString();

  const handleDecision = () => {
    if (!decisionDialog.requestId || !decisionDialog.action) return;

    decideMutation.mutate({
      requestId: decisionDialog.requestId,
      status: decisionDialog.action === "approve" ? "APPROVED" : "REJECTED",
      reason: decisionDialog.reason || undefined,
    });

    setDecisionDialog({
      open: false,
      requestId: null,
      action: null,
      reason: "",
    });
  };

  /* ---------------- loading ---------------- */
  if (isLoading) {
    return <Loader fullscreen />;
  }

  /* ---------------- UI ---------------- */
  return (
    <div className="w-full lg:max-w-xxl">
      <div className="flex justify-between mb-4">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("filters.status.all")}</SelectItem>
            <SelectItem value="PENDING">{t("statuses.PENDING")}</SelectItem>
            <SelectItem value="APPROVED">{t("statuses.APPROVED")}</SelectItem>
            <SelectItem value="REJECTED">{t("statuses.REJECTED")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="p-0">
          {requests.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              {t("emptyState.noRequests")}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-[640px] w-full text-sm">
                  <thead className="border-b">
                    <tr>
                      <th className="p-3 text-left">{t("table.staff")}</th>
                      <th className="p-3 text-left">{t("table.dates")}</th>
                      <th className="p-3 text-left">{t("table.status")}</th>
                      <th className="p-3 text-right">{t("table.actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requests.map((r) => (
                      <tr key={r.id} className="border-b">
                        <td className="p-3">
                          <div className="font-medium">{r.staff.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {r.staff.email}
                          </div>
                        </td>
                        <td className="p-3">
                          {formatDate(r.startDate)}
                          {r.endDate && ` – ${formatDate(r.endDate)}`}
                        </td>
                        <td className="p-3">{t(`statuses.${r.status}`)}</td>
                        <td className="p-3 text-right">
                          {r.status === "PENDING" && (
                            <div className="flex gap-2 justify-end">
                              <Button
                                size="sm"
                                onClick={() =>
                                  setDecisionDialog({
                                    open: true,
                                    requestId: r.id,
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
                                onClick={() =>
                                  setDecisionDialog({
                                    open: true,
                                    requestId: r.id,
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
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {hasNextPage && (
                <div className="p-4 border-t">
                  <Button
                    onClick={() => fetchNextPage()}
                    disabled={isFetching}
                    className="w-full sm:w-auto"
                  >
                    {isFetching ? t("actions.loading") : t("actions.loadMore")}
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Decision dialog */}
      <Dialog
        open={decisionDialog.open}
        onOpenChange={(open) => setDecisionDialog((p) => ({ ...p, open }))}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {decisionDialog.action === "approve"
                ? t("dialog.approveTitle")
                : t("dialog.rejectTitle")}
            </DialogTitle>
          </DialogHeader>

          <Label>{t("dialog.reasonLabel")}</Label>
          <textarea
            className="w-full border rounded-md p-2 text-sm"
            rows={3}
            value={decisionDialog.reason}
            onChange={(e) =>
              setDecisionDialog((p) => ({
                ...p,
                reason: e.target.value,
              }))
            }
          />

          <DialogFooter>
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
