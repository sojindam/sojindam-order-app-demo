"use client";

import { InstallGuide } from "@/components/install-guide";
import { RegisterSW } from "@/components/register-sw";
import { ToastProvider } from "@/components/toast";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      {children}
      <InstallGuide />
      <RegisterSW />
    </ToastProvider>
  );
}
