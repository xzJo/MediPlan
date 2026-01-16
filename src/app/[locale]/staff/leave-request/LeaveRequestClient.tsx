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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Pencil, Trash2, AlertCircle } from "lucide-react";
import {
  LeaveStatus,
  LeaveKind,
  CreateFullDaySchema,
} from "@/lib/schemas/leaveRequests";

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

export type PageResponse = {
  requests: LeaveRequest[];
  nextCursor: string | null;
  hasNextPage: boolean;
};

interface LeaveRequestsClientProps {
  initialData: InfiniteData<PageResponse, string | undefined>;
  hospitalId: string;
}

export default function LeaveRequestClient({
  initialData,
  hospitalId,
}: LeaveRequestsClientProps) {
  const t = useTranslations("LeaveRequests");
  const queryClient = useQueryClient();

  const [deleteDialog, setDeleteDialog] = useState<{
    open: boolean;
    requestId: string | null;
  }>({
    open: false,
    requestId: null,
  });

  const [dialog, setDialog] = useState<{
    open: boolean;
    requestId: string | null;
    formData: {
      startDate: string;
      endDate: string;
      reason: string;
    };
  }>({
    open: false,
    requestId: null,
    formData: { startDate: "", endDate: "", reason: "" },
  });

  /* ---------------- infinite query ---------------- */
  const { data, isLoading, isFetching, fetchNextPage, hasNextPage, error } =
    useInfiniteQuery<
      PageResponse,
      Error,
      InfiniteData<PageResponse, string | undefined>,
      readonly ["leave-requests"],
      string | undefined
    >({
      queryKey: ["leave-requests"] as const,
      queryFn: async ({ pageParam }) => {
        const params = new URLSearchParams();
        params.set("limit", "20");
        // Only set cursor if pageParam exists
        if (pageParam) params.set("cursor", pageParam);

        const res = await fetch(`/api/leave-requests?${params.toString()}`);
        if (!res.ok) {
          const errData = await res
            .json()
            .catch(() => ({} as { error?: string }));
          throw new Error(errData.error ?? "Failed to load leave requests");
        }
        // Explicitly type the returned JSON to PageResponse
        const data: PageResponse = await res.json();
        return data;
      },
      getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      initialData,
      initialPageParam: undefined,
    });

  console.log("data");
  console.log(data);
  const requests = useMemo(
    () => data?.pages.flatMap((page: PageResponse) => page.requests) ?? [],
    [data]
  );

  /* ---------------- realtime updates ---------------- */
  useEffect(() => {
    const channel = supabase
      .channel(`leave-requests:hospital-${hospitalId}`)
      .on("broadcast", { event: "*" }, () => {
        queryClient.invalidateQueries({
          queryKey: ["leave-requests"] as const,
        });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [hospitalId, queryClient]);

  /* ---------------- mutation ---------------- */
  const mutation = useMutation({
    mutationFn: async ({
      requestId,
      payload,
      method,
    }: {
      requestId?: string;
      payload: {
        startDate: string;
        endDate: string;
        reason?: string;
      };
      method: "POST" | "PATCH" | "DELETE";
    }) => {
      const url = requestId
        ? `/api/leave-requests/${requestId}`
        : "/api/leave-requests";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "DELETE" ? undefined : JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res
          .json()
          .catch(() => ({} as { error?: string }));
        throw new Error(errData.error ?? "Mutation failed");
      }
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["leave-requests"] }),
    onError: (err) =>
      toast.error(
        err instanceof Error ? err.message : t("errors.mutationFailed")
      ),
  });

  /* ---------------- helpers ---------------- */
  const formatDate = (d: string) => {
    const date = new Date(d);
    return date.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  const handleOpenDialog = (request?: LeaveRequest) => {
    setDialog({
      open: true,
      requestId: request?.id ?? null,
      formData: {
        startDate: request?.startDate.split("T")[0] ?? "",
        endDate: request?.endDate?.split("T")[0] ?? "",
        reason: request?.reason ?? "",
      },
    });
  };

  const handleSubmit = () => {
    const { requestId, formData } = dialog;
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

    mutation.mutate({
      requestId: requestId ?? undefined,
      payload: validationResult.data,
      method: requestId ? "PATCH" : "POST",
    });

    setDialog({
      open: false,
      requestId: null,
      formData: { startDate: "", endDate: "", reason: "" },
    });
  };

  const handleDelete = (id: string) => {
    setDeleteDialog({ open: true, requestId: id });
  };

  const statusColors: Record<LeaveStatus, string> = {
    PENDING: "bg-yellow-100 text-yellow-800",
    APPROVED: "bg-green-100 text-green-800",
    REJECTED: "bg-red-100 text-red-800",
    CANCELED: "bg-gray-100 text-gray-800",
  };

  /* ---------------- UI ---------------- */
  if (error) {
    return (
      <Card className="border-red-200">
        <CardContent className="pt-6">
          <div className="flex items-center gap-2 text-red-600 mb-4">
            <AlertCircle className="h-5 w-5" />
            <span className="font-medium">{error.message}</span>
          </div>
          <Button
            variant="outline"
            onClick={() =>
              queryClient.invalidateQueries({
                queryKey: ["leave-requests"] as const,
              })
            }
          >
            {t("actions.retry")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <Button onClick={() => handleOpenDialog()}>{t("actions.new")}</Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LeaveRequestsSkeleton />
          ) : requests.length === 0 ? (
            <div className="p-8 text-center text-gray-500">
              <p>{t("emptyState.noRequests")}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-[640px] w-full text-sm">
                <thead className="border-b">
                  <tr>
                    <th className="p-3 text-left font-medium">
                      {t("table.dates")}
                    </th>
                    <th className="p-3 text-left font-medium">
                      {t("table.status")}
                    </th>
                    <th className="p-3 text-right font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((r: LeaveRequest) => (
                    <tr key={r.id} className="border-b hover:bg-gray-50">
                      <td className="p-3">
                        {formatDate(r.startDate)}
                        {r.endDate && ` – ${formatDate(r.endDate)}`}
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-block px-2 py-1 text-xs rounded-full ${
                            statusColors[r.status]
                          }`}
                        >
                          {t(`statuses.${r.status}`)}
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="flex gap-2 justify-end">
                          {r.status !== "APPROVED" &&
                            r.status !== "REJECTED" && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleOpenDialog(r)}
                                >
                                  <Pencil className="h-4 w-4 mr-1" />
                                  {t("actions.edit")}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleDelete(r.id)}
                                >
                                  <Trash2 className="h-4 w-4 mr-1" />
                                  {t("actions.delete")}
                                </Button>
                              </>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {hasNextPage && (
                <div className="p-4 flex justify-center border-t">
                  <Button
                    variant="outline"
                    onClick={() => fetchNextPage()}
                    disabled={isFetching}
                    className="w-full sm:w-auto"
                  >
                    {isFetching ? t("actions.loading") : t("actions.loadMore")}
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((p) => ({ ...p, open }))}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog.requestId ? t("dialog.editTitle") : t("dialog.newTitle")}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="startDate">{t("fields.startDate")}</Label>
              <Input
                id="startDate"
                type="date"
                value={dialog.formData.startDate}
                onChange={(e) =>
                  setDialog((p) => ({
                    ...p,
                    formData: { ...p.formData, startDate: e.target.value },
                  }))
                }
              />
            </div>

            <div>
              <Label htmlFor="endDate">{t("fields.endDate")}</Label>
              <Input
                id="endDate"
                type="date"
                value={dialog.formData.endDate}
                onChange={(e) =>
                  setDialog((p) => ({
                    ...p,
                    formData: { ...p.formData, endDate: e.target.value },
                  }))
                }
              />
            </div>

            <div>
              <Label htmlFor="reason">{t("fields.reason")}</Label>
              <Input
                id="reason"
                value={dialog.formData.reason}
                onChange={(e) =>
                  setDialog((p) => ({
                    ...p,
                    formData: { ...p.formData, reason: e.target.value },
                  }))
                }
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() =>
                setDialog({
                  open: false,
                  requestId: null,
                  formData: { startDate: "", endDate: "", reason: "" },
                })
              }
            >
              {t("actions.cancel")}
            </Button>
            <Button onClick={handleSubmit}>
              {dialog.requestId ? t("actions.update") : t("actions.submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog((p) => ({ ...p, open }))}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("actions.confirmDelete")}</DialogTitle>
          </DialogHeader>
          <div className="py-4 text-sm text-gray-700">
            {t("actions.confirmDeleteMessage")}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteDialog({ open: false, requestId: null })}
            >
              {t("actions.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (!deleteDialog.requestId) return;
                mutation.mutate({
                  requestId: deleteDialog.requestId,
                  payload: { startDate: "1970-01-01", endDate: "1970-01-01" },
                  method: "DELETE",
                });
                setDeleteDialog({ open: false, requestId: null });
              }}
            >
              {t("actions.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ---------------- Skeleton Loader ---------------- */
function LeaveRequestsSkeleton() {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-[640px] w-full text-sm">
        <thead className="border-b">
          <tr>
            <th className="p-3">
              <div className="h-4 w-20 bg-gray-200 rounded animate-pulse" />
            </th>
            <th className="p-3">
              <div className="h-4 w-20 bg-gray-200 rounded animate-pulse" />
            </th>
            <th className="p-3">
              <div className="h-4 w-20 bg-gray-200 rounded animate-pulse" />
            </th>
            <th className="p-3">
              <div className="h-4 w-20 bg-gray-200 rounded animate-pulse ml-auto" />
            </th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 5 }).map((_, i) => (
            <tr key={i} className="border-b">
              <td className="p-3">
                <div className="h-4 w-32 bg-gray-200 rounded animate-pulse" />
              </td>
              <td className="p-3">
                <div className="h-4 w-36 bg-gray-200 rounded animate-pulse" />
              </td>
              <td className="p-3">
                <div className="h-6 w-20 bg-gray-200 rounded-full animate-pulse" />
              </td>
              <td className="p-3 flex gap-2 justify-end">
                <div className="h-8 w-20 bg-gray-200 rounded animate-pulse" />
                <div className="h-8 w-20 bg-gray-200 rounded animate-pulse" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
