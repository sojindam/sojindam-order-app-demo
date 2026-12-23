import { Suspense } from "react";
import { OrderApp } from "@/components/order-app";

export default function OrderPage() {
  return (
    <Suspense fallback={<main className="p-6 text-sm">발주 화면을 불러오는 중...</main>}>
      <OrderApp />
    </Suspense>
  );
}
