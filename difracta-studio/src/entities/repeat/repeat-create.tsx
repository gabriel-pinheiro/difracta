import type { DocumentView } from "@difracta/client";
import { generateId, repeatName, settings } from "@difracta/core";
import { useState } from "react";

import { NameDialog, type NameRequest } from "@/components/name-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCommand } from "@/lib/client";
import { useSelection } from "@/selection/selection";

import { MacroPicker } from "./macro-picker";

export function useCreateRepeat(view: DocumentView) {
  const command = useCommand(view);
  const { select } = useSelection();
  const [request, setRequest] = useState<NameRequest | undefined>(undefined);
  return {
    dialog: (
      <NameDialog request={request} onClose={() => setRequest(undefined)} />
    ),
    create: (macroId: string) => {
      const macro = view.document.get()?.macros[macroId];
      if (macro?.kind !== "macro") return;
      const division = settings.repeat.defaultDivision;
      setRequest({
        title: "New Repeat",
        label: "Name",
        initial: repeatName(macro.name, division),
        submitLabel: "Create",
        onSubmit: (name) => {
          const id = generateId("repeat");
          void command("repeat.create", { id, macroId, name, division }).then(
            () => {
              if (view.document.get()?.repeats[id] !== undefined)
                select({ kind: "repeat", id });
            },
          );
        },
      });
    },
  };
}

export function RepeatMacroDialog({
  view,
  onClose,
  onPick,
}: {
  readonly view: DocumentView;
  readonly onClose: () => void;
  readonly onPick: (id: string) => void;
}) {
  const [id, setId] = useState<string | null>(null);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New Repeat</DialogTitle>
          <DialogDescription>Choose the Macro to run.</DialogDescription>
        </DialogHeader>
        <MacroPicker view={view} value={id} onPick={setId} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={id === null}
            onClick={() => {
              if (id === null) return;
              onClose();
              onPick(id);
            }}
          >
            Continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
