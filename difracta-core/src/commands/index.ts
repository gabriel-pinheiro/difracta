import { emptyCatalog, type Catalog } from "../catalog/catalog.ts";
import type { CommandDefinition } from "../command/command.ts";
import { CommandRegistry } from "../command/registry.ts";
import { addressEdit } from "./address.edit.ts";
import { addressesEdit } from "./addresses.edit.ts";
import { addressSet, addressToggle } from "./address.set.ts";
import { addressTrigger } from "./address.trigger.ts";
import { calibrationExit, calibrationSet } from "./calibration.ts";
import { controllerCreate } from "./controller.create.ts";
import { controllerDuplicate } from "./controller.duplicate.ts";
import { controllerMove } from "./controller.move.ts";
import { controllerRemove } from "./controller.remove.ts";
import { controllerRename } from "./controller.rename.ts";
import { controllerUngroup } from "./controller.ungroup.ts";
import { entityMove } from "./entity.move.ts";
import { layerCreate } from "./layer.create.ts";
import { layerDuplicate } from "./layer.duplicate.ts";
import { layerGroup, layerUngroup } from "./layer.group.ts";
import { layerFilter, layerVisual } from "./layer.pick.ts";
import { layerMove } from "./layer.move.ts";
import { layerPath } from "./layer.path.ts";
import { layerRemove } from "./layer.remove.ts";
import { layerRename } from "./layer.rename.ts";
import { layerReset } from "./layer.reset.ts";
import { layerUpdate } from "./layer.update.ts";
import { linkCreate } from "./link.create.ts";
import { linkRemove } from "./link.remove.ts";
import { linkUpdate } from "./link.update.ts";
import { macroActionMove } from "./macro.action.move.ts";
import { macroActionRemove } from "./macro.action.remove.ts";
import { macroActionUpdate } from "./macro.action.update.ts";
import { macroActionsAdd } from "./macro.actions.add.ts";
import { macroCreate } from "./macro.create.ts";
import { macroDuplicate } from "./macro.duplicate.ts";
import { macroModeSet } from "./macro.mode.set.ts";
import { macroMove } from "./macro.move.ts";
import { repeatCreate } from "./repeat.create.ts";
import { repeatUpdate } from "./repeat.update.ts";
import { repeatRename } from "./repeat.rename.ts";
import { repeatMove } from "./repeat.move.ts";
import { repeatRemove } from "./repeat.remove.ts";
import { macroRemove } from "./macro.remove.ts";
import { macroRename } from "./macro.rename.ts";
import { macroUngroup } from "./macro.ungroup.ts";
import { installationRename } from "./installation.rename.ts";
import { installationTempoCompensation } from "./installation.tempo.compensation.ts";
import { maskCreate } from "./mask.create.ts";
import { mediaReplace } from "./media.replace.ts";
import {
  maskPointAdd,
  maskPointNudge,
  maskPointRemove,
  maskPointSet,
} from "./mask.point.ts";
import { maskRemove } from "./mask.remove.ts";
import { maskRename } from "./mask.rename.ts";
import { maskUpdate } from "./mask.update.ts";
import { outputCreate } from "./output.create.ts";
import { outputMaskCreate } from "./output-mask.create.ts";
import {
  outputMaskPointAdd,
  outputMaskPointNudge,
  outputMaskPointRemove,
  outputMaskPointSet,
} from "./output-mask.point.ts";
import { outputMaskRemove } from "./output-mask.remove.ts";
import { outputMaskRename } from "./output-mask.rename.ts";
import { outputMaskUpdate } from "./output-mask.update.ts";
import { pathCreate } from "./path.create.ts";
import {
  pathPointAdd,
  pathPointNudge,
  pathPointRemove,
  pathPointSet,
} from "./path.point.ts";
import { pathRemove } from "./path.remove.ts";
import { pathRename } from "./path.rename.ts";
import { pathUpdate } from "./path.update.ts";
import { packsAttach } from "./packs.attach.ts";
import { packsDetach } from "./packs.detach.ts";
import { packsRename } from "./packs.rename.ts";
import { regionCornerNudge, regionCornerSet } from "./region.corner.ts";
import { regionCreate } from "./region.create.ts";
import { regionRemove } from "./region.remove.ts";
import { regionRename } from "./region.rename.ts";
import { outputRemove } from "./output.remove.ts";
import { outputRename } from "./output.rename.ts";
import { outputUpdate } from "./output.update.ts";
import { sceneCreate } from "./scene.create.ts";
import { sceneDuplicate } from "./scene.duplicate.ts";
import { scenePlay } from "./scene.play.ts";
import { sceneRemove } from "./scene.remove.ts";
import { sceneRename } from "./scene.rename.ts";
import { shareCreate } from "./share.create.ts";
import { sliceCreate } from "./slice.create.ts";
import { sliceNudge } from "./slice.nudge.ts";
import { sliceRemove } from "./slice.remove.ts";
import { sliceRename } from "./slice.rename.ts";
import { sliceSplit } from "./slice.split.ts";
import { sliceUpdate } from "./slice.update.ts";
import { shareRemove } from "./share.remove.ts";
import { shareRename } from "./share.rename.ts";
import { surfaceAssign } from "./surface.assign.ts";
import { surfaceCornerNudge, surfaceCornerSet } from "./surface.corner.ts";
import { surfaceCreate } from "./surface.create.ts";
import { surfaceFollow } from "./surface.follow.ts";
import { surfaceRemove } from "./surface.remove.ts";
import { surfaceRename } from "./surface.rename.ts";
import { surfaceSize } from "./surface.size.ts";

