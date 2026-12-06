import {
  FileText,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  AppData,
  ImpedimentTag,
  Personnel,
  ReadinessStatus,
  TagScope,
  TagTone,
} from '../types/roster';
import { formatDateBR, todayISO } from '../utils/date';
import {
  computeAllMetrics,
  getAllRanks,
  getPersonReadinessMode,
  getRankOrder,
} from '../utils/risgEngine';
import { ImpedimentTagBadge } from './ImpedimentTagBadge';

interface PersonnelViewProps {
  data: AppData;
  onUpsertPersonnel: (person: Personnel) => void;
  onDeletePersonnel: (id: string) => void;
  onUpdateReadiness: (
    id: string,
    status: ReadinessStatus,
    tagIds: string[],
    note?: string,
    returnDate?: string
  ) => void;
  onUpsertTag: (tag: ImpedimentTag) => void;
  onNotify: (message: string, tone?: 'success' | 'warning') => void;
}

const TONE_OPTIONS: Array<{ value: TagTone; label: string }> = [
  { value: 'crimson', label: 'Vermelho (Saúde / Baixa)' },
  { value: 'amber', label: 'Âmbar (Restrição / Dispensa)' },
  { value: 'olive', label: 'Verde-oliva (Segmento Masc.)' },
  { value: 'pink', label: 'Rosa (Segmento Fem.)' },
  { value: 'teal', label: 'Verde-água (Cmd / Curso)' },
  { value: 'indigo', label: 'Azul (LE / Missão)' },
  { value: 'slate', label: 'Cinza (CNA / Outros)' },
];

