// app/[locale]/staff-management/components/ActionsBar.tsx
// Actions bar include edit, invite and delete actions
"use client";

import { Button } from "@/components/ui/button";
import React from "react";

interface ActionsBarProps {
  selected: Set<string>;
  isEditing: boolean;
  canInvite: boolean;
  showInvite: boolean;
  beginEdit: () => void;
  inviteSelected: () => void;
  askDelete: () => void;
  t: (key: string) => string;
}

export function ActionsBar({
  selected,
  isEditing,
  canInvite,
  showInvite,
  beginEdit,
  inviteSelected,
  askDelete,
  t,
}: ActionsBarProps) {
  const hasSelection = selected.size > 0;

  return (
    <div className="flex flex-row sm:flex-col md:flex-row gap-2 w-auto sm:w-full md:w-auto items-center sm:items-stretch md:items-center">
      <Button
        variant="secondary"
        className="w-auto sm:w-full md:w-auto"
        onClick={() => beginEdit()}
        disabled={!hasSelection || isEditing}
      >
        {t("actions.edit")}
      </Button>
      {showInvite && (
        <Button
          variant="secondary"
          className="w-auto sm:w-full md:w-auto"
          onClick={inviteSelected}
          disabled={!hasSelection || !canInvite}
        >
          {t("actions.invite")}
        </Button>
      )}
      <Button
        variant="secondary"
        className="w-auto sm:w-full md:w-auto"
        onClick={askDelete}
        disabled={!hasSelection}
      >
        {t("actions.delete")}
      </Button>
    </div>
  );
}