/** Every built-in command. Add one import line per new command file. */
export const builtInCommands: readonly CommandDefinition<never>[] = [
  installationRename,
  installationTempoCompensation,
  outputCreate,
  outputRename,
  outputUpdate,
  outputRemove,
  outputMaskCreate,
  outputMaskRename,
  outputMaskUpdate,
  outputMaskPointSet,
  outputMaskPointNudge,
  outputMaskPointAdd,
  outputMaskPointRemove,
  outputMaskRemove,
  sliceCreate,
  sliceRename,
  sliceUpdate,
  sliceNudge,
  sliceSplit,
  sliceRemove,
  surfaceCreate,
  surfaceRename,
  surfaceAssign,
  surfaceCornerSet,
  surfaceCornerNudge,
  surfaceFollow,
  surfaceSize,
  surfaceRemove,
  regionCreate,
  regionRename,
  regionCornerSet,
  regionCornerNudge,
  regionRemove,
  maskCreate,
  maskRename,
  maskUpdate,
  maskPointSet,
  maskPointNudge,
  maskPointAdd,
  maskPointRemove,
  maskRemove,
  pathCreate,
  pathRename,
  pathUpdate,
  pathPointSet,
  pathPointNudge,
  pathPointAdd,
  pathPointRemove,
  pathRemove,
  packsAttach,
  packsRename,
  packsDetach,
  shareCreate,
  shareRename,
  shareRemove,
  mediaReplace,
  sceneCreate,
  sceneRename,
  sceneDuplicate,
  scenePlay,
  sceneRemove,
  layerCreate,
  layerRename,
  layerUpdate,
  layerVisual,
  layerFilter,
  layerReset,
  layerMove,
  layerPath,
  layerDuplicate,
  layerGroup,
  layerUngroup,
  layerRemove,
  controllerCreate,
  controllerRename,
  controllerMove,
  controllerDuplicate,
  controllerUngroup,
  controllerRemove,
  linkCreate,
  linkUpdate,
  linkRemove,
  macroCreate,
  macroRename,
  macroMove,
  macroUngroup,
  macroDuplicate,
  macroModeSet,
  repeatCreate,
  repeatUpdate,
  repeatRename,
  repeatMove,
  repeatRemove,
  macroRemove,
  macroActionsAdd,
  macroActionUpdate,
  macroActionRemove,
  macroActionMove,
  addressEdit,
  addressesEdit,
  addressSet,
  addressToggle,
  addressTrigger,
  calibrationSet,
  calibrationExit,
  entityMove,
] as unknown as readonly CommandDefinition<never>[];

/** Every built-in command over `catalog`; a runtime passes the Catalog it ships. */
export function createBuiltInRegistry(
  catalog: Catalog = emptyCatalog,
): CommandRegistry {
  return new CommandRegistry(builtInCommands, catalog);
}
