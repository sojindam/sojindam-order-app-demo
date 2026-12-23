import { Suspense } from "react";
import { OrderApp } from "@/components/order-app";

export default function OrderPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-lg px-4 py-6">
          <div className="skeleton h-12 rounded-2xl" />
          <div className="skeleton mt-4 h-24 rounded-[18px]" />
          <div className="skeleton mt-3 h-24 rounded-[18px]" />
        </main>
      }
    >
      <OrderApp />
    </Suspense>
  );
}
