import { ChevronDown, ChevronRight, Plus, type LucideIcon } from "lucide-react";
import { isValidElement, type ReactElement, type ReactNode } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

import { CreateMenuItems } from "./create-menu";

/** One choice in a row's "+" menu, for rows that can hold several kinds of children. */
export interface CreateItem {
  readonly label: string;
  readonly icon: LucideIcon;
  readonly onSelect: () => void;
  /** Why the entry cannot be used now; the entry shows disabled with this on hover. */
  readonly disabled?: string | undefined;
  /** Entries of a submenu under this one; `onSelect` is then not called. */
  readonly items?: readonly CreateItem[] | undefined;
}

/** Left edge of a row's content at `depth`, leaving room for the chevron slot on nested rows. */
function indent(depth: number): string {
  return `${String(0.5 + Math.max(depth - 1, 0) * 0.75)}rem`;
}

/**
 * One selectable line in the navigator; the selected one carries the outline
 * the inspector follows. Rows below the root reserve a slot for a chevron so
 * labels align within a level whether or not the row can open; the chevron
 * toggles without selecting and the label selects without toggling. Arrow
 * keys move through rows in `keyboard/navigator-keys.tsx`, which reads the
 * `data-navigator-*` attributes put on the selecting button here.
 */
export function NavigatorRow({
  id,
  icon: Icon,
  label,
  selected,
  holdsSelection = false,
  depth = 1,
  expanded,
  onToggle,
  onSelect,
  onOpen,
  onCreate,
  createItems,
  actions,
  dimmed = false,
  children,
}: {
  /** The entity's id, so focus can return to the row (`focus-row.ts`) and arrow keys reach it. */
  readonly id?: string;
  readonly icon: LucideIcon | ReactElement;
  readonly label: string;
  readonly selected: boolean;
  /** Shown as the row the selection is inside, without the selection's ring: a Pack whose entry is selected. */
  readonly holdsSelection?: boolean;
  /** Indentation level; 0 for the Installation root. */
  readonly depth?: number;
  /** Whether the row's children show; only meaningful with `onToggle`. */
  readonly expanded?: boolean | undefined;
  /** Makes the row collapsible: shows a chevron that flips `expanded`. */
  readonly onToggle?: ((next: boolean) => void) | undefined;
  readonly onSelect: () => void;
  /** Double-click: opens what the row stands for, such as the Library for a Layer. */
  readonly onOpen?: (() => void) | undefined;
  /** Adds a child; shows a "+" at the row's end, as section headers have. */
  readonly onCreate?: () => void;
  /** Several kinds of children: the "+" opens a menu of these instead. */
  readonly createItems?: readonly CreateItem[] | undefined;
  /** Buttons after the label, outside the selecting button: an eye, a play. */
  readonly actions?: ReactNode;
  /** Shown faded: disabled by itself or by a Group above it. */
  readonly dimmed?: boolean;
  /** Trailing content inside the selecting button, such as a status dot. */
  readonly children?: ReactNode;
}) {
  const open = expanded === true;
  return (
    <div
      data-selected={selected || undefined}
      className={cn(
        "flex h-6 w-full items-center gap-1 rounded-sm text-xs text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
        // Keyboard focus on the selecting button reads as a hover with a
        // quiet ring, apart from the selection's orange one.
        !selected &&
          "has-[[data-row-select]:focus-visible]:bg-sidebar-accent/60 has-[[data-row-select]:focus-visible]:text-sidebar-accent-foreground has-[[data-row-select]:focus-visible]:ring-1 has-[[data-row-select]:focus-visible]:ring-ring has-[[data-row-select]:focus-visible]:ring-inset",
        selected &&
          "bg-sidebar-accent text-sidebar-accent-foreground ring-1 ring-selection ring-inset",
        holdsSelection &&
          !selected &&
          "bg-sidebar-accent/60 text-sidebar-accent-foreground",
        dimmed && "opacity-55",
      )}
      style={{ paddingLeft: indent(depth) }}
    >
      {depth > 0 &&
        (onToggle === undefined ? (
          <span className="size-3 shrink-0" />
        ) : (
          <button
            type="button"
            aria-label={open ? `Collapse ${label}` : `Expand ${label}`}
            aria-expanded={open}
            className="grid size-3 shrink-0 place-items-center rounded-sm hover:text-foreground"
            onClick={() => onToggle(!open)}
          >
            {open ? (
              <ChevronDown className="size-3" />
            ) : (
              <ChevronRight className="size-3" />
            )}
          </button>
        ))}
      <button
        type="button"
        data-row-select=""
        data-navigator-row={id}
        data-navigator-depth={id === undefined ? undefined : depth}
        data-navigator-expanded={
          id === undefined || onToggle === undefined ? undefined : open
        }
        className={cn(
          "flex h-full min-w-0 flex-1 items-center gap-1.5 text-left focus-visible:outline-none",
          onCreate === undefined &&
            createItems === undefined &&
            actions === undefined
            ? "pr-2"
            : "pr-1",
        )}
        onClick={onSelect}
        onDoubleClick={onOpen}
      >
        {isValidElement(Icon) ? Icon : <Icon className="size-3.5 shrink-0" />}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {children}
      </button>
      {actions}
      {actions !== undefined &&
        onCreate === undefined &&
        createItems === undefined && (
          // Keeps the actions in one column with rows that have a "+".
          <span className="mr-1 size-5 shrink-0" />
        )}
      {onCreate !== undefined && (
        <button
          type="button"
          aria-label={`Add to ${label}`}
          title={`Add to ${label}`}
          className={createButtonClass}
          onClick={onCreate}
        >
          <Plus className="size-3" />
        </button>
      )}
      {createItems !== undefined && (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Add to ${label}`}
            title={`Add to ${label}`}
            className={createButtonClass}
          >
            <Plus className="size-3" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <CreateMenuItems items={createItems} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

const createButtonClass =
  "mr-1 grid size-5 shrink-0 place-items-center rounded-sm hover:bg-sidebar-accent hover:text-foreground";

/** A small button for a row's `actions` slot. */
export function RowAction({
  label,
  active = false,
  onClick,
  children,
}: {
  readonly label: string;
  /** Kept visible instead of only on hover, such as a closed eye. */
  readonly active?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded-sm hover:bg-sidebar-accent hover:text-foreground",
        !active && "text-muted-foreground/70",
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** A dim line where children would be, aligned with a row's icon at `depth`. */
export function NavigatorEmptyRow({
  depth = 1,
  children,
}: {
  readonly depth?: number;
  readonly children: ReactNode;
}) {
  return (
    <p
      className="h-6 truncate text-xs/6 text-muted-foreground/60 italic"
      style={{ paddingLeft: `calc(${indent(depth)} + 1rem)` }}
    >
      {children}
    </p>
  );
}
