import type { DocumentView } from "@difracta/client";
import type { Repeat } from "@difracta/core";
import { Trash2 } from "lucide-react";

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useCommand } from "@/lib/client";
import { NavigatorRow } from "@/navigator/navigator-row";
import { SortableItem, SortableList } from "@/navigator/sortable";
import { useRemoveEntity } from "@/selection/remove-selection";
import { isSelected, useSelection } from "@/selection/selection";

import { RepeatIcon } from "./repeat-icon";
import { RepeatSwitch } from "./repeat-switch";

export function RepeatRows({
  view,
  macroId,
  repeats,
  depth,
}: {
  readonly view: DocumentView;
  readonly macroId: string;
  readonly repeats: readonly Repeat[];
  readonly depth: number;
}) {
  const { selection, select } = useSelection();
  const command = useCommand(view);
  const remove = useRemoveEntity();
  return (
    <SortableList
      kind={`repeat:${macroId}`}
      ids={repeats.map(({ id }) => id)}
      selectedId={selection?.kind === "repeat" ? selection.id : undefined}
      onMove={(id, after) => void command("repeat.move", { id, after })}
    >
      {repeats.map((repeat) => (
        <SortableItem key={repeat.id} id={repeat.id}>
          <ContextMenu>
            <ContextMenuTrigger>
              <NavigatorRow
                id={repeat.id}
                depth={depth}
                icon={<RepeatIcon view={view} repeat={repeat} />}
                label={repeat.name}
                selected={isSelected(selection, "repeat", repeat.id)}
                onSelect={() => select({ kind: "repeat", id: repeat.id })}
                actions={
                  <RepeatSwitch
                    view={view}
                    id={repeat.id}
                    rowLabel={`Enable ${repeat.name}`}
                  />
                }
              />
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuItem
                variant="destructive"
                onClick={() => remove("repeat", repeat.id)}
              >
                <Trash2 /> Remove
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
        </SortableItem>
      ))}
    </SortableList>
  );
}
