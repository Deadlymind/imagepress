/** Where the picture lies under the press: how large it is drawn, and which part of it shows. */
export type View = "whole" | "fill" | "one" | "two";

export interface Size {
  width: number;
  height: number;
}
export interface Point {
  x: number;
  y: number;
}

/** Small pictures show pixel by pixel, wide ones fill the slit, and tall ones show whole. */
export function automaticView(picture: Size, stage: Size): View {
  if (picture.width <= stage.width && picture.height <= stage.height) return "one";
  return picture.width >= picture.height * 1.2 ? "fill" : "whole";
}

/** How many screen pixels one pixel of the picture gets. */
export function zoomOf(view: View, stage: Size, picture: Size): number {
  if (view === "one") return 1;
  if (view === "two") return 2;
  const across = stage.width / picture.width;
  const down = stage.height / picture.height;
  return view === "whole" ? Math.min(across, down, 1) : Math.max(across, down);
}

export interface Placed extends Size {
  left: number;
  top: number;
  /** How far the picture can be moved from the middle, in each direction. */
  room: Point;
}

/** The picture lies in the middle, moved by `pan` as far as it still covers the slit. */
export function placeOf(stage: Size, picture: Size, zoom: number, pan: Point): Placed {
  const width = picture.width * zoom;
  const height = picture.height * zoom;
  const room = { x: Math.max(0, (width - stage.width) / 2), y: Math.max(0, (height - stage.height) / 2) };
  const hold = (value: number, most: number) => Math.min(most, Math.max(-most, value));
  return { width, height, left: (stage.width - width) / 2 + hold(pan.x, room.x), top: (stage.height - height) / 2 + hold(pan.y, room.y), room };
}

/** How much of the picture, from its left edge, lies left of the line. In screen pixels. */
export const cutAt = (split: number, stage: Size, placed: Placed): number => Math.min(placed.width, Math.max(0, split * stage.width - placed.left));
