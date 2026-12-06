import {
  CalendarCheck,
  ClipboardList,
  History,
  LayoutDashboard,
  Shield,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { NavSection } from '../types/roster';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  companyName: string;
  unitName: string;
  aptoCount: number;
  inaptoCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Painel do Dia', icon: LayoutDashboard },
  { id: 'builder', label: 'Montar Escala', icon: CalendarCheck },
  { id: 'personnel', label: 'Efetivo e Impedimentos', icon: Users },
  { id: 'history', label: 'Histórico de Serviços', icon: History },
  { id: 'settings', label: 'Postos e Dados Locais', icon: SlidersHorizontal },
];

export function Sidebar({
  activeSection,
  onSelect,
  companyName,
  unitName,
  aptoCount,
  inaptoCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const handleNav = (id: NavSection) => {
    onSelect(id);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-surface border-r border-line">
      <div className="flex items-center justify-between px-5 h-16 border-b border-line shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-olive text-white shrink-0">
            <Shield className="h-4 w-4" strokeWidth={2} />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-ink whitespace-nowrap truncate">
            Sargenteação
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-ink-secondary hover:text-ink rounded-md focus-visible:outline-2 focus-visible:outline-olive"
          aria-label="Fechar menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-5 py-4 border-b border-line">
        <p className="text-xs font-medium text-ink truncate">{companyName || 'Subunidade'}</p>
        <p className="text-xs text-ink-muted truncate mt-0.5">{unitName || 'Organização Militar'}</p>
        <div className="mt-3 flex items-center gap-3 text-xs text-ink-secondary font-mono tabular-nums">
          <span>
            <strong className="font-semibold text-olive">{aptoCount}</strong> aptos
          </span>
          <span className="text-line-strong" aria-hidden="true">
            ·
          </span>
          <span>
            <strong className="font-semibold text-vermelha">{inaptoCount}</strong> inaptos
          </span>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Navegação principal">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap text-left focus-visible:outline-2 focus-visible:outline-olive ${
                isActive
                  ? 'bg-olive text-white'
                  : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={isActive ? 2.1 : 1.75} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="px-5 py-4 border-t border-line text-xs text-ink-muted space-y-1">
        <div className="flex items-center gap-1.5 text-ink-secondary font-medium">
          <ClipboardList className="h-3.5 w-3.5 shrink-0" />
          <span>Norma RISG (R-1)</span>
        </div>
        <p className="leading-relaxed">
          Dados armazenados localmente neste navegador. Faça backup periódico em JSON.
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop static sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {sidebarContent}
      </aside>

      {/* Mobile overlay drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-ink/40 transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] z-10 shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
