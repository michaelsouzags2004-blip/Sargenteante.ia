import {
  AlertTriangle,
  CalendarClock,
  CheckSquare,
  FileText,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BulkPersonnelAction } from '../hooks/useSargenteacaoStore';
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
  BulkImportResult,
  BulkImportStrategy,
  findDuplicatePersonnel,
} from '../utils/personnelImport';
import {
  computeAllMetrics,
  getAllRanks,
  getPersonReadinessMode,
  getRankOrder,
} from '../utils/risgEngine';
import { BatchImportModal } from './BatchImportModal';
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
    returnDate?: string,
    impedimentStartDate?: string
  ) => void;
  onBulkImportPersonnel: (
    incoming: Personnel[],
    strategy: BulkImportStrategy
  ) => BulkImportResult;
  onBulkUpdatePersonnel: (ids: string[], action: BulkPersonnelAction) => void;
  onUpdateInitialDates: (
    id: string,
    dates: { initialLastBrancaDate?: string; initialLastVermelhaDate?: string }
  ) => void;
  onUpsertTag: (tag: ImpedimentTag) => void;
  onNotify: (message: string, tone?: 'success' | 'warning') => void;
}

const TONE_OPTIONS: Array<{ value: TagTone; label: string }> = [
  { value: 'crimson', label: 'Vermelho — Saúde e Baixa' },
  { value: 'amber', label: 'Âmbar — Restrição e Dispensa' },
  { value: 'olive', label: 'Verde-oliva — Segmento Masculino' },
  { value: 'pink', label: 'Rosa — Segmento Feminino' },
  { value: 'teal', label: 'Verde-água — Comando e Curso' },
  { value: 'indigo', label: 'Azul — Licença e Missão' },
  { value: 'slate', label: 'Cinza — Outros' },
];

const DEFAULT_PLATOON_SUGGESTIONS = ['1º Pel', '2º Pel', '3º Pel', 'Pel Ap', 'Cmdo', 'C BAS'];

function incrementNumberString(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(.*?)(\d+)$/);
  if (!match) return '';
  const [, prefix, digits] = match;
  const next = String(parseInt(digits, 10) + 1).padStart(digits.length, '0');
  return `${prefix}${next}`;
}

