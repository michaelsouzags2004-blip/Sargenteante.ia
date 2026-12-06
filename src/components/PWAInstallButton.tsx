import { Download, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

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
        className={
          compact
            ? 'inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-line bg-surface text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0'
            : 'inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md border border-line bg-surface text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0'
        }
      >
        {isInstallable ? (
          <Download className="h-4 w-4 text-olive" />
        ) : (
          <Smartphone className="h-4 w-4 text-olive" />
        )}
        <span>Instalar Aplicativo</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/45">
          <div className="bg-surface border border-line rounded-md w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex items-center justify-between">
              <div>
                <h3 className="text-base font-display font-bold text-ink">
                  Instalar Aplicativo
                </h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  Acesso em tela cheia e funcionamento offline no dispositivo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 text-ink-muted hover:text-ink rounded"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm text-ink-secondary">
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
                        <span className="font-mono text-ink">pwabuilder.com</span> e gere o pacote Android APK.
                      </li>
                      <li>
                        <strong>Via Capacitor:</strong> no computador com Android Studio, execute{' '}
                        <span className="font-mono text-ink">npx cap add android</span>.
                      </li>
                    </ul>
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="px-4 py-2 text-xs font-medium bg-olive text-white rounded-md hover:bg-olive-hover"
                >
                  Entendi
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
