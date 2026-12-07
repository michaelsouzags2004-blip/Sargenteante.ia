import {
  ArrowLeftRight,
  BarChart3,
  Calendar,
  Copy,
  FileText,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { AppData, DailyRoster } from '../types/roster';
import { addDaysISO, formatDateBR, formatWeekdayBR, todayISO } from '../utils/date';
import { computeAllMetrics, getRankOrder } from '../utils/risgEngine';
import { copyTextToClipboard, formatRosterForWhatsApp } from '../utils/whatsappFormatter';
import { DocxExportModal } from './DocxExportModal';

interface HistoryViewProps {
  data: AppData;
  onEditRoster: (date: string) => void;
  onSaveRoster?: (roster: DailyRoster) => void;
  onDeleteRoster: (date: string) => void;
  onNotify: (message: string, tone?: 'success' | 'warning') => void;
}

type EquityPeriod = 'all' | '30d' | 'month' | 'year';

export function HistoryView({
  data,
  onEditRoster,
  onSaveRoster,
  onDeleteRoster,
  onNotify,
}: HistoryViewProps) {
  const [activeTab, setActiveTab] = useState<'rosters' | 'by_post' | 'equity'>('rosters');
  const [search, setSearch] = useState('');
  const [scaleFilter, setScaleFilter] = useState<'all' | 'branca' | 'vermelha'>('all');
  const [postFilter, setPostFilter] = useState<string>('ALL');
  const [equityPeriod, setEquityPeriod] = useState<EquityPeriod>('all');
  const [excludeInaptoFromAvg, setExcludeInaptoFromAvg] = useState<boolean>(true);
  const [confirmDeleteDate, setConfirmDeleteDate] = useState<string | null>(null);
  const [exportingRoster, setExportingRoster] = useState<DailyRoster | null>(null);

  const personMap = useMemo(
    () => new Map(data.personnel.map((p) => [p.id, p])),
    [data.personnel]
  );

  // Collect every unique post name ever used across templates and saved rosters
  const allPostNames = useMemo(() => {
    const names = new Set<string>();
    for (const tpl of data.postTemplates) names.add(tpl.name);
    for (const r of data.rosters) {
      for (const p of r.posts) names.add(p.name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [data.postTemplates, data.rosters]);

  const filteredRosters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.rosters]
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter((roster) => {
        if (scaleFilter !== 'all' && roster.scaleType !== scaleFilter) return false;
        if (postFilter !== 'ALL' && !roster.posts.some((p) => p.name === postFilter)) {
          return false;
        }
        if (q) {
          const dateMatch = formatDateBR(roster.date).includes(q);
          const holidayMatch = (roster.holidayName || '').toLowerCase().includes(q);
          const postOrPersonMatch = roster.posts.some((post) => {
            if (post.name.toLowerCase().includes(q)) return true;
            return post.slots.some((slot) => {
              if (!slot.militaryId) return false;
              const p = personMap.get(slot.militaryId);
              if (!p) return false;
              return (
                p.warName.toLowerCase().includes(q) ||
                p.number.toLowerCase().includes(q) ||
                p.rank.toLowerCase().includes(q)
              );
            });
          });
          if (!dateMatch && !holidayMatch && !postOrPersonMatch) return false;
        }
        return true;
      });
  }, [data.rosters, scaleFilter, postFilter, search, personMap]);

  // Metrics for "Quem já tirou cada posto" ledger
  const metricsMap = useMemo(
    () => computeAllMetrics(data.personnel, data.rosters, todayISO()),
    [data.personnel, data.rosters]
  );

  const postLedgerRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.personnel
      .filter((p) => p.active)
      .map((person) => {
        const m = metricsMap[person.id];
        const countForSelected =
          postFilter === 'ALL'
            ? m?.totalDuties || 0
            : m?.postCounts[postFilter] || 0;
        const lastDateForSelected =
          postFilter === 'ALL'
            ? m?.lastAnyDutyDate || null
            : m?.lastPostDates[postFilter] || null;
        return {
          person,
          metrics: m,
          countForSelected,
          lastDateForSelected,
        };
      })
      .filter(({ person }) => {
        if (!q) return true;
        return (
          person.warName.toLowerCase().includes(q) ||
          person.number.toLowerCase().includes(q) ||
          person.rank.toLowerCase().includes(q) ||
          person.platoon.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (b.countForSelected !== a.countForSelected) {
          return b.countForSelected - a.countForSelected;
        }
        return (
          getRankOrder(a.person.rank, data.config.ranks) -
          getRankOrder(b.person.rank, data.config.ranks)
        );
      });
  }, [data.personnel, data.config.ranks, metricsMap, postFilter, search]);

  // Equity Analytics for Cmt Cia
  const equityData = useMemo(() => {
    const today = todayISO();
    const minDate =
      equityPeriod === '30d'
        ? addDaysISO(today, -30)
        : equityPeriod === 'month'
        ? `${today.slice(0, 7)}-01`
        : equityPeriod === 'year'
        ? `${today.slice(0, 4)}-01-01`
        : '';

    const periodRosters = minDate
      ? data.rosters.filter((r) => r.date >= minDate)
      : data.rosters;

    const countsById = new Map<string, { branca: number; vermelha: number; total: number }>();
    for (const r of periodRosters) {
      for (const p of r.posts) {
        for (const s of p.slots) {
          if (!s.militaryId) continue;
          const entry = countsById.get(s.militaryId) || { branca: 0, vermelha: 0, total: 0 };
          if (r.scaleType === 'vermelha') entry.vermelha += 1;
          else entry.branca += 1;
          entry.total += 1;
          countsById.set(s.militaryId, entry);
        }
      }
    }

    const q = search.trim().toLowerCase();
    const active = data.personnel.filter((p) => p.active);
    const allRows = active.map((person) => {
      const c = countsById.get(person.id) || { branca: 0, vermelha: 0, total: 0 };
      return { person, ...c };
    });

    const statsBase = excludeInaptoFromAvg
      ? allRows.filter((r) => r.person.status === 'apto')
      : allRows;
    const totalDutiesSum = statsBase.reduce((acc, r) => acc + r.total, 0);
    const avg = statsBase.length > 0 ? totalDutiesSum / statsBase.length : 0;
    const maxTotal = statsBase.reduce((m, r) => Math.max(m, r.total), 0);
    const minTotal =
      statsBase.length > 0 ? statsBase.reduce((m, r) => Math.min(m, r.total), Infinity) : 0;
    const spread = maxTotal - (minTotal === Infinity ? 0 : minTotal);
    const globalMax = allRows.reduce((m, r) => Math.max(m, r.total), 0);

    const filteredRows = allRows
      .filter(({ person }) => {
        if (!q) return true;
        return (
          person.warName.toLowerCase().includes(q) ||
          person.number.toLowerCase().includes(q) ||
          person.rank.toLowerCase().includes(q) ||
          person.platoon.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (b.total !== a.total) return b.total - a.total;
        if (b.vermelha !== a.vermelha) return b.vermelha - a.vermelha;
        return a.person.warName.localeCompare(b.person.warName, 'pt-BR');
      });

    return {
      rows: filteredRows,
      rosterCount: periodRosters.length,
      baseCount: statsBase.length,
      avg,
      maxTotal,
      globalMax,
      minTotal: minTotal === Infinity ? 0 : minTotal,
      spread,
    };
  }, [data.personnel, data.rosters, equityPeriod, excludeInaptoFromAvg, search]);

  const handleCopyRosterWhatsApp = async (roster: DailyRoster) => {
    const text = formatRosterForWhatsApp(roster, data.personnel, data.config);
    const ok = await copyTextToClipboard(text);
    if (ok) {
      onNotify(`Escala de ${formatDateBR(roster.date)} copiada para o WhatsApp.`);
    } else {
      onNotify('Não foi possível copiar para a área de transferência.', 'warning');
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-line">
        <div className="min-w-0">
          <p className="text-xs text-ink-muted font-mono tabular-nums">
            {data.rosters.length}{' '}
            {data.rosters.length === 1 ? 'escala confirmada' : 'escalas confirmadas'} no arquivo local
          </p>
          <h1 className="text-2xl font-display font-bold tracking-tight text-ink mt-1">
            Histórico de Serviços
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Consulte escalas confirmadas, acompanhe o registro por posto e avalie o equilíbrio da distribuição.
          </p>
        </div>

        <div className="grid grid-cols-3 sm:inline-flex items-center p-1 bg-surface-muted rounded-md border border-line w-full sm:w-auto shrink-0 gap-1 sm:gap-0">
          <button
            type="button"
            onClick={() => setActiveTab('rosters')}
            className={`min-h-[42px] lg:min-h-[34px] px-2 sm:px-3 py-1.5 text-xs font-semibold rounded transition-colors inline-flex items-center justify-center min-w-0 whitespace-nowrap ${
              activeTab === 'rosters'
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <span className="sm:hidden">Escalas</span>
            <span className="hidden sm:inline">Escalas Confirmadas</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('by_post')}
            className={`min-h-[42px] lg:min-h-[34px] px-2 sm:px-3 py-1.5 text-xs font-semibold rounded transition-colors inline-flex items-center justify-center min-w-0 whitespace-nowrap ${
              activeTab === 'by_post'
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Por Posto
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('equity')}
            className={`min-h-[42px] lg:min-h-[34px] px-2 sm:px-3 py-1.5 text-xs font-semibold rounded transition-colors inline-flex items-center justify-center gap-1.5 min-w-0 whitespace-nowrap ${
              activeTab === 'equity'
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5 shrink-0" />
            <span className="sm:hidden">Balanço</span>
            <span className="hidden sm:inline">Balanço da Escala</span>
          </button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="bg-surface border border-line rounded-md p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative w-full md:max-w-sm">
          <Search className="h-4 w-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              activeTab === 'rosters'
                ? 'Buscar por militar, posto ou data...'
                : 'Buscar militar por nome, número ou graduação...'
            }
            className="w-full min-h-[42px] lg:min-h-[38px] pl-9 pr-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 w-full lg:w-auto">
          {activeTab === 'rosters' && (
            <select
              value={scaleFilter}
              onChange={(e) => setScaleFilter(e.target.value as 'all' | 'branca' | 'vermelha')}
              className="w-full sm:w-auto min-h-[42px] lg:min-h-[38px] text-base sm:text-sm bg-surface border border-line rounded-md px-3 py-2 text-ink focus:outline-none focus:border-olive"
            >
              <option value="all">Todas as escalas</option>
              <option value="branca">Somente Escala Branca</option>
              <option value="vermelha">Somente Escala Vermelha</option>
            </select>
          )}

          {activeTab !== 'equity' && (
            <select
              value={postFilter}
              onChange={(e) => setPostFilter(e.target.value)}
              className="w-full sm:w-auto min-h-[42px] lg:min-h-[38px] text-base sm:text-sm bg-surface border border-line rounded-md px-3 py-2 text-ink focus:outline-none focus:border-olive"
            >
              <option value="ALL">Todos os postos</option>
              {allPostNames.map((name) => (
                <option key={name} value={name}>
                  Posto: {name}
                </option>
              ))}
            </select>
          )}

          {activeTab === 'equity' && (
            <>
              <label className="inline-flex items-center gap-2 min-h-[40px] lg:min-h-0 text-xs text-ink-secondary cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={excludeInaptoFromAvg}
                  onChange={(e) => setExcludeInaptoFromAvg(e.target.checked)}
                  className="h-4 w-4 rounded border-line-strong text-olive focus:ring-olive shrink-0"
                />
                <span>Desconsiderar inaptos na média</span>
              </label>

              <select
                value={equityPeriod}
                onChange={(e) => setEquityPeriod(e.target.value as EquityPeriod)}
                className="w-full sm:w-auto min-h-[42px] lg:min-h-[38px] text-base sm:text-sm bg-surface border border-line rounded-md px-3 py-2 text-ink focus:outline-none focus:border-olive"
              >
                <option value="all">Todo o período registrado</option>
                <option value="30d">Últimos 30 dias</option>
                <option value="month">Este mês</option>
                <option value="year">Este ano</option>
              </select>
            </>
          )}
        </div>
      </div>

      {/* Tab 1: Chronological Saved Rosters */}
      {activeTab === 'rosters' && (
        <div className="space-y-4">
          {filteredRosters.length === 0 ? (
            <div className="bg-surface border border-line rounded-md p-8 sm:p-10 text-center">
              <Calendar className="h-7 w-7 text-ink-muted mx-auto mb-2" />
              <p className="text-sm font-medium text-ink">Nenhuma escala encontrada</p>
              <p className="text-xs text-ink-muted mt-1">
                Ajuste os filtros ou confirme uma nova escala diária na seção Escala de Serviço.
              </p>
            </div>
          ) : (
            filteredRosters.map((roster) => {
              const totalSlots = roster.posts.reduce((acc, p) => acc + p.slots.length, 0);
              const filledSlots = roster.posts.reduce(
                (acc, p) => acc + p.slots.filter((s) => Boolean(s.militaryId)).length,
                0
              );

              return (
                <article
                  key={roster.id}
                  className="bg-surface border border-line rounded-md overflow-hidden"
                >
                  <div className="px-4 sm:px-5 py-3.5 bg-canvas/70 border-b border-line flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <h2 className="text-sm font-display font-bold text-ink font-mono tabular-nums">
                          {formatDateBR(roster.date)}
                        </h2>
                        <span className="text-xs text-ink-secondary">
                          {formatWeekdayBR(roster.date)}
                        </span>
                        <span className="text-xs text-ink-muted">·</span>
                        <span
                          className={`text-xs font-semibold ${
                            roster.scaleType === 'vermelha' ? 'text-vermelha' : 'text-ink'
                          }`}
                        >
                          {roster.scaleType === 'vermelha' ? 'Escala Vermelha' : 'Escala Branca'}
                        </span>
                        {roster.isHoliday && (
                          <span className="text-xs text-vermelha">
                            · Feriado{roster.holidayName ? `: ${roster.holidayName}` : ''}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink-muted mt-0.5 font-mono tabular-nums">
                        Interstício {roster.intersticioHours}h · {filledSlots}/{totalSlots} vagas preenchidas
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyRosterWhatsApp(roster)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[40px] lg:min-h-[32px] text-xs font-medium border border-line bg-surface text-ink hover:border-olive hover:text-olive rounded-md transition-colors whitespace-nowrap"
                        title="Copiar escala para WhatsApp"
                      >
                        <Copy className="h-3.5 w-3.5 shrink-0" />
                        <span>WhatsApp</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setExportingRoster(roster)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[40px] lg:min-h-[32px] text-xs font-medium border border-line bg-surface text-ink hover:border-olive hover:text-olive rounded-md transition-colors whitespace-nowrap"
                        title="Exportar Aditamento em Word ou PDF"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        <span>Aditamento</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onEditRoster(roster.date)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[40px] lg:min-h-[32px] text-xs font-medium border border-line bg-surface text-ink hover:border-olive hover:text-olive rounded-md transition-colors whitespace-nowrap"
                      >
                        <Pencil className="h-3.5 w-3.5 shrink-0" />
                        <span>Editar</span>
                      </button>

                      {confirmDeleteDate === roster.date ? (
                        <div className="col-span-2 sm:col-span-1 inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteRoster(roster.date);
                              setConfirmDeleteDate(null);
                              onNotify(
                                `Escala de ${formatDateBR(roster.date)} removida. Folgas recalculadas.`
                              );
                            }}
                            className="flex-1 sm:flex-initial inline-flex items-center justify-center px-3 py-1.5 min-h-[40px] lg:min-h-[32px] text-xs font-medium bg-vermelha text-white rounded-md whitespace-nowrap"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteDate(null)}
                            className="flex-1 sm:flex-initial inline-flex items-center justify-center px-3 py-1.5 min-h-[40px] lg:min-h-[32px] text-xs border border-line bg-surface rounded-md text-ink-secondary hover:text-ink whitespace-nowrap"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDate(roster.date)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 sm:px-2 min-h-[40px] sm:min-w-[40px] lg:min-h-[32px] lg:min-w-[32px] border border-line sm:border-transparent bg-surface sm:bg-transparent text-xs font-medium text-ink-secondary sm:text-ink-muted hover:text-vermelha hover:border-vermelha-line rounded-md transition-colors whitespace-nowrap"
                          title="Excluir escala do histórico"
                          aria-label={`Excluir escala de ${formatDateBR(roster.date)}`}
                        >
                          <Trash2 className="h-4 w-4 shrink-0" />
                          <span className="sm:hidden">Excluir</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="px-4 sm:px-5 py-3 divide-y divide-line/70">
                    {roster.posts
                      .filter((p) => postFilter === 'ALL' || p.name === postFilter)
                      .map((post) => {
                        const members = post.slots.map((s) =>
                          s.militaryId ? personMap.get(s.militaryId) || null : null
                        );
                        return (
                          <div
                            key={post.id}
                            className="py-2.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1.5 sm:gap-3 text-xs"
                          >
                            <span className="font-semibold text-ink min-w-0 break-words sm:max-w-[45%]">
                              {post.name}{' '}
                              <span className="font-mono font-normal text-ink-muted">
                                · {post.slots.length} {post.slots.length === 1 ? 'vaga' : 'vagas'}
                              </span>
                            </span>
                            <div className="flex flex-wrap sm:justify-end gap-x-3 gap-y-1 text-ink-secondary min-w-0">
                              {members.map((m, idx) =>
                                m ? (
                                  <span key={`${post.id}-${idx}`} className="text-ink">
                                    {m.rank} <strong>{m.warName}</strong>{' '}
                                    <span className="font-mono text-ink-muted">· Nº {m.number}</span>
                                  </span>
                                ) : (
                                  <span
                                    key={`${post.id}-${idx}`}
                                    className="text-alerta italic"
                                  >
                                    Vaga descoberta
                                  </span>
                                )
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>

                  {roster.swaps && roster.swaps.length > 0 && (
                    <div className="px-4 sm:px-5 py-2.5 bg-canvas/35 border-t border-line text-xs space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-ink">
                        <ArrowLeftRight className="h-3.5 w-3.5 text-olive shrink-0" />
                        <span>Permutas e Substituições</span>
                        <span className="px-1.5 py-0.5 rounded bg-surface-muted text-ink-secondary text-[11px] font-mono tabular-nums">
                          {roster.swaps.length}
                        </span>
                      </div>
                      {roster.swaps.map((sw) => {
                        const orig = personMap.get(sw.originalMilitaryId);
                        const repl = personMap.get(sw.replacementMilitaryId);
                        return (
                          <p key={sw.id} className="text-ink-secondary break-words">
                            • <strong>{sw.type === 'permuta' ? 'Permuta' : 'Substituição'}</strong> · {sw.postName}:{' '}
                            {orig ? `${orig.number} ${orig.warName}` : sw.originalMilitaryId} →{' '}
                            <strong className="text-ink">
                              {repl ? `${repl.number} ${repl.warName}` : sw.replacementMilitaryId}
                            </strong>
                            {sw.reason ? ` — ${sw.reason}` : ''}
                          </p>
                        );
                      })}
                    </div>
                  )}

                  {roster.notes && (
                    <div className="px-4 sm:px-5 py-2.5 bg-canvas/50 border-t border-line text-xs text-ink-secondary break-words">
                      <strong>Observações:</strong> {roster.notes}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Tab 2: Ledger of Who Pulled Each Post */}
      {activeTab === 'by_post' && (
        <div className="bg-surface border border-line rounded-md overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 bg-canvas/70 border-b border-line flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-display font-semibold text-ink">
                {postFilter === 'ALL'
                  ? 'Serviços por Militar'
                  : `Serviços no Posto — ${postFilter}`}
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Total de serviços cumpridos e detalhamento por posto de cada militar.
              </p>
            </div>
            <span className="text-xs font-mono text-ink-muted tabular-nums whitespace-nowrap shrink-0">
              {postLedgerRows.length} {postLedgerRows.length === 1 ? 'militar' : 'militares'}
            </span>
          </div>

          {postLedgerRows.length === 0 ? (
            <div className="p-8 text-center text-sm text-ink-muted">
              Nenhum militar encontrado para o filtro aplicado.
            </div>
          ) : (
            <>
              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-line">
                {postLedgerRows.map(({ person, metrics, countForSelected, lastDateForSelected }) => {
                  const postEntries = Object.entries(metrics?.postCounts || {}).sort(
                    (a, b) => b[1] - a[1]
                  );

                  return (
                    <div key={person.id} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-ink truncate">
                            {person.rank} {person.warName}
                          </p>
                          <p className="text-xs font-mono text-ink-muted tabular-nums">
                            Nº {person.number} · {person.platoon}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p
                            className={`font-mono text-sm font-bold tabular-nums ${
                              countForSelected > 0 ? 'text-ink' : 'text-ink-muted'
                            }`}
                          >
                            {countForSelected}x
                          </p>
                          <p className="text-[10px] text-ink-muted">
                            {postFilter === 'ALL' ? 'Total serviços' : 'No posto'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-ink-secondary bg-canvas/60 border border-line/70 rounded px-2.5 py-1.5">
                        <span>Última: {formatDateBR(lastDateForSelected)}</span>
                        <span>
                          <span className="text-ink font-medium">{metrics?.totalBranca || 0}B</span>
                          <span className="mx-1 text-line-strong">/</span>
                          <span className="text-vermelha font-medium">
                            {metrics?.totalVermelha || 0}V
                          </span>
                        </span>
                      </div>

                      <div className="text-xs text-ink-secondary">
                        {postEntries.length === 0 ? (
                          <span className="text-ink-muted">Nenhum serviço registrado</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {postEntries.map(([pName, cnt]) => (
                              <span
                                key={pName}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-canvas border border-line max-w-full"
                              >
                                <span
                                  className={`truncate ${
                                    postFilter === pName ? 'font-semibold text-olive' : 'text-ink'
                                  }`}
                                >
                                  {pName}
                                </span>
                                <span className="font-mono text-ink-muted shrink-0">· {cnt}x</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Tablet & Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs text-ink-muted">
                      <th className="px-4 py-3 font-medium">Militar</th>
                      <th className="px-4 py-3 font-medium text-right">
                        {postFilter === 'ALL' ? 'Total de Serviços' : `Vezes em ${postFilter}`}
                      </th>
                      <th className="px-4 py-3 font-medium text-right">Última Data</th>
                      <th className="px-4 py-3 font-medium text-right">Branca / Vermelha</th>
                      <th className="px-4 py-3 font-medium">Detalhamento por Posto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {postLedgerRows.map(
                      ({ person, metrics, countForSelected, lastDateForSelected }) => {
                        const postEntries = Object.entries(metrics?.postCounts || {}).sort(
                          (a, b) => b[1] - a[1]
                        );

                        return (
                          <tr key={person.id} className="hover:bg-canvas/60">
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className="font-semibold text-ink">
                                {person.rank} {person.warName}
                              </span>
                              <span className="ml-2 text-xs font-mono text-ink-muted tabular-nums">
                                Nº {person.number} · {person.platoon}
                              </span>
                            </td>

                            <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                              <span className={countForSelected > 0 ? 'text-ink' : 'text-ink-muted'}>
                                {countForSelected}x
                              </span>
                            </td>

                            <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-ink-secondary whitespace-nowrap">
                              {formatDateBR(lastDateForSelected)}
                            </td>

                            <td className="px-4 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                              <span className="text-ink">{metrics?.totalBranca || 0}B</span>
                              <span className="mx-1 text-line-strong">/</span>
                              <span className="text-vermelha">{metrics?.totalVermelha || 0}V</span>
                            </td>

                            <td className="px-4 py-3 text-xs text-ink-secondary">
                              {postEntries.length === 0 ? (
                                <span className="text-ink-muted">Nenhum serviço registrado</span>
                              ) : (
                                <div className="flex flex-wrap gap-1.5">
                                  {postEntries.map(([pName, cnt]) => (
                                    <span
                                      key={pName}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-canvas border border-line whitespace-nowrap"
                                    >
                                      <span
                                        className={
                                          postFilter === pName
                                            ? 'font-semibold text-olive'
                                            : 'text-ink'
                                        }
                                      >
                                        {pName}
                                      </span>
                                      <span className="font-mono text-ink-muted">· {cnt}x</span>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      }
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 3: Balanço da Escala */}
      {activeTab === 'equity' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-surface border border-line rounded-md p-3.5 sm:p-4 min-w-0">
              <p className="text-xs font-medium text-ink-muted">Média da Subunidade</p>
              <p className="text-2xl font-display font-bold font-mono tabular-nums text-ink mt-1">
                {equityData.avg.toFixed(1)}
              </p>
              <p className="text-[11px] text-ink-secondary mt-0.5">
                Serviços por militar · base de {equityData.baseCount}{' '}
                {excludeInaptoFromAvg ? 'aptos' : 'ativos'}
              </p>
            </div>
            <div className="bg-surface border border-line rounded-md p-3.5 sm:p-4 min-w-0">
              <p className="text-xs font-medium text-ink-muted">Maior Carga</p>
              <p className="text-2xl font-display font-bold font-mono tabular-nums text-ink mt-1">
                {equityData.maxTotal}
              </p>
              <p className="text-[11px] text-ink-secondary mt-0.5">
                Maior quantidade de serviços no período
              </p>
            </div>
            <div className="bg-surface border border-line rounded-md p-3.5 sm:p-4 min-w-0">
              <p className="text-xs font-medium text-ink-muted">Menor Carga</p>
              <p className="text-2xl font-display font-bold font-mono tabular-nums text-ink mt-1">
                {equityData.minTotal}
              </p>
              <p className="text-[11px] text-ink-secondary mt-0.5">
                Menor quantidade de serviços no período
              </p>
            </div>
            <div className="bg-surface border border-line rounded-md p-3.5 sm:p-4 min-w-0">
              <p className="text-xs font-medium text-ink-muted">Diferença de Carga</p>
              <p
                className={`text-2xl font-display font-bold font-mono tabular-nums mt-1 ${
                  equityData.spread >= 3 ? 'text-alerta' : 'text-olive'
                }`}
              >
                {equityData.spread}
              </p>
              <p className="text-[11px] text-ink-secondary mt-0.5">
                Entre a maior e a menor carga ·{' '}
                {equityData.spread <= 1
                  ? 'Equilíbrio ideal'
                  : equityData.spread === 2
                  ? 'Dentro do esperado'
                  : 'Conferir sobrecarga'}
              </p>
            </div>
          </div>

          <div className="bg-surface border border-line rounded-md overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 bg-canvas/70 border-b border-line flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-display font-semibold text-ink">
                  Distribuição por Militar
                </h2>
                <p className="text-[11px] text-ink-muted mt-0.5">
                  {equityData.rosterCount}{' '}
                  {equityData.rosterCount === 1 ? 'escala no período' : 'escalas no período'} · Ordenado da maior para a menor carga, com barras proporcionais.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-secondary shrink-0">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-olive inline-block" />
                  Escala Branca
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-vermelha inline-block" />
                  Escala Vermelha
                </span>
              </div>
            </div>

            {equityData.rows.length === 0 ? (
              <div className="p-8 text-center text-sm text-ink-muted">
                Nenhum militar encontrado para o filtro aplicado.
              </div>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="md:hidden divide-y divide-line">
                  {equityData.rows.map(({ person, branca, vermelha, total }) => {
                    const denom = Math.max(1, equityData.globalMax);
                    const brancaPct = (branca / denom) * 100;
                    const vermelhaPct = (vermelha / denom) * 100;
                    const diffFromAvg = total - equityData.avg;

                    let badgeLabel = 'Na média';
                    let badgeClass = 'bg-surface-muted text-ink-secondary';
                    if (person.status === 'inapto') {
                      badgeLabel = 'Impedido';
                      badgeClass = 'bg-vermelha-soft text-vermelha';
                    } else if (equityData.maxTotal > 0 && diffFromAvg >= 1.5) {
                      badgeLabel = 'Acima da média';
                      badgeClass = 'bg-alerta-soft text-alerta';
                    } else if (equityData.maxTotal > 0 && diffFromAvg <= -1.5) {
                      badgeLabel = 'Mais folgado';
                      badgeClass = 'bg-olive-soft text-olive';
                    }

                    return (
                      <div key={person.id} className="p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-ink truncate">
                              {person.rank} {person.warName}
                            </p>
                            <p className="text-xs font-mono text-ink-muted tabular-nums">
                              Nº {person.number} · {person.platoon}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap shrink-0 ${badgeClass}`}
                          >
                            {badgeLabel}
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                            <span className="font-bold text-ink">
                              {total} {total === 1 ? 'serviço' : 'serviços'}
                            </span>
                            <span>
                              <span className="text-ink">{branca}B</span>
                              <span className="mx-1 text-line-strong">/</span>
                              <span className="text-vermelha">{vermelha}V</span>
                            </span>
                          </div>
                          <div className="h-2.5 w-full bg-surface-muted rounded-full overflow-hidden flex">
                            {brancaPct > 0 && (
                              <div
                                className="h-full bg-olive"
                                style={{ width: `${brancaPct}%` }}
                              />
                            )}
                            {vermelhaPct > 0 && (
                              <div
                                className="h-full bg-vermelha"
                                style={{ width: `${vermelhaPct}%` }}
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Tablet & Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs text-ink-muted">
                        <th className="px-4 py-3 font-medium">Militar</th>
                        <th className="px-4 py-3 font-medium text-right">Total</th>
                        <th className="px-4 py-3 font-medium text-right">Branca / Vermelha</th>
                        <th className="px-4 py-3 font-medium w-40 lg:w-64">Proporção</th>
                        <th className="px-4 py-3 font-medium text-right">Situação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {equityData.rows.map(({ person, branca, vermelha, total }) => {
                        const denom = Math.max(1, equityData.globalMax);
                        const brancaPct = (branca / denom) * 100;
                        const vermelhaPct = (vermelha / denom) * 100;
                        const diffFromAvg = total - equityData.avg;

                        let badgeLabel = 'Na média';
                        let badgeClass = 'bg-surface-muted text-ink-secondary';
                        if (person.status === 'inapto') {
                          badgeLabel = 'Impedido';
                          badgeClass = 'bg-vermelha-soft text-vermelha';
                        } else if (equityData.maxTotal > 0 && diffFromAvg >= 1.5) {
                          badgeLabel = 'Acima da média';
                          badgeClass = 'bg-alerta-soft text-alerta';
                        } else if (equityData.maxTotal > 0 && diffFromAvg <= -1.5) {
                          badgeLabel = 'Mais folgado';
                          badgeClass = 'bg-olive-soft text-olive';
                        }

                        return (
                          <tr key={person.id} className="hover:bg-canvas/60">
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              <span className="font-semibold text-ink">
                                {person.rank} {person.warName}
                              </span>
                              <span className="ml-2 text-xs font-mono text-ink-muted tabular-nums">
                                Nº {person.number}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-xs font-bold tabular-nums text-ink">
                              {total}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                              <span className="text-ink">{branca}B</span>
                              <span className="mx-1 text-line-strong">/</span>
                              <span className="text-vermelha">{vermelha}V</span>
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="h-2.5 w-full bg-surface-muted rounded-full overflow-hidden flex">
                                {brancaPct > 0 && (
                                  <div
                                    className="h-full bg-olive"
                                    style={{ width: `${brancaPct}%` }}
                                  />
                                )}
                                {vermelhaPct > 0 && (
                                  <div
                                    className="h-full bg-vermelha"
                                    style={{ width: `${vermelhaPct}%` }}
                                  />
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-medium ${badgeClass}`}
                              >
                                {badgeLabel}
                              </span>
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
      )}

      {exportingRoster && (
        <DocxExportModal
          roster={exportingRoster}
          data={data}
          onClose={() => setExportingRoster(null)}
          onExported={(exportedNr) => {
            if (onSaveRoster && exportingRoster.aditamentoNumber !== exportedNr) {
              onSaveRoster({
                ...exportingRoster,
                aditamentoNumber: exportedNr,
              });
            }
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