export function PersonnelView({
  data,
  onUpsertPersonnel,
  onDeletePersonnel,
  onUpdateReadiness,
  onBulkImportPersonnel,
  onBulkUpdatePersonnel,
  onUpdateInitialDates,
  onUpsertTag,
  onNotify,
}: PersonnelViewProps) {
  const today = todayISO();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'apto' | 'inapto'>('all');
  const [rankFilter, setRankFilter] = useState<string>('ALL');
  const [platoonFilter, setPlatoonFilter] = useState<string>('ALL');
  const [tagFilter, setTagFilter] = useState<string>('ALL');

  // Modals & Modes
  const [formOpen, setFormOpen] = useState(false);
  const [batchImportOpen, setBatchImportOpen] = useState(false);
  const [quickFolgaMode, setQuickFolgaMode] = useState(false);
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
  const [fTagIds, setFTagIds] = useState<string[]>([]);
  const [fInitialBranca, setFInitialBranca] = useState('');
  const [fInitialVermelha, setFInitialVermelha] = useState('');
  const [sessionAddedCount, setSessionAddedCount] = useState(0);
  const warNameInputRef = useRef<HTMLInputElement | null>(null);

  // Multi-select Bulk Actions State
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkPanel, setBulkPanel] = useState<
    null | 'add_tags' | 'remove_tags' | 'platoon' | 'rank' | 'delete'
  >(null);
  const [bulkTagIds, setBulkTagIds] = useState<string[]>([]);
  const [bulkNote, setBulkNote] = useState('');
  const [bulkReturnDate, setBulkReturnDate] = useState('');
  const [bulkPlatoon, setBulkPlatoon] = useState('');
  const [bulkRank, setBulkRank] = useState('');

  // Readiness / Impediment Modal State
  const [rStatus, setRStatus] = useState<ReadinessStatus>('inapto');
  const [rTagIds, setRTagIds] = useState<string[]>([]);
  const [rNote, setRNote] = useState('');
  const [rStartDate, setRStartDate] = useState('');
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

  const existingPlatoons = useMemo(() => {
    const set = new Set<string>();
    for (const p of data.personnel) {
      if (p.active && p.platoon.trim()) set.add(p.platoon.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [data.personnel]);

  const platoonSuggestions = useMemo(() => {
    const set = new Set<string>(existingPlatoons);
    for (const pl of DEFAULT_PLATOON_SUGGESTIONS) set.add(pl);
    return Array.from(set);
  }, [existingPlatoons]);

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
        if (platoonFilter !== 'ALL' && p.platoon !== platoonFilter) return false;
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
  }, [data.personnel, data.config.ranks, search, statusFilter, rankFilter, platoonFilter, tagFilter]);

  const activeIdSet = useMemo(
    () => new Set(data.personnel.filter((p) => p.active).map((p) => p.id)),
    [data.personnel]
  );

  const validSelectedIds = useMemo(
    () => selectedIds.filter((id) => activeIdSet.has(id)),
    [selectedIds, activeIdSet]
  );
  const selectedIdSet = useMemo(() => new Set(validSelectedIds), [validSelectedIds]);

  const allFilteredSelected =
    filteredPersonnel.length > 0 &&
    filteredPersonnel.every((p) => selectedIdSet.has(p.id));

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredPersonnel.map((p) => p.id));
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedIds((prev) =>
        Array.from(new Set([...prev, ...filteredPersonnel.map((p) => p.id)]))
      );
    }
  };

  const clearSelection = () => {
    setSelectedIds([]);
    setBulkPanel(null);
    setBulkTagIds([]);
    setBulkNote('');
    setBulkReturnDate('');
    setBulkPlatoon('');
  };

  const aptoTotal = data.personnel.filter((p) => p.active && p.status === 'apto').length;
  const inaptoTotal = data.personnel.filter((p) => p.active && p.status === 'inapto').length;

  // Duplicate check for add/edit modal
  const duplicateMatch = useMemo(() => {
    if (!formOpen) return undefined;
    if (!fNumber.trim() && !fWarName.trim()) return undefined;
    return findDuplicatePersonnel(
      { number: fNumber, warName: fWarName, id: editingPerson?.id },
      data.personnel
    );
  }, [formOpen, fNumber, fWarName, editingPerson, data.personnel]);

  const openAddModal = () => {
    setEditingPerson(null);
    setFNumber('');
    setFRank(allRanks[0]?.code || 'Sd EV');
    setFWarName('');
    setFFullName('');
    setFPlatoon(existingPlatoons[0] || '1º Pel');
    setFTagIds([]);
    setFInitialBranca('');
    setFInitialVermelha('');
    setSessionAddedCount(0);
    setFormOpen(true);
  };

  const openEditModal = (person: Personnel) => {
    setEditingPerson(person);
    setFNumber(person.number);
    setFRank(person.rank);
    setFWarName(person.warName);
    setFFullName(person.fullName || '');
    setFPlatoon(person.platoon);
    setFTagIds([...person.impedimentTagIds]);
    setFInitialBranca(person.initialLastBrancaDate || '');
    setFInitialVermelha(person.initialLastVermelhaDate || '');
    setSessionAddedCount(0);
    setFormOpen(true);
  };

  const savePersonFromForm = (keepOpenForNext: boolean) => {
    const warName = fWarName.trim();
    if (!warName) return;

    const hasTotalBlock = fTagIds.some((tid) => {
      const t = tagMap.get(tid);
      return t && t.scope !== 'custom_posts';
    });

    const resolvedStatus: ReadinessStatus = hasTotalBlock
      ? 'inapto'
      : editingPerson
      ? editingPerson.status === 'inapto' && fTagIds.length === 0
        ? 'apto'
        : editingPerson.status
      : 'apto';

    const person: Personnel = editingPerson
      ? {
          ...editingPerson,
          number: fNumber.trim() || '—',
          rank: fRank,
          warName,
          fullName: fFullName.trim() || undefined,
          platoon: fPlatoon.trim() || 'SU',
          status: resolvedStatus,
          impedimentTagIds: [...fTagIds],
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
          status: resolvedStatus,
          impedimentTagIds: [...fTagIds],
          initialLastBrancaDate: fInitialBranca || undefined,
          initialLastVermelhaDate: fInitialVermelha || undefined,
          active: true,
        };

    onUpsertPersonnel(person);

    if (keepOpenForNext && !editingPerson) {
      setSessionAddedCount((c) => c + 1);
      setFNumber((prev) => incrementNumberString(prev));
      setFWarName('');
      setFFullName('');
      // Keep structural per-service tags (e.g. SEG MASC / SEG FEM) for rapid batch entry
      setFTagIds((prev) =>
        prev.filter((tid) => {
          const t = tagMap.get(tid);
          return t && t.scope === 'custom_posts';
        })
      );
      setFInitialBranca('');
      setFInitialVermelha('');
      onNotify(`${person.rank} ${person.warName} cadastrado. Pronto para o próximo.`);
      window.setTimeout(() => warNameInputRef.current?.focus(), 0);
      return;
    }

    setFormOpen(false);
    onNotify(
      editingPerson
        ? `Dados de ${person.rank} ${person.warName} atualizados.`
        : `${person.rank} ${person.warName} adicionado ao efetivo.`
    );
  };

  const handleSubmitPerson = (e: React.FormEvent) => {
    e.preventDefault();
    savePersonFromForm(false);
  };

  const handleApplyBulkAction = () => {
    const count = validSelectedIds.length;
    if (count === 0 || !bulkPanel) return;

    if (bulkPanel === 'add_tags') {
      if (bulkTagIds.length === 0) {
        onNotify('Selecione ao menos uma etiqueta para aplicar.', 'warning');
        return;
      }
      onBulkUpdatePersonnel(validSelectedIds, {
        type: 'add_tags',
        tagIds: bulkTagIds,
        note: bulkNote,
        returnDate: bulkReturnDate || undefined,
      });
      onNotify(
        `${bulkTagIds.length === 1 ? 'Etiqueta aplicada' : 'Etiquetas aplicadas'} em ${count} ${
          count === 1 ? 'militar' : 'militares'
        }.`
      );
      clearSelection();
      return;
    }

    if (bulkPanel === 'remove_tags') {
      if (bulkTagIds.length === 0) {
        onNotify('Selecione ao menos uma etiqueta para remover.', 'warning');
        return;
      }
      onBulkUpdatePersonnel(validSelectedIds, {
        type: 'remove_tags',
        tagIds: bulkTagIds,
      });
      onNotify(
        `${bulkTagIds.length === 1 ? 'Etiqueta removida' : 'Etiquetas removidas'} de ${count} ${
          count === 1 ? 'militar' : 'militares'
        }.`
      );
      clearSelection();
      return;
    }

    if (bulkPanel === 'platoon') {
      if (!bulkPlatoon.trim()) {
        onNotify('Informe o pelotão ou fração de destino.', 'warning');
        return;
      }
      onBulkUpdatePersonnel(validSelectedIds, {
        type: 'set_platoon',
        platoon: bulkPlatoon.trim(),
      });
      onNotify(
        `${count} ${count === 1 ? 'militar movido' : 'militares movidos'} para "${bulkPlatoon.trim()}".`
      );
      clearSelection();
      return;
    }

    if (bulkPanel === 'rank') {
      if (!bulkRank) return;
      onBulkUpdatePersonnel(validSelectedIds, {
        type: 'set_rank',
        rank: bulkRank,
      });
      onNotify(
        `Graduação de ${count} ${count === 1 ? 'militar' : 'militares'} alterada para ${bulkRank}.`
      );
      clearSelection();
      return;
    }

    if (bulkPanel === 'delete') {
      onBulkUpdatePersonnel(validSelectedIds, { type: 'delete' });
      onNotify(`${count} ${count === 1 ? 'militar removido' : 'militares removidos'} do efetivo.`);
      clearSelection();
    }
  };

  const openReadinessModal = (person: Personnel) => {
    setReadinessTarget(person);
    setRStatus(person.status);
    setRTagIds([...person.impedimentTagIds]);
    setRNote(person.impedimentNote || '');
    setRStartDate(person.impedimentStartDate || '');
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
    onUpdateReadiness(
      readinessTarget.id,
      finalStatus,
      rTagIds,
      rNote,
      rReturnDate,
      rStartDate
    );
    onNotify(
      finalStatus === 'apto'
        ? `Situação de ${readinessTarget.rank} ${readinessTarget.warName} atualizada para Apto.`
        : `${readinessTarget.rank} ${readinessTarget.warName} marcado como impedido.`
    );
    setReadinessTarget(null);
  };

  const historyMetrics = historyTarget ? metricsMap[historyTarget.id] : null;

  useEffect(() => {
    if (!formOpen && !readinessTarget && !historyTarget) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (historyTarget) {
        setHistoryTarget(null);
      } else if (readinessTarget) {
        setReadinessTarget(null);
      } else if (formOpen) {
        setFormOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [formOpen, readinessTarget, historyTarget]);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-line">
        <div className="min-w-0">
          <p className="text-xs text-ink-muted font-mono tabular-nums">
            {aptoTotal} aptos · {inaptoTotal} inaptos · {aptoTotal + inaptoTotal} militares no efetivo
          </p>
          <h1 className="text-2xl font-display font-bold tracking-tight text-ink mt-1">
            Efetivo
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Gerencie o efetivo da subunidade, controle aptidão, etiquetas de impedimento e folgas iniciais.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 lg:shrink-0">
          <button
            type="button"
            onClick={() => setQuickFolgaMode((prev) => !prev)}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] px-2.5 sm:px-3 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap min-w-0 ${
              quickFolgaMode
                ? 'bg-olive-soft border-olive text-olive'
                : 'bg-surface border-line text-ink-secondary hover:text-ink hover:bg-surface-muted'
            }`}
            title="Editar datas iniciais de última Branca e Vermelha diretamente na tabela"
          >
            <CalendarClock className="h-4 w-4 shrink-0" />
            <span className="truncate">{quickFolgaMode ? 'Concluir Folgas' : 'Folgas Iniciais'}</span>
          </button>

          <button
            type="button"
            onClick={() => setBatchImportOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-2.5 sm:px-3.5 py-2 text-xs font-semibold rounded-md border border-olive/35 bg-olive-soft/70 text-olive hover:bg-olive-soft transition-colors whitespace-nowrap min-w-0"
          >
            <Upload className="h-4 w-4 shrink-0" />
            <span className="truncate">Importar em Lote</span>
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 text-sm font-medium rounded-md bg-olive text-white hover:bg-olive-hover transition-colors whitespace-nowrap"
          >
            <UserPlus className="h-4 w-4 shrink-0" />
            <span>Cadastrar Militar</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-surface border border-line rounded-md p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 flex-1 min-w-0">
          <div className="relative w-full sm:flex-1 sm:min-w-[220px] lg:max-w-sm min-w-0">
            <Search className="h-4 w-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome de guerra, número ou pelotão..."
              className="w-full min-h-[42px] lg:min-h-[38px] pl-9 pr-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
            />
          </div>

          <div className="grid grid-cols-3 sm:flex items-center p-1 bg-surface-muted rounded-md border border-line w-full sm:w-auto">
            {(
              [
                { id: 'all', label: 'Todos', count: aptoTotal + inaptoTotal },
                { id: 'apto', label: 'Aptos', count: aptoTotal },
                { id: 'inapto', label: 'Impedidos', count: inaptoTotal },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 min-h-[40px] lg:min-h-[34px] px-1.5 sm:px-3 py-1.5 lg:py-1 text-[11px] sm:text-xs font-medium rounded transition-colors whitespace-nowrap min-w-0 ${
                  statusFilter === tab.id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <span className="truncate">{tab.label}</span>
                <span className="text-[11px] font-mono tabular-nums text-ink-muted shrink-0">
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <select
            value={rankFilter}
            onChange={(e) => setRankFilter(e.target.value)}
            aria-label="Filtrar por graduação"
            className="w-full sm:w-auto min-w-0 max-w-full min-h-[42px] lg:min-h-[38px] text-base sm:text-sm bg-surface border border-line rounded-md px-2.5 py-2 text-ink focus:outline-none focus:border-olive"
          >
            <option value="ALL">Todas as graduações</option>
            {allRanks.map((r) => (
              <option key={r.code} value={r.code}>
                {r.code}
              </option>
            ))}
          </select>

          {existingPlatoons.length > 1 && (
            <select
              value={platoonFilter}
              onChange={(e) => setPlatoonFilter(e.target.value)}
              aria-label="Filtrar por pelotão"
              className="w-full sm:w-auto min-w-0 max-w-full min-h-[42px] lg:min-h-[38px] text-base sm:text-sm bg-surface border border-line rounded-md px-2.5 py-2 text-ink focus:outline-none focus:border-olive"
            >
              <option value="ALL">Todos os pelotões</option>
              {existingPlatoons.map((pl) => (
                <option key={pl} value={pl}>
                  {pl}
                </option>
              ))}
            </select>
          )}

          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            aria-label="Filtrar por etiqueta de impedimento"
            className={`${
              existingPlatoons.length > 1 ? 'col-span-2 sm:col-span-1' : ''
            } w-full sm:w-auto sm:max-w-[220px] min-w-0 max-w-full min-h-[42px] lg:min-h-[38px] text-base sm:text-sm bg-surface border border-line rounded-md px-2.5 py-2 text-ink focus:outline-none focus:border-olive`}
          >
            <option value="ALL">Todas as etiquetas</option>
            {data.tags.map((t) => (
              <option key={t.id} value={t.id}>
                Etiqueta: {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Quick Initial Folga Migration Mode Banner */}
      {quickFolgaMode && (
        <div className="p-3.5 rounded-md bg-olive-soft/75 border border-olive/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2 text-ink min-w-0">
            <CalendarClock className="h-4 w-4 text-olive shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-semibold">Edição de Folgas Iniciais ativa</p>
              <p className="text-ink-secondary mt-0.5">
                Informe a data do último serviço Branca e Vermelha diretamente nas colunas da tabela. Cada alteração é salva automaticamente e recalcula a folga na hora.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setQuickFolgaMode(false)}
            className="min-h-[40px] lg:min-h-0 px-3 py-2 lg:py-1.5 text-xs font-semibold rounded bg-olive text-white hover:bg-olive-hover whitespace-nowrap w-full sm:w-auto shrink-0"
          >
            Concluir Edição
          </button>
        </div>
      )}

      {/* Bulk Selection Action Toolbar */}
      {validSelectedIds.length > 0 && (
        <div className="bg-ink text-white rounded-md p-3.5 shadow-md space-y-3">
          <div className="flex flex-col lg:flex-row lg:flex-wrap lg:items-center justify-between gap-2.5">
            <div className="flex items-center justify-between sm:justify-start gap-2 text-xs min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <CheckSquare className="h-4 w-4 text-emerald-400 shrink-0" />
                <span className="font-semibold truncate">
                  {validSelectedIds.length} militar{validSelectedIds.length === 1 ? '' : 'es'}{' '}
                  selecionado{validSelectedIds.length === 1 ? '' : 's'}
                </span>
              </div>
              <button
                type="button"
                onClick={clearSelection}
                className="min-h-[40px] lg:min-h-0 px-2 py-1 text-white/75 hover:text-white underline shrink-0"
              >
                Limpar seleção
              </button>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 w-full lg:w-auto">
              <button
                type="button"
                onClick={() => {
                  setBulkTagIds([]);
                  setBulkNote('');
                  setBulkReturnDate('');
                  setBulkPanel(bulkPanel === 'add_tags' ? null : 'add_tags');
                }}
                className={`min-h-[40px] lg:min-h-0 px-2.5 py-2 lg:py-1.5 text-xs font-medium rounded border transition-colors inline-flex items-center justify-center text-center ${
                  bulkPanel === 'add_tags'
                    ? 'bg-white text-ink border-white'
                    : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                }`}
              >
                Aplicar Etiqueta
              </button>

              <button
                type="button"
                onClick={() => {
                  setBulkTagIds([]);
                  setBulkPanel(bulkPanel === 'remove_tags' ? null : 'remove_tags');
                }}
                className={`min-h-[40px] lg:min-h-0 px-2.5 py-2 lg:py-1.5 text-xs font-medium rounded border transition-colors inline-flex items-center justify-center text-center ${
                  bulkPanel === 'remove_tags'
                    ? 'bg-white text-ink border-white'
                    : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                }`}
              >
                Remover Etiqueta
              </button>

              <button
                type="button"
                onClick={() => {
                  const count = validSelectedIds.length;
                  onBulkUpdatePersonnel(validSelectedIds, { type: 'set_apto' });
                  onNotify(
                    `${count} ${
                      count === 1 ? 'militar retornado' : 'militares retornados'
                    } para Apto ao serviço.`
                  );
                  clearSelection();
                }}
                className="min-h-[40px] lg:min-h-0 px-2.5 py-2 lg:py-1.5 text-xs font-medium rounded bg-emerald-600 hover:bg-emerald-500 text-white transition-colors inline-flex items-center justify-center text-center"
              >
                Marcar Aptos
              </button>

              <button
                type="button"
                onClick={() => {
                  setBulkPlatoon(existingPlatoons[0] || '');
                  setBulkPanel(bulkPanel === 'platoon' ? null : 'platoon');
                }}
                className={`min-h-[40px] lg:min-h-0 px-2.5 py-2 lg:py-1.5 text-xs font-medium rounded border transition-colors inline-flex items-center justify-center text-center ${
                  bulkPanel === 'platoon'
                    ? 'bg-white text-ink border-white'
                    : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                }`}
              >
                Trocar Pelotão
              </button>

              <button
                type="button"
                onClick={() => {
                  setBulkRank(allRanks[0]?.code || 'Sd EV');
                  setBulkPanel(bulkPanel === 'rank' ? null : 'rank');
                }}
                className={`min-h-[40px] lg:min-h-0 px-2.5 py-2 lg:py-1.5 text-xs font-medium rounded border transition-colors inline-flex items-center justify-center text-center ${
                  bulkPanel === 'rank'
                    ? 'bg-white text-ink border-white'
                    : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                }`}
              >
                Trocar Graduação
              </button>

              <button
                type="button"
                onClick={() => setBulkPanel(bulkPanel === 'delete' ? null : 'delete')}
                className={`min-h-[40px] lg:min-h-0 px-2.5 py-2 lg:py-1.5 text-xs font-medium rounded border transition-colors inline-flex items-center justify-center text-center ${
                  bulkPanel === 'delete'
                    ? 'bg-vermelha text-white border-vermelha'
                    : 'bg-vermelha/80 text-white border-vermelha hover:bg-vermelha'
                }`}
              >
                Excluir
              </button>
            </div>
          </div>

          {/* Bulk Sub-panel */}
          {bulkPanel && (
            <div className="pt-3 border-t border-white/15 space-y-3">
              {(bulkPanel === 'add_tags' || bulkPanel === 'remove_tags') && (
                <>
                  <p className="text-xs text-white/85">
                    {bulkPanel === 'add_tags'
                      ? 'Escolha as etiquetas para aplicar em todos os militares selecionados:'
                      : 'Escolha as etiquetas para remover de todos os militares selecionados:'}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {data.tags.map((tag) => {
                      const active = bulkTagIds.includes(tag.id);
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          onClick={() =>
                            setBulkTagIds((prev) =>
                              active ? prev.filter((id) => id !== tag.id) : [...prev, tag.id]
                            )
                          }
                          className={`min-h-[40px] lg:min-h-[34px] px-2.5 py-1.5 text-xs font-medium rounded border transition-colors max-w-full truncate ${
                            active
                              ? 'bg-emerald-500 text-white border-emerald-400'
                              : 'bg-white/10 text-white/85 border-white/20 hover:bg-white/20'
                          }`}
                        >
                          {active ? '✓ ' : ''}
                          {tag.label}
                        </button>
                      );
                    })}
                  </div>

                  {bulkPanel === 'add_tags' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      <div className="min-w-0">
                        <label className="block text-[11px] text-white/75 mb-1">
                          Observação ou documento
                        </label>
                        <input
                          type="text"
                          value={bulkNote}
                          onChange={(e) => setBulkNote(e.target.value)}
                          placeholder="Ex.: BI nº 45"
                          className="w-full min-w-0 min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm rounded bg-white/10 border border-white/20 text-white placeholder:text-white/50 focus:outline-none focus:border-white"
                        />
                      </div>
                      <div className="min-w-0">
                        <label className="block text-[11px] text-white/75 mb-1">
                          Previsão de retorno (opcional)
                        </label>
                        <input
                          type="date"
                          value={bulkReturnDate}
                          onChange={(e) => setBulkReturnDate(e.target.value)}
                          title="Previsão de retorno"
                          className="w-full min-w-0 min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm font-mono rounded bg-white/10 border border-white/20 text-white focus:outline-none focus:border-white"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

              {bulkPanel === 'platoon' && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    type="text"
                    list="platoon-suggestions"
                    value={bulkPlatoon}
                    onChange={(e) => setBulkPlatoon(e.target.value)}
                    placeholder="Novo pelotão ou fração, ex.: 2º Pel"
                    aria-label="Novo pelotão ou fração"
                    className="w-full sm:flex-1 sm:min-w-[200px] min-w-0 min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm rounded bg-white/10 border border-white/20 text-white placeholder:text-white/50 focus:outline-none focus:border-white"
                  />
                </div>
              )}

              {bulkPanel === 'rank' && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <select
                    value={bulkRank}
                    onChange={(e) => setBulkRank(e.target.value)}
                    aria-label="Nova graduação"
                    className="w-full sm:w-auto sm:min-w-[240px] max-w-full min-w-0 min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm rounded bg-surface text-ink border border-line focus:outline-none"
                  >
                    {allRanks.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.code} — {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {bulkPanel === 'delete' && (
                <p className="text-xs text-red-200">
                  Tem certeza que deseja remover permanentemente os{' '}
                  <strong>{validSelectedIds.length}</strong> militares selecionados do efetivo?
                </p>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setBulkPanel(null)}
                  className="min-h-[40px] lg:min-h-[34px] w-full sm:w-auto px-3 py-2 lg:py-1.5 text-xs text-white/80 hover:text-white rounded border border-white/15 sm:border-transparent"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleApplyBulkAction}
                  className={`min-h-[42px] lg:min-h-[34px] w-full sm:w-auto px-3.5 py-2 lg:py-1.5 text-xs font-semibold rounded transition-colors ${
                    bulkPanel === 'delete'
                      ? 'bg-vermelha hover:bg-red-700 text-white'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-white'
                  }`}
                >
                  {bulkPanel === 'delete' ? 'Confirmar Exclusão em Lote' : 'Aplicar aos Selecionados'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Shared platoon datalist */}
      <datalist id="platoon-suggestions">
        {platoonSuggestions.map((pl) => (
          <option key={pl} value={pl} />
        ))}
      </datalist>

      {/* Personnel Table & Mobile Cards */}
      <div className="bg-surface border border-line rounded-md overflow-hidden">
        {filteredPersonnel.length === 0 ? (
          <div className="p-6 sm:p-10 text-center">
            <p className="text-sm font-medium text-ink">Nenhum militar encontrado</p>
            <p className="text-xs text-ink-muted mt-1">
              {data.personnel.length === 0
                ? 'Cadastre o efetivo da subunidade ou importe uma planilha para começar.'
                : 'Ajuste os filtros de busca, graduação, pelotão ou etiqueta.'}
            </p>
            {data.personnel.length === 0 && (
              <div className="mt-4 flex flex-col sm:flex-row items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setBatchImportOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] lg:min-h-0 w-full sm:w-auto px-4 py-2 text-xs font-semibold border border-olive/35 bg-olive-soft text-olive rounded-md hover:bg-olive-soft/80"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Importar Planilha</span>
                </button>
                <button
                  type="button"
                  onClick={openAddModal}
                  className="min-h-[42px] lg:min-h-0 w-full sm:w-auto px-4 py-2 text-xs font-medium bg-olive text-white rounded-md hover:bg-olive-hover"
                >
                  Cadastrar Primeiro Militar
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Card List (< md) */}
            <div className="md:hidden">
              <div className="px-3.5 py-2 bg-canvas/70 border-b border-line flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2.5 min-h-[40px] cursor-pointer select-none min-w-0">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAllFiltered}
                    aria-label="Selecionar todos os militares filtrados"
                    className="h-4 w-4 rounded border-line-strong accent-olive cursor-pointer shrink-0"
                  />
                  <span className="text-xs font-medium text-ink-secondary truncate">
                    {allFilteredSelected ? 'Desmarcar todos' : 'Selecionar todos'}
                  </span>
                </label>
                <span className="text-xs font-mono tabular-nums text-ink-muted shrink-0">
                  {validSelectedIds.length > 0
                    ? `${validSelectedIds.length} selecionado${validSelectedIds.length === 1 ? '' : 's'}`
                    : `${filteredPersonnel.length} militar${filteredPersonnel.length === 1 ? '' : 'es'}`}
                </span>
              </div>

              <div className="divide-y divide-line">
                {filteredPersonnel.map((person) => {
                  const m = metricsMap[person.id];
                  const tags = person.impedimentTagIds
                    .map((id) => tagMap.get(id))
                    .filter((t): t is ImpedimentTag => Boolean(t));
                  const isSelected = selectedIdSet.has(person.id);
                  const readiness = getPersonReadinessMode(
                    person,
                    data.tags,
                    allKnownPostNames
                  );
                  const isTotallyInapto = person.status === 'inapto' || readiness.mode === 'inapto';

                  return (
                    <article
                      key={person.id}
                      className={`p-3.5 space-y-3 transition-colors ${
                        isSelected
                          ? 'bg-olive-soft/65'
                          : person.status === 'inapto'
                          ? 'bg-vermelha-soft/25'
                          : ''
                      }`}
                    >
                      {/* Top row: selection checkbox + identity + APTO/INAPTO badge */}
                      <div className="flex items-start gap-2.5">
                        <label className="min-h-[40px] min-w-[40px] -ml-1.5 -mt-1 inline-flex items-center justify-center cursor-pointer shrink-0">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectOne(person.id)}
                            aria-label={`Selecionar ${person.rank} ${person.warName}`}
                            className="h-4 w-4 rounded border-line-strong accent-olive cursor-pointer"
                          />
                        </label>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                            <span className="text-sm font-semibold text-ink">{person.rank}</span>
                            <span className="text-sm font-bold text-ink">{person.warName}</span>
                            <span className="text-xs font-mono text-ink-muted tabular-nums">
                              Nº {person.number}
                            </span>
                          </div>
                          <p className="text-xs text-ink-muted truncate mt-0.5">
                            {person.platoon}
                            {person.fullName ? ` · ${person.fullName}` : ''}
                          </p>
                        </div>

                        <span
                          className={`px-2 py-0.5 text-[11px] font-semibold rounded border shrink-0 ${
                            isTotallyInapto
                              ? 'bg-vermelha-soft text-vermelha border-vermelha-line'
                              : 'bg-olive-soft text-olive border-olive/25'
                          }`}
                        >
                          {isTotallyInapto ? 'Inapto' : 'Apto'}
                        </span>
                      </div>

                      {/* Tags, scheduled dates, and notes */}
                      {(tags.length > 0 ||
                        person.impedimentStartDate ||
                        person.returnDate ||
                        person.impedimentNote) && (
                        <div className="space-y-1.5 pl-0.5">
                          {(tags.length > 0 ||
                            person.impedimentStartDate ||
                            person.returnDate) && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {tags.map((tag) => (
                                <ImpedimentTagBadge key={tag.id} tag={tag} compact />
                              ))}
                              {person.impedimentStartDate && (
                                <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                                  Início {formatDateBR(person.impedimentStartDate)}
                                </span>
                              )}
                              {person.returnDate && (
                                <span
                                  className={`text-[11px] font-mono tabular-nums ${
                                    m?.isReturnDatePassed
                                      ? 'text-alerta font-semibold'
                                      : 'text-ink-muted'
                                  }`}
                                >
                                  Ret. {formatDateBR(person.returnDate)}
                                </span>
                              )}
                            </div>
                          )}
                          {person.impedimentNote && (
                            <p className="text-xs text-ink-secondary break-words">
                              {person.impedimentNote}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Folga & Service metrics (or Quick Folga editing inputs) */}
                      {quickFolgaMode ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 rounded-md bg-olive-soft/45 border border-olive/25">
                          <div className="min-w-0">
                            <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                              Última Branca
                            </label>
                            <input
                              type="date"
                              value={person.initialLastBrancaDate || ''}
                              onChange={(e) =>
                                onUpdateInitialDates(person.id, {
                                  initialLastBrancaDate: e.target.value,
                                })
                              }
                              aria-label={`Última Escala Branca de ${person.warName}`}
                              className="w-full min-w-0 min-h-[40px] px-2.5 py-1.5 text-base sm:text-sm font-mono border border-line rounded bg-surface text-ink focus:outline-none focus:border-olive"
                            />
                            <span className="block text-[11px] font-mono text-ink-muted mt-1">
                              {m?.folgaBrancaDays !== null && m?.folgaBrancaDays !== undefined
                                ? `Folga atual: ${m.folgaBrancaDays}d`
                                : 'Nunca serviu'}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                              Última Vermelha
                            </label>
                            <input
                              type="date"
                              value={person.initialLastVermelhaDate || ''}
                              onChange={(e) =>
                                onUpdateInitialDates(person.id, {
                                  initialLastVermelhaDate: e.target.value,
                                })
                              }
                              aria-label={`Última Escala Vermelha de ${person.warName}`}
                              className="w-full min-w-0 min-h-[40px] px-2.5 py-1.5 text-base sm:text-sm font-mono border border-line rounded bg-surface text-ink focus:outline-none focus:border-olive"
                            />
                            <span className="block text-[11px] font-mono text-ink-muted mt-1">
                              {m?.folgaVermelhaDays !== null && m?.folgaVermelhaDays !== undefined
                                ? `Folga atual: ${m.folgaVermelhaDays}d`
                                : 'Nunca serviu'}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-2 p-2.5 rounded-md bg-canvas/70 border border-line text-xs font-mono tabular-nums">
                          <div className="min-w-0">
                            <span className="block text-[10px] font-sans uppercase tracking-wider text-ink-muted">
                              Branca
                            </span>
                            {m?.folgaBrancaDays === null || m?.folgaBrancaDays === undefined ? (
                              <span className="text-olive font-medium text-[11px]">
                                Nunca serviu
                              </span>
                            ) : (
                              <span className="font-semibold text-ink">{m.folgaBrancaDays}d</span>
                            )}
                            {m?.lastBrancaDate && (
                              <span className="block text-[10px] text-ink-muted truncate">
                                {formatDateBR(m.lastBrancaDate)}
                              </span>
                            )}
                          </div>

                          <div className="min-w-0">
                            <span className="block text-[10px] font-sans uppercase tracking-wider text-ink-muted">
                              Vermelha
                            </span>
                            {m?.folgaVermelhaDays === null || m?.folgaVermelhaDays === undefined ? (
                              <span className="text-vermelha font-medium text-[11px]">
                                Nunca serviu
                              </span>
                            ) : (
                              <span className="font-semibold text-ink">{m.folgaVermelhaDays}d</span>
                            )}
                            {m?.lastVermelhaDate && (
                              <span className="block text-[10px] text-ink-muted truncate">
                                {formatDateBR(m.lastVermelhaDate)}
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 text-right">
                            <span className="block text-[10px] font-sans uppercase tracking-wider text-ink-muted">
                              Serviços
                            </span>
                            <span className="text-ink-secondary font-medium">
                              {m?.totalBranca || 0}B
                              <span className="mx-0.5 text-line-strong">/</span>
                              <span className="text-vermelha">{m?.totalVermelha || 0}V</span>
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Card Action Buttons */}
                      {confirmDeleteId === person.id ? (
                        <div className="p-2 rounded-md bg-vermelha-soft border border-vermelha-line flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onDeletePersonnel(person.id);
                              setConfirmDeleteId(null);
                              onNotify(`${person.rank} ${person.warName} removido do efetivo.`);
                            }}
                            className="flex-1 min-h-[40px] px-3 py-1.5 text-xs font-semibold bg-vermelha text-white rounded-md"
                          >
                            Confirmar Exclusão
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="flex-1 min-h-[40px] px-3 py-1.5 text-xs font-medium bg-surface border border-line text-ink-secondary rounded-md"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          <button
                            type="button"
                            onClick={() => openReadinessModal(person)}
                            aria-label={`Alterar situação de ${person.warName}`}
                            className="min-h-[40px] px-2.5 py-1.5 text-xs font-medium rounded-md border border-line bg-surface text-ink-secondary hover:text-olive hover:border-olive/40 inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Tag className="h-3.5 w-3.5 shrink-0" />
                            <span>Prontidão</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setHistoryTarget(person)}
                            aria-label={`Ficha de serviços de ${person.warName}`}
                            className="min-h-[40px] px-2.5 py-1.5 text-xs font-medium rounded-md border border-line bg-surface text-ink-secondary hover:text-ink inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <FileText className="h-3.5 w-3.5 shrink-0" />
                            <span>Ficha</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(person)}
                            aria-label={`Editar ${person.warName}`}
                            className="min-h-[40px] px-2.5 py-1.5 text-xs font-medium rounded-md border border-line bg-surface text-ink-secondary hover:text-ink inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5 shrink-0" />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(person.id)}
                            aria-label={`Excluir ${person.warName}`}
                            className="min-h-[40px] px-2.5 py-1.5 text-xs font-medium rounded-md border border-line bg-surface text-ink-muted hover:text-vermelha hover:bg-vermelha-soft hover:border-vermelha-line inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5 shrink-0" />
                            <span>Excluir</span>
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>

            {/* Tablet & Desktop Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-canvas/70 border-b border-line text-left text-xs text-ink-muted">
                    <th className="pl-1.5 pr-0.5 lg:pl-3.5 lg:pr-1 py-1 lg:py-3 w-11 lg:w-9">
                      <label className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 inline-flex items-center justify-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allFilteredSelected}
                          onChange={toggleSelectAllFiltered}
                          aria-label="Selecionar todos os militares filtrados"
                          className="h-4 w-4 rounded border-line-strong accent-olive cursor-pointer align-middle"
                        />
                      </label>
                    </th>
                    <th className="px-2.5 lg:px-3 py-3 font-medium">Graduação / Nº</th>
                    <th className="px-2.5 lg:px-4 py-3 font-medium">Nome de Guerra</th>
                    <th className="px-2.5 lg:px-4 py-3 font-medium text-right whitespace-nowrap">
                      {quickFolgaMode ? 'Última Branca' : 'Folga Branca'}
                    </th>
                    <th className="px-2.5 lg:px-4 py-3 font-medium text-right whitespace-nowrap">
                      {quickFolgaMode ? 'Última Vermelha' : 'Folga Vermelha'}
                    </th>
                    <th className="px-2.5 lg:px-4 py-3 font-medium text-right">Serviços</th>
                    <th className="px-2.5 lg:px-4 py-3 font-medium">Situação</th>
                    <th className="px-2.5 lg:px-4 py-3 font-medium text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredPersonnel.map((person) => {
                    const m = metricsMap[person.id];
                    const tags = person.impedimentTagIds
                      .map((id) => tagMap.get(id))
                      .filter((t): t is ImpedimentTag => Boolean(t));
                    const isSelected = selectedIdSet.has(person.id);

                    return (
                      <tr
                        key={person.id}
                        className={`transition-colors ${
                          isSelected
                            ? 'bg-olive-soft/65'
                            : person.status === 'inapto'
                            ? 'bg-vermelha-soft/25 hover:bg-vermelha-soft/45'
                            : 'hover:bg-canvas/60'
                        }`}
                      >
                        <td className="pl-1.5 pr-0.5 lg:pl-3.5 lg:pr-1 py-1 lg:py-3 w-11 lg:w-9">
                          <label className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 inline-flex items-center justify-center cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectOne(person.id)}
                              aria-label={`Selecionar ${person.rank} ${person.warName}`}
                              className="h-4 w-4 rounded border-line-strong accent-olive cursor-pointer align-middle"
                            />
                          </label>
                        </td>

                        <td className="px-2.5 lg:px-3 py-2.5 lg:py-3 whitespace-nowrap">
                          <span className="font-semibold text-ink">{person.rank}</span>
                          <span className="ml-1.5 lg:ml-2 text-xs font-mono text-ink-muted tabular-nums">
                            Nº {person.number}
                          </span>
                        </td>

                        <td className="px-2.5 lg:px-4 py-2.5 lg:py-3">
                          <p className="font-medium text-ink">{person.warName}</p>
                          <p className="text-xs text-ink-muted">
                            {person.platoon}
                            {person.fullName ? ` · ${person.fullName}` : ''}
                          </p>
                        </td>

                        <td className="px-2.5 lg:px-4 py-2.5 lg:py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          {quickFolgaMode ? (
                            <div className="inline-flex flex-col items-end gap-0.5">
                              <input
                                type="date"
                                value={person.initialLastBrancaDate || ''}
                                onChange={(e) =>
                                  onUpdateInitialDates(person.id, {
                                    initialLastBrancaDate: e.target.value,
                                  })
                                }
                                aria-label={`Última Escala Branca de ${person.warName}`}
                                className="px-2 py-1 text-base lg:text-xs font-mono border border-line rounded bg-surface text-ink min-h-[40px] lg:min-h-0 focus:outline-none focus:border-olive"
                              />
                              <span className="text-[10px] text-ink-muted">
                                {m?.folgaBrancaDays !== null && m?.folgaBrancaDays !== undefined
                                  ? `Folga atual: ${m.folgaBrancaDays}d`
                                  : 'Nunca serviu'}
                              </span>
                            </div>
                          ) : (
                            <>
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
                            </>
                          )}
                        </td>

                        <td className="px-2.5 lg:px-4 py-2.5 lg:py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          {quickFolgaMode ? (
                            <div className="inline-flex flex-col items-end gap-0.5">
                              <input
                                type="date"
                                value={person.initialLastVermelhaDate || ''}
                                onChange={(e) =>
                                  onUpdateInitialDates(person.id, {
                                    initialLastVermelhaDate: e.target.value,
                                  })
                                }
                                aria-label={`Última Escala Vermelha de ${person.warName}`}
                                className="px-2 py-1 text-base lg:text-xs font-mono border border-line rounded bg-surface text-ink min-h-[40px] lg:min-h-0 focus:outline-none focus:border-olive"
                              />
                              <span className="text-[10px] text-ink-muted">
                                {m?.folgaVermelhaDays !== null && m?.folgaVermelhaDays !== undefined
                                  ? `Folga atual: ${m.folgaVermelhaDays}d`
                                  : 'Nunca serviu'}
                              </span>
                            </div>
                          ) : (
                            <>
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
                            </>
                          )}
                        </td>

                        <td className="px-2.5 lg:px-4 py-2.5 lg:py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap text-ink-secondary">
                          <span>{m?.totalBranca || 0}B</span>
                          <span className="mx-1 text-line-strong">/</span>
                          <span className="text-vermelha">{m?.totalVermelha || 0}V</span>
                        </td>

                        <td className="px-2.5 lg:px-4 py-2.5 lg:py-3">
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
                                    className="min-h-[40px] lg:min-h-0 px-1.5 lg:px-0 inline-flex items-center text-xs text-ink-muted hover:text-olive hover:underline whitespace-nowrap"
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

                        <td className="px-2.5 lg:px-4 py-2.5 lg:py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-0.5 lg:gap-1">
                            <button
                              type="button"
                              onClick={() => openReadinessModal(person)}
                              title="Alterar aptidão e etiquetas"
                              className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 inline-flex items-center justify-center p-1.5 text-ink-secondary hover:text-olive hover:bg-surface-muted rounded transition-colors"
                              aria-label={`Alterar situação de ${person.warName}`}
                            >
                              <Tag className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setHistoryTarget(person)}
                              title="Ver ficha de serviços e postos tirados"
                              className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 inline-flex items-center justify-center p-1.5 text-ink-secondary hover:text-ink hover:bg-surface-muted rounded transition-colors"
                              aria-label={`Ficha de serviços de ${person.warName}`}
                            >
                              <FileText className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(person)}
                              title="Editar cadastro"
                              className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 inline-flex items-center justify-center p-1.5 text-ink-secondary hover:text-ink hover:bg-surface-muted rounded transition-colors"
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
                                  className="min-h-[40px] lg:min-h-0 px-2.5 lg:px-2 py-1 text-[11px] font-medium bg-vermelha text-white rounded"
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="min-h-[40px] lg:min-h-0 px-2 lg:px-1.5 py-1 text-[11px] text-ink-muted hover:text-ink"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(person.id)}
                                title="Remover do efetivo"
                                className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 inline-flex items-center justify-center p-1.5 text-ink-muted hover:text-vermelha hover:bg-vermelha-soft rounded transition-colors"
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
          </>
        )}
      </div>

      {/* Modal: Batch Import */}
      {batchImportOpen && (
        <BatchImportModal
          data={data}
          existingPlatoons={platoonSuggestions}
          onImport={onBulkImportPersonnel}
          onClose={() => setBatchImportOpen(false)}
          onNotify={onNotify}
        />
      )}

      {/* Modal: Add / Edit Personnel */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-ink/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="person-form-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFormOpen(false);
          }}
        >
          <div className="w-full sm:max-w-lg max-h-[92dvh] sm:max-h-[90dvh] rounded-t-2xl sm:rounded-lg bg-surface border border-line shadow-xl flex flex-col overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-line flex items-center justify-between gap-2 shrink-0 bg-surface">
              <div className="flex items-center gap-2 min-w-0">
                <h3
                  id="person-form-modal-title"
                  className="text-base font-display font-bold text-ink truncate"
                >
                  {editingPerson ? 'Editar Militar' : 'Cadastrar Militar'}
                </h3>
                {!editingPerson && sessionAddedCount > 0 && (
                  <span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded bg-olive-soft text-olive tabular-nums whitespace-nowrap shrink-0">
                    +{sessionAddedCount} salvo{sessionAddedCount === 1 ? '' : 's'}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="inline-flex items-center justify-center h-10 w-10 -mr-1.5 text-ink-muted hover:text-ink hover:bg-surface-muted rounded-md shrink-0"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitPerson}
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
                {duplicateMatch && (
                  <div className="p-3 rounded-md bg-alerta-soft border border-alerta-line text-xs text-ink flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-alerta shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-semibold text-alerta">Possível duplicidade detectada</p>
                      <p className="text-ink-secondary mt-0.5">
                        Já existe no efetivo:{' '}
                        <strong>
                          {duplicateMatch.rank} {duplicateMatch.warName}
                        </strong>{' '}
                        — Nº {duplicateMatch.number} · {duplicateMatch.platoon}.
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-ink-secondary mb-1">
                      Posto ou Graduação *
                    </label>
                    <select
                      value={fRank}
                      onChange={(e) => setFRank(e.target.value)}
                      className="w-full min-w-0 min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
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

                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-ink-secondary mb-1">
                      Número *
                    </label>
                    <input
                      type="text"
                      required
                      value={fNumber}
                      onChange={(e) => setFNumber(e.target.value)}
                      placeholder="Ex.: 204"
                      className="w-full min-w-0 min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm font-mono border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-ink-secondary mb-1">
                      Nome de Guerra *
                    </label>
                    <input
                      ref={warNameInputRef}
                      type="text"
                      required
                      value={fWarName}
                      onChange={(e) => setFWarName(e.target.value)}
                      placeholder="Ex.: Cavalcante"
                      className="w-full min-w-0 min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-ink-secondary mb-1">
                      Pelotão ou Fração
                    </label>
                    <input
                      type="text"
                      list="platoon-suggestions"
                      value={fPlatoon}
                      onChange={(e) => setFPlatoon(e.target.value)}
                      placeholder="Ex.: 1º Pel, 2º Pel, Pel Ap"
                      className="w-full min-w-0 min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-medium text-ink-secondary">
                      Nome Completo
                    </label>
                    <span className="text-[11px] text-ink-muted">Opcional</span>
                  </div>
                  <input
                    type="text"
                    value={fFullName}
                    onChange={(e) => setFFullName(e.target.value)}
                    placeholder="Nome completo para referência"
                    className="w-full min-w-0 min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                  />
                </div>

                {/* Tags right in the add/edit form */}
                {data.tags.length > 0 && (
                  <div className="pt-3 border-t border-line">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="text-xs font-semibold text-ink">
                        Etiquetas e Segmento
                      </label>
                      {fTagIds.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setFTagIds([])}
                          className="min-h-[40px] lg:min-h-[32px] px-2 lg:px-1.5 inline-flex items-center text-xs text-ink-muted hover:text-ink"
                        >
                          Limpar seleção · {fTagIds.length}
                        </button>
                      ) : (
                        <span className="text-[11px] text-ink-muted">Opcional</span>
                      )}
                    </div>
                    <p className="text-[11px] text-ink-muted mb-2">
                      Associe segmento ou impedimentos aplicáveis a este militar.
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {data.tags.map((tag) => {
                        const selected = fTagIds.includes(tag.id);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            onClick={() =>
                              setFTagIds((prev) =>
                                selected
                                  ? prev.filter((id) => id !== tag.id)
                                  : [...prev, tag.id]
                              )
                            }
                            className={`min-h-[40px] lg:min-h-[32px] px-3 py-1.5 text-xs font-medium rounded border transition-colors max-w-full truncate ${
                              selected
                                ? 'bg-ink text-white border-ink'
                                : 'bg-surface text-ink-secondary border-line hover:border-ink-muted'
                            }`}
                          >
                            {selected ? '✓ ' : ''}
                            {tag.label}
                          </button>
                        );
                      })}
                    </div>
                    {fTagIds.some((tid) => {
                      const t = tagMap.get(tid);
                      return t && t.scope !== 'custom_posts';
                    }) && (
                      <p className="text-[11px] text-vermelha mt-1.5">
                        Etiqueta de bloqueio total selecionada: o militar será salvo como <strong>Impedido</strong>.
                      </p>
                    )}
                  </div>
                )}

                <div className="pt-3 border-t border-line">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <p className="text-xs font-semibold text-ink">
                      Folgas Iniciais
                    </p>
                    <span className="text-[11px] text-ink-muted">Opcional</span>
                  </div>
                  <p className="text-[11px] text-ink-muted mb-3">
                    Informe a data do último serviço anterior ao uso do sistema para calcular a folga corretamente desde o primeiro dia.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <label className="block text-xs text-ink-secondary mb-1">
                        Último Serviço — Branca
                      </label>
                      <input
                        type="date"
                        value={fInitialBranca}
                        onChange={(e) => setFInitialBranca(e.target.value)}
                        className="w-full min-w-0 min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm font-mono border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs text-ink-secondary mb-1">
                        Último Serviço — Vermelha
                      </label>
                      <input
                        type="date"
                        value={fInitialVermelha}
                        onChange={(e) => setFInitialVermelha(e.target.value)}
                        className="w-full min-w-0 min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm font-mono border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-4 sm:px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-line bg-surface shrink-0 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="min-h-[42px] lg:min-h-[38px] w-full sm:w-auto px-3.5 py-2 text-sm font-medium border border-line rounded-md text-ink-secondary hover:text-ink"
                >
                  {sessionAddedCount > 0 ? 'Concluir' : 'Cancelar'}
                </button>
                {!editingPerson && (
                  <button
                    type="button"
                    disabled={!fWarName.trim() || !fNumber.trim()}
                    onClick={() => savePersonFromForm(true)}
                    className="min-h-[42px] lg:min-h-[38px] w-full sm:w-auto px-3.5 py-2 text-sm font-medium border border-olive/40 bg-olive-soft text-olive rounded-md hover:bg-olive-soft/80 disabled:opacity-50"
                  >
                    Salvar e Próximo
                  </button>
                )}
                <button
                  type="submit"
                  className="min-h-[44px] lg:min-h-[38px] w-full sm:w-auto px-4 py-2 text-sm font-medium bg-olive text-white rounded-md hover:bg-olive-hover"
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
        <div
          className="fixed inset-0 z-50 bg-ink/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="readiness-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReadinessTarget(null);
          }}
        >
          <div className="w-full sm:max-w-lg max-h-[92dvh] sm:max-h-[90dvh] rounded-t-2xl sm:rounded-lg bg-surface border border-line shadow-xl flex flex-col overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-line flex items-center justify-between gap-2 shrink-0 bg-surface">
              <div className="min-w-0">
                <h3
                  id="readiness-modal-title"
                  className="text-base font-display font-bold text-ink truncate"
                >
                  Situação e Impedimentos
                </h3>
                <p className="text-xs text-ink-secondary mt-0.5 truncate">
                  {readinessTarget.rank} {readinessTarget.warName} · Nº {readinessTarget.number} ·{' '}
                  {readinessTarget.platoon}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReadinessTarget(null)}
                className="inline-flex items-center justify-center h-10 w-10 -mr-1.5 text-ink-muted hover:text-ink hover:bg-surface-muted rounded-md shrink-0"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveReadiness}
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
                {/* Apto / Inapto Switch */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                    className={`min-h-[44px] flex items-center justify-center gap-2 px-3 py-2.5 text-sm font-semibold rounded-md border transition-colors ${
                      rStatus === 'apto'
                        ? 'bg-olive text-white border-olive'
                        : 'bg-surface text-ink-secondary border-line hover:text-ink'
                    }`}
                  >
                    <UserCheck className="h-4 w-4 shrink-0" />
                    <span>Apto ao Serviço</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRStatus('inapto')}
                    className={`min-h-[44px] flex items-center justify-center gap-2 px-3 py-2.5 text-sm font-semibold rounded-md border transition-colors ${
                      rStatus === 'inapto'
                        ? 'bg-vermelha text-white border-vermelha'
                        : 'bg-surface text-ink-secondary border-line hover:text-vermelha'
                    }`}
                  >
                    <UserX className="h-4 w-4 shrink-0" />
                    <span>Inapto ao Serviço</span>
                  </button>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-ink">
                      Etiquetas do Militar
                    </label>
                    <p className="text-[11px] text-ink-muted mt-0.5 mb-2">
                      Selecione impedimentos totais ou regras específicas por posto de serviço.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {data.tags.map((tag) => {
                        const selected = rTagIds.includes(tag.id);
                        return (
                          <div
                            key={tag.id}
                            className={`inline-flex items-center rounded-[4px] border overflow-hidden max-w-full transition-colors ${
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
                              className="min-h-[40px] lg:min-h-[34px] px-3 py-1.5 text-xs font-medium text-left truncate min-w-0"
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
                              className={`min-h-[40px] min-w-[40px] lg:min-h-[34px] lg:min-w-[32px] inline-flex items-center justify-center px-2 border-l shrink-0 ${
                                selected
                                  ? 'border-white/20 text-white/80 hover:text-white'
                                  : 'border-line text-ink-muted hover:text-olive'
                              }`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Inline quick-create / edit tag */}
                  <div className="p-3 bg-canvas border border-line rounded-md space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-ink">
                        {editingTagId ? 'Editar Etiqueta' : 'Nova Etiqueta'}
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
                          className="min-h-[40px] lg:min-h-[32px] px-2 lg:px-1.5 inline-flex items-center text-xs text-ink-muted hover:text-ink"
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
                        className="w-full sm:flex-1 min-w-0 min-h-[42px] lg:min-h-[36px] px-3 py-2 lg:py-1.5 text-base sm:text-sm border border-line rounded bg-surface text-ink focus:outline-none focus:border-olive"
                      />
                      <select
                        value={newTagTone}
                        onChange={(e) => setNewTagTone(e.target.value as TagTone)}
                        aria-label="Cor da etiqueta"
                        className="w-full sm:w-auto min-w-0 max-w-full min-h-[42px] lg:min-h-[36px] px-2.5 py-2 lg:py-1.5 text-base sm:text-sm border border-line rounded bg-surface text-ink focus:outline-none focus:border-olive"
                      >
                        {TONE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-1 p-1 bg-surface-muted rounded border border-line">
                      <button
                        type="button"
                        onClick={() => setNewTagScope('all_blocked')}
                        className={`min-h-[40px] lg:min-h-[32px] px-2 py-1.5 text-[11px] sm:text-xs font-medium rounded transition-colors ${
                          newTagScope === 'all_blocked'
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-ink-secondary hover:text-ink'
                        }`}
                      >
                        Bloqueio Total
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewTagScope('custom_posts')}
                        className={`min-h-[40px] lg:min-h-[32px] px-2 py-1.5 text-[11px] sm:text-xs font-medium rounded transition-colors ${
                          newTagScope === 'custom_posts'
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-ink-secondary hover:text-ink'
                        }`}
                      >
                        Por Posto de Serviço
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
                                className="px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="text-ink font-medium truncate min-w-0">
                                  {postName}
                                </span>
                                <div className="inline-flex items-center p-0.5 bg-canvas border border-line rounded shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setInlineTagPostStatus(postName, 'apto')}
                                    className={`min-h-[40px] lg:min-h-[28px] px-3 lg:px-2.5 py-1 inline-flex items-center justify-center text-[11px] font-semibold rounded-[3px] ${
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
                                    className={`min-h-[40px] lg:min-h-[28px] px-3 lg:px-2.5 py-1 inline-flex items-center justify-center text-[11px] font-semibold rounded-[3px] ${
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
                        className="min-h-[40px] lg:min-h-[34px] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-surface border border-line rounded text-ink hover:bg-surface-muted whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{editingTagId ? 'Atualizar Etiqueta' : 'Criar Etiqueta'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {rStatus === 'inapto' && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <label className="block text-xs font-medium text-ink-secondary">
                                Início do Impedimento
                              </label>
                              <span className="text-[11px] text-ink-muted">Opcional</span>
                            </div>
                            <input
                              type="date"
                              value={rStartDate}
                              onChange={(e) => setRStartDate(e.target.value)}
                              className="w-full min-w-0 min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm font-mono border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <label className="block text-xs font-medium text-ink-secondary">
                                Previsão de Retorno
                              </label>
                              <span className="text-[11px] text-ink-muted">Opcional</span>
                            </div>
                            <input
                              type="date"
                              value={rReturnDate}
                              onChange={(e) => setRReturnDate(e.target.value)}
                              className="w-full min-w-0 min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm font-mono border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                            />
                          </div>
                        </div>
                        <p className="text-[11px] text-ink-muted">
                          Ao definir datas, o militar fica bloqueado apenas nesse intervalo e retorna automaticamente na data informada.
                        </p>
                      </div>
                    )}
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="block text-xs font-medium text-ink-secondary">
                          Documento ou Observação
                        </label>
                        <span className="text-[11px] text-ink-muted">Opcional</span>
                      </div>
                      <input
                        type="text"
                        value={rNote}
                        onChange={(e) => setRNote(e.target.value)}
                        placeholder="Ex.: BI nº 45, Ficha Médica..."
                        className="w-full min-w-0 min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-4 sm:px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-line bg-surface shrink-0 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReadinessTarget(null)}
                  className="min-h-[42px] lg:min-h-[38px] w-full sm:w-auto px-4 py-2 text-sm font-medium border border-line rounded-md text-ink-secondary hover:text-ink"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] lg:min-h-[38px] w-full sm:w-auto px-4 py-2 text-sm font-medium bg-olive text-white rounded-md hover:bg-olive-hover"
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
        <div
          className="fixed inset-0 z-50 bg-ink/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setHistoryTarget(null);
          }}
        >
          <div className="w-full sm:max-w-xl max-h-[92dvh] sm:max-h-[90dvh] rounded-t-2xl sm:rounded-lg bg-surface border border-line shadow-xl flex flex-col overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-line flex items-center justify-between gap-2 shrink-0 bg-surface">
              <div className="min-w-0">
                <h3
                  id="history-modal-title"
                  className="text-base font-display font-bold text-ink truncate"
                >
                  Ficha de Serviços — {historyTarget.rank} {historyTarget.warName}
                </h3>
                <p className="text-xs text-ink-secondary mt-0.5 font-mono tabular-nums truncate">
                  Nº {historyTarget.number} · {historyTarget.platoon} · {historyMetrics.totalBranca}{' '}
                  Branca / {historyMetrics.totalVermelha} Vermelha
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="inline-flex items-center justify-center h-10 w-10 -mr-1.5 text-ink-muted hover:text-ink hover:bg-surface-muted rounded-md shrink-0"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
              {/* Summary by post */}
              <div>
                <p className="text-xs font-semibold text-ink mb-2">
                  Resumo por Posto
                </p>
                {Object.keys(historyMetrics.postCounts).length === 0 ? (
                  <p className="text-xs text-ink-secondary">
                    Nenhum serviço registrado nas escalas confirmadas ainda.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {Object.entries(historyMetrics.postCounts).map(([postName, count]) => (
                      <div
                        key={postName}
                        className="px-3 py-2.5 border border-line rounded bg-canvas/60 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-medium text-ink truncate min-w-0">
                          {postName}
                        </span>
                        <span className="font-mono tabular-nums text-ink-secondary shrink-0">
                          {count}x · últ. {formatDateBR(historyMetrics.lastPostDates[postName])}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Full chronological duty list */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <p className="text-xs font-semibold text-ink">
                    Histórico Cronológico
                  </p>
                  <span className="px-1.5 py-0.5 rounded bg-surface-muted text-ink-secondary text-[11px] font-mono tabular-nums">
                    {historyMetrics.history.length}
                  </span>
                </div>
                {historyMetrics.history.length === 0 ? (
                  <p className="text-xs text-ink-secondary">Sem lançamentos no histórico.</p>
                ) : (
                  <>
                    {/* Mobile Cards (< sm) */}
                    <div className="sm:hidden border border-line rounded-md divide-y divide-line overflow-hidden">
                      {historyMetrics.history.map((item, idx) => (
                        <div
                          key={`${item.rosterId}-${idx}`}
                          className="p-3 bg-surface flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-ink truncate">{item.postName}</p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span
                                className={
                                  item.scaleType === 'vermelha'
                                    ? 'text-vermelha font-semibold'
                                    : 'text-ink-secondary font-medium'
                                }
                              >
                                {item.scaleType === 'vermelha' ? 'Vermelha' : 'Branca'}
                              </span>
                              {item.isHoliday && (
                                <span className="text-[11px] text-vermelha">· Feriado</span>
                              )}
                            </div>
                          </div>
                          <span className="font-mono tabular-nums text-ink shrink-0">
                            {formatDateBR(item.date)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Desktop/Tablet Table (sm+) */}
                    <div className="hidden sm:block overflow-x-auto border border-line rounded">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-canvas/70 border-b border-line text-left text-ink-muted">
                            <th className="px-3 py-2 font-medium">Data</th>
                            <th className="px-3 py-2 font-medium">Escala</th>
                            <th className="px-3 py-2 font-medium">Posto</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {historyMetrics.history.map((item, idx) => (
                            <tr key={`${item.rosterId}-${idx}`}>
                              <td className="px-3 py-2 font-mono tabular-nums text-ink whitespace-nowrap">
                                {formatDateBR(item.date)}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                <span
                                  className={
                                    item.scaleType === 'vermelha'
                                      ? 'text-vermelha font-semibold'
                                      : 'text-ink font-medium'
                                  }
                                >
                                  {item.scaleType === 'vermelha' ? 'Vermelha' : 'Branca'}
                                </span>
                                {item.isHoliday && (
                                  <span className="ml-1.5 text-[11px] text-vermelha">· Feriado</span>
                                )}
                              </td>
                              <td className="px-3 py-2 font-medium text-ink break-words">
                                {item.postName}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="px-4 sm:px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-line bg-surface shrink-0 flex justify-end">
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="min-h-[42px] lg:min-h-[36px] w-full sm:w-auto px-4 py-2 text-sm font-medium border border-line rounded-md text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
