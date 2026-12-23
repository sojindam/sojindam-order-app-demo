import { z } from "zod";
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

export const orderWriteSchema = z.object({
  deliveryDate: isoDateSchema,
  note: z.string().max(200).optional().default(""),
  items: z.array(orderItemSchema).min(1),
});

export const orderStatusSchema = z.object({
  status: z.enum(["접수됨", "확인완료", "납품완료", "취소"]),
});

export const menuCreateSchema = z.object({
  name: z.string().trim().min(1).max(40),
  category: menuCategorySchema,
  unitPrice: z.number().int().min(0).max(1_000_000),
  unit: z.enum(["판", "개"]),
  vatRate: z.union([z.literal(0), z.literal(0.1)]),
  available: z.boolean().optional().default(true),
  isSoldOut: z.boolean().optional().default(false),
});

export const menuUpdateSchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  category: menuCategorySchema.optional(),
  unitPrice: z.number().int().min(0).max(1_000_000).optional(),
  unit: z.enum(["판", "개"]).optional(),
  vatRate: z.union([z.literal(0), z.literal(0.1)]).optional(),
  available: z.boolean().optional(),
  isSoldOut: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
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
