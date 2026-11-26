import type { DocumentView } from "@difracta/client";

import { Switch } from "@/components/ui/switch";
import { SwitchField } from "@/inspector/fields/switch-field";
import { useCommand, useDocumentPath } from "@/lib/client";

export function RepeatSwitch({
  view,
  id,
  rowLabel,
}: {
  readonly view: DocumentView;
  readonly id: string;
  readonly rowLabel?: string;
}) {
  const enabled =
    useDocumentPath<true>(view, ["operational", "repeats", id]) === true;
  const command = useCommand(view);
  const set = (value: boolean) =>
    void command("address.set", { address: `repeat/${id}/enabled`, value });
  return rowLabel === undefined ? (
    <SwitchField label="Enabled" checked={enabled} onCheckedChange={set} />
  ) : (
    <Switch
      size="sm"
      className="mr-1"
      aria-label={rowLabel}
      checked={enabled}
      onCheckedChange={set}
    />
  );
}
