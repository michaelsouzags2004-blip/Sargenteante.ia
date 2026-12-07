import { AlertTriangle, CalendarCheck, CheckCircle2, Menu, Users, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { DashboardView } from './components/DashboardView';
import { HistoryView } from './components/HistoryView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { PersonnelView } from './components/PersonnelView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RosterBuilderView } from './components/RosterBuilderView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { useSargenteacaoStore } from './hooks/useSargenteacaoStore';
import { NavSection } from './types/roster';
import { todayISO } from './utils/date';

const SECTION_LABELS: Record<NavSection, string> = {
  dashboard: 'Visão Geral',
  builder: 'Escala de Serviço',
  personnel: 'Efetivo',
  history: 'Histórico',
  settings: 'Configurações',
};

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'warning';
}

export default function App() {
  const store = useSargenteacaoStore();
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [builderDate, setBuilderDate] = useState<string>(todayISO());
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((message: string, tone: 'success' | 'warning' = 'success') => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeSection]);

  const handleOpenMobileMenu = useCallback(() => setMobileMenuOpen(true), []);
  const handleCloseMobileMenu = useCallback(() => setMobileMenuOpen(false), []);

  const handleOpenBuilderForDate = useCallback((date: string) => {
    setBuilderDate(date);
    setActiveSection('builder');
  }, []);

  const handleQuickMarkApto = useCallback(
    (militaryId: string) => {
      const person = store.data.personnel.find((p) => p.id === militaryId);
      const tagMap = new Map(store.data.tags.map((t) => [t.id, t]));
      const keptCustomTagIds = (person?.impedimentTagIds || []).filter((tid) => {
        const tag = tagMap.get(tid);
        return tag && tag.scope === 'custom_posts';
      });
      store.updatePersonnelReadiness(militaryId, 'apto', keptCustomTagIds);
      if (person) {
        notify(`${person.rank} ${person.warName} retornado para APTO ao serviço.`);
      }
    },
    [store, notify]
  );

  const handleQuickBackup = useCallback(() => {
    const blob = new Blob([JSON.stringify(store.data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sargenteacao-backup-${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    store.markBackupExported();
    notify('Backup JSON baixado com sucesso.');
  }, [store, notify]);

  const activePersonnel = store.data.personnel.filter((p) => p.active);
  const aptoCount = activePersonnel.filter((p) => p.status === 'apto').length;
  const inaptoCount = activePersonnel.filter((p) => p.status === 'inapto').length;

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <div className="flex min-h-dvh">
        <Sidebar
          activeSection={activeSection}
          onSelect={setActiveSection}
          companyName={store.data.config.companyName}
          unitName={store.data.config.unitName}
          aptoCount={aptoCount}
          inaptoCount={inaptoCount}
          mobileOpen={mobileMenuOpen}
          onOpenMobile={handleOpenMobileMenu}
          onCloseMobile={handleCloseMobileMenu}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top Bar: Breadcrumb on left, compact actions on right */}
          <header className="h-14 sm:h-16 bg-surface border-b border-line px-3.5 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={handleOpenMobileMenu}
                className="md:hidden min-h-[44px] min-w-[44px] -ml-2 inline-flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted rounded-md transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-olive"
                aria-label="Abrir menu de navegação"
              >
                <Menu className="h-5 w-5" />
              </button>

              <nav
                aria-label="Localização atual"
                className="flex items-center gap-2 text-sm min-w-0"
              >
                <span className="text-ink-muted truncate hidden sm:inline">
                  {store.data.config.companyName || 'Companhia'}
                </span>
                <span className="text-line-strong hidden sm:inline shrink-0" aria-hidden="true">
                  /
                </span>
                <span className="font-display font-semibold text-ink truncate">
                  {SECTION_LABELS[activeSection]}
                </span>
              </nav>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <PWAInstallButton compact />
              {activeSection !== 'builder' ? (
                <button
                  type="button"
                  onClick={() => setActiveSection('builder')}
                  className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[40px] px-3 sm:px-4 py-2 text-xs font-semibold rounded-md bg-olive text-white hover:bg-olive-hover transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-olive"
                >
                  <CalendarCheck className="h-4 w-4 shrink-0" />
                  <span className="sm:hidden">Escala</span>
                  <span className="hidden sm:inline">Montar Escala</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveSection('personnel')}
                  className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[40px] px-3 sm:px-4 py-2 text-xs font-semibold rounded-md border border-line bg-surface text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-olive"
                >
                  <Users className="h-4 w-4 shrink-0" />
                  <span className="sm:hidden">Efetivo</span>
                  <span className="hidden sm:inline">Ver Efetivo</span>
                </button>
              )}
            </div>
          </header>

          {/* Main Content Viewport */}
          <main className="flex-1 w-full max-w-[1280px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-4 sm:pt-6 lg:pt-8 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-8">
            {activeSection === 'dashboard' && (
              <DashboardView
                data={store.data}
                onNavigate={setActiveSection}
                onOpenBuilderForDate={handleOpenBuilderForDate}
                onMarkApto={handleQuickMarkApto}
                onQuickBackup={handleQuickBackup}
                onNotify={notify}
              />
            )}

            {activeSection === 'builder' && (
              <RosterBuilderView
                data={store.data}
                initialDate={builderDate}
                onDateChange={setBuilderDate}
                onSaveRoster={store.saveRoster}
                onSaveRostersBatch={store.saveRostersBatch}
                onNotify={notify}
              />
            )}

            {activeSection === 'personnel' && (
              <PersonnelView
                data={store.data}
                onUpsertPersonnel={store.upsertPersonnel}
                onDeletePersonnel={store.deletePersonnel}
                onUpdateReadiness={store.updatePersonnelReadiness}
                onBulkImportPersonnel={store.bulkImportPersonnel}
                onBulkUpdatePersonnel={store.bulkUpdatePersonnel}
                onUpdateInitialDates={store.updatePersonnelInitialDates}
                onUpsertTag={store.upsertTag}
                onNotify={notify}
              />
            )}

            {activeSection === 'history' && (
              <HistoryView
                data={store.data}
                onEditRoster={handleOpenBuilderForDate}
                onSaveRoster={store.saveRoster}
                onDeleteRoster={store.deleteRoster}
                onNotify={notify}
              />
            )}

            {activeSection === 'settings' && (
              <SettingsView
                data={store.data}
                onUpdateConfig={store.updateConfig}
                onUpsertPostTemplate={store.upsertPostTemplate}
                onDeletePostTemplate={store.deletePostTemplate}
                onUpsertTag={store.upsertTag}
                onDeleteTag={store.deleteTag}
                onImportJson={store.importJsonData}
                onMarkBackupExported={store.markBackupExported}
                onResetToEmpty={store.resetToEmpty}
                onResetToDemo={store.resetToDemo}
                onNotify={notify}
              />
            )}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Navigation (< md) */}
      <MobileBottomNav activeSection={activeSection} onSelect={setActiveSection} />

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-5 left-3.5 right-3.5 sm:left-auto sm:right-5 z-40 sm:max-w-md"
        >
          <div
            className={`flex items-center gap-2.5 px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-md border shadow-lg text-sm font-medium ${
              toast.tone === 'warning'
                ? 'bg-alerta-soft border-alerta-line text-ink'
                : 'bg-ink border-ink text-white'
            }`}
          >
            {toast.tone === 'warning' ? (
              <AlertTriangle className="h-4 w-4 text-alerta shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            )}
            <span className="leading-snug flex-1 min-w-0">{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="min-h-[40px] min-w-[40px] lg:min-h-[28px] lg:min-w-[28px] inline-flex items-center justify-center -mr-1.5 opacity-75 hover:opacity-100 shrink-0 rounded focus-visible:outline-2 focus-visible:outline-olive"
              aria-label="Fechar aviso"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
