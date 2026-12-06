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
        <span>{isInstallable ? 'Instalar App' : 'Instalar no Celular / APK'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/45">
          <div className="bg-surface border border-line rounded-md w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex items-center justify-between">
              <h3 className="text-base font-display font-bold text-ink">
                Instalar no Android ou Gerar APK
              </h3>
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
                  <p className="font-semibold text-ink">No iPhone / iPad (Safari):</p>
                  <ol className="list-decimal list-inside space-y-1.5 text-xs leading-relaxed">
                    <li>Toque no botão <strong>Compartilhar</strong> na barra do Safari.</li>
                    <li>Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.</li>
                    <li>Confirme em <strong>Adicionar</strong> para abrir em tela cheia e offline.</li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <p className="font-semibold text-ink text-xs">
                      1. Instalar direto no Android (sem precisar de APK):
                    </p>
                    <p className="text-xs leading-relaxed">
                      {isAndroid
                        ? 'Toque no menu (⋮) do Chrome e escolha "Instalar aplicativo" ou "Adicionar à tela inicial". Ele funciona em tela cheia e 100% offline.'
                        : 'Abra o link publicado no Chrome do celular Android, toque no menu (⋮) e escolha "Instalar aplicativo". Ele abre como app nativo e funciona 100% offline.'}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-line space-y-1.5">
                    <p className="font-semibold text-ink text-xs">
                      2. Gerar arquivo .APK (Android):
                    </p>
                    <p className="text-xs leading-relaxed">
                      Este app já está configurado como <strong>PWA completo</strong> (manifesto, ícones 192/512px e Service Worker offline) e também inclui <code>capacitor.config.ts</code>. Para baixar o arquivo <code>.apk</code> pronto:
                    </p>
                    <ul className="list-disc list-inside space-y-1 text-xs leading-relaxed">
                      <li>
                        <strong>Rápido (sem programar):</strong> publique o app, cole o link em{' '}
                        <span className="font-mono text-ink">pwabuilder.com</span> e baixe o pacote Android (APK).
                      </li>
                      <li>
                        <strong>Offline nativo (Capacitor):</strong> exporte o projeto no computador com Android Studio e execute{' '}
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
