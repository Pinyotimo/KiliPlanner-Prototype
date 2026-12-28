import { BarChart3, Bell, LayoutList, Map, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import type { NavTab } from "./Sidebar";

interface MobileTabBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onReportClick: () => void;
  unreadCount?: number;
}

/**
 * Bottom navigation on phones: the four places people go most, with the
 * report button in the middle where a thumb reaches it.
 */
export default function MobileTabBar({
  activeTab,
  onSelectTab,
  onReportClick,
  unreadCount = 0,
}: MobileTabBarProps) {
  const items: { id: NavTab; label: string; icon: typeof Map }[] = [
    { id: "feed", label: "Feed", icon: LayoutList },
    { id: "map", label: "Map", icon: Map },
    { id: "analytics", label: "Insights", icon: BarChart3 },
    { id: "notifications", label: "Alerts", icon: Bell },
  ];

  const renderItem = (item: (typeof items)[number]) => {
    const Icon = item.icon;
    const active = activeTab === item.id || (item.id === "feed" && activeTab === "mine");
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectTab(item.id)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors",
          active ? "text-primary" : "text-muted-foreground hover:text-foreground",
        )}
      >
        <Icon className={cn("h-5 w-5", active && "stroke-[2.5]")} aria-hidden="true" />
        <span>{item.label}</span>
        {item.id === "notifications" && unreadCount > 0 && (
          <span className="absolute right-[calc(50%-18px)] top-1.5 h-2 w-2 rounded-full bg-primary ring-2 ring-card" aria-label={`${unreadCount} unread`} />
        )}
      </button>
    );
  };

  return (
    <nav
      aria-label="Main sections"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
    >
      <div className="mx-auto flex max-w-md items-stretch">
        {items.slice(0, 2).map(renderItem)}
        <div className="flex flex-1 items-center justify-center">
          <button
            type="button"
            onClick={onReportClick}
            className="-mt-6 flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-floating ring-4 ring-background transition-transform active:scale-95"
            aria-label="Report a problem"
          >
            <Plus className="h-6 w-6 stroke-[3]" aria-hidden="true" />
          </button>
        </div>
        {items.slice(2).map(renderItem)}
      </div>
    </nav>
  );
}
