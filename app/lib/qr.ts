// Worker 安全的二维码生成：复用 qrcode 包的纯编码核心（不依赖 fs/pngjs/canvas），
// 自行渲染为 SVG data URL，因此可在 Cloudflare Workers 运行时使用。
// 注意：此处只引用 qrcode/lib/core（纯 JS），不要 import "qrcode" 根入口，
// 根入口会加载 Node 专有模块（fs/pngjs），在 Workers 中会失败。
// @ts-expect-error - qrcode 核心为 CommonJS，无类型声明
import QRCore from "qrcode/lib/core/qrcode.js";

interface QrSymbol {
  modules: {
    size: number;
    data: Uint8Array | boolean[];
  };
}

function isDark(data: Uint8Array | boolean[], index: number): boolean {
  return Boolean(data[index]);
}

export interface QrMatrix {
  size: number;
  modules: boolean[][];
}

/** 生成二维码点阵。失败时抛出异常，由调用方决定回退策略。 */
export function buildQrMatrix(text: string, errorCorrectionLevel: "L" | "M" | "Q" | "H" = "M"): QrMatrix {
  const symbol = QRCore.create(text, { errorCorrectionLevel }) as QrSymbol;
  const size = symbol.modules.size;
  const data = symbol.modules.data;
  const modules: boolean[][] = [];
  for (let row = 0; row < size; row++) {
    const line: boolean[] = [];
    for (let col = 0; col < size; col++) {
      line.push(isDark(data, row * size + col));
    }
    modules.push(line);
  }
  return { size, modules };
}

/** 渲染为 SVG 字符串。scale 为每个模块的像素，margin 为静默区模块数。 */
export function qrToSvg(matrix: QrMatrix, { scale = 6, margin = 2 }: { scale?: number; margin?: number } = {}): string {
  const { size, modules } = matrix;
  const dim = (size + margin * 2) * scale;
  let path = "";
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (!modules[row][col]) continue;
      const x = (col + margin) * scale;
      const y = (row + margin) * scale;
      path += `M${x} ${y}h${scale}v${scale}h-${scale}z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${dim}" height="${dim}" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="#ffffff"/><path d="${path}" fill="#000000"/></svg>`;
}

function toBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/** 生成二维码 SVG 的 data URL，可直接用于 <img src>。 */
export function qrToSvgDataUrl(text: string, options?: { scale?: number; margin?: number; errorCorrectionLevel?: "L" | "M" | "Q" | "H" }): string {
  const matrix = buildQrMatrix(text, options?.errorCorrectionLevel ?? "M");
  const svg = qrToSvg(matrix, { scale: options?.scale, margin: options?.margin });
  return `data:image/svg+xml;base64,${toBase64Utf8(svg)}`;
}

/** 尝试生成，失败时返回空字符串，便于在接口中优雅降级。 */
export function safeQrToSvgDataUrl(text: string, options?: { scale?: number; margin?: number }): string {
  try {
    return qrToSvgDataUrl(text, options);
  } catch (error) {
    console.error("[qr] failed to render QR code:", error);
    return "";
  }
}
