import type { ReactNode } from "react";
import { useTranslation } from "@notium/i18n/react";
import { QueryClientProvider } from "@notium/query";
import { Toaster } from "@notium/ui/components/toast";
import { InterfaceProvider } from "../features/preferences/components/interface-provider";
import { queryClient } from "../lib/client";
import { TooltipProvider } from "@notium/ui/components/tooltip"

interface AppProvidersProps {
  children: ReactNode;
}

function Notifications({ children }: AppProvidersProps) {
  const t = useTranslation();
  return <Toaster closeLabel={t("notifications.close")}>{children}</Toaster>;
}

/** Providers outlive route failures, keeping translations and the single toast host available. */
export function AppProviders({ children }: AppProvidersProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <InterfaceProvider>
        <Notifications>
          <TooltipProvider>
            {children}
          </TooltipProvider>
        </Notifications>
      </InterfaceProvider>
    </QueryClientProvider>
  );
}
