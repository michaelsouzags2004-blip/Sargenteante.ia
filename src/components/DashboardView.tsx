import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CalendarCheck,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  UserCheck,
  UserX,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { AppData, NavSection, ScaleType } from '../types/roster';
import {
  addDaysISO,
  diffDays,
  findHolidayForDate,
  formatDateBR,
  formatLongDateBR,
  formatRestDuration,
  formatShortDateBR,
  formatWeekdayShortBR,
  inferScaleType,
  todayISO,
} from '../utils/date';
import {
  compareByRisgPriority,
  computeAllMetrics,
  getAllRanks,
  getPersonReadinessMode,
} from '../utils/risgEngine';
import { copyTextToClipboard, formatRosterForWhatsApp } from '../utils/whatsappFormatter';
import { ImpedimentTagBadge } from './ImpedimentTagBadge';

interface DashboardViewProps {
  data: AppData;
  onNavigate: (section: NavSection) => void;
  onOpenBuilderForDate: (date: string) => void;
  onMarkApto: (militaryId: string) => void;
  onQuickBackup?: () => void;
  onNotify?: (message: string, tone?: 'success' | 'warning') => void;
}

export function DashboardView({
  data,
  onNavigate,
  onOpenBuilderForDate,
  onMarkApto,
  onQuickBackup,
  onNotify,
}: DashboardViewProps) {
  const today = todayISO();
  const tomorrow = addDaysISO(today, 1);
  const [queueRankFilter, setQueueRankFilter] = useState<string>('ALL');
  const [copiedTodayWa, setCopiedTodayWa] = useState<boolean>(false);

  const allRanks = useMemo(
    () => getAllRanks(data.config.ranks),
    [data.config.ranks]
  );

  const tagMap = useMemo(
    () => new Map(data.tags.map((t) => [t.id, t])),
    [data.tags]
  );

  const activePersonnel = useMemo(
    () => data.personnel.filter((p) => p.active),
    [data.personnel]
  );

  const allKnownPostNames = useMemo(() => {
    const set = new Set<string>();
    for (const tpl of data.postTemplates) set.add(tpl.name);
    for (const r of data.rosters) {
      for (const p of r.posts) set.add(p.name);
    }
    return Array.from(set);
  }, [data.postTemplates, data.rosters]);

  const aptoList = useMemo(
    () => activePersonnel.filter((p) => p.status === 'apto'),
    [activePersonnel]
  );

  const inaptoList = useMemo(
    () => activePersonnel.filter((p) => p.status === 'inapto'),
    [activePersonnel]
  );

  // Metrics calculated relative to tomorrow (next duty to plan) or today if today isn't saved yet
  const todayRoster = useMemo(
    () => data.rosters.find((r) => r.date === today) || null,
    [data.rosters, today]
  );

  const referenceDate = todayRoster ? tomorrow : today;
  const metricsMap = useMemo(
    () => computeAllMetrics(activePersonnel, data.rosters, referenceDate, referenceDate),
    [activePersonnel, data.rosters, referenceDate]
  );

  const expiredImpediments = useMemo(
    () =>
      inaptoList.filter((p) => {
        const m = metricsMap[p.id];
        return m?.isReturnDatePassed;
      }),
    [inaptoList, metricsMap]
  );

  const buildQueue = (scaleType: ScaleType) => {
    return aptoList
      .filter((p) => queueRankFilter === 'ALL' || p.rank === queueRankFilter)
      .map((person) => ({ person, metrics: metricsMap[person.id] }))
      .filter((item) => Boolean(item.metrics))
      .sort((a, b) => compareByRisgPriority(a, b, scaleType, data.config.ranks))
      .slice(0, 8);
  };

  const brancaQueue = useMemo(() => buildQueue('branca'), [aptoList, queueRankFilter, metricsMap, data.config.ranks]);
  const vermelhaQueue = useMemo(() => buildQueue('vermelha'), [aptoList, queueRankFilter, metricsMap, data.config.ranks]);

  const latestRoster = data.rosters[0] || null;
  const personMap = useMemo(() => new Map(data.personnel.map((p) => [p.id, p])), [data.personnel]);

  const rankBreakdown = useMemo(() => {
    const counts = new Map<string, { apto: number; inapto: number }>();
    for (const p of activePersonnel) {
      const entry = counts.get(p.rank) || { apto: 0, inapto: 0 };
      if (p.status === 'apto') entry.apto += 1;
      else entry.inapto += 1;
      counts.set(p.rank, entry);
    }
    return allRanks
      .filter((r) => counts.has(r.code))
      .map((r) => ({ rank: r.code, ...counts.get(r.code)! }));
  }, [activePersonnel, allRanks]);

  const nextScaleType = inferScaleType(referenceDate, false);
  const readinessPct =
    activePersonnel.length > 0
      ? Math.round((aptoList.length / activePersonnel.length) * 100)
      : 0;

  const daysSinceBackup = useMemo(() => {
    if (!data.config.lastBackupAt) return null;
    const backupDateISO = data.config.lastBackupAt.slice(0, 10);
    return Math.max(0, diffDays(today, backupDateISO));
  }, [data.config.lastBackupAt, today]);

  const showBackupReminder =
    Boolean(onQuickBackup) &&
    data.rosters.length > 0 &&
    (daysSinceBackup === null || daysSinceBackup >= 7);

  const rosterByDate = useMemo(
    () => new Map(data.rosters.map((r) => [r.date, r])),
    [data.rosters]
  );

  // Next 7 days operational strip (today + next 6 days)
  const next7Days = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const iso = addDaysISO(today, i);
      const saved = rosterByDate.get(iso) || null;
      const holiday = findHolidayForDate(iso, data.config.holidays);
      const scaleType = saved ? saved.scaleType : inferScaleType(iso, Boolean(holiday));
      const filledCount = saved
        ? saved.posts.reduce(
            (acc, p) => acc + p.slots.filter((s) => Boolean(s.militaryId)).length,
            0
          )
        : 0;
      const totalSlots = saved
        ? saved.posts.reduce((acc, p) => acc + p.slots.length, 0)
        : 0;
      return {
        iso,
        isToday: i === 0,
        saved,
        holiday,
        scaleType,
        filledCount,
        totalSlots,
      };
    });
  }, [today, rosterByDate, data.config.holidays]);

  // Next upcoming holiday within 60 days
  const nextHoliday = useMemo(() => {
    for (let i = 0; i <= 60; i++) {
      const iso = addDaysISO(today, i);
      const found = findHolidayForDate(iso, data.config.holidays);
      if (found) {
        return { date: iso, name: found.name, daysUntil: i };
      }
    }
    return null;
  }, [today, data.config.holidays]);

  const handleCopyTodayWhatsApp = async () => {
    if (!todayRoster) return;
    const text = formatRosterForWhatsApp(todayRoster, data.personnel, data.config);
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedTodayWa(true);
      onNotify?.('Escala de hoje copiada para o WhatsApp.');
      window.setTimeout(() => setCopiedTodayWa(false), 2200);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Contextual operational header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-line">
        <div className="min-w-0">
          <p className="text-xs text-ink-muted font-mono tabular-nums">
            {formatLongDateBR(today)} · Interstício padrão de {data.config.defaultIntersticioHours}h
          </p>
          <h1 className="text-2xl font-display font-bold tracking-tight text-ink mt-1">
            Visão Geral
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Prontidão do efetivo da {data.config.companyName || 'Subunidade'}, previsão semanal e filas de folga.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 w-full lg:w-auto shrink-0">
          <button
            type="button"
            onClick={() => onOpenBuilderForDate(today)}
            className="inline-flex items-center justify-center px-4 py-2 min-h-[42px] lg:min-h-0 text-sm font-medium rounded-md border border-line bg-surface text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-olive"
          >
            {todayRoster ? 'Escala de Hoje' : 'Montar Escala de Hoje'}
          </button>
          <button
            type="button"
            onClick={() => onOpenBuilderForDate(tomorrow)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[42px] lg:min-h-0 text-sm font-medium rounded-md bg-olive text-white hover:bg-olive-hover transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-olive"
          >
            <CalendarCheck className="h-4 w-4 shrink-0" />
            <span>Montar Escala de Amanhã</span>
          </button>
        </div>
      </div>

      {/* Automatic Backup Reminder Banner */}
      {showBackupReminder && onQuickBackup && (
        <div className="bg-surface border border-alerta-line rounded-md px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs min-w-0">
            <AlertTriangle className="h-4 w-4 text-alerta shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-semibold text-ink">
                {daysSinceBackup === null
                  ? 'Backup local pendente'
                  : `Último backup realizado há ${daysSinceBackup} ${daysSinceBackup === 1 ? 'dia' : 'dias'}`}
              </p>
              <p className="text-ink-secondary mt-0.5">
                Os dados ficam armazenados apenas neste navegador. Salve uma cópia de segurança em JSON para preservar o histórico de{' '}
                {data.rosters.length} {data.rosters.length === 1 ? 'escala' : 'escalas'}.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onQuickBackup}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[40px] lg:min-h-[34px] text-xs font-semibold rounded-md bg-olive text-white hover:bg-olive-hover transition-colors whitespace-nowrap w-full sm:w-auto sm:self-center shrink-0"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>Exportar Backup</span>
          </button>
        </div>
      )}

      {/* Return date alert if any soldier's impediment period has ended */}
      {expiredImpediments.length > 0 && (
        <div className="bg-alerta-soft border border-alerta-line rounded-md px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="h-5 w-5 text-alerta shrink-0 mt-0.5" />
            <div className="text-sm min-w-0">
              <p className="font-semibold text-ink">
                Retorno ao serviço vencido para {expiredImpediments.length}{' '}
                {expiredImpediments.length === 1 ? 'militar' : 'militares'}
              </p>
              <p className="text-ink-secondary mt-0.5 break-words">
                {expiredImpediments
                  .map((p) => `${p.rank} ${p.warName} — retorno em ${formatDateBR(p.returnDate)}`)
                  .join(' · ')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            {expiredImpediments.length === 1 ? (
              <button
                type="button"
                onClick={() => onMarkApto(expiredImpediments[0].id)}
                className="inline-flex items-center justify-center w-full sm:w-auto px-3 py-1.5 min-h-[40px] lg:min-h-[34px] text-xs font-medium bg-surface border border-alerta-line text-ink rounded-md hover:bg-white transition-colors whitespace-nowrap"
              >
                Retornar para Apto
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('personnel')}
                className="inline-flex items-center justify-center w-full sm:w-auto px-3 py-1.5 min-h-[40px] lg:min-h-[34px] text-xs font-medium bg-surface border border-alerta-line text-ink rounded-md hover:bg-white transition-colors whitespace-nowrap"
              >
                Revisar Efetivo
              </button>
            )}
          </div>
        </div>
      )}

      {/* Flat single-elevation KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-line border border-line rounded-md overflow-hidden">
        <div className="bg-surface p-3.5 sm:p-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
            <p className="text-xs font-medium text-ink-muted">Efetivo Total</p>
            <span className="text-[11px] font-mono font-semibold text-olive tabular-nums">
              {readinessPct}% apto
            </span>
          </div>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-ink">
            {activePersonnel.length}
          </p>
          <div className="mt-2 h-1.5 w-full bg-surface-muted rounded-full overflow-hidden flex">
            <div className="h-full bg-olive" style={{ width: `${readinessPct}%` }} />
            <div
              className="h-full bg-vermelha"
              style={{ width: `${Math.max(0, 100 - readinessPct)}%` }}
            />
          </div>
        </div>

        <div className="bg-surface p-3.5 sm:p-5 min-w-0">
          <p className="text-xs font-medium text-ink-muted">Aptos</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-olive">
            {aptoList.length}
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            Prontos para concorrer à escala
          </p>
        </div>

        <div className="bg-surface p-3.5 sm:p-5 min-w-0">
          <p className="text-xs font-medium text-ink-muted">Impedidos</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-vermelha">
            {inaptoList.length}
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            Afastados com etiqueta ativa
          </p>
        </div>

        <div className="bg-surface p-3.5 sm:p-5 min-w-0">
          <p className="text-xs font-medium text-ink-muted">Escalas Confirmadas</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-ink">
            {data.rosters.length}
          </p>
          <p className="mt-1 text-xs text-ink-secondary font-mono tabular-nums truncate">
            {latestRoster ? `Última em ${formatDateBR(latestRoster.date)}` : 'Nenhum registro'}
          </p>
        </div>
      </div>

      {/* Next 7 Days Quick Schedule Strip */}
      <div className="bg-surface border border-line rounded-md p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-olive shrink-0" />
              <h2 className="text-sm font-display font-semibold text-ink">
                Agenda dos Próximos 7 Dias
              </h2>
            </div>
            <p className="text-xs text-ink-muted mt-0.5">
              Selecione uma data para consultar ou montar a escala do dia.
            </p>
          </div>
          {nextHoliday && (
            <span className="text-xs text-ink-secondary min-w-0">
              Próximo feriado:{' '}
              <strong className="text-vermelha">
                {nextHoliday.name} · {formatShortDateBR(nextHoliday.date)}
                {nextHoliday.daysUntil === 0
                  ? ' · Hoje'
                  : nextHoliday.daysUntil === 1
                  ? ' · Amanhã'
                  : ` · em ${nextHoliday.daysUntil} dias`}
              </strong>
            </span>
          )}
        </div>

        <div className="flex overflow-x-auto snap-x snap-mandatory gap-2 pb-1 sm:grid sm:grid-cols-4 lg:grid-cols-7 sm:overflow-visible sm:pb-0">
          {next7Days.map((day) => {
            const isSaved = Boolean(day.saved);
            return (
              <button
                key={day.iso}
                type="button"
                onClick={() => onOpenBuilderForDate(day.iso)}
                className={`min-w-[116px] snap-start shrink-0 sm:min-w-0 min-h-[44px] text-left p-2.5 rounded-md border transition-colors ${
                  day.isToday
                    ? 'border-olive bg-olive-soft/40 hover:bg-olive-soft/70'
                    : 'border-line bg-canvas/50 hover:border-olive hover:bg-surface-muted/60'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold uppercase text-ink-secondary">
                    {day.isToday ? 'Hoje' : formatWeekdayShortBR(day.iso)}
                  </span>
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      isSaved ? 'bg-olive' : 'bg-alerta'
                    }`}
                    title={isSaved ? 'Escala confirmada' : 'Pendente'}
                  />
                </div>
                <p className="text-sm font-mono font-bold text-ink tabular-nums mt-0.5">
                  {formatShortDateBR(day.iso)}
                </p>
                <p
                  className={`text-[11px] font-medium mt-1 truncate ${
                    day.scaleType === 'vermelha' ? 'text-vermelha' : 'text-ink-secondary'
                  }`}
                >
                  {day.holiday
                    ? `Feriado · ${day.holiday.name}`
                    : day.scaleType === 'vermelha'
                    ? 'Vermelha'
                    : 'Branca'}
                </p>
                <p className="text-[10px] font-mono text-ink-muted mt-0.5 truncate tabular-nums">
                  {isSaved ? `Confirmada · ${day.filledCount}/${day.totalSlots}` : 'Pendente'}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Today's Duty Snapshot (when today's roster is saved) */}
      {todayRoster && (
        <div className="bg-surface border border-line rounded-md overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 bg-canvas/70 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0">
              <h2 className="text-sm font-display font-semibold text-ink">
                Serviço de Hoje
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                {formatDateBR(today)} ·{' '}
                {todayRoster.scaleType === 'vermelha' ? 'Escala Vermelha' : 'Escala Branca'}
                {todayRoster.isHoliday && todayRoster.holidayName
                  ? ` · Feriado: ${todayRoster.holidayName}`
                  : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyTodayWhatsApp}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[40px] lg:min-h-[32px] text-xs font-medium border border-line bg-surface text-ink hover:border-olive hover:text-olive rounded-md transition-colors whitespace-nowrap"
              >
                {copiedTodayWa ? (
                  <Check className="h-3.5 w-3.5 text-olive shrink-0" />
                ) : (
                  <Copy className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{copiedTodayWa ? 'Copiado!' : 'Copiar WhatsApp'}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenBuilderForDate(today)}
                className="inline-flex items-center justify-center px-3 py-1.5 min-h-[40px] lg:min-h-[32px] text-xs font-medium border border-olive/30 bg-olive-soft/40 text-olive hover:bg-olive-soft rounded-md transition-colors whitespace-nowrap"
              >
                Abrir escala
              </button>
            </div>
          </div>

          <div className="px-4 sm:px-5 py-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {todayRoster.posts.map((post) => (
              <div key={post.id} className="p-3 rounded border border-line bg-canvas/40 min-w-0">
                <p className="font-semibold text-ink truncate">{post.name}</p>
                <div className="mt-1.5 space-y-0.5 text-ink-secondary">
                  {post.slots.map((s, idx) => {
                    const p = s.militaryId ? personMap.get(s.militaryId) : null;
                    return (
                      <p key={s.id || idx} className="truncate">
                        {p ? (
                          <>
                            <span className="font-mono text-ink-muted">{p.number}</span>{' '}
                            <strong className="text-ink">{p.warName}</strong>
                          </>
                        ) : (
                          <span className="text-alerta italic">Vaga descoberta</span>
                        )}
                      </p>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Breakdown by rank */}
      {rankBreakdown.length > 0 && (
        <div className="bg-surface border border-line rounded-md p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
            <div className="min-w-0">
              <h2 className="text-sm font-display font-semibold text-ink">
                Prontidão por Graduação
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Distribuição de militares aptos e impedidos por graduação ativa.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('personnel')}
              className="inline-flex items-center gap-1 min-h-[40px] lg:min-h-0 px-2.5 py-1.5 lg:px-0 lg:py-0 rounded-md lg:rounded-none border border-line lg:border-0 bg-canvas/50 lg:bg-transparent text-xs font-medium text-olive hover:underline whitespace-nowrap shrink-0"
            >
              <span>Gerenciar efetivo</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
            {rankBreakdown.map((item) => (
              <div
                key={item.rank}
                className="border border-line rounded px-3 py-2.5 bg-canvas/50 min-w-0"
              >
                <p className="text-xs font-semibold text-ink truncate">{item.rank}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums">
                  <span className="text-olive font-medium whitespace-nowrap">
                    {item.apto} {item.apto === 1 ? 'apto' : 'aptos'}
                  </span>
                  {item.inapto > 0 && (
                    <>
                      <span className="text-line-strong">·</span>
                      <span className="text-vermelha font-medium whitespace-nowrap">
                        {item.inapto} {item.inapto === 1 ? 'inapto' : 'inaptos'}
                      </span>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Priority queues: Escala Branca & Escala Vermelha */}
      <div className="bg-surface border border-line rounded-md">
        <div className="px-4 sm:px-5 py-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-display font-semibold text-ink">
              Fila de Folga
            </h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Militares aptos ordenados por maior tempo de folga para{' '}
              <span className="font-mono">{formatDateBR(referenceDate)}</span> ·{' '}
              {nextScaleType === 'vermelha' ? 'Escala Vermelha' : 'Escala Branca'}.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto shrink-0">
            <label htmlFor="dash-rank-filter" className="text-xs text-ink-muted whitespace-nowrap">
              Graduação:
            </label>
            <select
              id="dash-rank-filter"
              value={queueRankFilter}
              onChange={(e) => setQueueRankFilter(e.target.value)}
              className="w-full sm:w-auto min-h-[42px] lg:min-h-[36px] text-base sm:text-sm bg-surface border border-line rounded-md px-3 py-2 lg:py-1.5 text-ink focus:outline-none focus:border-olive"
            >
              <option value="ALL">Todas as graduações</option>
              {allRanks.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.code} — {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-line">
          {/* Escala Branca Queue */}
          <div className="p-4 sm:p-5 min-w-0">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="min-w-0">
                <span className="text-sm font-display font-semibold text-ink">
                  Escala Branca
                </span>
                <p className="text-[11px] text-ink-muted">Serviços em dias úteis</p>
              </div>
              <span className="text-xs font-mono text-ink-muted tabular-nums whitespace-nowrap shrink-0">
                {brancaQueue.length} primeiros
              </span>
            </div>

            {brancaQueue.length === 0 ? (
              <p className="text-sm text-ink-muted py-6 text-center">
                Nenhum militar apto encontrado para este filtro.
              </p>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="md:hidden space-y-2.5">
                  {brancaQueue.map(({ person, metrics }, idx) => {
                    const inIntersticio =
                      metrics.minRestHours !== null &&
                      metrics.minRestHours < data.config.defaultIntersticioHours;
                    const personTags = person.impedimentTagIds
                      .map((id) => tagMap.get(id))
                      .filter((t): t is NonNullable<typeof t> => Boolean(t));

                    return (
                      <div
                        key={person.id}
                        className="rounded-md border border-line bg-canvas/50 p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded bg-surface border border-line font-mono text-xs font-semibold text-ink-muted tabular-nums">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-ink truncate">
                                {person.rank} {person.warName}
                              </p>
                              <p className="text-xs text-ink-muted font-mono tabular-nums">
                                Nº {person.number} · {person.platoon}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0 font-mono tabular-nums">
                            {metrics.folgaBrancaDays === null ? (
                              <span className="text-xs font-semibold text-olive">
                                Nunca serviu
                              </span>
                            ) : (
                              <span className="text-sm font-bold text-ink">
                                {metrics.folgaBrancaDays}d
                              </span>
                            )}
                            <span className="block text-[10px] text-ink-muted">
                              Folga Branca
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-1.5 border-t border-line/60 text-[11px] font-mono tabular-nums">
                          <span className="text-ink-muted">
                            {metrics.lastBrancaDate
                              ? `Últ. ${formatDateBR(metrics.lastBrancaDate)}`
                              : 'Sem serviço anterior'}
                          </span>
                          {inIntersticio ? (
                            <span className="text-alerta font-medium">
                              Interstício · {metrics.minRestHours}h
                            </span>
                          ) : (
                            <span className="text-ink-secondary">
                              {metrics.minRestHours === null
                                ? 'Livre'
                                : formatRestDuration(metrics.minRestHours)}
                            </span>
                          )}
                        </div>

                        {personTags.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {personTags.map((tag) => (
                              <ImpedimentTagBadge key={tag.id} tag={tag} compact />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Tablet & Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs text-ink-muted">
                        <th className="py-2 pr-2 font-medium w-8">#</th>
                        <th className="py-2 pr-3 font-medium">Militar</th>
                        <th className="py-2 pr-3 font-medium text-right">Folga Branca</th>
                        <th className="py-2 font-medium text-right">Interstício</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {brancaQueue.map(({ person, metrics }, idx) => {
                        const inIntersticio =
                          metrics.minRestHours !== null &&
                          metrics.minRestHours < data.config.defaultIntersticioHours;
                        const personTags = person.impedimentTagIds
                          .map((id) => tagMap.get(id))
                          .filter((t): t is NonNullable<typeof t> => Boolean(t));

                        return (
                          <tr key={person.id} className="hover:bg-canvas/70">
                            <td className="py-2.5 pr-2 font-mono text-xs text-ink-muted tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 pr-3">
                              <span className="font-medium text-ink">
                                {person.rank} {person.warName}
                              </span>
                              <span className="ml-2 text-xs text-ink-muted font-mono tabular-nums">
                                Nº {person.number} · {person.platoon}
                              </span>
                              {personTags.length > 0 && (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {personTags.map((tag) => (
                                    <ImpedimentTagBadge key={tag.id} tag={tag} compact />
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                              {metrics.folgaBrancaDays === null ? (
                                <span className="font-semibold text-olive">Nunca serviu</span>
                              ) : (
                                <span className="font-semibold text-ink">
                                  {metrics.folgaBrancaDays}d
                                </span>
                              )}
                              {metrics.lastBrancaDate && (
                                <span className="block text-[11px] text-ink-muted">
                                  Últ. {formatDateBR(metrics.lastBrancaDate)}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                              {inIntersticio ? (
                                <span className="text-alerta font-medium">
                                  Interstício · {metrics.minRestHours}h
                                </span>
                              ) : (
                                <span className="text-ink-secondary">
                                  {metrics.minRestHours === null
                                    ? 'Livre'
                                    : formatRestDuration(metrics.minRestHours)}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Escala Vermelha Queue */}
          <div className="p-4 sm:p-5 min-w-0">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="min-w-0">
                <span className="text-sm font-display font-semibold text-vermelha">
                  Escala Vermelha
                </span>
                <p className="text-[11px] text-ink-muted">Finais de semana e feriados</p>
              </div>
              <span className="text-xs font-mono text-ink-muted tabular-nums whitespace-nowrap shrink-0">
                {vermelhaQueue.length} primeiros
              </span>
            </div>

            {vermelhaQueue.length === 0 ? (
              <p className="text-sm text-ink-muted py-6 text-center">
                Nenhum militar apto encontrado para este filtro.
              </p>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="md:hidden space-y-2.5">
                  {vermelhaQueue.map(({ person, metrics }, idx) => {
                    const inIntersticio =
                      metrics.minRestHours !== null &&
                      metrics.minRestHours < data.config.defaultIntersticioHours;
                    const personTags = person.impedimentTagIds
                      .map((id) => tagMap.get(id))
                      .filter((t): t is NonNullable<typeof t> => Boolean(t));

                    return (
                      <div
                        key={person.id}
                        className="rounded-md border border-line bg-canvas/50 p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded bg-surface border border-line font-mono text-xs font-semibold text-ink-muted tabular-nums">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-ink truncate">
                                {person.rank} {person.warName}
                              </p>
                              <p className="text-xs text-ink-muted font-mono tabular-nums">
                                Nº {person.number} · {person.platoon}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0 font-mono tabular-nums">
                            {metrics.folgaVermelhaDays === null ? (
                              <span className="text-xs font-semibold text-vermelha">
                                Nunca serviu
                              </span>
                            ) : (
                              <span className="text-sm font-bold text-ink">
                                {metrics.folgaVermelhaDays}d
                              </span>
                            )}
                            <span className="block text-[10px] text-ink-muted">
                              Folga Vermelha
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-1.5 border-t border-line/60 text-[11px] font-mono tabular-nums">
                          <span className="text-ink-muted">
                            {metrics.lastVermelhaDate
                              ? `Últ. ${formatDateBR(metrics.lastVermelhaDate)}`
                              : 'Sem serviço anterior'}
                          </span>
                          {inIntersticio ? (
                            <span className="text-alerta font-medium">
                              Interstício · {metrics.minRestHours}h
                            </span>
                          ) : (
                            <span className="text-ink-secondary">
                              {metrics.minRestHours === null
                                ? 'Livre'
                                : formatRestDuration(metrics.minRestHours)}
                            </span>
                          )}
                        </div>

                        {personTags.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {personTags.map((tag) => (
                              <ImpedimentTagBadge key={tag.id} tag={tag} compact />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Tablet & Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs text-ink-muted">
                        <th className="py-2 pr-2 font-medium w-8">#</th>
                        <th className="py-2 pr-3 font-medium">Militar</th>
                        <th className="py-2 pr-3 font-medium text-right">Folga Vermelha</th>
                        <th className="py-2 font-medium text-right">Interstício</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {vermelhaQueue.map(({ person, metrics }, idx) => {
                        const inIntersticio =
                          metrics.minRestHours !== null &&
                          metrics.minRestHours < data.config.defaultIntersticioHours;
                        const personTags = person.impedimentTagIds
                          .map((id) => tagMap.get(id))
                          .filter((t): t is NonNullable<typeof t> => Boolean(t));

                        return (
                          <tr key={person.id} className="hover:bg-canvas/70">
                            <td className="py-2.5 pr-2 font-mono text-xs text-ink-muted tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 pr-3">
                              <span className="font-medium text-ink">
                                {person.rank} {person.warName}
                              </span>
                              <span className="ml-2 text-xs text-ink-muted font-mono tabular-nums">
                                Nº {person.number} · {person.platoon}
                              </span>
                              {personTags.length > 0 && (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {personTags.map((tag) => (
                                    <ImpedimentTagBadge key={tag.id} tag={tag} compact />
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                              {metrics.folgaVermelhaDays === null ? (
                                <span className="font-semibold text-vermelha">Nunca serviu</span>
                              ) : (
                                <span className="font-semibold text-ink">
                                  {metrics.folgaVermelhaDays}d
                                </span>
                              )}
                              {metrics.lastVermelhaDate && (
                                <span className="block text-[11px] text-ink-muted">
                                  Últ. {formatDateBR(metrics.lastVermelhaDate)}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                              {inIntersticio ? (
                                <span className="text-alerta font-medium">
                                  Interstício · {metrics.minRestHours}h
                                </span>
                              ) : (
                                <span className="text-ink-secondary">
                                  {metrics.minRestHours === null
                                    ? 'Livre'
                                    : formatRestDuration(metrics.minRestHours)}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Bottom 2-column split: Currently Inapto with tags + Latest Saved Roster */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 items-stretch">
        {/* Inaptos / Impedimentos */}
        <section className="bg-surface border border-line rounded-md flex flex-col min-w-0">
          <div className="px-4 sm:px-5 py-4 border-b border-line flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <UserX className="h-4 w-4 text-vermelha shrink-0" />
                <h2 className="text-sm font-display font-semibold text-ink">
                  Militares Impedidos
                </h2>
                <span className="px-1.5 py-0.5 rounded bg-vermelha-soft text-vermelha text-[11px] font-mono font-semibold tabular-nums">
                  {inaptoList.length}
                </span>
              </div>
              <p className="text-xs text-ink-muted mt-0.5">
                Afastados ou com restrição ativa no efetivo.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('personnel')}
              className="inline-flex items-center min-h-[40px] lg:min-h-0 px-2.5 py-1.5 lg:px-0 lg:py-0 rounded-md lg:rounded-none border border-line lg:border-0 bg-canvas/50 lg:bg-transparent text-xs font-medium text-olive hover:underline whitespace-nowrap shrink-0"
            >
              Ver todos
            </button>
          </div>

          <div className="p-4 sm:p-5 flex-1">
            {inaptoList.length === 0 ? (
              <div className="py-8 text-center">
                <UserCheck className="h-7 w-7 text-olive mx-auto mb-2" />
                <p className="text-sm font-medium text-ink">Efetivo 100% pronto</p>
                <p className="text-xs text-ink-muted mt-1">
                  Nenhum militar está impedido para a escala no momento.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {inaptoList.map((person) => {
                  const tags = person.impedimentTagIds
                    .map((id) => tagMap.get(id))
                    .filter((t): t is NonNullable<typeof t> => Boolean(t));
                  const m = metricsMap[person.id];
                  const readiness = getPersonReadinessMode(person, data.tags, allKnownPostNames);

                  return (
                    <li key={person.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex flex-col sm:flex-row md:flex-col xl:flex-row sm:items-start justify-between gap-2.5">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink break-words">
                            {person.rank} {person.warName}{' '}
                            <span className="text-xs text-ink-muted font-mono tabular-nums font-normal">
                              · Nº {person.number} · {person.platoon}
                            </span>
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {tags.length > 0 ? (
                              tags.map((tag) => (
                                <ImpedimentTagBadge key={tag.id} tag={tag} compact />
                              ))
                            ) : (
                              <span className="text-xs text-vermelha">Sem etiqueta informada</span>
                            )}
                            {person.returnDate && (
                              <span
                                className={`text-xs font-mono tabular-nums ${
                                  m?.isReturnDatePassed
                                    ? 'text-alerta font-semibold'
                                    : 'text-ink-muted'
                                }`}
                              >
                                · Retorno {formatDateBR(person.returnDate)}
                                {m?.isReturnDatePassed ? ' · Vencido' : ''}
                              </span>
                            )}
                          </div>
                          {readiness.mode === 'partial' && (
                            <p className="mt-1 text-[11px] text-ink-secondary break-words">
                              <span className="text-olive font-medium">
                                Apto: {readiness.allowedPosts.join(', ')}
                              </span>
                              {readiness.blockedPosts.length > 0 && (
                                <>
                                  {' · '}
                                  <span className="text-vermelha">
                                    Inapto: {readiness.blockedPosts.join(', ')}
                                  </span>
                                </>
                              )}
                            </p>
                          )}
                          {person.impedimentNote && (
                            <p className="mt-1 text-xs text-ink-secondary break-words">
                              {person.impedimentNote}
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onMarkApto(person.id)}
                          className="inline-flex items-center justify-center px-3 py-1.5 min-h-[40px] lg:min-h-[32px] text-xs font-medium border border-line rounded-md text-ink-secondary hover:text-olive hover:border-olive transition-colors whitespace-nowrap shrink-0 self-start"
                        >
                          Tornar Apto
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Latest Confirmed Roster */}
        <section className="bg-surface border border-line rounded-md flex flex-col min-w-0">
          <div className="px-4 sm:px-5 py-4 border-b border-line flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-olive shrink-0" />
                <h2 className="text-sm font-display font-semibold text-ink">
                  Última Escala Confirmada
                </h2>
              </div>
              <p className="text-xs text-ink-muted mt-0.5">
                Resumo da escala mais recente salva no histórico.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center min-h-[40px] lg:min-h-0 px-2.5 py-1.5 lg:px-0 lg:py-0 rounded-md lg:rounded-none border border-line lg:border-0 bg-canvas/50 lg:bg-transparent text-xs font-medium text-olive hover:underline whitespace-nowrap shrink-0"
            >
              Ver histórico
            </button>
          </div>

          <div className="p-4 sm:p-5 flex-1">
            {!latestRoster ? (
              <div className="py-8 text-center">
                <CheckCircle2 className="h-7 w-7 text-ink-muted mx-auto mb-2" />
                <p className="text-sm font-medium text-ink">Nenhuma escala registrada</p>
                <p className="text-xs text-ink-muted mt-1">
                  Monte e confirme a primeira escala diária para iniciar o controle de folgas.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenBuilderForDate(today)}
                  className="mt-4 inline-flex items-center justify-center px-4 py-2 min-h-[42px] lg:min-h-0 text-xs font-medium bg-olive text-white rounded-md hover:bg-olive-hover transition-colors"
                >
                  Montar Primeira Escala
                </button>
              </div>
            ) : (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink font-mono tabular-nums">
                      {formatDateBR(latestRoster.date)}
                    </p>
                    <p className="text-xs text-ink-secondary mt-0.5 break-words">
                      <span
                        className={
                          latestRoster.scaleType === 'vermelha'
                            ? 'text-vermelha font-semibold'
                            : 'text-ink font-medium'
                        }
                      >
                        {latestRoster.scaleType === 'vermelha'
                          ? 'Escala Vermelha'
                          : 'Escala Branca'}
                      </span>
                      {' · '}Interstício {latestRoster.intersticioHours}h
                      {latestRoster.isHoliday && latestRoster.holidayName
                        ? ` · ${latestRoster.holidayName}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenBuilderForDate(latestRoster.date)}
                    className="inline-flex items-center justify-center px-3 py-1.5 min-h-[40px] lg:min-h-[32px] text-xs font-medium border border-line rounded-md text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0"
                  >
                    Editar Escala
                  </button>
                </div>

                <div className="mt-3 space-y-2.5">
                  {latestRoster.posts.map((post) => {
                    const assignedNames = post.slots
                      .map((s) => (s.militaryId ? personMap.get(s.militaryId) : null))
                      .filter((p): p is NonNullable<typeof p> => Boolean(p))
                      .map((p) => `${p.rank} ${p.warName}`);

                    return (
                      <div
                        key={post.id}
                        className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 text-xs py-1.5 border-b border-line/60 last:border-b-0"
                      >
                        <span className="font-semibold text-ink min-w-0 break-words sm:max-w-[52%]">
                          {post.name}
                        </span>
                        <span className="text-ink-secondary sm:text-right min-w-0 break-words">
                          {assignedNames.length > 0
                            ? assignedNames.join(', ')
                            : 'Sem militar escalado'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
