// app/[locale]/scheduler/manage-hospital/levels/LevelsClient.tsx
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
  fetchLevels,
  createLevel,
  deleteLevelById,
  updateLevelName,
  LevelRow,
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
  | "duplicateLevel"
  | "missingRequired"
  | "noPermission"
  | "network"
  | "unknown";

const mapError = (msg?: string): ErrorKey => {
  if (!msg) return "unknown";
  if (msg.includes("duplicate key") || /unique/i.test(msg))
    return "duplicateLevel";
  if (msg.includes("permission")) return "noPermission";
  if (msg.includes("null value")) return "missingRequired";
  if (msg.includes("network")) return "network";
  return "unknown";
};

export default function LevelsClient() {
  const t = useTranslations("LevelsPage");
  const e = useTranslations("Errors");

  const [hospitalId, setHospitalId] = useState<string | null>(null);
  const [levels, setLevels] = useState<LevelRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | "">("");

  // dialogs
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newLevel, setNewLevel] = useState("");
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [levelToDelete, setLevelToDelete] = useState<LevelRow | null>(null);
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [levelToRename, setLevelToRename] = useState<LevelRow | null>(null);
  const [renameValue, setRenameValue] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError("");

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

      const { data, error: fetchErr } = await fetchLevels(hid);
      if (!alive) return;
      if (fetchErr) {
        setError("loadFailed");
        setLevels([]);
      } else {
        setLevels(data);
      }
      setLoading(false);
    })();

    return () => {
      alive = false;
    };
  }, [t]);

  const addDisabled = useMemo(() => busy || !newLevel.trim(), [busy, newLevel]);

  // CREATE
  const handleAdd = async () => {
    if (!hospitalId || !newLevel.trim()) return;
    setBusy(true);
    setError("");

    const name = capitalizeFirstLetter(newLevel).trim();

    const tempId = crypto.randomUUID();
    setLevels((prev) => [...prev, { id: tempId, name }]);
    setIsAddOpen(false);
    setNewLevel("");

    const { data, error: apiErr } = await createLevel(hospitalId, name);
    if (apiErr || !data) {
      setLevels((prev) => prev.filter((l) => l.id !== tempId));
      setError(apiErr?.message ? mapError(apiErr.message) : "addFailed");
    } else {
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
    const prev = levels;
    setLevels((cur) => cur.filter((l) => l.id !== id));
    setIsDeleteOpen(false);

    const { error: apiErr } = await deleteLevelById(id);
    if (apiErr) {
      setLevels(prev);
      setError(apiErr.message ? mapError(apiErr.message) : "deleteFailed");
    }

    setLevelToDelete(null);
    setBusy(false);
  };

  // RENAME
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

    const prev = levels;
    setLevels((cur) =>
      cur.map((l) => (l.id === id ? { ...l, name: newName } : l))
    );
    setIsRenameOpen(false);

    const { error: apiErr } = await updateLevelName(id, newName);
    if (apiErr) {
      setLevels(prev);
      setError(apiErr.message ? mapError(apiErr.message) : "renameFailed");
    }

    setLevelToRename(null);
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
            onKeyDown={onAddKeyDown}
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
