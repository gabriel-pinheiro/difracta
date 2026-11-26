import type { DocumentView } from "@difracta/client";
import { REPEAT_DIVISIONS, type Repeat } from "@difracta/core";
import { useEffect } from "react";

import { entities } from "@/entities";
import { InspectorHeading } from "@/inspector/fields/inspector-heading";
import { NameField } from "@/inspector/fields/name-field";
import { SelectField } from "@/inspector/fields/select-field";
import { SwitchField } from "@/inspector/fields/switch-field";
import { useCommand, useDocumentPath } from "@/lib/client";
import { ancestorRows } from "@/navigator/ancestor-rows";
import { useExpansion } from "@/navigator/expansion";
import { useSelection } from "@/selection/selection";

import { MacroPicker } from "./macro-picker";
import { RepeatSwitch } from "./repeat-switch";

const divisions = Object.entries(REPEAT_DIVISIONS).map(
  ([value, { label }]) => ({ value, label }),
);

export function RepeatInspector({
  view,
  id,
}: {
  readonly view: DocumentView;
  readonly id: string;
}) {
  const command = useCommand(view);
  const { select } = useSelection();
  const { setExpanded } = useExpansion();
  const repeat = useDocumentPath<Repeat>(view, ["repeats", id]);
  useEffect(() => {
    if (repeat === undefined) select({ kind: "installation" });
  }, [repeat, select]);
  if (repeat === undefined) return null;
  return (
    <>
      <InspectorHeading name={repeat.name} id={repeat.id} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 p-3">
        <NameField
          label="Name"
          value={repeat.name}
          onCommit={(name) => void command("repeat.rename", { id, name })}
        />
        <MacroPicker
          view={view}
          value={repeat.macroId}
          onPick={(macroId) => {
            void command("repeat.update", { id, macroId }).then(() => {
              const document = view.document.get();
              if (document?.repeats[id]?.macroId !== macroId) return;
              for (const parent of ancestorRows(
                document,
                { kind: "repeat", id },
                (kind) => entities[kind].parent,
              ))
                setExpanded(parent.kind, parent.id, true);
            });
          }}
        />
        <SelectField
          label="Division"
          value={repeat.division}
          options={divisions}
          onValueChange={(division) => {
            if (division !== null)
              void command("repeat.update", { id, division });
          }}
        />
        <SwitchField
          label="Off-beat"
          checked={repeat.offbeat}
          onCheckedChange={(offbeat) =>
            void command("repeat.update", { id, offbeat })
          }
        />
        <RepeatSwitch view={view} id={id} />
      </div>
    </>
  );
}
