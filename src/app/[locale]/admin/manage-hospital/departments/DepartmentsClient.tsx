// app/[locale]/admin/settings/departments/DepartmentsClient.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { capitalizeFirstLetter } from "@/utils/string";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { X, Pencil } from "lucide-react";
import {
  fetchDepartments,
  createDepartment,
  deleteDepartmentById,
  updateDepartmentName,
  DeptRow,
} from "./action";
import { supabase } from "@/lib/supabaseClient";
import BackButton from "@/components/BackButton";

type ErrorKey =
  | "notAuthenticated"
  | "hospitalNotFound"
  | "loadFailed"
  | "addFailed"
  | "deleteFailed"
  | "renameFailed"
  | "duplicateDepartment"
  | "missingRequired"
  | "noPermission"
  | "network"
  | "unknown";

const mapError = (msg?: string): ErrorKey => {
  if (!msg) return "unknown";
  if (msg.includes("duplicate key") || /unique/i.test(msg))
    return "duplicateDepartment";
  if (msg.includes("permission")) return "noPermission";
  if (msg.includes("null value")) return "missingRequired";
  if (msg.includes("network")) return "network";
  return "unknown";
};

export default function DepartmentsClient() {
  const t = useTranslations("DepartmentsPage");
  const e = useTranslations("Errors");

  const [hospitalId, setHospitalId] = useState<string | null>(null);
  const [departments, setDepartments] = useState<DeptRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | "">("");

  // dialogs
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newDept, setNewDept] = useState("");
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deptToDelete, setDeptToDelete] = useState<DeptRow | null>(null);
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [deptToRename, setDeptToRename] = useState<DeptRow | null>(null);
  const [renameValue, setRenameValue] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError("");

      // find current user profile -> hospitalId
      const {
        data: { user },
        error: userErr,
      } = await supabase.auth.getUser();

      if (userErr || !user) {
        if (!alive) return;
        setError("notAuthenticated");
        setLoading(false);
        return;
      }

      const { data: profile, error: profileErr } = await supabase
        .from("profiles")
        .select("hospitalId")
        .eq("id", user.id)
        .single();

      if (profileErr || !profile?.hospitalId) {
        if (!alive) return;
        setError("hospitalNotFound");
        setLoading(false);
        return;
      }

      const hid: string = profile.hospitalId;
      if (!alive) return;
      setHospitalId(hid);

      // fetch departments
      const { data, error: fetchErr } = await fetchDepartments(hid);
      if (!alive) return;
      if (fetchErr) {
        setError("loadFailed");
        setDepartments([]);
      } else {
        setDepartments(data);
      }
      setLoading(false);
    })();

    return () => {
      alive = false;
    };
  }, [t]);

  const addDisabled = useMemo(() => busy || !newDept.trim(), [busy, newDept]);

  // CREATE
  const handleAdd = async () => {
    if (!hospitalId || !newDept.trim()) return;
    setBusy(true);
    setError("");

    const name = capitalizeFirstLetter(newDept).trim();

    // optimistic UI
    const tempId = crypto.randomUUID();
    setDepartments((prev) => [...prev, { id: tempId, name }]);
    setIsAddOpen(false);
    setNewDept("");

    const { data, error: apiErr } = await createDepartment(hospitalId, name);
    if (apiErr || !data) {
      // rollback
      setDepartments((prev) => prev.filter((d) => d.id !== tempId));
      setError(apiErr?.message ? mapError(apiErr.message) : "addFailed");
    } else {
      // replace temp row
      setDepartments((prev) => prev.map((d) => (d.id === tempId ? data : d)));
    }

    setBusy(false);
  };

  // DELETE
  const confirmDelete = (dept: DeptRow) => {
    setDeptToDelete(dept);
    setIsDeleteOpen(true);
  };

  const handleDelete = async () => {
    if (!deptToDelete) return;
    setBusy(true);
    setError("");

    const id = deptToDelete.id;
    const prev = departments;
    setDepartments((cur) => cur.filter((d) => d.id !== id));
    setIsDeleteOpen(false);

    const { error: apiErr } = await deleteDepartmentById(id);
    if (apiErr) {
      setDepartments(prev); // rollback
      setError(apiErr.message ? mapError(apiErr.message) : "deleteFailed");
    }

    setDeptToDelete(null);
    setBusy(false);
  };

  // RENAME
  const startRename = (dept: DeptRow) => {
    setDeptToRename(dept);
    setRenameValue(dept.name);
    setIsRenameOpen(true);
  };

  const handleRename = async () => {
    if (!deptToRename || !renameValue.trim()) return;
    setBusy(true);
    setError("");

    const id = deptToRename.id;
    const newName = renameValue.trim();

    const prev = departments;
    setDepartments((cur) =>
      cur.map((d) => (d.id === id ? { ...d, name: newName } : d))
    );
    setIsRenameOpen(false);

    const { error: apiErr } = await updateDepartmentName(id, newName);
    if (apiErr) {
      setDepartments(prev);
      setError(apiErr.message ? mapError(apiErr.message) : "renameFailed");
    }

    setDeptToRename(null);
    setBusy(false);
  };

  // handle Enter key for add and rename inputs
  const onAddKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (!addDisabled) handleAdd();
    }
  };

  const onRenameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (!busy && renameValue.trim()) handleRename();
    }
  };

  return (
    <div className="px-4 sm:px-8 md:px-16 lg:px-32 xl:px-40 space-y-8">
      <BackButton />
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <Button onClick={() => setIsAddOpen(true)}>{t("actions.add")}</Button>
      </div>

      {!!error && (
        <p className="text-sm text-destructive" role="alert">
          {e(error)}
        </p>
      )}

      {loading ? (
        <div className="text-sm text-muted-foreground">{t("loading")}</div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {departments.map((dept) => (
            <Card
              key={dept.id}
              className="group hover:shadow-md transition-shadow"
            >
              <CardContent className="flex items-center justify-between p-4">
                <span className="text-base font-medium">{dept.name}</span>

                <div className="flex items-center gap-2">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8"
                    onClick={() => startRename(dept)}
                    aria-label={t("aria.rename", { name: dept.name })}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>

                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-destructive"
                    onClick={() => confirmDelete(dept)}
                    aria-label={t("aria.delete", { name: dept.name })}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}

          {departments.length === 0 && (
            <div className="text-sm text-muted-foreground">{t("empty")}</div>
          )}
        </div>
      )}

      {/* Add Department */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dialogs.add.title")}</DialogTitle>
          </DialogHeader>
          <Input
            value={newDept}
            onChange={(e) => setNewDept(capitalizeFirstLetter(e.target.value))}
            onKeyDown={onAddKeyDown}
            placeholder={t("placeholders.departmentName")}
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddOpen(false)}>
              {t("actions.cancel")}
            </Button>
            <Button onClick={handleAdd} disabled={addDisabled}>
              {t("actions.add")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dialogs.delete.title")}</DialogTitle>
          </DialogHeader>
          <p>
            {t("dialogs.delete.body")}{" "}
            <span className="font-semibold">
              {deptToDelete ? deptToDelete.name : ""}
            </span>
            ?
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDeleteOpen(false)}>
              {t("actions.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={busy}
            >
              {t("actions.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename */}
      <Dialog open={isRenameOpen} onOpenChange={setIsRenameOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dialogs.rename.title")}</DialogTitle>
          </DialogHeader>
          <Input
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={onRenameKeyDown}
            placeholder={t("placeholders.newName")}
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsRenameOpen(false)}>
              {t("actions.cancel")}
            </Button>
            <Button
              onClick={handleRename}
              disabled={busy || !renameValue.trim()}
            >
              {t("actions.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
