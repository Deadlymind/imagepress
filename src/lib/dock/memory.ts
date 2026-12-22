/**
 * The dock as it was when the visitor went to another page of the app. Files and results stay in the
 * memory of this tab, so on the way back nothing has to be read or pressed again.
 */
import type { DockItem, DockStore } from "./store";

export interface LeftDock {
  store: DockStore;
  list: readonly DockItem[];
  selected: string | null;
  /** Images that are in the tally already. */
  counted: ReadonlySet<string>;
}

let left: LeftDock | null = null;

export const leftDock = () => left;
export const leaveDock = (dock: LeftDock | null) => {
  left = dock;
};
