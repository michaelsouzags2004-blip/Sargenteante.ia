import { AlertTriangle, CalendarCheck, CheckCircle2, Menu, Users, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { DashboardView } from './components/DashboardView';
import { HistoryView } from './components/HistoryView';
import { PersonnelView } from './components/PersonnelView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RosterBuilderView } from './components/RosterBuilderView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { useSargenteacaoStore } from './hooks/useSargenteacaoStore';
import { NavSection } from './types/roster';
import { todayISO } from './utils/date';

const SECTION_LABELS: Record<NavSection, string> = {
  dashboard: 'Painel do Dia',
  builder: 'Montar Escala',
  personnel: 'Efetivo e Impedimentos',
  history: 'Histórico de Serviços',
  settings: 'Postos e Dados Locais',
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
    a.click();
    URL.revokeObjectURL(url);
    store.markBackupExported();
    notify('Backup JSON baixado com sucesso.');
  }, [store, notify]);

  const activePersonnel = store.data.personnel.filter((p) => p.active);
  const aptoCount = activePersonnel.filter((p) => p.status === 'apto').length;
  const inaptoCount = activePersonnel.filter((p) => p.status === 'inapto').length;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <div className="flex min-h-screen">
        <Sidebar
          activeSection={activeSection}
          onSelect={setActiveSection}
          companyName={store.data.config.companyName}
          unitName={store.data.config.unitName}
          aptoCount={aptoCount}
          inaptoCount={inaptoCount}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top Bar: Breadcrumb on left, 1 primary action on right */}
          <header className="h-16 bg-surface border-b border-line px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 -ml-1.5 text-ink-secondary hover:text-ink rounded-md focus-visible:outline-2 focus-visible:outline-olive"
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
                <span className="text-line-strong hidden sm:inline" aria-hidden="true">
                  /
                </span>
                <span className="font-display font-semibold text-ink truncate">
                  {SECTION_LABELS[activeSection]}
                </span>
              </nav>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton compact />
              {activeSection !== 'builder' ? (
                <button
                  type="button"
                  onClick={() => setActiveSection('builder')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-olive text-white hover:bg-olive-hover transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-olive"
                >
                  <CalendarCheck className="h-4 w-4" />
                  <span>Montar Escala</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveSection('personnel')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md border border-line bg-surface text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-olive"
                >
                  <Users className="h-4 w-4" />
                  <span>Ver Efetivo</span>
                </button>
              )}
            </div>
          </header>

          {/* Main Content Viewport */}
          <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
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

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-md"
        >
          <div
            className={`flex items-center gap-2.5 px-4 py-3 rounded-md border shadow-lg text-sm font-medium ${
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
            <span className="leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="ml-2 opacity-70 hover:opacity-100 shrink-0"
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
