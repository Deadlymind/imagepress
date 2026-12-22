/** Marks for the scale above the list: round weights, two to six of them, zero included. */
export function marks(most: number): number[] {
  if (!(most > 0)) return [0];
  const rough = most / 5;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 5, 10].find((one) => one * power >= rough * 0.999) ?? 10) * power;
  const list: number[] = [];
  for (let mark = 0; mark <= most * 1.0001; mark += step) list.push(mark);
  return list;
}
