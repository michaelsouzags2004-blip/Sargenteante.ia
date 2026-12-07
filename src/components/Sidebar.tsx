import {
  CalendarCheck,
  ClipboardList,
  History,
  LayoutDashboard,
  PanelLeftOpen,
  Shield,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { useEffect } from 'react';
import { NavSection } from '../types/roster';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  companyName: string;
  unitName: string;
  aptoCount: number;
  inaptoCount: number;
  mobileOpen: boolean;
  onOpenMobile?: () => void;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Visão Geral', shortLabel: 'Início', icon: LayoutDashboard },
  { id: 'builder', label: 'Escala de Serviço', shortLabel: 'Escala', icon: CalendarCheck },
  { id: 'personnel', label: 'Efetivo', shortLabel: 'Efetivo', icon: Users },
  { id: 'history', label: 'Histórico', shortLabel: 'Histórico', icon: History },
  { id: 'settings', label: 'Configurações', shortLabel: 'Config.', icon: SlidersHorizontal },
];

export function Sidebar({
  activeSection,
  onSelect,
  companyName,
  unitName,
  aptoCount,
  inaptoCount,
  mobileOpen,
  onOpenMobile,
  onCloseMobile,
}: SidebarProps) {
  useEffect(() => {
    if (!mobileOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseMobile();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileOpen, onCloseMobile]);

  const handleNav = (id: NavSection) => {
    onSelect(id);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-surface border-r border-line">
      <div className="flex items-center justify-between px-5 h-14 sm:h-16 border-b border-line shrink-0">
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
          className="lg:hidden min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-olive"
          aria-label="Fechar menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-5 py-4 border-b border-line shrink-0">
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

      <nav
        className="flex-1 px-3 py-4 space-y-1 overflow-y-auto overscroll-contain"
        aria-label="Navegação principal"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] lg:min-h-[40px] rounded-md text-sm font-medium transition-colors whitespace-nowrap text-left focus-visible:outline-2 focus-visible:outline-olive ${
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

      <div className="px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:pb-4 border-t border-line text-xs text-ink-muted space-y-1 shrink-0">
        <div className="flex items-center gap-1.5 text-ink-secondary font-medium">
          <ClipboardList className="h-3.5 w-3.5 shrink-0" />
          <span>Regulamento RISG</span>
        </div>
        <p className="leading-relaxed">
          Conforme o R-1. Dados salvos localmente neste navegador; realize backup periódico em JSON.
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Tablet portrait slim navigation rail (md to < lg) */}
      <aside
        aria-label="Barra lateral compacta"
        className="hidden md:flex lg:hidden w-[76px] shrink-0 h-dvh sticky top-0 flex-col bg-surface border-r border-line"
      >
        <div className="h-16 w-full flex items-center justify-center border-b border-line shrink-0">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-md bg-olive text-white"
            title="Sargenteação — Escala de Serviço"
          >
            <Shield className="h-4 w-4" strokeWidth={2} />
          </div>
        </div>

        <nav
          className="flex-1 w-full px-1.5 py-3 flex flex-col items-center gap-1.5 overflow-y-auto no-scrollbar"
          aria-label="Navegação principal"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                title={item.label}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full min-h-[52px] px-1 py-1.5 rounded-md flex flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-2 focus-visible:outline-olive ${
                  isActive
                    ? 'bg-olive text-white'
                    : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={isActive ? 2.15 : 1.75} />
                <span className="text-[10px] font-medium leading-tight text-center tracking-tight truncate max-w-full">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="w-full px-1.5 py-3 border-t border-line flex flex-col items-center gap-2 shrink-0">
          <div
            className="w-full rounded-md bg-surface-muted border border-line px-1.5 py-1.5 flex flex-col items-center gap-0.5 font-mono text-[11px] tabular-nums"
            title={`${aptoCount} aptos · ${inaptoCount} inaptos`}
            aria-label={`${aptoCount} aptos e ${inaptoCount} inaptos`}
          >
            <span className="inline-flex items-center gap-1 font-semibold text-olive leading-none">
              <span className="h-1.5 w-1.5 rounded-full bg-olive shrink-0" aria-hidden="true" />
              {aptoCount}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-vermelha leading-none mt-0.5">
              <span className="h-1.5 w-1.5 rounded-full bg-vermelha shrink-0" aria-hidden="true" />
              {inaptoCount}
            </span>
          </div>

          {onOpenMobile && (
            <button
              type="button"
              onClick={onOpenMobile}
              title="Informações da unidade e menu completo"
              aria-label="Expandir informações da unidade"
              className="w-full min-h-[42px] px-1 py-1.5 rounded-md border border-line bg-surface hover:bg-surface-muted text-ink-secondary hover:text-ink flex flex-col items-center justify-center gap-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-olive"
            >
              <PanelLeftOpen className="h-4 w-4 shrink-0" />
              <span className="text-[10px] font-medium leading-tight">Unidade</span>
            </button>
          )}
        </div>
      </aside>

      {/* Desktop static sidebar (lg+) */}
      <aside className="hidden lg:block w-64 shrink-0 h-dvh sticky top-0">
        {sidebarContent}
      </aside>

      {/* Mobile & tablet slide-over drawer (< lg) */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu de navegação e informações da unidade"
        >
          <div
            className="fixed inset-0 bg-ink/50 transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] z-10 shadow-xl bg-surface pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)]">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
