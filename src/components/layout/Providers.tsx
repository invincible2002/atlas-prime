"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { useState } from "react";
import { PreferencesProvider } from "@/components/providers/PreferencesProvider";
import { PwaManager } from "@/components/layout/PwaManager";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            gcTime: 5 * 60_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <PreferencesProvider>
        <MotionConfig reducedMotion="user">
          {children}
          <PwaManager />
        </MotionConfig>
      </PreferencesProvider>
    </QueryClientProvider>
  );
}
