import {
  BarChart3,
  Building2,
  Calculator,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  FileText,
  FileUp,
  LayoutDashboard,
  Settings,
  Users,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { NAVIGATION_ITEMS, type NavSectionId } from '@shared/constants/app';

interface SidebarProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mode: 'demo' | 'production';
}

const SECTION_ICONS: Record<NavSectionId, ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  transactions: FileCheck2,
  customers: Users,
  properties: Building2,
  documents: FileText,
  calculator: Calculator,
  reports: BarChart3,
  import: FileUp,
  settings: Settings,
};

export function Sidebar({
  activeSection,
  onSelectSection,
  collapsed,
  onToggleCollapse,
  mode,
}: SidebarProps) {
  const visibleItems = NAVIGATION_ITEMS.filter((item) =>
    mode === 'demo' ? item.demoEnabled : true
  );

  return (
    <aside
      aria-label="Primary navigation"
      className={`flex shrink-0 flex-col bg-sidebar text-slate-100 transition-all duration-150 ${
        collapsed ? 'w-[72px]' : 'w-[240px]'
      }`}
    >
      <div className="flex h-16 items-center justify-between border-b border-sidebar-border px-4">
        {!collapsed && (
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-sm bg-saffron" aria-hidden="true" />
              <p className="truncate text-[17px] font-semibold tracking-tight text-white">
                PropertyDesk
              </p>
            </div>
            <p className="truncate pl-4 text-xs text-slate-300">
              Rajasthan Office Suite
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={`rounded-lg p-1.5 text-slate-300 hover:bg-sidebar-hover hover:text-white ${
            collapsed ? 'mx-auto' : ''
          }`}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </button>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {visibleItems.map((item) => {
          const Icon = SECTION_ICONS[item.id];
          const isActive = activeSection === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              aria-current={isActive ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
              className={`relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-sidebar-hover text-white'
                  : 'text-slate-300 hover:bg-sidebar-hover/60 hover:text-white'
              } ${collapsed ? 'justify-center px-2' : ''}`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1.5 left-0 top-1.5 w-1 rounded-r bg-saffron"
                />
              )}
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive ? 'text-saffron' : 'text-slate-300'
                }`}
                aria-hidden="true"
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {!collapsed && (
        <div className="border-t border-sidebar-border px-4 py-3 text-xs text-slate-300">
          Offline Local Workspace
        </div>
      )}
    </aside>
  );
}
