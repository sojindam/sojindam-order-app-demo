const TARGET_SIZE = 480;
const TARGET_QUALITY = 0.82;
const MAX_BYTES = 120_000;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("사진을 읽지 못했습니다."));
    };
    image.src = url;
  });
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("사진을 압축하지 못했습니다."));
          return;
        }
        resolve(blob);
      },
      "image/jpeg",
      quality,
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("사진을 변환하지 못했습니다."));
    reader.readAsDataURL(blob);
  });
}

export async function compressMenuPhoto(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
    throw new Error("JPEG, PNG, WEBP 사진만 올릴 수 있습니다.");
  }

  const image = await loadImage(file);
  const side = Math.min(image.naturalWidth || image.width, image.naturalHeight || image.height);
  if (!side) throw new Error("사진 크기를 확인하지 못했습니다.");

  const sx = Math.max(0, ((image.naturalWidth || image.width) - side) / 2);
  const sy = Math.max(0, ((image.naturalHeight || image.height) - side) / 2);
  const canvas = document.createElement("canvas");
  canvas.width = TARGET_SIZE;
  canvas.height = TARGET_SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("사진을 처리하지 못했습니다.");
  context.drawImage(image, sx, sy, side, side, 0, 0, TARGET_SIZE, TARGET_SIZE);

  let quality = TARGET_QUALITY;
  let blob = await canvasToJpeg(canvas, quality);
  while (blob.size > MAX_BYTES && quality > 0.55) {
    quality = Math.round((quality - 0.08) * 100) / 100;
    blob = await canvasToJpeg(canvas, quality);
  }
  if (blob.size > 180_000) {
    throw new Error("사진 용량이 너무 큽니다. 다른 사진으로 다시 시도해 주세요.");
  }

  const dataUrl = await blobToDataUrl(blob);
  if (!dataUrl.startsWith("data:image/jpeg;base64,")) {
    throw new Error("사진을 JPEG로 변환하지 못했습니다.");
  }
  return dataUrl;
}

export function parseKrwInput(raw: string): { ok: true; value: number } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, message: "단가를 입력해 주세요." };
  if (!/^\d+$/.test(trimmed)) return { ok: false, message: "단가는 0 이상의 정수(원)로 입력해 주세요." };
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 0 || value > 1_000_000) {
    return { ok: false, message: "단가는 0원부터 1,000,000원까지 입력할 수 있습니다." };
  }
  return { ok: true, value };
}