export function PersonnelView({
  data,
  onUpsertPersonnel,
  onDeletePersonnel,
  onUpdateReadiness,
  onUpsertTag,
  onNotify,
}: PersonnelViewProps) {
  const today = todayISO();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'apto' | 'inapto'>('all');
  const [rankFilter, setRankFilter] = useState<string>('ALL');
  const [tagFilter, setTagFilter] = useState<string>('ALL');

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Personnel | null>(null);
  const [readinessTarget, setReadinessTarget] = useState<Personnel | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Personnel | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Person Form State
  const [fNumber, setFNumber] = useState('');
  const [fRank, setFRank] = useState('Sd EV');
  const [fWarName, setFWarName] = useState('');
  const [fFullName, setFFullName] = useState('');
  const [fPlatoon, setFPlatoon] = useState('1º Pel');
  const [fInitialBranca, setFInitialBranca] = useState('');
  const [fInitialVermelha, setFInitialVermelha] = useState('');

  // Readiness / Impediment Modal State
  const [rStatus, setRStatus] = useState<ReadinessStatus>('inapto');
  const [rTagIds, setRTagIds] = useState<string[]>([]);
  const [rNote, setRNote] = useState('');
  const [rReturnDate, setRReturnDate] = useState('');
  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [newTagLabel, setNewTagLabel] = useState('');
  const [newTagTone, setNewTagTone] = useState<TagTone>('crimson');
  const [newTagScope, setNewTagScope] = useState<TagScope>('all_blocked');
  const [newTagBlockedPosts, setNewTagBlockedPosts] = useState<string[]>([]);

  const allRanks = useMemo(
    () => getAllRanks(data.config.ranks),
    [data.config.ranks]
  );
  const tagMap = useMemo(() => new Map(data.tags.map((t) => [t.id, t])), [data.tags]);

  const allKnownPostNames = useMemo(() => {
    const set = new Set<string>();
    for (const tpl of data.postTemplates) set.add(tpl.name);
    for (const r of data.rosters) {
      for (const p of r.posts) set.add(p.name);
    }
    return Array.from(set);
  }, [data.postTemplates, data.rosters]);

  const metricsMap = useMemo(
    () => computeAllMetrics(data.personnel, data.rosters, today),
    [data.personnel, data.rosters, today]
  );

  const filteredPersonnel = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.personnel]
      .filter((p) => p.active)
      .filter((p) => {
        if (statusFilter !== 'all' && p.status !== statusFilter) return false;
        if (rankFilter !== 'ALL' && p.rank !== rankFilter) return false;
        if (tagFilter !== 'ALL') {
          if (!p.impedimentTagIds.includes(tagFilter)) return false;
        }
        if (q) {
          const match =
            p.warName.toLowerCase().includes(q) ||
            (p.fullName || '').toLowerCase().includes(q) ||
            p.number.toLowerCase().includes(q) ||
            p.platoon.toLowerCase().includes(q) ||
            p.rank.toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const rankDiff =
          getRankOrder(a.rank, data.config.ranks) -
          getRankOrder(b.rank, data.config.ranks);
        if (rankDiff !== 0) return rankDiff;
        const numA = parseInt(a.number.replace(/\D/g, ''), 10);
        const numB = parseInt(b.number.replace(/\D/g, ''), 10);
        if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) return numA - numB;
        return a.warName.localeCompare(b.warName, 'pt-BR');
      });
  }, [data.personnel, data.config.ranks, search, statusFilter, rankFilter, tagFilter]);

  const aptoTotal = data.personnel.filter((p) => p.active && p.status === 'apto').length;
  const inaptoTotal = data.personnel.filter((p) => p.active && p.status === 'inapto').length;

  const openAddModal = () => {
    setEditingPerson(null);
    setFNumber('');
    setFRank(allRanks[allRanks.length - 1]?.code || 'Sd EV');
    setFWarName('');
    setFFullName('');
    setFPlatoon('1º Pel');
    setFInitialBranca('');
    setFInitialVermelha('');
    setFormOpen(true);
  };

  const openEditModal = (person: Personnel) => {
    setEditingPerson(person);
    setFNumber(person.number);
    setFRank(person.rank);
    setFWarName(person.warName);
    setFFullName(person.fullName || '');
    setFPlatoon(person.platoon);
    setFInitialBranca(person.initialLastBrancaDate || '');
    setFInitialVermelha(person.initialLastVermelhaDate || '');
    setFormOpen(true);
  };

  const handleSubmitPerson = (e: React.FormEvent) => {
    e.preventDefault();
    const warName = fWarName.trim();
    if (!warName) return;

    const person: Personnel = editingPerson
      ? {
          ...editingPerson,
          number: fNumber.trim() || '—',
          rank: fRank,
          warName,
          fullName: fFullName.trim() || undefined,
          platoon: fPlatoon.trim() || 'SU',
          initialLastBrancaDate: fInitialBranca || undefined,
          initialLastVermelhaDate: fInitialVermelha || undefined,
        }
      : {
          id: `mil-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          number: fNumber.trim() || '—',
          rank: fRank,
          warName,
          fullName: fFullName.trim() || undefined,
          platoon: fPlatoon.trim() || 'SU',
          status: 'apto',
          impedimentTagIds: [],
          initialLastBrancaDate: fInitialBranca || undefined,
          initialLastVermelhaDate: fInitialVermelha || undefined,
          active: true,
        };

    onUpsertPersonnel(person);
    setFormOpen(false);
    onNotify(
      editingPerson
        ? `Dados de ${person.rank} ${person.warName} atualizados.`
        : `${person.rank} ${person.warName} adicionado ao efetivo.`
    );
  };

  const openReadinessModal = (person: Personnel) => {
    setReadinessTarget(person);
    setRStatus(person.status);
    setRTagIds([...person.impedimentTagIds]);
    setRNote(person.impedimentNote || '');
    setRReturnDate(person.returnDate || '');
    setEditingTagId(null);
    setNewTagLabel('');
    setNewTagTone('crimson');
    setNewTagScope('all_blocked');
    setNewTagBlockedPosts([]);
  };

  const setInlineTagPostStatus = (postName: string, status: 'apto' | 'inapto') => {
    setNewTagBlockedPosts((prev) => {
      const exists = prev.includes(postName);
      if (status === 'inapto') return exists ? prev : [...prev, postName];
      return prev.filter((name) => name !== postName);
    });
  };

  const handleSaveInlineTag = () => {
    const label = newTagLabel.trim();
    if (!label) return;
    if (editingTagId) {
      const existing = data.tags.find((t) => t.id === editingTagId);
      onUpsertTag({
        id: editingTagId,
        label,
        description: existing?.description,
        tone: newTagTone,
        isDefault: existing?.isDefault,
        scope: newTagScope,
        blockedPostNames: newTagScope === 'custom_posts' ? newTagBlockedPosts : undefined,
      });
      setEditingTagId(null);
      setNewTagLabel('');
      setNewTagScope('all_blocked');
      setNewTagBlockedPosts([]);
      onNotify(`Etiqueta "${label}" atualizada.`);
      return;
    }

    const tag: ImpedimentTag = {
      id: `tag-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      label,
      tone: newTagTone,
      scope: newTagScope,
      blockedPostNames: newTagScope === 'custom_posts' ? newTagBlockedPosts : undefined,
    };
    onUpsertTag(tag);
    setRTagIds((prev) => [...prev, tag.id]);
    setNewTagLabel('');
    setNewTagScope('all_blocked');
    setNewTagBlockedPosts([]);
    onNotify(`Etiqueta "${label}" criada.`);
  };

  const handleSaveReadiness = (e: React.FormEvent) => {
    e.preventDefault();
    if (!readinessTarget) return;
    if (rStatus === 'inapto' && rTagIds.length === 0) {
      onNotify('Selecione ao menos uma etiqueta explicando o motivo da inaptidão.', 'warning');
      return;
    }
    const hasTotalBlock = rTagIds.some((tid) => {
      const t = tagMap.get(tid);
      return t && t.scope !== 'custom_posts';
    });
    const finalStatus: ReadinessStatus = hasTotalBlock ? 'inapto' : rStatus;
    onUpdateReadiness(readinessTarget.id, finalStatus, rTagIds, rNote, rReturnDate);
    onNotify(
      finalStatus === 'apto'
        ? `Situação e etiquetas de ${readinessTarget.rank} ${readinessTarget.warName} atualizadas (APTO).`
        : `${readinessTarget.rank} ${readinessTarget.warName} marcado como INAPTO com etiqueta de impedimento.`
    );
    setReadinessTarget(null);
  };

  const historyMetrics = historyTarget ? metricsMap[historyTarget.id] : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-line">
        <div>
          <p className="text-xs text-ink-muted font-mono tabular-nums">
            {aptoTotal} aptos · {inaptoTotal} inaptos · {aptoTotal + inaptoTotal} militares no efetivo
          </p>
          <h1 className="text-2xl font-display font-bold tracking-tight text-ink mt-1">
            Efetivo e Impedimentos
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Controle quem está pronto para a escala e aplique etiquetas nos militares inaptos para registrar o motivo.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-olive text-white hover:bg-olive-hover transition-colors whitespace-nowrap shrink-0"
        >
          <UserPlus className="h-4 w-4" />
          <span>Cadastrar Militar</span>
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-surface border border-line rounded-md p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="h-4 w-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome de guerra, número ou pelotão..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
            />
          </div>

          <div className="flex items-center p-1 bg-surface-muted rounded-md border border-line">
            {(
              [
                { id: 'all', label: `Todos (${aptoTotal + inaptoTotal})` },
                { id: 'apto', label: `Aptos (${aptoTotal})` },
                { id: 'inapto', label: `Inaptos (${inaptoTotal})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={rankFilter}
            onChange={(e) => setRankFilter(e.target.value)}
            aria-label="Filtrar por graduação"
            className="text-xs bg-surface border border-line rounded-md px-2.5 py-2 text-ink focus:outline-none focus:border-olive"
          >
            <option value="ALL">Todas graduações</option>
            {allRanks.map((r) => (
              <option key={r.code} value={r.code}>
                {r.code}
              </option>
            ))}
          </select>

          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            aria-label="Filtrar por etiqueta de impedimento"
            className="text-xs bg-surface border border-line rounded-md px-2.5 py-2 text-ink focus:outline-none focus:border-olive"
          >
            <option value="ALL">Todas etiquetas</option>
            {data.tags.map((t) => (
              <option key={t.id} value={t.id}>
                Etiqueta: {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Personnel Table */}
      <div className="bg-surface border border-line rounded-md overflow-hidden">
        {filteredPersonnel.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-ink">Nenhum militar encontrado</p>
            <p className="text-xs text-ink-muted mt-1">
              {data.personnel.length === 0
                ? 'Cadastre o efetivo da sua companhia para começar a controlar folgas e montar escalas.'
                : 'Ajuste os filtros de busca, graduação ou etiqueta.'}
            </p>
            {data.personnel.length === 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="mt-4 px-4 py-2 text-xs font-medium bg-olive text-white rounded-md hover:bg-olive-hover"
              >
                Cadastrar Primeiro Militar
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-canvas/70 border-b border-line text-left text-xs text-ink-muted">
                  <th className="px-4 py-3 font-medium">Grad / Nº</th>
                  <th className="px-4 py-3 font-medium">Nome de Guerra</th>
                  <th className="px-4 py-3 font-medium text-right">Folga Branca</th>
                  <th className="px-4 py-3 font-medium text-right">Folga Vermelha</th>
                  <th className="px-4 py-3 font-medium text-right">Serviços</th>
                  <th className="px-4 py-3 font-medium">Situação e Etiquetas</th>
                  <th className="px-4 py-3 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredPersonnel.map((person) => {
                  const m = metricsMap[person.id];
                  const tags = person.impedimentTagIds
                    .map((id) => tagMap.get(id))
                    .filter((t): t is ImpedimentTag => Boolean(t));

                  return (
                    <tr
                      key={person.id}
                      className={`transition-colors ${
                        person.status === 'inapto'
                          ? 'bg-vermelha-soft/25 hover:bg-vermelha-soft/45'
                          : 'hover:bg-canvas/60'
                      }`}
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="font-semibold text-ink">{person.rank}</span>
                        <span className="ml-2 text-xs font-mono text-ink-muted tabular-nums">
                          Nº {person.number}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                        <p className="font-medium text-ink">{person.warName}</p>
                        <p className="text-xs text-ink-muted">
                          {person.platoon}
                          {person.fullName ? ` · ${person.fullName}` : ''}
                        </p>
                      </td>

                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {m?.folgaBrancaDays === null || m?.folgaBrancaDays === undefined ? (
                          <span className="text-olive font-medium">Nunca serviu</span>
                        ) : (
                          <span className="font-semibold text-ink">{m.folgaBrancaDays}d</span>
                        )}
                        {m?.lastBrancaDate && (
                          <span className="block text-[11px] text-ink-muted">
                            {formatDateBR(m.lastBrancaDate)}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {m?.folgaVermelhaDays === null || m?.folgaVermelhaDays === undefined ? (
                          <span className="text-vermelha font-medium">Nunca serviu</span>
                        ) : (
                          <span className="font-semibold text-ink">{m.folgaVermelhaDays}d</span>
                        )}
                        {m?.lastVermelhaDate && (
                          <span className="block text-[11px] text-ink-muted">
                            {formatDateBR(m.lastVermelhaDate)}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap text-ink-secondary">
                        <span>{m?.totalBranca || 0}B</span>
                        <span className="mx-1 text-line-strong">/</span>
                        <span className="text-vermelha">{m?.totalVermelha || 0}V</span>
                      </td>

                      <td className="px-4 py-3">
                        {(() => {
                          const readiness = getPersonReadinessMode(
                            person,
                            data.tags,
                            allKnownPostNames
                          );
                          const isTotallyInapto = person.status === 'inapto' || readiness.mode === 'inapto';
                          return (
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`text-xs font-semibold mr-0.5 ${
                                    isTotallyInapto ? 'text-vermelha' : 'text-olive'
                                  }`}
                                >
                                  {isTotallyInapto ? 'Inapto:' : 'Apto'}
                                </span>
                                {tags.map((tag) => (
                                  <ImpedimentTagBadge key={tag.id} tag={tag} compact />
                                ))}
                                {person.returnDate && (
                                  <span
                                    className={`text-[11px] font-mono tabular-nums ${
                                      m?.isReturnDatePassed
                                        ? 'text-alerta font-semibold'
                                        : 'text-ink-muted'
                                    }`}
                                  >
                                    · Ret. {formatDateBR(person.returnDate)}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openReadinessModal(person)}
                                  className="text-xs text-ink-muted hover:text-olive hover:underline whitespace-nowrap"
                                >
                                  · Editar
                                </button>
                              </div>
                              {person.impedimentNote && (
                                <p className="text-xs text-ink-secondary max-w-xs truncate">
                                  {person.impedimentNote}
                                </p>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openReadinessModal(person)}
                            title="Alterar aptidão e etiquetas"
                            className="p-1.5 text-ink-secondary hover:text-olive hover:bg-surface-muted rounded transition-colors"
                            aria-label={`Alterar situação de ${person.warName}`}
                          >
                            <Tag className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setHistoryTarget(person)}
                            title="Ver ficha de serviços e postos tirados"
                            className="p-1.5 text-ink-secondary hover:text-ink hover:bg-surface-muted rounded transition-colors"
                            aria-label={`Ficha de serviços de ${person.warName}`}
                          >
                            <FileText className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(person)}
                            title="Editar cadastro"
                            className="p-1.5 text-ink-secondary hover:text-ink hover:bg-surface-muted rounded transition-colors"
                            aria-label={`Editar ${person.warName}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          {confirmDeleteId === person.id ? (
                            <div className="inline-flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeletePersonnel(person.id);
                                  setConfirmDeleteId(null);
                                  onNotify(`${person.rank} ${person.warName} removido do efetivo.`);
                                }}
                                className="px-2 py-1 text-[11px] font-medium bg-vermelha text-white rounded"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-1 text-[11px] text-ink-muted hover:text-ink"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(person.id)}
                              title="Remover do efetivo"
                              className="p-1.5 text-ink-muted hover:text-vermelha hover:bg-vermelha-soft rounded transition-colors"
                              aria-label={`Excluir ${person.warName}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Add / Edit Personnel */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/45">
          <div className="bg-surface border border-line rounded-md w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="px-5 py-4 border-b border-line flex items-center justify-between">
              <h3 className="text-base font-display font-bold text-ink">
                {editingPerson ? 'Editar Dados do Militar' : 'Cadastrar Novo Militar'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1.5 text-ink-muted hover:text-ink rounded"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitPerson} className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1">
                    Posto / Graduação *
                  </label>
                  <select
                    value={fRank}
                    onChange={(e) => setFRank(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                  >
                    {!allRanks.some((r) => r.code === fRank) && fRank && (
                      <option value={fRank}>{fRank}</option>
                    )}
                    {allRanks.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.code} — {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1">
                    Número / Antiguidade *
                  </label>
                  <input
                    type="text"
                    required
                    value={fNumber}
                    onChange={(e) => setFNumber(e.target.value)}
                    placeholder="Ex.: 204"
                    className="w-full px-3 py-2 text-sm font-mono border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1">
                    Nome de Guerra *
                  </label>
                  <input
                    type="text"
                    required
                    value={fWarName}
                    onChange={(e) => setFWarName(e.target.value)}
                    placeholder="Ex.: Cavalcante"
                    className="w-full px-3 py-2 text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1">
                    Pelotão / Fração
                  </label>
                  <input
                    type="text"
                    value={fPlatoon}
                    onChange={(e) => setFPlatoon(e.target.value)}
                    placeholder="Ex.: 1º Pel, 2º Pel, Pel Ap"
                    className="w-full px-3 py-2 text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Nome Completo (opcional)
                </label>
                <input
                  type="text"
                  value={fFullName}
                  onChange={(e) => setFFullName(e.target.value)}
                  placeholder="Nome completo para referência"
                  className="w-full px-3 py-2 text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>

              <div className="pt-3 border-t border-line">
                <p className="text-xs font-semibold text-ink-muted mb-1">
                  Datas de Referência Inicial (Opcional)
                </p>
                <p className="text-xs text-ink-secondary mb-3">
                  Preencha caso queira registrar o último serviço anterior ao início do uso do aplicativo para calcular a folga corretamente desde o primeiro dia.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-ink-secondary mb-1">
                      Últ. Serviço Escala Branca
                    </label>
                    <input
                      type="date"
                      value={fInitialBranca}
                      onChange={(e) => setFInitialBranca(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-ink-secondary mb-1">
                      Últ. Serviço Escala Vermelha
                    </label>
                    <input
                      type="date"
                      value={fInitialVermelha}
                      onChange={(e) => setFInitialVermelha(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-sm font-medium border border-line rounded-md text-ink-secondary hover:text-ink"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium bg-olive text-white rounded-md hover:bg-olive-hover"
                >
                  {editingPerson ? 'Salvar Alterações' : 'Cadastrar Militar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Readiness & Impediment Tags */}
      {readinessTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/45">
          <div className="bg-surface border border-line rounded-md w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="px-5 py-4 border-b border-line flex items-center justify-between">
              <div>
                <h3 className="text-base font-display font-bold text-ink">
                  Situação e Etiquetas de Impedimento
                </h3>
                <p className="text-xs text-ink-secondary mt-0.5">
                  {readinessTarget.rank} {readinessTarget.warName} · Nº {readinessTarget.number} ·{' '}
                  {readinessTarget.platoon}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReadinessTarget(null)}
                className="p-1.5 text-ink-muted hover:text-ink rounded"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveReadiness} className="p-5 space-y-5">
              {/* Apto / Inapto Switch */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setRStatus('apto');
                    setRTagIds((prev) =>
                      prev.filter((tid) => {
                        const t = tagMap.get(tid);
                        return t && t.scope === 'custom_posts';
                      })
                    );
                  }}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 text-sm font-semibold rounded-md border transition-colors ${
                    rStatus === 'apto'
                      ? 'bg-olive text-white border-olive'
                      : 'bg-surface text-ink-secondary border-line hover:text-ink'
                  }`}
                >
                  <UserCheck className="h-4 w-4" />
                  <span>Apto ao Serviço</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRStatus('inapto')}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 text-sm font-semibold rounded-md border transition-colors ${
                    rStatus === 'inapto'
                      ? 'bg-vermelha text-white border-vermelha'
                      : 'bg-surface text-ink-secondary border-line hover:text-vermelha'
                  }`}
                >
                  <UserX className="h-4 w-4" />
                  <span>Inapto (Impedido)</span>
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-2">
                    Etiquetas do militar (regras por serviço e impedimentos)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {data.tags.map((tag) => {
                      const selected = rTagIds.includes(tag.id);
                      return (
                        <div
                          key={tag.id}
                          className={`inline-flex items-center rounded-[4px] border overflow-hidden transition-colors ${
                            selected
                              ? 'bg-ink text-white border-ink'
                              : 'bg-surface text-ink-secondary border-line hover:border-ink-muted'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              const nextIds = selected
                                ? rTagIds.filter((id) => id !== tag.id)
                                : [...rTagIds, tag.id];
                              setRTagIds(nextIds);
                              const hasTotalBlock = nextIds.some((tid) => {
                                const t = tagMap.get(tid);
                                return t && t.scope !== 'custom_posts';
                              });
                              if (hasTotalBlock) {
                                setRStatus('inapto');
                              } else if (rStatus === 'inapto' && nextIds.length === 0) {
                                setRStatus('apto');
                              }
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium"
                          >
                            {selected ? '✓ ' : ''}
                            {tag.label}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTagId(tag.id);
                              setNewTagLabel(tag.label);
                              setNewTagTone(tag.tone);
                              setNewTagScope(tag.scope || 'all_blocked');
                              setNewTagBlockedPosts(
                                tag.blockedPostNames ? [...tag.blockedPostNames] : []
                              );
                            }}
                            title={`Editar etiqueta ${tag.label}`}
                            aria-label={`Editar etiqueta ${tag.label}`}
                            className={`px-1.5 py-1.5 border-l ${
                              selected
                                ? 'border-white/20 text-white/80 hover:text-white'
                                : 'border-line text-ink-muted hover:text-olive'
                            }`}
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Inline quick-create / edit tag */}
                <div className="p-3 bg-canvas border border-line rounded-md space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-ink-secondary">
                      {editingTagId
                        ? 'Editando etiqueta existente'
                        : 'Criar nova etiqueta personalizada'}
                    </p>
                    {editingTagId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTagId(null);
                          setNewTagLabel('');
                          setNewTagTone('crimson');
                          setNewTagScope('all_blocked');
                          setNewTagBlockedPosts([]);
                        }}
                        className="text-xs text-ink-muted hover:text-ink"
                      >
                        Cancelar edição
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={newTagLabel}
                      onChange={(e) => setNewTagLabel(e.target.value)}
                      placeholder="Ex.: Dispensa Núpcias, Sem Armamento..."
                      className="flex-1 px-2.5 py-1.5 text-xs border border-line rounded bg-surface text-ink focus:outline-none focus:border-olive"
                    />
                    <select
                      value={newTagTone}
                      onChange={(e) => setNewTagTone(e.target.value as TagTone)}
                      className="px-2 py-1.5 text-xs border border-line rounded bg-surface text-ink"
                    >
                      {TONE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-1 p-0.5 bg-surface-muted rounded border border-line">
                    <button
                      type="button"
                      onClick={() => setNewTagScope('all_blocked')}
                      className={`px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                        newTagScope === 'all_blocked'
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      Inapto em todos
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewTagScope('custom_posts')}
                      className={`px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                        newTagScope === 'custom_posts'
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      Escolher por serviço
                    </button>
                  </div>

                  {newTagScope === 'custom_posts' && allKnownPostNames.length > 0 && (
                    <div className="border border-line rounded divide-y divide-line bg-surface max-h-52 overflow-y-auto">
                      {Array.from(new Set([...allKnownPostNames, ...newTagBlockedPosts])).map(
                        (postName) => {
                          const isInapto = newTagBlockedPosts.includes(postName);
                          return (
                            <div
                              key={postName}
                              className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="text-ink font-medium truncate">{postName}</span>
                              <div className="inline-flex items-center p-0.5 bg-canvas border border-line rounded shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setInlineTagPostStatus(postName, 'apto')}
                                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-[3px] ${
                                    !isInapto
                                      ? 'bg-olive text-white'
                                      : 'text-ink-secondary hover:text-ink'
                                  }`}
                                >
                                  Apto
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInlineTagPostStatus(postName, 'inapto')}
                                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-[3px] ${
                                    isInapto
                                      ? 'bg-vermelha text-white'
                                      : 'text-ink-secondary hover:text-vermelha'
                                  }`}
                                >
                                  Inapto
                                </button>
                              </div>
                            </div>
                          );
                        }
                      )}
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSaveInlineTag}
                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium bg-surface border border-line rounded text-ink hover:bg-surface-muted whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{editingTagId ? 'Atualizar Etiqueta' : 'Criar Etiqueta'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {rStatus === 'inapto' && (
                    <div>
                      <label className="block text-xs font-medium text-ink-secondary mb-1">
                        Previsão de Retorno (opcional)
                      </label>
                      <input
                        type="date"
                        value={rReturnDate}
                        onChange={(e) => setRReturnDate(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                      />
                    </div>
                  )}
                  <div className={rStatus === 'inapto' ? '' : 'sm:col-span-2'}>
                    <label className="block text-xs font-medium text-ink-secondary mb-1">
                      Observação / Documento
                    </label>
                    <input
                      type="text"
                      value={rNote}
                      onChange={(e) => setRNote(e.target.value)}
                      placeholder="Ex.: BI nº 45, Ficha Médica..."
                      className="w-full px-3 py-2 text-xs border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-line flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReadinessTarget(null)}
                  className="px-4 py-2 text-sm font-medium border border-line rounded-md text-ink-secondary hover:text-ink"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium bg-olive text-white rounded-md hover:bg-olive-hover"
                >
                  Salvar Situação
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Individual Service Sheet */}
      {historyTarget && historyMetrics && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/45">
          <div className="bg-surface border border-line rounded-md w-full max-w-xl max-h-[85vh] flex flex-col shadow-xl">
            <div className="px-5 py-4 border-b border-line flex items-center justify-between">
              <div>
                <h3 className="text-base font-display font-bold text-ink">
                  Ficha de Serviços — {historyTarget.rank} {historyTarget.warName}
                </h3>
                <p className="text-xs text-ink-secondary mt-0.5 font-mono tabular-nums">
                  Nº {historyTarget.number} · {historyTarget.platoon} · {historyMetrics.totalBranca}{' '}
                  Branca / {historyMetrics.totalVermelha} Vermelha
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="p-1.5 text-ink-muted hover:text-ink rounded"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {/* Summary by post */}
              <div>
                <p className="text-xs font-semibold text-ink-muted mb-2">
                  Postos já tirados por este militar
                </p>
                {Object.keys(historyMetrics.postCounts).length === 0 ? (
                  <p className="text-xs text-ink-secondary">
                    Nenhum serviço registrado nas escalas salvas ainda.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {Object.entries(historyMetrics.postCounts).map(([postName, count]) => (
                      <div
                        key={postName}
                        className="px-3 py-2 border border-line rounded bg-canvas/60 flex items-center justify-between text-xs"
                      >
                        <span className="font-medium text-ink">{postName}</span>
                        <span className="font-mono tabular-nums text-ink-secondary">
                          {count}x · últ. {formatDateBR(historyMetrics.lastPostDates[postName])}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Full chronological duty list */}
              <div>
                <p className="text-xs font-semibold text-ink-muted mb-2">
                  Histórico cronológico de escalas ({historyMetrics.history.length})
                </p>
                {historyMetrics.history.length === 0 ? (
                  <p className="text-xs text-ink-secondary">Sem lançamentos no histórico.</p>
                ) : (
                  <table className="w-full text-xs border border-line rounded">
                    <thead>
                      <tr className="bg-canvas/70 border-b border-line text-left text-ink-muted">
                        <th className="px-3 py-2 font-medium">Data</th>
                        <th className="px-3 py-2 font-medium">Escala</th>
                        <th className="px-3 py-2 font-medium">Posto Tirado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {historyMetrics.history.map((item, idx) => (
                        <tr key={`${item.rosterId}-${idx}`}>
                          <td className="px-3 py-2 font-mono tabular-nums text-ink">
                            {formatDateBR(item.date)}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={
                                item.scaleType === 'vermelha'
                                  ? 'text-vermelha font-semibold'
                                  : 'text-ink font-medium'
                              }
                            >
                              {item.scaleType === 'vermelha' ? 'Vermelha' : 'Branca'}
                            </span>
                            {item.isHoliday ? ' (Feriado)' : ''}
                          </td>
                          <td className="px-3 py-2 font-medium text-ink">{item.postName}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
