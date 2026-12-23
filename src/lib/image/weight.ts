/** What an image weighs once it is saved: the pressed file, or every file of its set of widths. */
import type { ProcessOutput } from "./types";

type Saved = Pick<ProcessOutput, "blob" | "widths" | "fallback">;

/** The page of markup that lies beside a set belongs to no single image, so it is not among them. */
export const savedFiles = ({ blob, widths, fallback }: Saved): Blob[] => (widths.length ? [...widths, ...(fallback ? [fallback] : [])].map((one) => one.blob) : [blob]);

export const savedBytes = (output: Saved): number => savedFiles(output).reduce((sum, { size }) => sum + size, 0);
