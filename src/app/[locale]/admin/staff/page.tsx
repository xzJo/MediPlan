"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  fetchStaffList,
  fetchDepartmentsAndLevels,
  updateStaffBulk,
  type StaffItem,
  deleteStaffBulk,
  inviteStaffBulk,
  fetchViewerPerms,
} from "./action";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

type Option = { id: string; name: string };
type EditRow = {
  id: string;
  name: string;
  departmentId: string | "";
  role: "STAFF" | "SCHEDULER";
  staffId: string | "";
  email: string;
  phone: string | "";
  experience: number | "" | undefined;
  levelId: string | "";
};

const NONE = "__none__";
const ALL = "__all__";

export default function StaffListPage() {
  const t = useTranslations("StaffList");
  const params = useParams<{ locale: string }>();
  const locale = (params?.locale as string) ?? "en";

  const [items, setItems] = useState<StaffItem[]>([]);
  const [deps, setDeps] = useState<Option[]>([]);
  const [levels, setLevels] = useState<Option[]>([]);
  const [loading, setLoading] = useState(true);
  const [metaLoading] = useState(false);

  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Edit mode
  const [isEditing, setIsEditing] = useState(false);
  const [editMap, setEditMap] = useState<Record<string, EditRow>>({});
  const [isPending, startTransition] = useTransition();

  // Delete dialog
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteIds, setDeleteIds] = useState<string[]>([]);

  // Filters
  const [deptFilter, setDeptFilter] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<"STAFF" | "SCHEDULER" | null>(
    null
  );
  const [levelFilter, setLevelFilter] = useState<string | null>(null);

  // Invite
  const [canInvite, setCanInvite] = useState(false);

  // Load
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [list, meta, perms] = await Promise.all([
          fetchStaffList(),
          fetchDepartmentsAndLevels(),
          fetchViewerPerms(),
        ]);
        if (!active) return;
        setItems(list);
        setDeps(meta.departments);
        setLevels(meta.levels);
        setCanInvite(perms.canInvite);
      } catch {
        toast.error(t("loadFailed"));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [t]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let arr = !q
      ? items
      : items.filter((it) => {
          const hay = [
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
            .toLowerCase();
          return hay.includes(q);
        });

    if (deptFilter)
      arr = arr.filter((it) => (it.departmentId ?? "") === deptFilter);
    if (roleFilter) arr = arr.filter((it) => it.role === roleFilter);
    if (levelFilter)
      arr = arr.filter((it) => (it.levelId ?? "") === levelFilter);

    return arr;
  }, [items, query, deptFilter, roleFilter, levelFilter]);

  const selectedInFiltered = useMemo(() => {
    let n = 0;
    for (const it of filtered) if (selected.has(it.id)) n++;
    return n;
  }, [filtered, selected]);

  const allSelected =
    filtered.length > 0 && filtered.every((i) => selected.has(i.id));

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

  // EDIT
  const beginEdit = (ids?: string[]) => {
    const editIds = ids ?? Array.from(selected);
    if (editIds.length === 0) return;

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
        experience:
          typeof r.experience === "number" ? Number(r.experience) : "",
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
      departmentId: r.departmentId === "" ? null : r.departmentId,
      levelId: r.levelId === "" ? null : r.levelId,
      staffId: r.staffId ?? "",
      phone: r.phone ?? "",
      experience:
        r.experience === "" || typeof r.experience === "undefined"
          ? undefined
          : Number(r.experience),
    }));

    startTransition(async () => {
      const res = await updateStaffBulk(payload);
      if (res.ok) {
        const nameBy = (arr: Option[], id?: string | null) =>
          id ? arr.find((o) => o.id === id)?.name ?? null : null;

        setItems((prev) =>
          prev.map((it) => {
            const upd = editMap[it.id];
            if (!upd) return it;
            const departmentId = upd.departmentId || null;
            const levelId = upd.levelId || null;
            return {
              ...it,
              name: upd.name,
              role: upd.role,
              staffId: upd.staffId || null,
              email: upd.email.toLowerCase(),
              phone: upd.phone || null,
              experience:
                upd.experience === "" || typeof upd.experience === "undefined"
                  ? null
                  : Number(upd.experience),
              departmentId,
              levelId,
              departmentName: nameBy(deps, departmentId),
              levelName: nameBy(levels, levelId),
            };
          })
        );
        toast.success(t("saved"));
        setIsEditing(false);
        setEditMap({});
      } else {
        const key = res.detail;
        const msg =
          typeof key === "string" && key.startsWith("validation.")
            ? t(key)
            : res.detail || t("saveFailed");
        toast.error(msg);
      }
    });
  };

  // DELETE
  const askDelete = (ids: string[]) => {
    if (!ids.length) return;
    setDeleteIds(ids);
    setDeleteOpen(true);
  };

  const confirmDelete = () => {
    startTransition(async () => {
      const res = await deleteStaffBulk(deleteIds);
      if (res.ok) {
        setItems((prev) => prev.filter((it) => !deleteIds.includes(it.id)));
        setSelected((prev) => {
          const next = new Set(prev);
          deleteIds.forEach((id) => next.delete(id));
          return next;
        });
        toast.success(t("deleted", { count: deleteIds.length }));
        setDeleteOpen(false);
        setDeleteIds([]);
      } else {
        const key = res.detail;
        const msg =
          typeof key === "string" && key.startsWith("validation.")
            ? t(key)
            : res.detail || t("deleteFailed");
        toast.error(msg);
      }
    });
  };

  // INVITE
  const inviteSelected = () => {
    const ids = Array.from(selected);
    if (!ids.length) return;
    startTransition(async () => {
      const res = await inviteStaffBulk(ids);
      if (!res.ok) {
        if (res.error === "forbidden") {
          toast.error(t("forbiddenInvite"));
          return;
        }
        toast.error(t("inviteFailed"));
        return;
      }
      if (res.created > 0) toast.success(t("invited", { count: res.created }));
      if (res.failed?.length) {
        const already = res.failed.filter(
          (f) => f.reason === "alreadyPending"
        ).length;
        const noEmail = res.failed.filter((f) => f.reason === "noEmail").length;
        const db = res.failed.filter((f) => f.reason === "db").length;
        const bits: string[] = [];
        if (already) bits.push(t("inviteAlreadyPending", { count: already }));
        if (noEmail) bits.push(t("inviteNoEmail", { count: noEmail }));
        if (db) bits.push(t("inviteDbFailed", { count: db }));
        if (bits.length) toast.info(bits.join(" "));
      }
    });
  };

  const inviteOne = (id: string) => {
    startTransition(async () => {
      const res = await inviteStaffBulk([id]);
      if (!res.ok) {
        if (res.error === "forbidden") {
          toast.error(t("forbiddenInvite"));
          return;
        }
        toast.error(t("inviteFailed"));
        return;
      }
      if (res.created > 0) toast.success(t("invited", { count: res.created }));
      if (res.failed?.length) {
        const reason = res.failed[0]?.reason;
        const msg =
          reason === "alreadyPending"
            ? t("inviteAlreadyPending", { count: 1 })
            : reason === "noEmail"
              ? t("inviteNoEmail", { count: 1 })
              : t("inviteDbFailed", { count: 1 });
        toast.info(msg);
      }
    });
  };

  // IMPORT FILE
  const [importOpen, setImportOpen] = useState(false);
  const [fileToImport, setFileToImport] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Router for redirect after successful upload
  const router = useRouter();

  // Validate file type/extension
  const onImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    if (!f) return;

    const okTypes = [
      "text/csv",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ];
    const okExt = [".csv", ".xls", ".xlsx"];
    const typeOk = okTypes.includes(f.type);
    const extOk = okExt.some((ext) => f.name.toLowerCase().endsWith(ext));

    if (!typeOk && !extOk) {
      toast.error(t("unsupportedFileType") || "Unsupported file type");
      e.currentTarget.value = "";
      return;
    }
    setFileToImport(f);
  };

  const onUploadImport = async () => {
    if (!fileToImport) return;
    try {
      setIsUploading(true);
      const fd = new FormData();
      fd.append("file", fileToImport);

      const res = await fetch("/api/imports", { method: "POST", body: fd });
      if (!res.ok) {
        const msg = await res.text();
        throw new Error(msg || "Upload failed");
      }
      const data = (await res.json()) as { uploadId: string };
      toast.success(t("uploadSuccess") || "Upload successful");
      setImportOpen(false);
      setFileToImport(null);

      // Redirect to mapping page
      router.push(
        `/${locale}/admin/staff/import-file?uploadId=${data.uploadId}`
      );
    } catch (e: unknown) {
      if (e instanceof Error) {
        toast.error(e.message);
      } else {
        toast.error("Upload failed");
      }
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="w-full p-4 lg:max-w-xxl lg:mx-0">
      {/* Row 1: Title + Add (stacks on small) */}
      <div className="mb-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="w-full sm:w-auto">{t("addStaff")}</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem asChild>
              <Link href={`/admin/staff/add-manually`}>{t("addManually")}</Link>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setImportOpen(true)}>
              {t("importFile")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {/* Row 2: Search/Filters (left) + Actions (right) */}
      <div className="mb-4 flex flex-row sm:flex-col md:flex-row md:items-center md:justify-between gap-3">
        {/* Left: search + filters (wraps on small) */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 flex-1 min-w-0 md:pr-6">
          <Input
            className="w-full sm:flex-1 min-w-0"
            placeholder={t("searchPlaceholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />

          {/* Department filter */}
          <Select
            value={deptFilter ?? undefined}
            onValueChange={(v) => setDeptFilter(v === ALL ? null : v)}
          >
            <SelectTrigger className="w-full sm:w-auto md:min-w-[12rem]">
              <SelectValue placeholder={t("filters.department")} />
            </SelectTrigger>
            <SelectContent className="w-[var(--radix-select-trigger-width)]">
              <SelectItem value={ALL}>{t("filters.allDepartments")}</SelectItem>
              {deps.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Role filter */}
          <Select
            value={roleFilter ?? undefined}
            onValueChange={(v) =>
              setRoleFilter(v === ALL ? null : (v as "STAFF" | "SCHEDULER"))
            }
          >
            <SelectTrigger className="w-full sm:w-auto md:min-w-[10rem]">
              <SelectValue placeholder={t("filters.role")} />
            </SelectTrigger>
            <SelectContent className="w-[var(--radix-select-trigger-width)]">
              <SelectItem value={ALL}>{t("filters.allRoles")}</SelectItem>
              <SelectItem value="STAFF">{t("role.STAFF")}</SelectItem>
              <SelectItem value="SCHEDULER">{t("role.SCHEDULER")}</SelectItem>
            </SelectContent>
          </Select>

          {/* Level filter */}
          <Select
            value={levelFilter ?? undefined}
            onValueChange={(v) => setLevelFilter(v === ALL ? null : v)}
          >
            <SelectTrigger className="w-full sm:w-auto md:min-w-[12rem]">
              <SelectValue placeholder={t("filters.level")} />
            </SelectTrigger>
            <SelectContent className="w-[var(--radix-select-trigger-width)]">
              <SelectItem value={ALL}>{t("filters.allLevels")}</SelectItem>
              {levels.map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  {l.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Right: Actions (stacked <lg, row ≥lg) */}
        <div className="flex flex-row sm:flex-col md:flex-row gap-2 w-auto sm:w-full md:w-auto items-center sm:items-stretch md:items-center">
          <Button
            variant="secondary"
            className="w-auto sm:w-full md:w-auto"
            disabled={selected.size === 0 || isEditing}
            onClick={() => beginEdit()}
          >
            {t("actions.edit")}
          </Button>
          {canInvite && (
            <Button
              variant="secondary"
              className="w-auto sm:w-full md:w-auto"
              disabled={selected.size === 0 || isPending}
              onClick={inviteSelected}
            >
              {t("actions.invite")}
            </Button>
          )}
          <Button
            variant="secondary"
            className="w-auto sm:w-full md:w-auto"
            disabled={selected.size === 0 || isEditing || isPending}
            onClick={() => askDelete(Array.from(selected))}
          >
            {t("actions.delete")}
          </Button>
        </div>
      </div>
      {/* Counter */}
      <div className="mb-2 text-xs sm:text-sm text-muted-foreground">
        {t("counterSelected", {
          selected: selectedInFiltered,
          total: filtered.length,
        })}
      </div>
      {/* Desktop / Tablet TABLE */}
      <Card className="hidden md:block w-full">
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-white">
              <tr className="text-left border-b">
                <th className="py-2 pl-4 pr-3 w-10">
                  <Checkbox
                    checked={
                      allSelected
                        ? true
                        : selected.size > 0
                          ? "indeterminate"
                          : false
                    }
                    onCheckedChange={toggleAll}
                    aria-label={t("selectAll")}
                  />
                </th>
                <th className="py-2 pr-3">{t("table.name")}</th>
                <th className="py-2 pr-3">{t("table.department")}</th>
                <th className="py-2 pr-3">{t("table.role")}</th>
                <th className="py-2 pr-3">{t("table.staffId")}</th>
                <th className="py-2 pr-3">{t("table.email")}</th>
                <th className="py-2 pr-3">{t("table.phone")}</th>
                <th className="py-2 pr-3">{t("table.experience")}</th>
                <th className="py-2 pr-3">{t("table.level")}</th>
                <th className="py-2 pr-4 w-8"></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr className="border-b last:border-0 align-center">
                  <td
                    colSpan={10}
                    className="py-2 text-center text-muted-foreground"
                  >
                    {t("loading")}
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr className="border-b last:border-0">
                  <td
                    colSpan={10}
                    className="py-2 text-center text-muted-foreground"
                  >
                    {t("empty")}
                  </td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const isRowEditing = isEditing && !!editMap[r.id];
                  const editing = editMap[r.id];

                  return (
                    <tr
                      key={r.id}
                      className="border-b last:border-0 align-center"
                    >
                      {/* Select box */}
                      <td className="py-2 pl-4 pr-3">
                        <Checkbox
                          checked={!!selected.has(r.id)}
                          onCheckedChange={(ck) => toggleRowSelect(r.id, !!ck)}
                          aria-label={t("selectRow")}
                          disabled={isEditing}
                        />
                      </td>

                      {/* Name */}
                      <td className="py-2 pr-3 min-w-[200px]">
                        {isRowEditing ? (
                          <Input
                            value={editing.name}
                            onChange={(e) =>
                              updateEdit(r.id, { name: e.target.value })
                            }
                            placeholder={t("table.name")}
                          />
                        ) : (
                          r.name || "—"
                        )}
                      </td>

                      {/* Department */}
                      <td className="py-2 pr-3 min-w-[200px]">
                        {isRowEditing ? (
                          <Select
                            value={editing.departmentId || undefined}
                            onValueChange={(v) =>
                              updateEdit(r.id, {
                                departmentId: v === NONE ? "" : v,
                              })
                            }
                            disabled={metaLoading}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue
                                placeholder={
                                  metaLoading
                                    ? t("loading")
                                    : t("table.department")
                                }
                              />
                            </SelectTrigger>
                            <SelectContent className="w-[var(--radix-select-trigger-width)]">
                              <SelectItem value={NONE}>
                                {t("placeholders.none")}
                              </SelectItem>
                              {deps.map((d) => (
                                <SelectItem key={d.id} value={d.id}>
                                  {d.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          r.departmentName || "—"
                        )}
                      </td>

                      {/* Role */}
                      <td className="py-2 pr-3 min-w-[140px]">
                        {isRowEditing ? (
                          <Select
                            value={editing.role}
                            onValueChange={(v) =>
                              updateEdit(r.id, {
                                role: v as EditRow["role"],
                              })
                            }
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="w-[var(--radix-select-trigger-width)]">
                              <SelectItem value="STAFF">
                                {t("role.STAFF")}
                              </SelectItem>
                              <SelectItem value="SCHEDULER">
                                {t("role.SCHEDULER")}
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        ) : (
                          t(`role.${r.role}`)
                        )}
                      </td>

                      {/* Staff ID */}
                      <td className="py-2 pr-3 min-w-[140px]">
                        {isRowEditing ? (
                          <Input
                            value={editing.staffId}
                            onChange={(e) =>
                              updateEdit(r.id, { staffId: e.target.value })
                            }
                            placeholder={t("table.staffId")}
                          />
                        ) : (
                          r.staffId || "—"
                        )}
                      </td>

                      {/* Email */}
                      <td className="py-2 pr-3 min-w-[220px]">
                        {isRowEditing ? (
                          <Input
                            type="email"
                            value={editing.email}
                            onChange={(e) =>
                              updateEdit(r.id, { email: e.target.value })
                            }
                            placeholder={t("table.email")}
                          />
                        ) : (
                          <a
                            href={`mailto:${r.email}`}
                            className="underline underline-offset-2"
                          >
                            {r.email}
                          </a>
                        )}
                      </td>

                      {/* Phone */}
                      <td className="py-2 pr-3 min-w-[140px]">
                        {isRowEditing ? (
                          <Input
                            value={editing.phone}
                            onChange={(e) =>
                              updateEdit(r.id, { phone: e.target.value })
                            }
                            placeholder={t("table.phone")}
                          />
                        ) : (
                          r.phone || "—"
                        )}
                      </td>

                      {/* Experience */}
                      <td className="py-2 pr-3 min-w-[100px]">
                        {isRowEditing ? (
                          <Input
                            type="number"
                            step="0.1"
                            value={
                              typeof editing.experience === "number"
                                ? String(editing.experience)
                                : editing.experience ?? ""
                            }
                            onChange={(e) => {
                              const val = e.target.value.trim();
                              updateEdit(r.id, {
                                experience:
                                  val === ""
                                    ? ""
                                    : Number.isFinite(Number(val))
                                      ? Number(val)
                                      : "",
                              });
                            }}
                            placeholder={t("table.experience")}
                          />
                        ) : typeof r.experience === "number" ? (
                          r.experience
                        ) : (
                          "—"
                        )}
                      </td>

                      {/* Level */}
                      <td className="py-2 pr-3 min-w-[200px]">
                        {isRowEditing ? (
                          <Select
                            value={editing.levelId || undefined}
                            onValueChange={(v) =>
                              updateEdit(r.id, {
                                levelId: v === NONE ? "" : v,
                              })
                            }
                            disabled={metaLoading}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue
                                placeholder={
                                  metaLoading ? t("loading") : t("table.level")
                                }
                              />
                            </SelectTrigger>
                            <SelectContent className="w-[var(--radix-select-trigger-width)]">
                              <SelectItem value={NONE}>
                                {t("placeholders.none")}
                              </SelectItem>
                              {levels.map((l) => (
                                <SelectItem key={l.id} value={l.id}>
                                  {l.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          r.levelName || "—"
                        )}
                      </td>

                      {/* More */}
                      <td className="py-2 pr-4">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={t("moreActions")}
                              disabled={isEditing}
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem asChild>
                              <Link href={`/${locale}/admin/staff/${r.id}`}>
                                {t("actions.view")}
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => beginEdit([r.id])}>
                              {t("actions.edit")}
                            </DropdownMenuItem>
                            {canInvite && (
                              <DropdownMenuItem onClick={() => inviteOne(r.id)}>
                                {t("actions.invite")}
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              onClick={() => askDelete([r.id])}
                              className="text-destructive focus:text-destructive"
                            >
                              {t("actions.delete")}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
      {/* Mobile LIST (cards) */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <Card className="p-3 text-center text-muted-foreground">
            {t("loading")}
          </Card>
        ) : filtered.length === 0 ? (
          <Card className="p-3 text-center text-muted-foreground">
            {t("empty")}
          </Card>
        ) : (
          filtered.map((r) => {
            const isRowEditing = isEditing && !!editMap[r.id];
            const editing = editMap[r.id];

            return (
              <Card key={r.id} className="p-3">
                {/* Top: checkbox + name + menu */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={!!selected.has(r.id)}
                      onCheckedChange={(ck) => toggleRowSelect(r.id, !!ck)}
                      aria-label={t("selectRow")}
                      disabled={isEditing}
                    />
                    <div className="font-medium">
                      {isRowEditing ? (
                        <Input
                          value={editing.name}
                          onChange={(e) =>
                            updateEdit(r.id, { name: e.target.value })
                          }
                          placeholder={t("table.name")}
                        />
                      ) : (
                        r.name || "—"
                      )}
                    </div>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t("moreActions")}
                        disabled={isEditing}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem asChild>
                        <Link href={`/${locale}/admin/staff/${r.id}`}>
                          {t("actions.view")}
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => beginEdit([r.id])}>
                        {t("actions.edit")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => askDelete([r.id])}
                        className="text-destructive focus:text-destructive"
                      >
                        {t("actions.delete")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                {/* Body: details (view vs edit) */}
                {!isRowEditing ? (
                  <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                    <div className="text-muted-foreground">
                      {t("table.department")}
                    </div>
                    <div>{r.departmentName || "—"}</div>

                    <div className="text-muted-foreground">
                      {t("table.role")}
                    </div>
                    <div>{t(`role.${r.role}`)}</div>

                    <div className="text-muted-foreground">
                      {t("table.staffId")}
                    </div>
                    <div>{r.staffId || "—"}</div>

                    <div className="text-muted-foreground">
                      {t("table.email")}
                    </div>
                    <div className="truncate">
                      <a
                        href={`mailto:${r.email}`}
                        className="underline underline-offset-2"
                      >
                        {r.email}
                      </a>
                    </div>

                    <div className="text-muted-foreground">
                      {t("table.phone")}
                    </div>
                    <div>{r.phone || "—"}</div>

                    <div className="text-muted-foreground">
                      {t("table.experience")}
                    </div>
                    <div>
                      {typeof r.experience === "number" ? r.experience : "—"}
                    </div>

                    <div className="text-muted-foreground">
                      {t("table.level")}
                    </div>
                    <div>{r.levelName || "—"}</div>
                  </div>
                ) : (
                  <div className="mt-3 grid grid-cols-1 gap-2">
                    {/* Department */}
                    <Select
                      value={editing.departmentId || undefined}
                      onValueChange={(v) =>
                        updateEdit(r.id, {
                          departmentId: v === NONE ? "" : v,
                        })
                      }
                      disabled={metaLoading}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue
                          placeholder={
                            metaLoading ? t("loading") : t("table.department")
                          }
                        />
                      </SelectTrigger>
                      <SelectContent className="w-[var(--radix-select-trigger-width)]">
                        <SelectItem value={NONE}>
                          {t("placeholders.none")}
                        </SelectItem>
                        {deps.map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {d.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {/* Role */}
                    <Select
                      value={editing.role}
                      onValueChange={(v) =>
                        updateEdit(r.id, { role: v as EditRow["role"] })
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="w-[var(--radix-select-trigger-width)]">
                        <SelectItem value="STAFF">{t("role.STAFF")}</SelectItem>
                        <SelectItem value="SCHEDULER">
                          {t("role.SCHEDULER")}
                        </SelectItem>
                      </SelectContent>
                    </Select>

                    {/* Staff ID / Email / Phone / Exp / Level */}
                    <Input
                      value={editing.staffId}
                      onChange={(e) =>
                        updateEdit(r.id, { staffId: e.target.value })
                      }
                      placeholder={t("table.staffId")}
                    />
                    <Input
                      type="email"
                      value={editing.email}
                      onChange={(e) =>
                        updateEdit(r.id, { email: e.target.value })
                      }
                      placeholder={t("table.email")}
                    />
                    <Input
                      value={editing.phone}
                      onChange={(e) =>
                        updateEdit(r.id, { phone: e.target.value })
                      }
                      placeholder={t("table.phone")}
                    />
                    <Input
                      type="number"
                      step="0.1"
                      value={
                        typeof editing.experience === "number"
                          ? String(editing.experience)
                          : editing.experience ?? ""
                      }
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        updateEdit(r.id, {
                          experience:
                            val === ""
                              ? ""
                              : Number.isFinite(Number(val))
                                ? Number(val)
                                : "",
                        });
                      }}
                      placeholder={t("table.experience")}
                    />
                    <Select
                      value={editing.levelId || undefined}
                      onValueChange={(v) =>
                        updateEdit(r.id, { levelId: v === NONE ? "" : v })
                      }
                      disabled={metaLoading}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue
                          placeholder={
                            metaLoading ? t("loading") : t("table.level")
                          }
                        />
                      </SelectTrigger>
                      <SelectContent className="w-[var(--radix-select-trigger-width)]">
                        <SelectItem value={NONE}>
                          {t("placeholders.none")}
                        </SelectItem>
                        {levels.map((l) => (
                          <SelectItem key={l.id} value={l.id}>
                            {l.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </Card>
            );
          })
        )}
      </div>
      {/* Sticky edit bar */}
      {isEditing && (
        <div className="sticky bottom-3 z-10 mt-3 flex gap-2">
          <Button variant="outline" onClick={cancelEdit} disabled={isPending}>
            {t("actions.cancel")}
          </Button>
          <Button onClick={saveEdit} disabled={isPending}>
            {isPending ? t("saving") : t("actions.save")}
          </Button>
        </div>
      )}
      {/* Delete dialog */}
      <Dialog
        open={deleteOpen}
        onOpenChange={(o) => {
          if (!o && !isPending) {
            setDeleteOpen(false);
            setDeleteIds([]);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dialogs.delete.title")}</DialogTitle>
            <DialogDescription>
              {deleteIds.length === 1
                ? t("dialogs.delete.descOne")
                : t("dialogs.delete.descN", { count: deleteIds.length })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setDeleteOpen(false);
                setDeleteIds([]);
              }}
              disabled={isPending}
            >
              {t("actions.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={isPending}
            >
              {isPending ? t("deleting") : t("actions.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import (upload) dialog */}
      <Dialog
        open={importOpen}
        onOpenChange={(o) => {
          if (!o && !isUploading) {
            setImportOpen(false);
            setFileToImport(null);
          } else {
            setImportOpen(o);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("importDialogTitle") || "Import staff"}
            </DialogTitle>
            <DialogDescription>
              {t("importDialogHelp") ||
                "Upload a CSV or Excel file (.csv, .xls, .xlsx). You’ll map the columns on the next screen."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Input
              type="file"
              accept=".csv,.xls,.xlsx"
              onChange={onImportFileChange}
              disabled={isUploading}
            />
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                if (!isUploading) {
                  setImportOpen(false);
                  setFileToImport(null);
                }
              }}
              disabled={isUploading}
            >
              {t("actions.cancel") || t("cancel") || "Cancel"}
            </Button>
            <Button
              onClick={onUploadImport}
              disabled={!fileToImport || isUploading}
            >
              {isUploading
                ? t("uploading") || "Uploading…"
                : t("upload") || "Upload"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
