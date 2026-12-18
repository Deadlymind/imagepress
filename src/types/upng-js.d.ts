declare module "upng-js" {
  interface UPNGStatic {
    /**
     * Encodes RGBA frames as a PNG.
     * @param cnum Number of colours in the palette; 0 keeps every colour (lossless).
     */
    encode(frames: ArrayBufferLike[], width: number, height: number, cnum: number, delays?: number[]): ArrayBuffer;
  }
  const UPNG: UPNGStatic;
  export default UPNG;
}
