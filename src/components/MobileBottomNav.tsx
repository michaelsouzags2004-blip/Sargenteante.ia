import {
  CalendarCheck,
  History,
  LayoutDashboard,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { NavSection } from '../types/roster';

interface MobileBottomNavProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
}

const MOBILE_NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  title: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Início', title: 'Visão Geral', icon: LayoutDashboard },
  { id: 'builder', label: 'Escala', title: 'Escala de Serviço', icon: CalendarCheck },
  { id: 'personnel', label: 'Efetivo', title: 'Efetivo', icon: Users },
  { id: 'history', label: 'Histórico', title: 'Histórico', icon: History },
  { id: 'settings', label: 'Config.', title: 'Configurações', icon: SlidersHorizontal },
];

export function MobileBottomNav({ activeSection, onSelect }: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Navegação inferior"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-surface/95 backdrop-blur-md border-t border-line pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_8px_rgba(20,26,21,0.05)]"
    >
      <div className="grid grid-cols-5 items-stretch w-full px-1">
        {MOBILE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              title={item.title}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[56px] px-1 py-1.5 text-[11px] leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-olive ${
                isActive
                  ? 'text-olive font-semibold'
                  : 'text-ink-secondary font-medium hover:text-ink'
              }`}
            >
              {isActive && (
                <span
                  className="absolute top-0 inset-x-3 h-[2.5px] rounded-b-full bg-olive"
                  aria-hidden="true"
                />
              )}
              <span
                className={`flex items-center justify-center w-9 h-6 rounded-full transition-colors ${
                  isActive ? 'bg-olive-soft text-olive' : 'text-ink-muted'
                }`}
              >
                <Icon className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.2 : 1.75} />
              </span>
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
