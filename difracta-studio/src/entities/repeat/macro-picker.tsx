import type { DocumentView } from "@difracta/client";
import {
  qualifiedName,
  runnableMacros,
  type Macro,
  type Table,
} from "@difracta/core";

import { SelectField } from "@/inspector/fields/select-field";
import { useDocumentPath } from "@/lib/client";

export function MacroPicker({
  view,
  value,
  onPick,
}: {
  readonly view: DocumentView;
  readonly value: string | null;
  readonly onPick: (id: string) => void;
}) {
  const macros = useDocumentPath<Table<Macro>>(view, ["macros"]) ?? {};
  return (
    <SelectField
      label="Macro"
      value={value}
      options={runnableMacros(macros).map((macro) => ({
        value: macro.id,
        label: qualifiedName(macros, macro),
      }))}
      onValueChange={(value) => {
        if (value !== null) onPick(value);
      }}
    />
  );
}
