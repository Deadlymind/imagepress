/** Puts the images on the dock in order: by name, or so that the ones that still need work come first. */
import { byName } from "../folder";
import type { DockItem } from "./store";

export type Order = "name" | "heavy" | "little";
export const ORDERS: readonly { order: Order; label: string }[] = [
  { order: "name", label: "By name" },
  { order: "heavy", label: "Heaviest first" },
  { order: "little", label: "Least taken off first" },
];

export interface Facts {
  name: string;
  /** Weight of the original, and of what became of it. */
  before: number;
  after: number;
}

const left = ({ before, after }: Facts) => (before > 0 ? after / before : 1);
const COMPARE: Record<Order, (a: Facts, b: Facts) => number> = {
  name: (a, b) => byName(a.name, b.name),
  heavy: (a, b) => b.after - a.after,
  little: (a, b) => left(b) - left(a),
};

/** The list in this order, or the very same list when it is in order already. Equals stay as they were. */
export function inOrder(list: readonly DockItem[], order: Order, factsOf: (item: DockItem) => Facts): readonly DockItem[] {
  const sorted = list.map((item) => ({ item, facts: factsOf(item) })).sort((a, b) => COMPARE[order](a.facts, b.facts));
  return sorted.every(({ item }, index) => item === list[index]) ? list : sorted.map(({ item }) => item);
}
