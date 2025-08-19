// app/[locale]/admin/settings/departments/page.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { supabase } from "@/lib/supabaseClient";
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

// error keys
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

type DeptRow = { id: string; name: string };

export default function DepartmentsPage() {
  const t = useTranslations("DepartmentsPage");
  const e = useTranslations("");

  const [hospitalId, setHospitalId] = useState<string | null>(null);
  const [departments, setDepartments] = useState<DeptRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | "">("");

  // map supabase error messages
  const mapError = (msg?: string): ErrorKey => {
    if (!msg) return "unknown";
    if (msg.includes("duplicate key")) return "duplicateDepartment";
    if (msg.includes("permission")) return "noPermission";
    if (msg.includes("null value")) return "missingRequired";
    if (msg.includes("network")) return "network";
    return "unknown";
  };

  // Add dialog
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newDept, setNewDept] = useState("");

  // Delete dialog
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deptToDelete, setDeptToDelete] = useState<DeptRow | null>(null);

  // Rename dialog
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [deptToRename, setDeptToRename] = useState<DeptRow | null>(null);
  const [renameValue, setRenameValue] = useState("");

  // Fetch hospitalId from profile, then load departments for that hospital
  useEffect(() => {
    const bootstrap = async () => {
      setLoading(true);
      setError("");

      // 1) Who's logged in?
      const {
        data: { user },
        error: userErr,
      } = await supabase.auth.getUser();
      if (userErr || !user) {
        setError("notAuthenticated");
        setLoading(false);
        return;
      }

      // 2) Get hospitalId from profiles table
      const { data: profile, error: profileErr } = await supabase
        .from("profiles")
        .select("hospitalId")
        .eq("id", user.id)
        .single();

      if (profileErr || !profile?.hospitalId) {
        setError("hospitalNotFound");
        setLoading(false);
        return;
      }

      setHospitalId(profile.hospitalId);
      await loadDepartments(profile.hospitalId);
      setLoading(false);
    };

    const loadDepartments = async (hid: string) => {
      const { data, error } = await supabase
        .from("departments")
        .select("id,name")
        .eq("hospitalId", hid)
        .order("name", { ascending: true });

      if (error) {
        setError("loadFailed");
        setDepartments([]);
      } else {
        console.log(data);
        setDepartments(data || []);
      }
    };

    bootstrap();
  }, [t]);

  const addDisabled = useMemo(() => {
    return busy || !newDept.trim();
  }, [busy, newDept]);

  // CREATE
  const handleAdd = async () => {
    if (!hospitalId || !newDept.trim()) return;
    setBusy(true);
    setError("");

    const name = newDept.trim();

    // Optimistic UI
    const tempId = crypto.randomUUID();
    setDepartments((prev) => [...prev, { id: tempId, name }]);
    setIsAddOpen(false);
    setNewDept("");

    const { data, error } = await supabase
      .from("departments")
      .insert({ name, hospitalId })
      .select("id,name")
      .single();

    console.log("[insert dept] data:", data);
    console.log("[insert dept] error:", error);

    if (error || !data) {
      // Rollback optimistic add
      setDepartments((prev) => prev.filter((d) => d.id !== tempId));
      setError(error ? mapError(error.message) : "addFailed");
    } else {
      // Replace temp row with actual row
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

    // Optimistic remove
    const prev = departments;
    setDepartments((cur) => cur.filter((d) => d.id !== id));
    setIsDeleteOpen(false);

    const { error } = await supabase.from("departments").delete().eq("id", id);

    if (error) {
      // Rollback on failure
      setDepartments(prev);
      setError(error ? mapError(error.message) : "deleteFailed");
    }

    setDeptToDelete(null);
    setBusy(false);
  };

  // UPDATE (rename)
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

    // Optimistic rename
    const prev = departments;
    setDepartments((cur) =>
      cur.map((d) => (d.id === id ? { ...d, name: newName } : d))
    );
    setIsRenameOpen(false);

    const { error } = await supabase
      .from("departments")
      .update({ name: newName })
      .eq("id", id);

    if (error) {
      // Rollback
      setDepartments(prev);
      setError(error ? mapError(error.message) : "renameFailed");
    }

    setDeptToRename(null);
    setBusy(false);
  };

  return (
    <div className="px-4 sm:px-8 md:px-16 lg:px-32 xl:px-40 space-y-8">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <Button onClick={() => setIsAddOpen(true)}>{t("actions.add")}</Button>
      </div>

      {!!error && (
        <p className="text-sm text-destructive" role="alert">
          {e(`Errors.${error}`)}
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
                    aria-label={t("aria.rename", {
                      name: dept.name,
                    })}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>

                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-destructive"
                    onClick={() => confirmDelete(dept)}
                    aria-label={t("aria.delete", {
                      name: dept.name,
                    })}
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
            onChange={(e) => setNewDept(e.target.value)}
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
