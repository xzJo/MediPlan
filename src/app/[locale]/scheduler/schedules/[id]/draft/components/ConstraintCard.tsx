"use client";

import React, { useEffect, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreVertical } from "lucide-react";
import {
  DynamicConstraint,
  ConstraintFulfillment,
  ConstraintFulfillmentStatus,
} from "@/types/schedule";
import { useSchedule } from "@/hooks/useSchedule";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Toggle } from "@/components/ui/toggle";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

// --- Types ---
export type ConstraintPriority = "HARD" | "SOFT";

export const ConstraintStatusEnum = {
  INTERPRETING: "INTERPRETING",
  PENDING: "PENDING",
  VERIFIED: "VERIFIED",
  APPLIED: "APPLIED",
  ERROR: "ERROR",
} as const;

export type ConstraintStatus =
  (typeof ConstraintStatusEnum)[keyof typeof ConstraintStatusEnum];

// Json payload shape we expect from the NLP service. Keep flexible but typed.
type ConstraintJsonPayload = {
  description?: string;
  verificationMessage?: string;
  verifiedAt?: string;
  fulfillment?: ConstraintFulfillment;
  [key: string]: unknown;
};

// --- Props ---
export interface ConstraintCardProps {
  constraint: DynamicConstraint;
  scheduleId: string;
  editing?: boolean;
  onSave?: (updated: Partial<DynamicConstraint> & { text?: string }) => void;
  onDelete?: () => void;
  onEdit?: () => void;
}

const statusVariant = (status?: ConstraintStatus) => {
  switch (status) {
    case "INTERPRETING":
      return { className: "bg-gray-100 text-gray-800" };
    case "PENDING":
      return { className: "bg-yellow-100 text-yellow-800" };
    case "VERIFIED":
      return { className: "bg-green-100 text-green-800" };
    case "APPLIED":
      return { className: "bg-blue-100 text-blue-800" };
    case "ERROR":
      return { className: "bg-red-100 text-red-800" };
    default:
      return { className: "bg-gray-100 text-gray-800" };
  }
};

const fulfillmentVariant = (
  fulfillmentStatus?: ConstraintFulfillmentStatus,
  t?: ReturnType<typeof useTranslations>
) => {
  if (!t) {
    // fallback if called without t (shouldn't happen in our usage)
    switch (fulfillmentStatus) {
      case "FULFILLED":
        return { className: "bg-green-100 text-green-800", text: "Fulfilled" };
      case "UNFULFILLED":
      case "PARTIALLY_FULFILLED":
        return { className: "bg-red-100 text-red-800", text: "Unfulfilled" };
      case "UNKNOWN":
      default:
        return {
          className: "bg-gray-100 text-gray-800",
          text: "Not evaluated",
        };
    }
  }

  switch (fulfillmentStatus) {
    case "FULFILLED":
      return {
        className: "bg-green-100 text-green-800",
        text: t("fulfillment.fulfilled"),
      };
    case "UNFULFILLED":
    case "PARTIALLY_FULFILLED":
      return {
        className: "bg-red-100 text-red-800",
        text: t("fulfillment.unfulfilled"),
      };
    case "UNKNOWN":
    default:
      return {
        className: "bg-gray-100 text-gray-800",
        text: t("fulfillment.notEvaluated"),
      };
  }
};

