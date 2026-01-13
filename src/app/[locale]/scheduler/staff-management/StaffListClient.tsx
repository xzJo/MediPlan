// app/[locale]/staff-management/StaffListClient.ts
"use client";

import { useState, useMemo, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { StaffItem, Option, EditRow, TabValue } from "./types";
import { updateStaffBulk, deleteStaffBulk, inviteStaffBulk } from "./actions";
import { FiltersBar } from "./components/FiltersBar";
import { ActionsBar } from "./components/ActionsBar";
import { StaffTable } from "./components/StaffTable";
import { StaffCardList } from "./components/StaffCardList";
import { EditBar } from "./components/EditBar";
import { DeleteDialog } from "./components/DeleteDialog";
import { ImportDialog } from "./components/ImportDialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";

// Props passed from server component (page.tsx)
interface StaffListClientProps {
  initialDepartments: Option[]; // departments for filters / selects
  initialLevels: Option[]; // levels for filters / selects
  initialCanInvite: boolean; // permission flag
  locale: string; // current locale
  initialStaff: StaffItem[];
}

// Define the shape of a Staff row based on your Prisma query
type StaffMember = {
  id: string;
  name: string;
  email: string | null;
  role: "STAFF" | "SCHEDULER";
  departmentId: string | null;
  levelId: string | null;
  staffId: string | null;
  phone: string | null;
  experience: number | null;
  departmentName?: string | null;
  levelName?: string | null;
  latestInviteStatus?: string | null;
};

type StaffUpdatePayload = Partial<StaffMember> & { id: string };

export function StaffListClient({
  initialDepartments,
  initialLevels,
  initialCanInvite,
  initialStaff,
}: StaffListClientProps) {
  const t = useTranslations("StaffList"); // i18n translations

  /** ====== MAIN STATE ====== */
  const { data: items = [] } = useQuery<StaffItem[]>({
    queryKey: ["staff-list"],
    queryFn: async (): Promise<StaffItem[]> => {
      const res = await fetch("/api/staff");
      if (!res.ok) throw new Error("Failed to load staff");
      return res.json() as Promise<StaffItem[]>;
    },

    initialData: initialStaff,
    staleTime: 5 * 60 * 1000,
  });
  const queryClient = useQueryClient();
  const [deps] = useState<Option[]>(initialDepartments); // departments
  const [levels] = useState<Option[]>(initialLevels); // levels
  const [canInvite] = useState(initialCanInvite); // invite permission

  // Search & selection state
  const [query, setQuery] = useState(""); // search query
  const [selected, setSelected] = useState<Set<string>>(new Set()); // selected staff IDs

  // Editing state
  const [isEditing, setIsEditing] = useState(false); // editing mode flag
  const [editMap, setEditMap] = useState<Record<string, EditRow>>({}); // map of staffId → editable row
  const [isPending, startTransition] = useTransition(); // for async state updates

  // Delete dialog state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteIds, setDeleteIds] = useState<string[]>([]);

  // Import dialog state
  const [importOpen, setImportOpen] = useState(false);
  const [fileToImport, setFileToImport] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Filters
  const [deptFilter, setDeptFilter] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<"STAFF" | "SCHEDULER" | null>(
    null
  );
  const [levelFilter, setLevelFilter] = useState<string | null>(null);

  // Tabs
  const [tab, setTab] = useState<TabValue>("JOINED");

  /** ====== FILTERED LIST ====== */
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    // Search filtering
    let arr = !q
      ? items
      : items.filter((it) =>
          [
            it.name,
            it.departmentName ?? "",
            it.role,
            it.staffId ?? "",
            it.email,
            it.phone ?? "",
            it.levelName ?? "",
            it.experience?.toString() ?? "",
          ]
            .join(" ")
            .toLowerCase()
            .includes(q)
        );

    // Tab filter
    arr = arr.filter((it) => {
      const s = it.latestInviteStatus;
      if (tab === "JOINED") return s === "ACCEPTED";
      if (tab === "INVITED") return s === "PENDING";
      if (tab === "NOT_INVITED")
        return !s || s === "EXPIRED" || s === "REVOKED";
      return true;
    });

    // Department filter
    if (deptFilter) arr = arr.filter((it) => it.departmentId === deptFilter);
    // Role filter
    if (roleFilter) arr = arr.filter((it) => it.role === roleFilter);
    // Level filter
    if (levelFilter) arr = arr.filter((it) => it.levelId === levelFilter);

    return arr;
  }, [items, query, deptFilter, roleFilter, levelFilter, tab]);

  // Check if all visible items are selected
  const allSelected =
    filtered.length > 0 && filtered.every((i) => selected.has(i.id));

  /** ====== SELECTION FUNCTIONS ====== */
  const toggleAll = (checked: boolean | "indeterminate") => {
    const next = new Set(selected);
    if (checked) filtered.forEach((i) => next.add(i.id));
    else filtered.forEach((i) => next.delete(i.id));
    setSelected(next);
  };

  const toggleRowSelect = (id: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(id);
    else next.delete(id);
    setSelected(next);
  };

  /** ====== EDITING FUNCTIONS ====== */
  const beginEdit = (ids?: string[] | string) => {
    const editIds = Array.isArray(ids)
      ? ids
      : ids
      ? [ids]
      : Array.from(selected);
    if (editIds.length === 0) return;

    // Map selected rows to editable objects
    const map: Record<string, EditRow> = {};
    for (const id of editIds) {
      const r = items.find((x) => x.id === id);
      if (!r) continue;
      map[id] = {
        id: r.id,
        name: r.name,
        departmentId: r.departmentId ?? "",
        role: r.role,
        staffId: r.staffId ?? "",
        email: r.email,
        phone: r.phone ?? "",
        experience: r.experience ?? "",
        levelId: r.levelId ?? "",
      };
    }
    setEditMap(map);
    setIsEditing(true);
  };

  const cancelEdit = () => {
    setIsEditing(false);
    setEditMap({});
  };

  const updateEdit = (id: string, patch: Partial<EditRow>) => {
    setEditMap((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const saveEdit = () => {
    const payload = Object.values(editMap).map((r) => ({
      ...r,
      departmentId: r.departmentId || null,
      levelId: r.levelId || null,
      experience:
        r.experience === "" || typeof r.experience === "undefined"
          ? undefined
          : Number(r.experience),
    }));

    startTransition(async () => {
      const res = await updateStaffBulk(payload);

      if (res.ok) {
        queryClient.setQueryData<StaffMember[]>(["staff-list"], (oldData) => {
          if (!oldData) return [];

          const updates: StaffUpdatePayload[] = Array.isArray(payload)
            ? payload
            : [payload];

          return oldData.map((person) => {
            const match = updates.find((p) => p.id === person.id);

            if (match) {
              return {
                ...person,
                ...match,
                experience:
                  match.experience === undefined
                    ? person.experience
                    : match.experience,
              };
            }
            return person;
          });
        });

        cancelEdit();

        queryClient.invalidateQueries({ queryKey: ["staff-list"] });
      } else {
        toast.error(t("toasts.updateFailed"));
      }
    });
  };

  /** ====== DELETE FUNCTIONS ====== */
  const askDelete = (ids: string[]) => {
    if (!ids.length) return;
    setDeleteIds(ids);
    setDeleteOpen(true);
  };

  const confirmDelete = () => {
    startTransition(async () => {
      const res = await deleteStaffBulk(deleteIds);
      if (res.ok) {
        queryClient.invalidateQueries({ queryKey: ["staff-list"] });

        setSelected((prev) => {
          const next = new Set(prev);
          deleteIds.forEach((id) => next.delete(id));
          return next;
        });

        setDeleteOpen(false);
        setDeleteIds([]);
      }
    });
  };

  /** ====== INVITE FUNCTIONS ====== */
  const inviteSelected = () => {
    const ids = Array.from(selected);
    if (!ids.length) return;
    startTransition(async () => {
      const res = await inviteStaffBulk(ids);
      if (res.ok) {
        if (res.created > 0) {
          toast.success(t("toasts.inviteSuccess"));
        }
        if (res.failed.length > 0) {
          toast.error(t("toasts.inviteFailed"));
        }
      } else {
        toast.error(res.detail || t("toasts.inviteFailed"));
      }
    });
  };

  const inviteOne = (id: string) => {
    startTransition(async () => {
      const res = await inviteStaffBulk([id]);
      if (res.ok) {
        if (res.created > 0) {
          toast.success(t("toasts.inviteSuccess"));
        }
        if (res.failed.length > 0) {
          toast.error(t("toasts.inviteFailed"));
        }
      } else {
        toast.error(res.detail || t("toasts.inviteFailed"));
      }
    });
  };

  /** ====== RENDER ====== */
  return (
    <div className="w-full lg:max-w-xxl lg:mx-0">
      <div className="mb-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="w-full sm:w-auto">{t("addStaff")}</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem asChild>
              <Link href={`/scheduler/staff-management/add-manually`}>
                {t("addManually")}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setImportOpen(true)}>
              {t("importFile")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Tabs */}
      <Tabs
        value={tab}
        onValueChange={(v: string) => setTab(v as TabValue)}
        className="mb-4"
      >
        <TabsList>
          <TabsTrigger value="JOINED">{t("tab.joined")}</TabsTrigger>
          <TabsTrigger value="INVITED">{t("tab.invited")}</TabsTrigger>
          <TabsTrigger value="NOT_INVITED">{t("tab.notInvited")}</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Filters bar */}
        <FiltersBar
          query={query}
          setQuery={setQuery}
          deptFilter={deptFilter}
          setDeptFilter={setDeptFilter}
          roleFilter={roleFilter}
          setRoleFilter={setRoleFilter}
          levelFilter={levelFilter}
          setLevelFilter={setLevelFilter}
          departments={deps}
          levels={levels}
          t={t}
        />

        {/* Actions bar */}
        <ActionsBar
          selected={selected}
          isEditing={isEditing}
          canInvite={canInvite}
          beginEdit={beginEdit}
          inviteSelected={inviteSelected}
          askDelete={() => askDelete(Array.from(selected))}
          showInvite={tab === "NOT_INVITED"}
          t={t}
        />
      </div>

      {/* Desktop / Tablet Table */}
      <div className="hidden md:block">
        <StaffTable
          items={filtered}
          selected={selected}
          toggleRowSelect={toggleRowSelect}
          allSelected={allSelected}
          toggleAll={toggleAll}
          isEditing={isEditing}
          editMap={editMap}
          updateEdit={updateEdit}
          deps={deps}
          levels={levels}
          metaLoading={false}
          beginEdit={beginEdit}
          inviteOne={inviteOne}
          askDelete={askDelete}
          showInvite={tab === "NOT_INVITED"}
          t={t}
        />
      </div>

      {/* Mobile Cards - For Mobile View */}
      <div className="md:hidden">
        <StaffCardList
          items={filtered}
          selected={selected}
          toggleRowSelect={toggleRowSelect}
          isEditing={isEditing}
          editMap={editMap}
          updateEdit={updateEdit}
          deps={deps}
          levels={levels}
          metaLoading={false}
          beginEdit={beginEdit}
          inviteOne={inviteOne}
          askDelete={askDelete}
          t={t}
        />
      </div>

      {/* Sticky Edit Bar */}
      {isEditing && (
        <EditBar
          saveEdit={saveEdit}
          cancelEdit={cancelEdit}
          selectedCount={Object.keys(editMap).length}
          t={t}
          isPending={Boolean(isPending)}
        />
      )}

      {/* Delete Dialog */}
      <DeleteDialog
        open={deleteOpen}
        setOpen={setDeleteOpen}
        confirmDelete={confirmDelete}
        count={deleteIds.length}
        t={t}
        isPending={Boolean(isPending)}
      />

      {/* Import Dialog */}
      <ImportDialog
        open={importOpen}
        setOpen={setImportOpen}
        fileToImport={fileToImport}
        setFileToImport={setFileToImport}
        isUploading={isUploading}
        setIsUploading={setIsUploading}
        t={t}
      />
    </div>
  );
}
