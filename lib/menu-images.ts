export const DEFAULT_CAKE_PHOTOS: Record<string, string> = {
  "페레로 로쉐": "/cakes/ferrero-rocher.jpg",
  "페레로 로쉐 1호": "/cakes/ferrero-rocher.jpg",
  "딸기 티라미수": "/cakes/strawberry-tiramisu.jpg",
  "딸기 티라미수 1호": "/cakes/strawberry-tiramisu.jpg",
  "딸기 퐁듀": "/cakes/strawberry-fondue.jpg",
  "딸기 퐁듀 1호": "/cakes/strawberry-fondue.jpg",
  "흑임자 인절미": "/cakes/black-sesame-injeolmi.jpg",
  "흑임자 인절미 1호": "/cakes/black-sesame-injeolmi.jpg",
  "초코생딸기": "/cakes/strawberry-nutella.jpg",
  "초코생딸기 1호": "/cakes/strawberry-nutella.jpg",
  "당근": "/cakes/carrot.jpg",
  "당근 1호": "/cakes/carrot.jpg",
  "얼그레이 치즈": "/cakes/earl-grey-cheese.jpg",
  "얼그레이 치즈 1호": "/cakes/earl-grey-cheese.jpg",
  "마틸다": "/cakes/matilda.jpg",
  "마틸다 1호": "/cakes/matilda.jpg",
  "레드벨벳": "/cakes/red-velvet.jpg",
  "레드벨벳 1호": "/cakes/red-velvet.jpg",
  "레몬 케이크": "/cakes/lemon-cake.jpg",
  "레몬 케이크 1호": "/cakes/lemon-cake.jpg",
  "티라미수": "/cakes/tiramisu.jpg",
  "티라미수 1호": "/cakes/tiramisu.jpg",
  "딸기 생크림": "/cakes/strawberry-cream.jpg",
  "딸기 생크림 1호": "/cakes/strawberry-cream.jpg",
  "생크림": "/cakes/fresh-cream.jpg",
  "생크림 1호": "/cakes/fresh-cream.jpg",
  "돼지바": "/cakes/dwaejiba.jpg",
  "돼지바 1호": "/cakes/dwaejiba.jpg",
  "쿠키": "/cakes/cookie.jpg",
};

export const MAX_MENU_IMAGE_URL_LENGTH = 400_000;
export const MAX_HTTPS_IMAGE_URL_LENGTH = 2_000;

const LOCAL_CAKE_PATH = /^\/cakes\/[a-z0-9][a-z0-9._-]*\.(jpg|jpeg|png|webp)$/i;
const DATA_IMAGE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

export function defaultCakePhoto(name: string): string | null {
  return DEFAULT_CAKE_PHOTOS[name] ?? null;
}

function decodeBase64Prefix(payload: string, bytes = 16): Uint8Array | null {
  try {
    const slice = payload.slice(0, Math.ceil((bytes * 4) / 3) + 4);
    const binary = atob(slice);
    const out = new Uint8Array(Math.min(bytes, binary.length));
    for (let i = 0; i < out.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function matchesMagic(kind: "jpeg" | "png" | "webp", bytes: Uint8Array): boolean {
  if (kind === "jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (kind === "png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

export function normalizeMenuImageUrl(
  value: unknown,
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (value == null || value === "") return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false, message: "사진 형식이 올바르지 않습니다." };

  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: null };
  if (trimmed.length > MAX_MENU_IMAGE_URL_LENGTH) {
    return { ok: false, message: "사진 용량이 너무 큽니다. 더 작은 사진으로 올려 주세요." };
  }

  const lowered = trimmed.toLowerCase();
  if (
    lowered.startsWith("javascript:") ||
    lowered.startsWith("vbscript:") ||
    lowered.startsWith("data:image/svg") ||
    lowered.startsWith("data:text/") ||
    lowered.includes("<svg")
  ) {
    return { ok: false, message: "지원하지 않는 사진 형식입니다." };
  }

  if (LOCAL_CAKE_PATH.test(trimmed)) return { ok: true, value: trimmed };

  if (trimmed.startsWith("https://")) {
    if (trimmed.length > MAX_HTTPS_IMAGE_URL_LENGTH) {
      return { ok: false, message: "사진 주소가 너무 깁니다." };
    }
    try {
      const url = new URL(trimmed);
      if (url.protocol !== "https:" || url.username || url.password) {
        return { ok: false, message: "사진 주소가 올바르지 않습니다." };
      }
      return { ok: true, value: url.toString() };
    } catch {
      return { ok: false, message: "사진 주소가 올바르지 않습니다." };
    }
  }

  const dataMatch = DATA_IMAGE.exec(trimmed);
  if (!dataMatch) return { ok: false, message: "JPEG, PNG, WEBP 사진만 올릴 수 있습니다." };

  const kind = dataMatch[1] as "jpeg" | "png" | "webp";
  const payload = dataMatch[2];
  if (payload.length % 4 !== 0) return { ok: false, message: "사진 데이터가 올바르지 않습니다." };

  const prefix = decodeBase64Prefix(payload);
  if (!prefix || !matchesMagic(kind, prefix)) {
    return { ok: false, message: "사진 파일이 올바르지 않습니다." };
  }

  return { ok: true, value: trimmed };
}
