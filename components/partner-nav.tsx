"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/order", label: "발주하기" },
  { href: "/orders", label: "주문내역" },
  { href: "/summary", label: "월별 합계" },
] as const;

export const OPEN_CHECKOUT_EVENT = "sojindam:open-checkout";

export function PartnerNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="거래처 메뉴"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--color-line)] bg-[color-mix(in_srgb,var(--color-cream)_96%,transparent)]"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-3 px-2 pt-1 safe-bottom">
        {TABS.map((tab) => {
          const onOrderPage = pathname === "/order";
          const active = pathname === tab.href || (tab.href === "/order" && onOrderPage);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                onClick={(event) => {
                  if (tab.href !== "/order" || pathname !== "/order") return;
                  if (document.body.dataset.orderReceipt === "1") return;
                  event.preventDefault();
                  window.dispatchEvent(new Event(OPEN_CHECKOUT_EVENT));
                }}
                className={`flex min-h-12 items-center justify-center rounded-2xl text-sm font-semibold ${
                  active ? "bg-[var(--color-espresso)] text-white" : "text-[var(--color-cocoa)]"
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
