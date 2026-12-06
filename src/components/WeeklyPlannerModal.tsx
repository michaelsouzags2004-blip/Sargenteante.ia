import {
  AlertTriangle,
  CalendarRange,
  Check,
  Copy,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AppData, DailyRoster } from '../types/roster';
import { formatDateBR, formatWeekdayBR } from '../utils/date';
import { autoBuildWeeklyRosters, WeeklyBuildDayResult } from '../utils/risgEngine';
import {
  copyTextToClipboard,
  formatWeeklyRostersForWhatsApp,
} from '../utils/whatsappFormatter';

interface WeeklyPlannerModalProps {
  data: AppData;
  initialStartDate: string;
  onSaveBatch: (rosters: DailyRoster[]) => void;
  onClose: () => void;
  onNotify: (message: string, tone?: 'success' | 'warning') => void;
}

export function WeeklyPlannerModal({
  data,
  initialStartDate,
  onSaveBatch,
  onClose,
  onNotify,
}: WeeklyPlannerModalProps) {
  const [startDate, setStartDate] = useState<string>(initialStartDate);
  const [daysCount, setDaysCount] = useState<number>(7);
  const [intersticioHours, setIntersticioHours] = useState<number>(
    data.config.defaultIntersticioHours
  );
  const [overwriteExisting, setOverwriteExisting] = useState<boolean>(false);
  const [results, setResults] = useState<WeeklyBuildDayResult[] | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const personMap = useMemo(
    () => new Map(data.personnel.map((p) => [p.id, p])),
    [data.personnel]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleGenerate = () => {
    const built = autoBuildWeeklyRosters({
      startDate,
      days: daysCount,
      personnel: data.personnel,
      existingRosters: data.rosters,
      postTemplates: data.postTemplates,
      intersticioHours,
      ranks: data.config.ranks,
      tags: data.tags,
      holidays: data.config.holidays,
      overwriteExisting,
    });
    setResults(built);
    setCopied(false);
  };

  // Auto-generate initial 7-day forecast on open
  useEffect(() => {
    handleGenerate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const summary = useMemo(() => {
    if (!results) return { newDays: 0, preservedDays: 0, totalUnfilled: 0, totalWarnings: 0 };
    let newDays = 0;
    let preservedDays = 0;
    let totalUnfilled = 0;
    let totalWarnings = 0;
    for (const r of results) {
      if (r.wasExisting) preservedDays += 1;
      else newDays += 1;
      totalUnfilled += r.unfilledCount;
      totalWarnings += r.warnings.length;
    }
    return { newDays, preservedDays, totalUnfilled, totalWarnings };
  }, [results]);

  const handleCopyWhatsApp = async () => {
    if (!results || results.length === 0) return;
    const text = formatWeeklyRostersForWhatsApp(
      results.map((r) => r.roster),
      data.personnel,
      data.config
    );
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      onNotify('Previsão semanal copiada para o WhatsApp.');
      window.setTimeout(() => setCopied(false), 2500);
    } else {
      onNotify('Não foi possível copiar para a área de transferência.', 'warning');
    }
  };

  const handleConfirmSave = () => {
    if (!results || results.length === 0) return;
    const toSave = results.filter((r) => !r.wasExisting).map((r) => r.roster);
    if (toSave.length === 0) {
      onNotify('Todos os dias do período já estavam salvos. Marque "Recalcular dias já salvos" para sobrescrever.', 'warning');
      return;
    }
    onSaveBatch(toSave);
    onNotify(
      toSave.length === 1
        ? '1 escala da previsão confirmada e salva no histórico.'
        : `${toSave.length} escalas da previsão confirmadas e salvas no histórico.`
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="weekly-planner-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-surface border border-line rounded-lg shadow-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-md bg-olive-soft text-olive flex items-center justify-center shrink-0">
              <CalendarRange className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="weekly-planner-title"
                className="text-base font-display font-bold text-ink truncate"
              >
                Previsão de Escalas
              </h2>
              <p className="text-xs text-ink-secondary truncate">
                Gera escalas sequenciais respeitando feriados, impedimentos agendados, rodízio de postos e interstício.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-ink-muted hover:text-ink rounded-md transition-colors"
            aria-label="Fechar previsão semanal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Controls */}
        <div className="px-5 py-4 bg-canvas/45 border-b border-line space-y-3 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Data Inicial
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Período
              </label>
              <div className="flex items-center gap-1">
                {[5, 7, 14].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDaysCount(d)}
                    className={`px-2 py-2 text-xs font-mono rounded border transition-colors ${
                      daysCount === d
                        ? 'bg-olive text-white border-olive'
                        : 'bg-surface text-ink-secondary border-line hover:text-ink'
                    }`}
                  >
                    {d}d
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={daysCount}
                  onChange={(e) =>
                    setDaysCount(Math.max(1, Math.min(31, Number(e.target.value) || 7)))
                  }
                  aria-label="Número de dias"
                  className="w-14 px-2 py-2 text-xs font-mono tabular-nums border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Interstício
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  max={240}
                  step={24}
                  value={intersticioHours}
                  onChange={(e) => setIntersticioHours(Math.max(0, Number(e.target.value) || 0))}
                  aria-label="Interstício em horas"
                  className="w-full px-3 pr-6 py-2 text-xs font-mono tabular-nums border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-ink-muted">
                  h
                </span>
              </div>
            </div>

            <div className="sm:col-span-3">
              <button
                type="button"
                onClick={handleGenerate}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md bg-olive text-white hover:bg-olive-hover transition-colors whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Gerar Previsão</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="inline-flex items-center gap-2 text-ink-secondary cursor-pointer select-none">
              <input
                type="checkbox"
                checked={overwriteExisting}
                onChange={(e) => setOverwriteExisting(e.target.checked)}
                className="rounded border-line-strong text-olive focus:ring-olive"
              />
              <span>Recalcular dias que já possuem escala salva</span>
            </label>

            {results && (
              <span className="font-mono text-ink-muted tabular-nums">
                {summary.newDays} {summary.newDays === 1 ? 'novo' : 'novos'} · {summary.preservedDays}{' '}
                {summary.preservedDays === 1 ? 'mantido' : 'mantidos'}
                {summary.totalUnfilled > 0 && (
                  <span className="text-alerta font-semibold">
                    {' '}
                    · {summary.totalUnfilled}{' '}
                    {summary.totalUnfilled === 1 ? 'vaga descoberta' : 'vagas descobertas'}
                  </span>
                )}
              </span>
            )}
          </div>
        </div>

        {/* Forecast List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-surface-muted/40">
          {results &&
            results.map((item) => {
              const { roster } = item;
              return (
                <div
                  key={roster.date}
                  className="bg-surface border border-line rounded-md overflow-hidden"
                >
                  <div className="px-4 py-2.5 bg-canvas/70 border-b border-line flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-ink tabular-nums">
                        {formatDateBR(roster.date)}
                      </span>
                      <span className="text-ink-secondary">{formatWeekdayBR(roster.date)}</span>
                      <span className="text-ink-muted">·</span>
                      <span
                        className={`font-semibold ${
                          roster.scaleType === 'vermelha' ? 'text-vermelha' : 'text-ink'
                        }`}
                      >
                        {roster.scaleType === 'vermelha' ? 'Escala Vermelha' : 'Escala Branca'}
                      </span>
                      {roster.isHoliday && (
                        <span className="px-1.5 py-0.5 rounded bg-vermelha-soft text-vermelha text-[11px] font-medium">
                          Feriado{roster.holidayName ? `: ${roster.holidayName}` : ''}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] font-mono">
                      {item.wasExisting ? (
                        <span className="px-2 py-0.5 rounded bg-surface-muted text-ink-secondary border border-line">
                          Escala mantida
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-olive-soft text-olive font-semibold">
                          Nova previsão
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="px-4 py-2.5 divide-y divide-line/60 text-xs">
                    {roster.posts.map((post) => (
                      <div
                        key={post.id}
                        className="py-1.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1.5"
                      >
                        <span className="font-semibold text-ink shrink-0">{post.name}</span>
                        <div className="flex flex-wrap sm:justify-end gap-x-3 gap-y-1 text-ink-secondary">
                          {post.slots.map((slot, idx) => {
                            const p = slot.militaryId ? personMap.get(slot.militaryId) : null;
                            return p ? (
                              <span key={slot.id || idx} className="text-ink">
                                <span className="font-mono text-ink-muted">{p.number}</span>{' '}
                                <strong>{p.warName}</strong>
                              </span>
                            ) : (
                              <span key={slot.id || idx} className="text-alerta italic">
                                Vaga descoberta
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>

                  {item.warnings.length > 0 && (
                    <div className="px-4 py-2 bg-alerta-soft border-t border-alerta-line text-[11px] text-alerta flex items-start gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <div>{item.warnings.join(' · ')}</div>
                    </div>
                  )}
                </div>
              );
            })}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-line bg-surface flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyWhatsApp}
            disabled={!results || results.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-line bg-surface text-ink hover:border-olive hover:text-olive disabled:opacity-50 transition-colors"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-olive" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copiado!' : 'Copiar para WhatsApp'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-line rounded-md bg-surface text-ink-secondary hover:text-ink transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmSave}
              disabled={!results || summary.newDays === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-olive text-white hover:bg-olive-hover disabled:opacity-50 transition-colors"
            >
              <Save className="h-4 w-4" />
              <span>
                Confirmar {summary.newDays} {summary.newDays === 1 ? 'Escala' : 'Escalas'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
