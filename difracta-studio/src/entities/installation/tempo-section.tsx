import type { DocumentView } from "@difracta/client";
import { settings, type Installation } from "@difracta/core";

import { Button } from "@/components/ui/button";
import { InspectorSection } from "@/inspector/fields/inspector-section";
import { NumberField } from "@/inspector/fields/number-field";
import { useCommand, useDocumentPath } from "@/lib/client";

const { minBpm, maxBpm, minCompensationMs, maxCompensationMs } = settings.tempo;

export function TempoSection({ view }: { readonly view: DocumentView }) {
  const command = useCommand(view);
  const tempo = useDocumentPath<Installation["tempo"]>(view, [
    "installation",
    "tempo",
  ]);
  if (tempo === undefined) return null;

  return (
    <InspectorSection storageKey="tempo" label="Tempo">
      <NumberField
        label="BPM"
        value={tempo.bpm}
        decimals={1}
        step={0.1}
        min={minBpm}
        max={maxBpm}
        onCommit={(value) =>
          void command("address.set", {
            address: "tempo/bpm",
            value: Number(value.toFixed(1)),
          })
        }
      />
      <div className="flex gap-2">
        <Button
          variant="outline"
          onClick={() =>
            void command("address.trigger", { address: "tempo/tap" })
          }
        >
          Tap
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            void command("address.trigger", { address: "tempo/resync" })
          }
        >
          Resync
        </Button>
      </div>
      <NumberField
        label="Delay Compensation"
        value={tempo.compensationMs}
        decimals={0}
        step={1}
        unit="ms"
        min={minCompensationMs}
        max={maxCompensationMs}
        onCommit={(value) =>
          void command("installation.tempo.compensation", {
            ms: Math.round(value),
          })
        }
      />
      <p className="text-[0.6875rem]/relaxed text-muted-foreground">
        Moves Repeat events and synced Video loops ahead for positive values and
        behind for negative values. Set it to how late the room sees the
        projection.
      </p>
    </InspectorSection>
  );
}
