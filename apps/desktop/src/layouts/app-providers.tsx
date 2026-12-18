import { HotkeysProvider } from "@usehotkeys/react";
import type { ReactNode } from "react";
import { useTranslation } from "@notium/i18n/react";
import { QueryClientProvider } from "@notium/query";
import { Toaster } from "@notium/ui/components/toast";
import { TooltipProvider } from "@notium/ui/components/tooltip";
import { InterfaceProvider } from "../features/preferences/components/interface-provider";
import { queryClient } from "../lib/client";

const hotkeysOptions = { capture: true };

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
          <HotkeysProvider options={hotkeysOptions}>
            <TooltipProvider>{children}</TooltipProvider>
          </HotkeysProvider>
        </Notifications>
      </InterfaceProvider>
    </QueryClientProvider>
  );
}
