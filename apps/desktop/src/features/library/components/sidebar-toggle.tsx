import { useTranslation } from "@notium/i18n/react";
import { SidebarTrigger } from "@notium/ui/components/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@notium/ui/components/tooltip";

interface SidebarToggleProps {
  className?: string;
}

export function SidebarToggle({ className }: SidebarToggleProps) {
  const t = useTranslation();
  const label = t("shortcuts.toggleSidebar");

  return (
    <Tooltip>
      <TooltipTrigger
        render={<SidebarTrigger className={className} aria-label={label} />}
      />
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}
