// app/[locale]/admin/settings/levels/page.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { supabase } from "@/lib/supabaseClient";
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

// error keys (reusing generic keys for consistency)
type ErrorKey =
  | "notAuthenticated"
  | "hospitalNotFound"
  | "loadFailed"
  | "addFailed"
  | "deleteFailed"
  | "renameFailed"
  | "duplicateDepartment" // we'll reuse this key for duplicate constraint; you can alias to duplicateLevel in messages if you prefer
  | "missingRequired"
  | "noPermission"
  | "network"
  | "unknown";

type LevelRow = { id: string; name: string };

export default function LevelsPage() {
  const t = useTranslations("LevelsPage");
  const e = useTranslations("");

  const [hospitalId, setHospitalId] = useState<string | null>(null);
  const [levels, setLevels] = useState<LevelRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | "">("");

  // map supabase error messages
  const mapError = (msg?: string): ErrorKey => {
    if (!msg) return "unknown";
    if (msg.includes("duplicate key")) return "duplicateDepartment"; // rename in i18n to 'duplicateLevel' if you want
    if (msg.includes("permission")) return "noPermission";
    if (msg.includes("null value")) return "missingRequired";
    if (msg.includes("network")) return "network";
    return "unknown";
  };

  // Add dialog
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newLevel, setNewLevel] = useState("");

  // Delete dialog
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [levelToDelete, setLevelToDelete] = useState<LevelRow | null>(null);

  // Rename dialog
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [levelToRename, setLevelToRename] = useState<LevelRow | null>(null);
  const [renameValue, setRenameValue] = useState("");

  // Fetch hospitalId from profile, then load levels for that hospital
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
      await loadLevels(profile.hospitalId);
      setLoading(false);
    };

    const loadLevels = async (hid: string) => {
      const { data, error } = await supabase
        .from("levels")
        .select("id,name")
        .eq("hospitalId", hid)
        .order("name", { ascending: true });

      if (error) {
        setError("loadFailed");
        setLevels([]);
      } else {
        setLevels(data || []);
      }
    };

    bootstrap();
  }, [t]);

  const addDisabled = useMemo(() => {
    return busy || !newLevel.trim();
  }, [busy, newLevel]);

  // CREATE
  const handleAdd = async () => {
    if (!hospitalId || !newLevel.trim()) return;
    setBusy(true);
    setError("");

    const name = capitalizeFirstLetter(newLevel).trim();

    // Optimistic UI
    const tempId = crypto.randomUUID();
    setLevels((prev) => [...prev, { id: tempId, name }]);
    setIsAddOpen(false);
    setNewLevel("");

    const { data, error } = await supabase
      .from("levels")
      .insert({ name, hospitalId })
      .select("id,name")
      .single();

    if (error || !data) {
      // Rollback optimistic add
      setLevels((prev) => prev.filter((l) => l.id !== tempId));
      setError(error ? mapError(error.message) : "addFailed");
    } else {
      // Replace temp row with actual row
      setLevels((prev) => prev.map((l) => (l.id === tempId ? data : l)));
    }

    setBusy(false);
  };

  // DELETE
  const confirmDelete = (level: LevelRow) => {
    setLevelToDelete(level);
    setIsDeleteOpen(true);
  };

  const handleDelete = async () => {
    if (!levelToDelete) return;
    setBusy(true);
    setError("");

    const id = levelToDelete.id;

    // Optimistic remove
    const prev = levels;
    setLevels((cur) => cur.filter((l) => l.id !== id));
    setIsDeleteOpen(false);

    const { error } = await supabase.from("levels").delete().eq("id", id);

    if (error) {
      // Rollback on failure
      setLevels(prev);
      setError(error ? mapError(error.message) : "deleteFailed");
    }

    setLevelToDelete(null);
    setBusy(false);
  };

  // UPDATE (rename)
  const startRename = (level: LevelRow) => {
    setLevelToRename(level);
    setRenameValue(level.name);
    setIsRenameOpen(true);
  };

  const handleRename = async () => {
    if (!levelToRename || !renameValue.trim()) return;
    setBusy(true);
    setError("");

    const id = levelToRename.id;
    const newName = renameValue.trim();

    // Optimistic rename
    const prev = levels;
    setLevels((cur) =>
      cur.map((l) => (l.id === id ? { ...l, name: newName } : l))
    );
    setIsRenameOpen(false);

    const { error } = await supabase
      .from("levels")
      .update({ name: newName })
      .eq("id", id);

    if (error) {
      // Rollback
      setLevels(prev);
      setError(error ? mapError(error.message) : "renameFailed");
    }

    setLevelToRename(null);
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
          {levels.map((level) => (
            <Card
              key={level.id}
              className="group hover:shadow-md transition-shadow"
            >
              <CardContent className="flex items-center justify-between p-4">
                <span className="text-base font-medium">{level.name}</span>

                <div className="flex items-center gap-2">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8"
                    onClick={() => startRename(level)}
                    aria-label={t("aria.rename", { name: level.name })}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>

                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-destructive"
                    onClick={() => confirmDelete(level)}
                    aria-label={t("aria.delete", { name: level.name })}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}

          {levels.length === 0 && (
            <div className="text-sm text-muted-foreground">{t("empty")}</div>
          )}
        </div>
      )}

      {/* Add Level */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dialogs.add.title")}</DialogTitle>
          </DialogHeader>
          <Input
            value={newLevel}
            onChange={(e) => setNewLevel(capitalizeFirstLetter(e.target.value))}
            placeholder={t("placeholders.levelName")}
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
              {levelToDelete ? levelToDelete.name : ""}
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
