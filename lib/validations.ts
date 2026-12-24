import { z } from "zod";
import { normalizeMenuImageUrl } from "@/lib/menu-images";
import { MENU_CATEGORIES } from "@/lib/seed";

export const menuCategorySchema = z.enum(MENU_CATEGORIES);

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "날짜 형식이 올바르지 않습니다.");

export const monthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/, "월 형식이 올바르지 않습니다.");

export const partnerLoginSchema = z.object({
  partnerId: z.string().min(1).optional(),
  code: z.string().regex(/^\d{4}$/, "발주 코드는 숫자 4자리입니다."),
});

export const adminLoginSchema = z.object({
  pin: z.string().regex(/^\d{4,8}$/, "관리자 PIN은 숫자 4~8자리입니다."),
});

export const orderItemSchema = z.object({
  menuItemId: z.string().min(1),
  quantity: z.number().int().min(0).max(200),
});

export const depositorNameSchema = z
  .string()
  .trim()
  .max(40, "입금자명은 40자까지 입력할 수 있습니다.")
  .optional()
  .transform((value) => (value ? value : undefined));

export const orderWriteSchema = z.object({
  deliveryDate: isoDateSchema,
  note: z.string().max(200).optional().default(""),
  items: z.array(orderItemSchema).min(1),
  depositorName: depositorNameSchema,
});

export const depositReportSchema = z.object({
  depositorName: depositorNameSchema,
});

export const depositSettingsSchema = z.object({
  bankName: z.string().trim().max(40, "은행명은 40자까지 입력할 수 있습니다."),
  accountNumber: z
    .string()
    .trim()
    .max(40, "계좌번호는 40자까지 입력할 수 있습니다.")
    .regex(/^[0-9-\s]*$/, "계좌번호는 숫자와 하이픈만 입력할 수 있습니다."),
  accountHolder: z.string().trim().max(40, "예금주는 40자까지 입력할 수 있습니다."),
  guideNote: z.string().trim().max(200, "추가 안내는 200자까지 입력할 수 있습니다."),
});

export const orderStatusSchema = z.object({
  status: z.enum(["입금 대기", "접수됨", "확인완료", "납품완료", "취소"]),
});

const unitPriceSchema = z
  .number({ error: "단가는 숫자여야 합니다." })
  .int("단가는 원 단위 정수여야 합니다.")
  .min(0, "단가는 0원 이상이어야 합니다.")
  .max(1_000_000, "단가는 1,000,000원까지 입력할 수 있습니다.");

const menuImageUrlSchema = z.union([z.string(), z.null()]).superRefine((value, ctx) => {
  const parsed = normalizeMenuImageUrl(value);
  if (!parsed.ok) {
    ctx.addIssue({ code: "custom", message: parsed.message });
  }
});

export const menuCreateSchema = z.object({
  name: z.string().trim().min(1).max(40),
  category: menuCategorySchema,
  unitPrice: unitPriceSchema,
  unit: z.enum(["판", "개"]),
  vatRate: z.union([z.literal(0), z.literal(0.1)]),
  available: z.boolean().optional().default(true),
  isSoldOut: z.boolean().optional().default(false),
  imageUrl: menuImageUrlSchema.optional(),
});

export const menuUpdateSchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  category: menuCategorySchema.optional(),
  unitPrice: unitPriceSchema.optional(),
  unit: z.enum(["판", "개"]).optional(),
  vatRate: z.union([z.literal(0), z.literal(0.1)]).optional(),
  available: z.boolean().optional(),
  isSoldOut: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  imageUrl: menuImageUrlSchema.optional(),
});

export const partnerCreateSchema = z.object({
  name: z.string().trim().min(1).max(40),
  code: z.string().regex(/^\d{4}$/, "발주 코드는 숫자 4자리입니다."),
});

export const partnerUpdateSchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  code: z.string().regex(/^\d{4}$/, "발주 코드는 숫자 4자리입니다.").optional(),
  active: z.boolean().optional(),
});

export const pinChangeSchema = z.object({
  currentPin: z.string().regex(/^\d{4,8}$/),
  newPin: z.string().regex(/^\d{4,8}$/, "새 PIN은 숫자 4~8자리입니다."),
});

export const notificationSettingsSchema = z.object({
  webhookUrl: z.string().trim().max(500),
  webhookSecret: z.string().max(200).optional(),
  clearSecret: z.boolean().optional(),
  onCreated: z.boolean(),
  onUpdated: z.boolean(),
  onCanceled: z.boolean(),
});

export const notificationReadSchema = z.object({
  id: z.string().min(1).optional(),
});

export function firstZodError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "입력값을 확인해 주세요.";
}
