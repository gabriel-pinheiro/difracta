import type { DocumentView } from "@difracta/client";
import { macroRepeats, type Repeat, type Table } from "@difracta/core";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { InspectorSection } from "@/inspector/fields/inspector-section";
import { useDocumentPath } from "@/lib/client";
import { useSelection } from "@/selection/selection";

import { useCreateRepeat } from "./repeat-create";

export function RepeatList({
  view,
  macroId,
}: {
  readonly view: DocumentView;
  readonly macroId: string;
}) {
  const repeats = useDocumentPath<Table<Repeat>>(view, ["repeats"]) ?? {};
  const { select } = useSelection();
  const creation = useCreateRepeat(view);
  return (
    <InspectorSection
      storageKey="macro-repeats"
      label="Repeats"
      actions={
        <Button
          variant="ghost"
          size="xs"
          onClick={() => creation.create(macroId)}
        >
          <Plus /> Add Repeat
        </Button>
      }
    >
      <ul>
        {macroRepeats(repeats, macroId).map((repeat) => (
          <li key={repeat.id}>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => select({ kind: "repeat", id: repeat.id })}
            >
              {repeat.name}
            </Button>
          </li>
        ))}
      </ul>
      {creation.dialog}
    </InspectorSection>
  );
}
