import type { DocumentView } from "@difracta/client";
import {
  generateId,
  childMacros,
  type Macro,
  type MacroKind,
  type Table,
} from "@difracta/core";
import { Repeat } from "lucide-react";
import { useState } from "react";

import { NameDialog, type NameRequest } from "@/components/name-dialog";
import {
  RepeatMacroDialog,
  useCreateRepeat,
} from "@/entities/repeat/repeat-create";
import { useCommand, useDocumentPath } from "@/lib/client";
import type { CreateItem } from "@/navigator/navigator-row";
import { NavigatorSection } from "@/navigator/navigator-section";
import { useSelection } from "@/selection/selection";

import { MacroRows } from "./macro-rows";
import { macroIcons, macroKindLabels } from "./macro-icons";

/**
 * Navigator section listing the Macros as a tree of Groups, each Macro with
 * a Run button. Creating asks for a name, since a Macro is named for what
 * it does ("Strobe On", "Look · Ice"). The section starts collapsed unless
 * it is empty, where the empty row is the whole content.
 */
export function MacrosSection({ view }: { readonly view: DocumentView }) {
  const command = useCommand(view);
  const { select } = useSelection();
  const table = useDocumentPath<Table<Macro>>(view, ["macros"]);
  const macros = table ?? {};
  const [naming, setNaming] = useState<NameRequest | undefined>(undefined);
  const repeats = useCreateRepeat(view);
  const [pickingMacro, setPickingMacro] = useState(false);
  const roots = childMacros(macros, null);
  // The default open state depends on the Installation, so wait for it.
  if (table === undefined) return null;

  function requestCreate(kind: MacroKind, parentId: string | null): void {
    const siblings = childMacros(macros, parentId);
    setNaming({
      title: `New ${macroKindLabels[kind]}`,
      label: "Name",
      initial: `${macroKindLabels[kind]} ${String(siblings.length + 1)}`,
      submitLabel: "Create",
      onSubmit: (name) => {
        const id = generateId("macro");
        void command("macro.create", { id, kind, parentId, name }).then(() => {
          select({ kind: "macro", id });
        });
      },
    });
  }

  function createItems(parentId: string | null): readonly CreateItem[] {
    const macroItem = (kind: MacroKind): CreateItem => ({
      label: macroKindLabels[kind],
      icon: macroIcons[kind],
      onSelect: () => requestCreate(kind, parentId),
    });
    return [
      macroItem("macro"),
      { label: "Repeat", icon: Repeat, onSelect: () => setPickingMacro(true) },
      macroItem("group"),
    ];
  }

  return (
    <>
      <NavigatorSection
        storageKey="macro"
        holds={["macro", "repeat"]}
        label="Macros"
        defaultExpanded={roots.length === 0}
        empty={roots.length === 0 ? "No Macros yet." : undefined}
        createItems={createItems(null)}
      >
        <MacroRows
          view={view}
          parentId={null}
          depth={1}
          createItems={createItems}
          addRepeat={repeats.create}
        />
      </NavigatorSection>
      {pickingMacro && (
        <RepeatMacroDialog
          view={view}
          onClose={() => setPickingMacro(false)}
          onPick={(macroId) => repeats.create(macroId)}
        />
      )}
      {repeats.dialog}
      <NameDialog request={naming} onClose={() => setNaming(undefined)} />
    </>
  );
}
