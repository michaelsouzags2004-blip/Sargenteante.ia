import { Download, Smartphone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowGuide(false);
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showGuide]);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="Instalar Aplicativo"
        title="Instalar Aplicativo"
        className={
          compact
            ? 'inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] sm:min-w-0 px-2.5 sm:px-3 py-2 text-xs font-semibold rounded-md border border-line bg-surface text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-olive'
            : 'inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 text-sm font-medium rounded-md border border-line bg-surface text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-olive'
        }
      >
        {isInstallable ? (
          <Download className="h-4 w-4 text-olive shrink-0" />
        ) : (
          <Smartphone className="h-4 w-4 text-olive shrink-0" />
        )}
        {compact ? (
          <>
            <span className="hidden sm:inline md:hidden">Instalar</span>
            <span className="hidden md:inline">Instalar App</span>
          </>
        ) : (
          <span>Instalar Aplicativo</span>
        )}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-ink/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setShowGuide(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
            className="w-full sm:max-w-md max-h-[92dvh] sm:max-h-[90dvh] rounded-t-2xl sm:rounded-lg bg-surface border border-line shadow-xl flex flex-col overflow-hidden"
          >
            <div className="shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-line flex items-start justify-between gap-3 bg-surface">
              <div className="min-w-0">
                <h3
                  id="pwa-install-guide-title"
                  className="text-base font-display font-bold text-ink"
                >
                  Instalar Aplicativo
                </h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  Acesso em tela cheia e funcionamento offline no dispositivo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="h-10 w-10 shrink-0 -mr-1.5 -mt-1 inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-olive"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4 text-sm text-ink-secondary">
              {isIOS ? (
                <div className="space-y-2">
                  <div>
                    <p className="font-semibold text-ink text-xs">iPhone e iPad</p>
                    <p className="text-[11px] text-ink-muted">Instalação pelo navegador Safari.</p>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-xs leading-relaxed">
                    <li>Toque no botão <strong>Compartilhar</strong> na barra do Safari.</li>
                    <li>Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.</li>
                    <li>Confirme em <strong>Adicionar</strong> para abrir em tela cheia e offline.</li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div>
                      <p className="font-semibold text-ink text-xs">
                        Instalação Direta no Android
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        Funciona como aplicativo nativo, sem necessidade de arquivo APK.
                      </p>
                    </div>
                    <p className="text-xs leading-relaxed">
                      {isAndroid
                        ? 'Toque no menu do Chrome e selecione "Instalar aplicativo" ou "Adicionar à tela inicial".'
                        : 'Abra o endereço publicado no Chrome do celular Android, toque no menu do navegador e selecione "Instalar aplicativo".'}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-line space-y-1.5">
                    <div>
                      <p className="font-semibold text-ink text-xs">
                        Pacote Android APK
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        O projeto inclui manifesto PWA, ícones, Service Worker e configuração Capacitor.
                      </p>
                    </div>
                    <ul className="list-disc list-inside space-y-1 text-xs leading-relaxed">
                      <li>
                        <strong>Via PWABuilder:</strong> publique o aplicativo, informe o link em{' '}
                        <span className="font-mono text-ink break-all">pwabuilder.com</span> e gere o pacote Android APK.
                      </li>
                      <li>
                        <strong>Via Capacitor:</strong> no computador com Android Studio, execute{' '}
                        <span className="font-mono text-ink">npx cap add android</span>.
                      </li>
                    </ul>
                  </div>
                </div>
              )}
            </div>

            <div className="shrink-0 px-4 sm:px-5 py-3 border-t border-line bg-surface flex justify-end pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3.5">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-2 text-sm sm:text-xs font-semibold bg-olive text-white rounded-md hover:bg-olive-hover transition-colors focus-visible:outline-2 focus-visible:outline-olive"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