const ConstraintCard: React.FC<ConstraintCardProps> = ({
  constraint,
  scheduleId,
  editing = false,
  onSave,
  onDelete,
  onEdit,
}) => {
  const t = useTranslations("ConstraintCard");
  const { constraintsQuery } = useSchedule(scheduleId);
  const [isEdit, setIsEdit] = useState(editing);
  const [isReinterpreting, setIsReinterpreting] = useState(false);

  // show jsonPayload.description if available, otherwise fallback to constraintKey
  const initialText =
    (constraint?.jsonPayload as ConstraintJsonPayload | undefined)
      ?.description ||
    constraint?.constraintKey ||
    "";

  const [text, setText] = useState(initialText);
  const [priority, setPriority] = useState<ConstraintPriority>(
    constraint.priority || "SOFT"
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // keep local text in sync when constraint prop changes (e.g., after refetch)
  useEffect(() => {
    const newText =
      (constraint?.jsonPayload as ConstraintJsonPayload | undefined)
        ?.description ||
      constraint?.constraintKey ||
      "";
    setText(newText);
    setPriority(constraint.priority || "SOFT");
  }, [constraint]);

  useEffect(() => {
    if (
      isReinterpreting &&
      constraint.status !== ConstraintStatusEnum.INTERPRETING
    ) {
      setIsReinterpreting(false);
    }
  }, [constraint.status, isReinterpreting]);

  // Handle saving the constraint
  const handleSave = async () => {
    try {
      setIsLoading(true);
      setError(null);

      if (onSave) {
        // If parent handles saving (e.g., via NLP), just pass the text and priority
        onSave({ text, priority });
        setIsEdit(false);
        toast.success(t("status.reinterpreting"));
        setIsReinterpreting(true);
      } else {
        // Fallback: POST raw text to the NLP parsing route which will create a DynamicConstraint
        const res = await fetch(
          `/api/schedules/${scheduleId}/constraints/nlp`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, priority }),
          }
        );

        if (!res.ok) {
          const payload = await res.json().catch(() => null);
          throw new Error(payload?.error || t("errors.createFailed"));
        }

        const payload = await res.json();

        // Normalize jsonPayload from server into our typed shape
        const returnedJsonPayload: ConstraintJsonPayload =
          (payload?.jsonPayload as ConstraintJsonPayload) || {
            description: text,
          };

        // locally set to saved description (defensive in case parent does not immediately refetch)
        setText(returnedJsonPayload.description || text);
        setIsEdit(false);
        toast.success(t("status.reinterpreting"));
        setIsReinterpreting(true);
      }
    } catch (err) {
      setError((err as Error)?.message || t("errors.saveFailed"));
    } finally {
      setIsLoading(false);
    }
  };

  const togglePriority = () => {
    setPriority((prev: ConstraintPriority) =>
      prev === "HARD" ? "SOFT" : "HARD"
    );
  };

  // What we actually render when not editing
  const displayText =
    (constraint?.jsonPayload as ConstraintJsonPayload | undefined)
      ?.description ||
    text ||
    constraint?.constraintKey ||
    "";

  const isUnsupportedConstraint = (c: DynamicConstraint) => {
    const desc =
      (c?.jsonPayload as ConstraintJsonPayload | undefined)?.description || "";
    return desc.includes("Unsupported constraint type");
  };

  const fulfillmentData = fulfillmentVariant(
    (constraint.jsonPayload as ConstraintJsonPayload | undefined)?.fulfillment
      ?.status,
    t
  );

  return (
    <div className="border rounded-md p-4 mb-4 bg-white shadow-sm overflow-x-hidden">
      <div className="flex gap-4 items-start">
        {/* Left Column: Text, Priority/Status, Save/Message */}
        <div className="flex-1 min-w-0">
          {/* Text Input or Display */}
          <div>
            {isEdit ? (
              <Textarea
                value={text}
                onChange={(e) =>
                  setText((e.target as HTMLTextAreaElement).value)
                }
                wrap="soft"
                className="w-full resize-none overflow-y-auto overflow-x-hidden break-all"
                rows={4}
                placeholder={t("placeholder.description")}
              />
            ) : (
              <p className="mt-1 text-gray-800 whitespace-pre-wrap break-words">
                {displayText}
              </p>
            )}
          </div>

          {/* Priority toggle / Status chips */}
          <div className="mt-3 flex items-center space-x-2">
            {isEdit ? (
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-gray-700">
                  {t("labels.enforceStrictly")}
                </span>
                <Toggle
                  pressed={priority === "HARD"}
                  onPressedChange={togglePriority}
                  size="sm"
                  variant="outline"
                  className="data-[state=on]:text-black data-[state=off]:text-gray-500"
                >
                  {priority === "HARD"
                    ? t("toggle.strict")
                    : t("toggle.flexible")}
                </Toggle>
              </div>
            ) : (
              <>
                {/* Priority badge – keep raw HARD/SOFT text for now */}
                <Badge className="uppercase">{priority}</Badge>

                <Badge
                  {...(isUnsupportedConstraint(constraint)
                    ? statusVariant("ERROR")
                    : statusVariant(constraint.status as ConstraintStatus))}
                >
                  {isUnsupportedConstraint(constraint)
                    ? ConstraintStatusEnum.ERROR
                    : constraint.status}
                </Badge>

                {constraint.status === "APPLIED" &&
                  (constraint?.jsonPayload as ConstraintJsonPayload | undefined)
                    ?.fulfillment && (
                    <Badge {...fulfillmentData}>{fulfillmentData.text}</Badge>
                  )}

                {isReinterpreting && (
                  <Badge className="bg-blue-100 text-blue-800">
                    {t("status.reinterpreting")}
                  </Badge>
                )}

                {(constraint?.jsonPayload as ConstraintJsonPayload | undefined)
                  ?.verificationMessage && (
                  <div className="text-sm text-gray-600 mt-1">
                    {
                      (constraint.jsonPayload as ConstraintJsonPayload)
                        .verificationMessage
                    }
                  </div>
                )}
              </>
            )}
          </div>

          {/* Save button / Message panel */}
          <div className="mt-4 flex items-center justify-between">
            {isEdit ? (
              <div className="flex items-center gap-2">
                <Button onClick={handleSave} disabled={isLoading}>
                  {isLoading ? t("buttons.interpreting") : t("buttons.save")}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setIsEdit(false)}
                  disabled={isLoading}
                >
                  {t("buttons.cancel")}
                </Button>
              </div>
            ) : (
              <div className="text-gray-500 text-sm">
                {constraintsQuery?.isFetching ? t("status.refreshing") : ""}
              </div>
            )}

            {/* message panel: show error if present */}
            <div className="text-right">
              {error && (
                <div className="text-red-600 text-sm">
                  {t("errors.prefix")} {error}
                </div>
              )}
            </div>
          </div>
          {/* Error message */}
          {error && (
            <div className="mt-2 text-red-600 text-sm">
              {t("errors.prefix")} {error}
            </div>
          )}
        </div>

        {/* Right Column: More button */}
        <div className="shrink-0 flex justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="p-1">
                <MoreVertical size={18} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              {isEdit ? (
                <DropdownMenuItem onClick={onDelete}>
                  {t("menu.delete")}
                </DropdownMenuItem>
              ) : (
                <>
                  <DropdownMenuItem
                    onClick={() => {
                      setIsEdit(true);
                      onEdit?.();
                    }}
                  >
                    {t("menu.edit")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={onDelete}>
                    {t("menu.delete")}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
};

export default ConstraintCard;
