import type { DocumentView } from "@difracta/client";

import { InspectorHeading } from "@/inspector/fields/inspector-heading";
import { NameField } from "@/inspector/fields/name-field";
import { useCommand, useDocumentPath } from "@/lib/client";

import { TempoSection } from "./tempo-section";

/** Settings of the Installation itself, shown when its root row is selected. */
export function InstallationInspector({
  view,
}: {
  readonly view: DocumentView;
}) {
  const command = useCommand(view);
  const id = useDocumentPath<string>(view, ["installation", "id"]);
  const name = useDocumentPath<string>(view, ["installation", "name"]);
  if (id === undefined || name === undefined) return null;

  return (
    <>
      <InspectorHeading name={name} id={id} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 p-3">
        <NameField
          label="Name"
          value={name}
          onCommit={(name) => void command("installation.rename", { name })}
        />
        <TempoSection view={view} />
      </div>
    </>
  );
}
