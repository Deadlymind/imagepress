import type { RenderPlan, ResizeSettings } from "./types";

const px = (n: number) => Math.max(1, Math.round(n));

function full(srcW: number, srcH: number, outW: number, outH: number): RenderPlan {
  return { outWidth: outW, outHeight: outH, sx: 0, sy: 0, sw: srcW, sh: srcH, dx: 0, dy: 0, dw: outW, dh: outH };
}

/**
 * Works out the output size and where the source is drawn on it.
 *
 * Images are never enlarged unless `resize.upscale` is set. In "exact" mode without upscaling,
 * a box that is larger than the image shrinks (keeping its aspect ratio) until no enlargement
 * is needed.
 */
export function computePlan(srcW: number, srcH: number, resize: ResizeSettings): RenderPlan {
  const { mode, upscale } = resize;

  if (mode === "max") {
    const limits: number[] = [];
    if (resize.maxWidth && resize.maxWidth > 0) limits.push(resize.maxWidth / srcW);
    if (resize.maxHeight && resize.maxHeight > 0) limits.push(resize.maxHeight / srcH);
    if (limits.length === 0) return full(srcW, srcH, srcW, srcH);
    let scale = Math.min(...limits);
    if (!upscale) scale = Math.min(1, scale);
    return full(srcW, srcH, px(srcW * scale), px(srcH * scale));
  }

  if (mode === "percent") {
    let scale = Math.max(1, resize.percent) / 100;
    if (!upscale) scale = Math.min(1, scale);
    return full(srcW, srcH, px(srcW * scale), px(srcH * scale));
  }

  if (mode === "exact") {
    let boxW = Math.max(1, resize.width);
    let boxH = Math.max(1, resize.height);

    if (resize.fit === "stretch") {
      if (!upscale) {
        const k = Math.min(1, srcW / boxW, srcH / boxH);
        boxW *= k;
        boxH *= k;
      }
      return full(srcW, srcH, px(boxW), px(boxH));
    }

    if (resize.fit === "cover") {
      let scale = Math.max(boxW / srcW, boxH / srcH);
      if (scale > 1 && !upscale) {
        boxW /= scale;
        boxH /= scale;
        scale = 1;
      }
      const outW = px(boxW);
      const outH = px(boxH);
      const sw = Math.min(srcW, outW / scale);
      const sh = Math.min(srcH, outH / scale);
      return {
        outWidth: outW,
        outHeight: outH,
        sx: (srcW - sw) / 2,
        sy: (srcH - sh) / 2,
        sw,
        sh,
        dx: 0,
        dy: 0,
        dw: outW,
        dh: outH,
      };
    }

    // contain: the whole image fits inside the box, centred, with padding around it.
    let scale = Math.min(boxW / srcW, boxH / srcH);
    if (scale > 1 && !upscale) {
      boxW /= scale;
      boxH /= scale;
      scale = 1;
    }
    const outW = px(boxW);
    const outH = px(boxH);
    const dw = Math.min(outW, px(srcW * scale));
    const dh = Math.min(outH, px(srcH * scale));
    return {
      outWidth: outW,
      outHeight: outH,
      sx: 0,
      sy: 0,
      sw: srcW,
      sh: srcH,
      dx: Math.round((outW - dw) / 2),
      dy: Math.round((outH - dh) / 2),
      dw,
      dh,
    };
  }

  return full(srcW, srcH, srcW, srcH);
}

/** Shrinks a plan uniformly. Used by target-size mode when quality alone is not enough. */
export function scalePlan(plan: RenderPlan, factor: number): RenderPlan {
  if (factor >= 1) return plan;
  const outWidth = px(plan.outWidth * factor);
  const outHeight = px(plan.outHeight * factor);
  const fx = outWidth / plan.outWidth;
  const fy = outHeight / plan.outHeight;
  return {
    ...plan,
    outWidth,
    outHeight,
    dx: Math.round(plan.dx * fx),
    dy: Math.round(plan.dy * fy),
    dw: Math.max(1, Math.min(outWidth, Math.round(plan.dw * fx))),
    dh: Math.max(1, Math.min(outHeight, Math.round(plan.dh * fy))),
  };
}

/** `true` when the plan copies the source pixel for pixel. */
export function isIdentityPlan(plan: RenderPlan, srcW: number, srcH: number): boolean {
  return plan.outWidth === srcW && plan.outHeight === srcH && plan.dw === srcW && plan.dh === srcH && plan.sw === srcW && plan.sh === srcH;
}
