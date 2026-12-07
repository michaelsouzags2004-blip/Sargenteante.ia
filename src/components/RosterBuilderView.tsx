import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eraser,
  FileText,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  AppData,
  DailyRoster,
  DailyRosterPost,
  DutySwapRecord,
  PostTemplate,
  ScaleType,
} from '../types/roster';
import {
  addDaysISO,
  findHolidayForDate,
  formatDateBR,
  formatLongDateBR,
  formatRestDuration,
  inferScaleType,
  isWeekendISO,
  todayISO,
} from '../utils/date';
import {
  autoBuildDailyRoster,
  computeAllMetrics,
  evaluateCandidatesForPost,
  getAllRanks,
  getPersonPostEligibility,
} from '../utils/risgEngine';
import { copyTextToClipboard, formatRosterForWhatsApp } from '../utils/whatsappFormatter';
import { DocxExportModal } from './DocxExportModal';
import { ImpedimentTagBadge } from './ImpedimentTagBadge';
import { WeeklyPlannerModal } from './WeeklyPlannerModal';

interface RosterBuilderViewProps {
  data: AppData;
  initialDate: string;
  onDateChange: (date: string) => void;
  onSaveRoster: (roster: DailyRoster) => void;
  onSaveRostersBatch?: (rosters: DailyRoster[]) => void;
  onNotify: (message: string, tone?: 'success' | 'warning') => void;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function buildPostsFromTemplates(
  templates: PostTemplate[],
  scaleType: ScaleType
): DailyRosterPost[] {
  const posts: DailyRosterPost[] = [];
  for (const tpl of templates) {
    const count = scaleType === 'vermelha' ? tpl.defaultVermelhaSlots : tpl.defaultBrancaSlots;
    if (count <= 0) continue;
    posts.push({
      id: uid('post'),
      templateId: tpl.id,
      name: tpl.name,
      allowedRanks: [...tpl.allowedRanks],
      slots: Array.from({ length: count }, () => ({
        id: uid('slot'),
        militaryId: null,
      })),
    });
  }
  return posts;
}

export function RosterBuilderView({
  data,
  initialDate,
  onDateChange,
  onSaveRoster,
  onSaveRostersBatch,
  onNotify,
}: RosterBuilderViewProps) {
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [isHoliday, setIsHoliday] = useState<boolean>(false);
  const [holidayName, setHolidayName] = useState<string>('');
  const [scaleType, setScaleType] = useState<ScaleType>(() => inferScaleType(initialDate, false));
  const [intersticioHours, setIntersticioHours] = useState<number>(
    data.config.defaultIntersticioHours
  );
  const [posts, setPosts] = useState<DailyRosterPost[]>([]);
  const [swaps, setSwaps] = useState<DutySwapRecord[]>([]);
  const [notes, setNotes] = useState<string>('');
  const [aditamentoNumber, setAditamentoNumber] = useState<string | undefined>(undefined);
  const [autoWarnings, setAutoWarnings] = useState<string[]>([]);
  const [isDirty, setIsDirty] = useState<boolean>(false);

  // Modals & inline editors state
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [weeklyModalOpen, setWeeklyModalOpen] = useState<boolean>(false);
  const [swapTarget, setSwapTarget] = useState<{
    postId: string;
    slotId: string;
    postName: string;
    originalMilitaryId: string;
  } | null>(null);
  const [swapType, setSwapType] = useState<'permuta' | 'substituicao'>('permuta');
  const [swapReplacementId, setSwapReplacementId] = useState<string>('');
  const [swapReason, setSwapReason] = useState<string>('');
  const [whatsappCopied, setWhatsappCopied] = useState<boolean>(false);
  const [pickerTarget, setPickerTarget] = useState<{ postId: string; slotId: string } | null>(null);
  const [pickerSearch, setPickerSearch] = useState<string>('');
  const [addPostOpen, setAddPostOpen] = useState<boolean>(false);
  const [customPostName, setCustomPostName] = useState<string>('');
  const [customPostSlots, setCustomPostSlots] = useState<number>(1);
  const [customPostRanks, setCustomPostRanks] = useState<string[]>(() =>
    data.config.ranks.length > 0 ? [data.config.ranks[0].code] : ['Cad 1º']
  );
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editPostNameDraft, setEditPostNameDraft] = useState<string>('');

  const allRanks = useMemo(
    () => getAllRanks(data.config.ranks),
    [data.config.ranks]
  );

  const tagMap = useMemo(() => new Map(data.tags.map((t) => [t.id, t])), [data.tags]);
  const personMap = useMemo(
    () => new Map(data.personnel.map((p) => [p.id, p])),
    [data.personnel]
  );

  const savedRosterForDate = useMemo(
    () => data.rosters.find((r) => r.date === selectedDate) || null,
    [data.rosters, selectedDate]
  );

  // Sync external initialDate change
  useEffect(() => {
    setSelectedDate(initialDate);
  }, [initialDate]);

  // Load saved roster or initialize draft whenever selectedDate changes
  useEffect(() => {
    const existing = data.rosters.find((r) => r.date === selectedDate);
    if (existing) {
      setIsHoliday(existing.isHoliday);
      setHolidayName(existing.holidayName || '');
      setScaleType(existing.scaleType);
      setIntersticioHours(existing.intersticioHours);
      setPosts(
        existing.posts.map((p) => ({
          ...p,
          allowedRanks: [...p.allowedRanks],
          slots: p.slots.map((s) => ({ ...s })),
        }))
      );
      setSwaps(existing.swaps ? existing.swaps.map((sw) => ({ ...sw })) : []);
      setNotes(existing.notes || '');
      setAditamentoNumber(existing.aditamentoNumber);
      setAutoWarnings([]);
      setIsDirty(false);
    } else {
      const matchedHoliday = findHolidayForDate(selectedDate, data.config.holidays);
      const nextIsHoliday = Boolean(matchedHoliday);
      const inferred = inferScaleType(selectedDate, nextIsHoliday);
      setIsHoliday(nextIsHoliday);
      setHolidayName(matchedHoliday?.name || '');
      setScaleType(inferred);
      setIntersticioHours(data.config.defaultIntersticioHours);
      setPosts(buildPostsFromTemplates(data.postTemplates, inferred));
      setSwaps([]);
      setNotes('');
      setAditamentoNumber(undefined);
      setAutoWarnings([]);
      setIsDirty(false);
    }
  }, [selectedDate, data.rosters, data.config.defaultIntersticioHours, data.config.holidays]);

  useEffect(() => {
    if ((!pickerTarget && !addPostOpen && !swapTarget) || exportModalOpen || weeklyModalOpen) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (swapTarget) {
        setSwapTarget(null);
      } else if (addPostOpen) {
        setAddPostOpen(false);
      } else if (pickerTarget) {
        setPickerTarget(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pickerTarget, addPostOpen, swapTarget, exportModalOpen, weeklyModalOpen]);

  const metricsMap = useMemo(
    () => computeAllMetrics(data.personnel, data.rosters, selectedDate, selectedDate),
    [data.personnel, data.rosters, selectedDate]
  );

  const assignedMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const post of posts) {
      for (const slot of post.slots) {
        if (slot.militaryId) {
          map.set(slot.militaryId, post.name);
        }
      }
    }
    return map;
  }, [posts]);

  const handleChangeDate = (nextDate: string) => {
    if (!nextDate) return;
    setSelectedDate(nextDate);
    onDateChange(nextDate);
  };

  const handleToggleHoliday = () => {
    const nextHoliday = !isHoliday;
    setIsHoliday(nextHoliday);
    if (!nextHoliday) setHolidayName('');
    setScaleType(inferScaleType(selectedDate, nextHoliday));
    setIsDirty(true);
  };

  const handleSetScaleType = (nextType: ScaleType) => {
    setScaleType(nextType);
    setIsDirty(true);
  };

  const handleLoadTemplatesForDay = () => {
    setPosts(buildPostsFromTemplates(data.postTemplates, scaleType));
    setAutoWarnings([]);
    setIsDirty(true);
    onNotify(
      `Postos padrão carregados para Escala ${scaleType === 'vermelha' ? 'Vermelha' : 'Branca'}.`
    );
  };

  const handleAutoBuild = () => {
    const result = autoBuildDailyRoster(
      data.personnel,
      metricsMap,
      scaleType,
      posts,
      intersticioHours,
      data.config.ranks,
      false,
      data.tags,
      selectedDate
    );
    setPosts(result.posts);
    setAutoWarnings(result.warnings);
    setIsDirty(true);

    if (result.unfilledCount === 0) {
      onNotify(
        result.filledCount === 1
          ? 'Escala montada automaticamente: 1 vaga preenchida por maior folga.'
          : `Escala montada automaticamente: ${result.filledCount} vagas preenchidas por maior folga.`
      );
    } else {
      const filledTxt =
        result.filledCount === 1 ? '1 vaga preenchida' : `${result.filledCount} vagas preenchidas`;
      const unfilledTxt =
        result.unfilledCount === 1 ? '1 descoberta' : `${result.unfilledCount} descobertas`;
      onNotify(`${filledTxt} e ${unfilledTxt}. Revise os alertas.`, 'warning');
    }
  };

  const handleClearAllAssignments = () => {
    setPosts((prev) =>
      prev.map((post) => ({
        ...post,
        slots: post.slots.map((slot) => ({
          id: slot.id,
          militaryId: null,
          manualOverride: false,
          overrideReason: undefined,
        })),
      }))
    );
    setAutoWarnings([]);
    setIsDirty(true);
  };

  const handleAdjustSlotCount = (postId: string, delta: number) => {
    setPosts((prev) =>
      prev.map((post) => {
        if (post.id !== postId) return post;
        const nextCount = Math.max(1, post.slots.length + delta);
        if (nextCount === post.slots.length) return post;
        if (delta > 0) {
          return {
            ...post,
            slots: [...post.slots, { id: uid('slot'), militaryId: null }],
          };
        }
        return {
          ...post,
          slots: post.slots.slice(0, nextCount),
        };
      })
    );
    setIsDirty(true);
  };

  const handleRemovePost = (postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    if (editingPostId === postId) setEditingPostId(null);
    setIsDirty(true);
  };

  const handleRenamePost = (postId: string, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    setPosts((prev) =>
      prev.map((post) => (post.id === postId ? { ...post, name: trimmed } : post))
    );
    setIsDirty(true);
  };

  const handleTogglePostRank = (postId: string, rankCode: string) => {
    setPosts((prev) =>
      prev.map((post) => {
        if (post.id !== postId) return post;
        const exists = post.allowedRanks.includes(rankCode);
        const nextRanks = exists
          ? post.allowedRanks.filter((r) => r !== rankCode)
          : [...post.allowedRanks, rankCode];
        if (nextRanks.length === 0) return post;
        return { ...post, allowedRanks: nextRanks };
      })
    );
    setIsDirty(true);
  };

  const handleAddPostFromTemplate = (tpl: PostTemplate) => {
    const defaultCount = Math.max(
      1,
      scaleType === 'vermelha' ? tpl.defaultVermelhaSlots : tpl.defaultBrancaSlots
    );
    setPosts((prev) => [
      ...prev,
      {
        id: uid('post'),
        templateId: tpl.id,
        name: tpl.name,
        allowedRanks: [...tpl.allowedRanks],
        slots: Array.from({ length: defaultCount }, () => ({
          id: uid('slot'),
          militaryId: null,
        })),
      },
    ]);
    setAddPostOpen(false);
    setIsDirty(true);
  };

  const handleAddCustomPost = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customPostName.trim();
    if (!trimmed || customPostRanks.length === 0) return;

    setPosts((prev) => [
      ...prev,
      {
        id: uid('post'),
        name: trimmed,
        allowedRanks: [...customPostRanks],
        slots: Array.from({ length: Math.max(1, customPostSlots) }, () => ({
          id: uid('slot'),
          militaryId: null,
        })),
      },
    ]);
    setCustomPostName('');
    setCustomPostSlots(1);
    setAddPostOpen(false);
    setIsDirty(true);
  };

  const handleAssignSlot = (
    postId: string,
    slotId: string,
    militaryId: string | null,
    overrideReason?: string
  ) => {
    setPosts((prev) =>
      prev.map((post) => {
        if (post.id !== postId) return post;
        return {
          ...post,
          slots: post.slots.map((slot) =>
            slot.id === slotId
              ? {
                  ...slot,
                  militaryId,
                  manualOverride: Boolean(militaryId),
                  overrideReason,
                }
              : slot
          ),
        };
      })
    );
    setPickerTarget(null);
    setPickerSearch('');
    setIsDirty(true);
  };

  const buildCurrentRosterObject = (overrideAditamentoNr?: string): DailyRoster => ({
    id: savedRosterForDate?.id || `roster-${selectedDate}`,
    date: selectedDate,
    scaleType,
    isHoliday,
    holidayName: isHoliday ? holidayName.trim() || undefined : undefined,
    intersticioHours,
    posts,
    swaps: swaps.length > 0 ? swaps : undefined,
    notes: notes.trim() || undefined,
    aditamentoNumber: overrideAditamentoNr ?? aditamentoNumber,
    savedAt: new Date().toISOString(),
  });

  const handleSave = () => {
    const roster = buildCurrentRosterObject();
    onSaveRoster(roster);
    setIsDirty(false);
    onNotify(`Escala de ${formatDateBR(selectedDate)} confirmada e salva no histórico.`);
  };

  const handleCopyWhatsApp = async () => {
    const roster = buildCurrentRosterObject();
    const text = formatRosterForWhatsApp(roster, data.personnel, data.config);
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setWhatsappCopied(true);
      onNotify('Escala copiada em formato WhatsApp.');
      window.setTimeout(() => setWhatsappCopied(false), 2500);
    } else {
      onNotify('Não foi possível copiar para a área de transferência.', 'warning');
    }
  };

  const handleConfirmSwap = (e: React.FormEvent) => {
    e.preventDefault();
    if (!swapTarget || !swapReplacementId) return;
    if (swapReplacementId === swapTarget.originalMilitaryId) {
      onNotify('Selecione um militar diferente para a permuta/substituição.', 'warning');
      return;
    }

    const record: DutySwapRecord = {
      id: uid('swap'),
      postName: swapTarget.postName,
      originalMilitaryId: swapTarget.originalMilitaryId,
      replacementMilitaryId: swapReplacementId,
      type: swapType,
      reason: swapReason.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    setPosts((prev) =>
      prev.map((post) => {
        if (post.id !== swapTarget.postId) return post;
        return {
          ...post,
          slots: post.slots.map((slot) =>
            slot.id === swapTarget.slotId
              ? {
                  ...slot,
                  militaryId: swapReplacementId,
                  manualOverride: true,
                  overrideReason:
                    swapType === 'permuta'
                      ? `Permuta${swapReason.trim() ? `: ${swapReason.trim()}` : ''}`
                      : `Substituição${swapReason.trim() ? `: ${swapReason.trim()}` : ''}`,
                }
              : slot
          ),
        };
      })
    );
    setSwaps((prev) => [...prev, record]);
    setSwapTarget(null);
    setSwapReplacementId('');
    setSwapReason('');
    setIsDirty(true);
    onNotify(
      `${swapType === 'permuta' ? 'Permuta' : 'Substituição'} registrada em ${swapTarget.postName}. Salve a escala para confirmar.`
    );
  };

  const totalSlots = posts.reduce((acc, p) => acc + p.slots.length, 0);
  const filledSlots = posts.reduce(
    (acc, p) => acc + p.slots.filter((s) => Boolean(s.militaryId)).length,
    0
  );

  // Count active intersticio violations or inapto conflicts in current draft (per-post + date aware)
  const slotIssues = useMemo(() => {
    let intersticioViolations = 0;
    let inaptoConflicts = 0;

    for (const post of posts) {
      for (const slot of post.slots) {
        if (!slot.militaryId) continue;
        const person = personMap.get(slot.militaryId);
        const m = metricsMap[slot.militaryId];
        if (person && getPersonPostEligibility(person, post.name, data.tags, selectedDate).blocked) {
          inaptoConflicts += 1;
        }
        if (m && m.minRestHours !== null && m.minRestHours < intersticioHours) {
          intersticioViolations += 1;
        }
      }
    }
    return { intersticioViolations, inaptoConflicts };
  }, [posts, personMap, metricsMap, intersticioHours, data.tags, selectedDate]);

  // Picker modal candidates
  const pickerPost = pickerTarget ? posts.find((p) => p.id === pickerTarget.postId) || null : null;
  const pickerCandidates = useMemo(() => {
    if (!pickerPost || !pickerTarget) return [];
    // Exclude current slot's own militaryId from assignedMap so user can see them cleanly
    const currentSlot = pickerPost.slots.find((s) => s.id === pickerTarget.slotId);
    const mapWithoutCurrent = new Map(assignedMap);
    if (currentSlot?.militaryId) {
      mapWithoutCurrent.delete(currentSlot.militaryId);
    }

    const all = evaluateCandidatesForPost(
      data.personnel,
      metricsMap,
      scaleType,
      pickerPost.allowedRanks,
      intersticioHours,
      mapWithoutCurrent,
      data.config.ranks,
      pickerPost.name,
      data.tags,
      selectedDate
    );

    const q = pickerSearch.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (c) =>
        c.person.warName.toLowerCase().includes(q) ||
        c.person.number.toLowerCase().includes(q) ||
        c.person.rank.toLowerCase().includes(q) ||
        c.person.platoon.toLowerCase().includes(q)
    );
  }, [
    pickerPost,
    pickerTarget,
    assignedMap,
    data.personnel,
    metricsMap,
    scaleType,
    intersticioHours,
    data.config.ranks,
    data.tags,
    selectedDate,
    pickerSearch,
  ]);

  const weekendDay = isWeekendISO(selectedDate);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-line">
        <div className="min-w-0">
          <p className="text-xs text-ink-muted font-mono tabular-nums">
            {savedRosterForDate
              ? `Escala confirmada no histórico${isDirty ? ' · Alterações não salvas' : ''}`
              : 'Rascunho de escala diária'}
          </p>
          <h1 className="text-2xl font-display font-bold tracking-tight text-ink mt-1">
            Escala de Serviço
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Defina os postos do dia, ajuste o interstício e escale automaticamente os militares aptos com maior folga.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full xl:w-auto shrink-0">
          {onSaveRostersBatch && (
            <button
              type="button"
              onClick={() => setWeeklyModalOpen(true)}
              className="col-span-2 sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[42px] lg:min-h-[38px] text-xs sm:text-sm font-medium rounded-md border border-line bg-surface text-ink hover:border-olive hover:text-olive transition-colors whitespace-nowrap"
            >
              <CalendarRange className="h-4 w-4 shrink-0" />
              <span>Previsão Semanal</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyWhatsApp}
            disabled={posts.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[42px] lg:min-h-[38px] text-xs sm:text-sm font-medium rounded-md border border-line bg-surface text-ink hover:border-olive hover:text-olive disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            title="Copiar escala formatada para WhatsApp"
          >
            {whatsappCopied ? (
              <Check className="h-4 w-4 text-olive shrink-0" />
            ) : (
              <Copy className="h-4 w-4 shrink-0" />
            )}
            <span>{whatsappCopied ? 'Copiado!' : 'WhatsApp'}</span>
          </button>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            disabled={posts.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[42px] lg:min-h-[38px] text-xs sm:text-sm font-medium rounded-md border border-line bg-surface text-ink hover:border-olive hover:text-olive disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            title="Exportar Aditamento em Word ou PDF"
          >
            <FileText className="h-4 w-4 shrink-0" />
            <span>Aditamento</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={posts.length === 0 || slotIssues.inaptoConflicts > 0}
            className="col-span-2 sm:w-auto order-first sm:order-last inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] lg:min-h-[38px] text-sm font-medium rounded-md bg-olive text-white hover:bg-olive-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            <Save className="h-4 w-4 shrink-0" />
            <span>{savedRosterForDate ? 'Atualizar Escala' : 'Confirmar Escala'}</span>
          </button>
        </div>
      </div>

      {/* Control Bar: Date, Scale Type, Holiday, Interstício */}
      <div className="bg-surface border border-line rounded-md p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          {/* Date Selector */}
          <div className="md:col-span-6 xl:col-span-4 space-y-1.5 min-w-0">
            <label className="block text-xs font-medium text-ink-muted">Data do Serviço</label>
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => handleChangeDate(addDaysISO(selectedDate, -1))}
                className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center shrink-0 border border-line rounded-md text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors"
                aria-label="Dia anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="relative flex-1 min-w-0">
                <Calendar className="h-4 w-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => handleChangeDate(e.target.value)}
                  className="w-full min-w-0 min-h-[42px] pl-9 pr-2.5 sm:pr-3 py-2 text-base sm:text-sm font-mono tabular-nums border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
              <button
                type="button"
                onClick={() => handleChangeDate(addDaysISO(selectedDate, 1))}
                className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center shrink-0 border border-line rounded-md text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors"
                aria-label="Próximo dia"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-ink-secondary pt-0.5 min-w-0">
              <span className="truncate">{formatLongDateBR(selectedDate)}</span>
              <button
                type="button"
                onClick={() => handleChangeDate(todayISO())}
                className="text-olive hover:underline font-medium shrink-0 py-1 px-2 -mr-2 min-h-[40px] lg:min-h-0 inline-flex items-center"
              >
                Hoje
              </button>
            </div>
          </div>

          {/* Scale Type & Holiday */}
          <div className="md:col-span-6 xl:col-span-4 space-y-1.5 min-w-0">
            <label className="block text-xs font-medium text-ink-muted">
              Tipo de Escala
            </label>
            <div className="flex items-center p-1 bg-surface-muted rounded-md border border-line gap-1">
              <button
                type="button"
                onClick={() => handleSetScaleType('branca')}
                className={`flex-1 min-w-0 min-h-[42px] lg:min-h-[36px] px-2 sm:px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  scaleType === 'branca'
                    ? 'bg-surface text-ink shadow-xs border border-line'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Escala Branca
              </button>
              <button
                type="button"
                onClick={() => handleSetScaleType('vermelha')}
                className={`flex-1 min-w-0 min-h-[42px] lg:min-h-[36px] px-2 sm:px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  scaleType === 'vermelha'
                    ? 'bg-vermelha text-white shadow-xs'
                    : 'text-ink-secondary hover:text-vermelha'
                }`}
              >
                Escala Vermelha
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
              <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer select-none min-h-[40px] lg:min-h-0 py-1">
                <input
                  type="checkbox"
                  checked={isHoliday}
                  onChange={handleToggleHoliday}
                  className="h-4 w-4 rounded border-line-strong text-vermelha focus:ring-vermelha"
                />
                <span>Marcar como feriado</span>
              </label>
              {weekendDay && (
                <span className="text-xs text-vermelha font-medium">· Fim de semana</span>
              )}
            </div>
            <p className="text-[11px] text-ink-muted">
              Branca para dias úteis; Vermelha para fins de semana e feriados.
            </p>
            {isHoliday && (
              <input
                type="text"
                value={holidayName}
                onChange={(e) => {
                  setHolidayName(e.target.value);
                  setIsDirty(true);
                }}
                placeholder="Nome do feriado, ex.: Tiradentes"
                className="w-full mt-1 px-3 py-2 min-h-[42px] lg:min-h-[36px] text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-vermelha"
              />
            )}
          </div>

          {/* Configurable Interstício */}
          <div className="md:col-span-12 xl:col-span-4 space-y-1.5 min-w-0">
            <label className="block text-xs font-medium text-ink-muted">
              Interstício Mínimo
            </label>
            <div className="grid grid-cols-4 sm:flex sm:items-center gap-1.5">
              {[0, 24, 48, 72].map((hours) => (
                <button
                  key={hours}
                  type="button"
                  onClick={() => {
                    setIntersticioHours(hours);
                    setIsDirty(true);
                  }}
                  className={`min-h-[42px] lg:min-h-[38px] px-2.5 py-2 text-xs font-mono font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    intersticioHours === hours
                      ? 'bg-olive text-white border-olive'
                      : 'bg-surface text-ink-secondary border-line hover:text-ink hover:bg-surface-muted'
                  }`}
                >
                  {hours}h
                </button>
              ))}
              <div className="relative col-span-4 sm:col-span-1 sm:flex-1 sm:min-w-[78px]">
                <input
                  type="number"
                  min={0}
                  max={240}
                  step={24}
                  value={intersticioHours}
                  onChange={(e) => {
                    setIntersticioHours(Math.max(0, Number(e.target.value) || 0));
                    setIsDirty(true);
                  }}
                  aria-label="Horas de interstício personalizadas"
                  className="w-full min-h-[42px] lg:min-h-[38px] px-3 sm:px-2.5 py-2 pr-7 text-base sm:text-sm font-mono tabular-nums border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs sm:text-[11px] font-mono text-ink-muted">
                  h
                </span>
              </div>
            </div>
            <p className="text-xs text-ink-secondary">
              {intersticioHours === 0
                ? 'Sem restrição de descanso entre dias; bloqueia apenas duplicidade na mesma data.'
                : `Exige ${formatRestDuration(intersticioHours)} desde o último serviço em qualquer escala.`}
            </p>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="pt-4 border-t border-line flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
            <button
              type="button"
              onClick={handleAutoBuild}
              disabled={posts.length === 0}
              className="col-span-2 sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] lg:min-h-[38px] text-sm font-medium rounded-md bg-olive text-white hover:bg-olive-hover disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>Escalar Automaticamente</span>
            </button>

            <button
              type="button"
              onClick={() => setAddPostOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 min-h-[42px] lg:min-h-[38px] text-xs sm:text-sm font-medium rounded-md border border-line bg-surface text-ink hover:bg-surface-muted transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>Adicionar Posto</span>
            </button>

            <button
              type="button"
              onClick={handleLoadTemplatesForDay}
              className="col-span-2 sm:w-auto order-4 sm:order-3 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[42px] lg:min-h-[34px] text-xs font-medium rounded-md border border-line bg-surface text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span>Restaurar Postos Padrão</span>
            </button>

            <button
              type="button"
              onClick={handleClearAllAssignments}
              className="order-3 sm:order-4 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-[42px] lg:min-h-[34px] text-xs font-medium rounded-md border border-line bg-surface text-ink-secondary hover:text-vermelha hover:border-vermelha-line transition-colors whitespace-nowrap"
            >
              <Eraser className="h-3.5 w-3.5 shrink-0" />
              <span>Limpar Vagas</span>
            </button>
          </div>

          <div className="text-xs font-mono tabular-nums text-ink-secondary shrink-0">
            Preenchimento:{' '}
            <strong className={filledSlots === totalSlots && totalSlots > 0 ? 'text-olive' : 'text-ink'}>
              {filledSlots}/{totalSlots}
            </strong>{' '}
            vagas · {posts.length} {posts.length === 1 ? 'posto' : 'postos'}
          </div>
        </div>
      </div>

      {/* Warnings Panel */}
      {(autoWarnings.length > 0 ||
        slotIssues.intersticioViolations > 0 ||
        slotIssues.inaptoConflicts > 0) && (
        <div className="bg-alerta-soft border border-alerta-line rounded-md px-4 py-3.5 space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <AlertTriangle className="h-4 w-4 text-alerta shrink-0" />
            <span>Alertas da Escala</span>
          </div>
          {slotIssues.inaptoConflicts > 0 && (
            <p className="text-xs text-vermelha font-medium wrap-break-word">
              • Há {slotIssues.inaptoConflicts}{' '}
              {slotIssues.inaptoConflicts === 1 ? 'militar impedido' : 'militares impedidos'} nesta escala. Substitua antes de confirmar.
            </p>
          )}
          {slotIssues.intersticioViolations > 0 && (
            <p className="text-xs text-alerta wrap-break-word">
              • {slotIssues.intersticioViolations}{' '}
              {slotIssues.intersticioViolations === 1 ? 'vaga preenchida' : 'vagas preenchidas'}{' '}
              manualmente abaixo do interstício de {intersticioHours}h.
            </p>
          )}
          {autoWarnings.map((w, i) => (
            <p key={i} className="text-xs text-ink-secondary wrap-break-word">
              • {w}
            </p>
          ))}
        </div>
      )}

      {/* Dynamic Posts Grid */}
      {posts.length === 0 ? (
        <div className="bg-surface border border-line rounded-md p-6 sm:p-10 text-center">
          <p className="text-base font-display font-semibold text-ink">
            Nenhum posto adicionado para este dia
          </p>
          <p className="text-sm text-ink-secondary mt-1 max-w-md mx-auto">
            Adicione os postos necessários para {formatDateBR(selectedDate)} ou carregue os postos padrão configurados na subunidade.
          </p>
          <div className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={handleLoadTemplatesForDay}
              className="min-h-[42px] lg:min-h-0 px-4 py-2 text-sm font-medium bg-olive text-white rounded-md hover:bg-olive-hover transition-colors"
            >
              Carregar Postos Padrão
            </button>
            <button
              type="button"
              onClick={() => setAddPostOpen(true)}
              className="min-h-[42px] lg:min-h-0 px-4 py-2 text-sm font-medium border border-line bg-surface text-ink rounded-md hover:bg-surface-muted transition-colors"
            >
              Adicionar Posto Manualmente
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => {
            const isEditingPost = editingPostId === post.id;
            const eligibleCount = evaluateCandidatesForPost(
              data.personnel,
              metricsMap,
              scaleType,
              post.allowedRanks,
              intersticioHours,
              assignedMap,
              data.config.ranks,
              post.name,
              data.tags,
              selectedDate
            ).filter((c) => c.category === 'eligible').length;

            return (
              <section
                key={post.id}
                className="bg-surface border border-line rounded-md overflow-hidden"
              >
                {/* Post Header */}
                <div className="px-4 sm:px-5 py-3.5 bg-canvas/70 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                      <h2 className="text-sm font-display font-bold text-ink wrap-break-word">
                        {post.name}
                      </h2>
                      <span className="text-xs text-ink-muted">·</span>
                      <span className="text-xs text-ink-secondary wrap-break-word">
                        Graduações:{' '}
                        <strong className="font-medium text-ink">
                          {post.allowedRanks.join(', ')}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditingPost) {
                            handleRenamePost(post.id, editPostNameDraft);
                            setEditingPostId(null);
                          } else {
                            setEditingPostId(post.id);
                            setEditPostNameDraft(post.name);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-2 py-1 lg:px-1.5 lg:py-0.5 min-h-[40px] lg:min-h-[28px] text-xs text-olive hover:bg-olive-soft/70 hover:underline font-medium rounded transition-colors"
                      >
                        <Pencil className="h-3 w-3 shrink-0" />
                        <span>{isEditingPost ? 'Concluir edição' : 'Editar posto'}</span>
                      </button>
                    </div>
                    <p className="text-xs text-ink-muted mt-0.5 font-mono tabular-nums">
                      {eligibleCount}{' '}
                      {eligibleCount === 1
                        ? 'militar apto disponível'
                        : 'militares aptos disponíveis'}{' '}
                      fora do interstício
                    </p>
                  </div>

                  {/* Slot count controls & remove post */}
                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="inline-flex items-center border border-line rounded-md bg-surface overflow-hidden">
                      <button
                        type="button"
                        onClick={() => handleAdjustSlotCount(post.id, -1)}
                        disabled={post.slots.length <= 1}
                        className="min-h-[40px] min-w-[40px] lg:min-h-[32px] lg:min-w-[32px] inline-flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted disabled:opacity-35 transition-colors"
                        aria-label="Reduzir quantidade de vagas"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="px-2.5 min-h-[40px] lg:min-h-[32px] inline-flex items-center text-xs font-mono font-medium tabular-nums text-ink border-x border-line">
                        {post.slots.length} {post.slots.length === 1 ? 'vaga' : 'vagas'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAdjustSlotCount(post.id, 1)}
                        className="min-h-[40px] min-w-[40px] lg:min-h-[32px] lg:min-w-[32px] inline-flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors"
                        aria-label="Aumentar quantidade de vagas"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemovePost(post.id)}
                      className="min-h-[40px] min-w-[40px] lg:min-h-[32px] lg:min-w-[32px] inline-flex items-center justify-center text-ink-muted hover:text-vermelha hover:bg-vermelha-soft/60 border border-line sm:border-transparent hover:border-vermelha-line transition-colors rounded-md"
                      title="Remover posto deste dia"
                      aria-label={`Remover posto ${post.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Inline Post Editor */}
                {isEditingPost && (
                  <div className="px-4 sm:px-5 py-3.5 bg-surface-muted/60 border-b border-line space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
                      <div className="w-full sm:flex-1 sm:max-w-sm min-w-0">
                        <label className="block text-xs font-medium text-ink-secondary mb-1">
                          Nome do Posto
                        </label>
                        <input
                          type="text"
                          value={editPostNameDraft}
                          onChange={(e) => setEditPostNameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleRenamePost(post.id, editPostNameDraft);
                              setEditingPostId(null);
                            }
                          }}
                          className="w-full min-h-[42px] lg:min-h-[34px] px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          handleRenamePost(post.id, editPostNameDraft);
                          setEditingPostId(null);
                        }}
                        className="w-full sm:w-auto min-h-[42px] lg:min-h-[34px] px-3.5 py-2 text-xs font-medium bg-olive text-white rounded-md hover:bg-olive-hover whitespace-nowrap"
                      >
                        Aplicar Nome
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-ink-secondary mr-1">
                        Graduações que concorrem:
                      </span>
                      {allRanks.map((r) => {
                        const active = post.allowedRanks.includes(r.code);
                        return (
                          <button
                            key={r.code}
                            type="button"
                            onClick={() => handleTogglePostRank(post.id, r.code)}
                            className={`min-h-[40px] lg:min-h-[30px] px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-olive text-white border-olive'
                                : 'bg-surface text-ink-secondary border-line hover:text-ink'
                            }`}
                          >
                            {r.code}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Slots rows */}
                <div className="divide-y divide-line">
                  {post.slots.map((slot, idx) => {
                    const person = slot.militaryId ? personMap.get(slot.militaryId) : null;
                    const m = slot.militaryId ? metricsMap[slot.militaryId] : null;
                    const folgaDays = m
                      ? scaleType === 'branca'
                        ? m.folgaBrancaDays
                        : m.folgaVermelhaDays
                      : null;
                    const timesPulledThisPost = m ? m.postCounts[post.name] || 0 : 0;
                    const lastPulledThisPost = m ? m.lastPostDates[post.name] || null : null;
                    const hasIntersticioViolation =
                      Boolean(m) &&
                      m!.minRestHours !== null &&
                      m!.minRestHours < intersticioHours;
                    const isNowInapto = person
                      ? getPersonPostEligibility(person, post.name, data.tags, selectedDate).blocked
                      : false;

                    return (
                      <div
                        key={slot.id}
                        className={`px-4 sm:px-5 py-3.5 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          isNowInapto
                            ? 'bg-vermelha-soft/60'
                            : hasIntersticioViolation
                            ? 'bg-alerta-soft/50'
                            : 'hover:bg-canvas/50'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
                          <span className="font-mono text-xs text-ink-muted tabular-nums sm:w-14 shrink-0">
                            Vaga {String(idx + 1).padStart(2, '0')}
                          </span>

                          {person ? (
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                                <span className="text-sm font-semibold text-ink wrap-break-word">
                                  {person.rank} {person.warName}
                                </span>
                                <span className="text-xs font-mono text-ink-muted tabular-nums">
                                  Nº {person.number} · {person.platoon}
                                </span>
                                {slot.manualOverride && (
                                  <span className="text-xs text-ink-muted wrap-break-word">
                                    · {slot.overrideReason || 'Manual'}
                                  </span>
                                )}
                              </div>

                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary font-mono tabular-nums min-w-0">
                                <span>
                                  Folga {scaleType === 'vermelha' ? 'Vermelha' : 'Branca'}:{' '}
                                  <strong className="text-ink">
                                    {folgaDays === null ? 'Nunca serviu' : `${folgaDays}d`}
                                  </strong>
                                </span>
                                <span className="text-line-strong">·</span>
                                <span>
                                  Neste posto:{' '}
                                  {timesPulledThisPost === 0
                                    ? '1ª vez'
                                    : `${timesPulledThisPost}x · últ. ${formatDateBR(lastPulledThisPost)}`}
                                </span>
                                {hasIntersticioViolation && m && (
                                  <>
                                    <span className="text-line-strong">·</span>
                                    <span className="text-alerta font-semibold wrap-break-word">
                                      Interstício insuficiente: {m.minRestHours}h · últ. {formatDateBR(m.closestDutyDate)}
                                    </span>
                                  </>
                                )}
                                {isNowInapto && (
                                  <>
                                    <span className="text-line-strong">·</span>
                                    <span className="text-vermelha font-semibold wrap-break-word">
                                      Militar impedido — substituir
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-sm text-ink-muted italic min-w-0">
                              Vaga em aberto — selecione um militar ou use Escalar Automaticamente
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
                          {person && (
                            <button
                              type="button"
                              onClick={() => {
                                setSwapTarget({
                                  postId: post.id,
                                  slotId: slot.id,
                                  postName: post.name,
                                  originalMilitaryId: person.id,
                                });
                                setSwapType('permuta');
                                setSwapReplacementId('');
                                setSwapReason('');
                              }}
                              className="min-h-[40px] lg:min-h-[32px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line bg-surface text-ink-secondary hover:border-olive hover:text-olive rounded-md transition-colors whitespace-nowrap"
                              title="Registrar Permuta ou Substituição"
                            >
                              <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                              <span>Permuta</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setPickerTarget({ postId: post.id, slotId: slot.id });
                              setPickerSearch('');
                            }}
                            className="min-h-[40px] lg:min-h-[32px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line bg-surface text-ink rounded-md hover:border-olive hover:text-olive transition-colors whitespace-nowrap"
                          >
                            <UserPlus className="h-3.5 w-3.5 shrink-0" />
                            <span>{person ? 'Trocar' : 'Escalar'}</span>
                          </button>

                          {person && (
                            <button
                              type="button"
                              onClick={() => handleAssignSlot(post.id, slot.id, null)}
                              className="min-h-[40px] min-w-[40px] lg:min-h-[32px] lg:min-w-[32px] inline-flex items-center justify-center text-ink-muted hover:text-vermelha hover:bg-vermelha-soft/60 border border-line sm:border-transparent hover:border-vermelha-line transition-colors rounded-md shrink-0"
                              aria-label="Limpar vaga"
                              title="Desocupar vaga"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Recorded Swaps / Substitutions Log */}
      {swaps.length > 0 && (
        <div className="bg-surface border border-line rounded-md p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <ArrowLeftRight className="h-3.5 w-3.5 text-olive shrink-0" />
              <span>Permutas e Substituições</span>
              <span className="px-1.5 py-0.5 rounded bg-surface-muted text-ink-secondary text-[11px] font-mono tabular-nums">
                {swaps.length}
              </span>
            </div>
          </div>
          <div className="divide-y divide-line text-xs">
            {swaps.map((sw) => {
              const orig = personMap.get(sw.originalMilitaryId);
              const repl = personMap.get(sw.replacementMilitaryId);
              return (
                <div
                  key={sw.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0 flex-1 wrap-break-word">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                        sw.type === 'permuta'
                          ? 'bg-olive-soft text-olive'
                          : 'bg-alerta-soft text-alerta'
                      }`}
                    >
                      {sw.type === 'permuta' ? 'Permuta' : 'Substituição'}
                    </span>
                    <span className="font-semibold text-ink">{sw.postName}:</span>
                    <span className="text-ink-secondary">
                      {orig ? `${orig.number} ${orig.warName}` : sw.originalMilitaryId} →{' '}
                      <strong className="text-ink">
                        {repl ? `${repl.number} ${repl.warName}` : sw.replacementMilitaryId}
                      </strong>
                    </span>
                    {sw.reason && <span className="text-ink-muted">— {sw.reason}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSwaps((prev) => prev.filter((item) => item.id !== sw.id));
                      setIsDirty(true);
                    }}
                    className="min-h-[40px] lg:min-h-0 px-3 py-1.5 lg:px-0 lg:py-0 rounded-md lg:rounded-none border border-line lg:border-0 text-xs lg:text-[11px] text-ink-muted hover:text-vermelha self-start sm:self-auto shrink-0 inline-flex items-center"
                  >
                    Remover registro
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Observations */}
      <div className="bg-surface border border-line rounded-md p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-1">
          <label htmlFor="roster-notes" className="block text-xs font-medium text-ink">
            Observações da Escala
          </label>
          <span className="text-[11px] text-ink-muted">Opcional</span>
        </div>
        <p className="text-[11px] text-ink-muted mb-2">
          Registrada no histórico e disponível para preenchimento da 3ª Parte do Aditamento.
        </p>
        <textarea
          id="roster-notes"
          rows={2}
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            setIsDirty(true);
          }}
          placeholder="Ex.: Passagem de serviço às 07:00h no pátio da Companhia. Armamento conferido na reserva."
          className="w-full px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
        />
      </div>

      {/* Modal: Candidate Picker for Slot */}
      {pickerTarget && pickerPost && (
        <div
          className="fixed inset-0 z-50 bg-ink/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickerTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full sm:max-w-2xl max-h-[92dvh] sm:max-h-[90dvh] rounded-t-2xl sm:rounded-lg bg-surface border border-line shadow-xl flex flex-col overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-line flex items-start sm:items-center justify-between gap-3 shrink-0">
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-display font-bold text-ink wrap-break-word">
                  Selecionar Militar — {pickerPost.name}
                </h3>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Ordenado por maior folga na{' '}
                  <strong className={scaleType === 'vermelha' ? 'text-vermelha' : 'text-ink'}>
                    Escala {scaleType === 'vermelha' ? 'Vermelha' : 'Branca'}
                  </strong>{' '}
                  · Interstício de {intersticioHours}h
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerTarget(null)}
                className="h-10 w-10 shrink-0 inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted rounded-md transition-colors"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="px-4 sm:px-5 py-3 border-b border-line bg-canvas/60 shrink-0">
              <div className="relative">
                <Search className="h-4 w-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Buscar por nome de guerra, número ou pelotão..."
                  autoFocus
                  className="w-full min-h-[42px] lg:min-h-[38px] pl-9 pr-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-line">
              {pickerCandidates.length === 0 ? (
                <p className="p-8 text-center text-sm text-ink-muted">
                  Nenhum militar cadastrado nas graduações elegíveis: {pickerPost.allowedRanks.join(', ')}.
                </p>
              ) : (
                pickerCandidates.map((cand) => {
                  const timesHere = cand.metrics.postCounts[pickerPost.name] || 0;
                  const tags = cand.person.impedimentTagIds
                    .map((id) => tagMap.get(id))
                    .filter((t): t is NonNullable<typeof t> => Boolean(t));

                  const isDisabled =
                    cand.category === 'inapto_blocked' || cand.category === 'already_assigned';

                  return (
                    <div
                      key={cand.person.id}
                      className={`px-4 sm:px-5 py-3.5 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        cand.category === 'inapto_blocked'
                          ? 'bg-vermelha-soft/40 opacity-80'
                          : cand.category === 'intersticio_blocked'
                          ? 'bg-alerta-soft/40'
                          : cand.category === 'already_assigned'
                          ? 'bg-surface-muted/50 opacity-75'
                          : 'hover:bg-canvas/70'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                          <span className="text-sm font-semibold text-ink wrap-break-word">
                            {cand.person.rank} {cand.person.warName}
                          </span>
                          <span className="text-xs font-mono text-ink-muted tabular-nums">
                            Nº {cand.person.number} · {cand.person.platoon}
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-ink-secondary min-w-0">
                          <span>
                            Folga {scaleType === 'vermelha' ? 'Verm.' : 'Branca'}:{' '}
                            <strong className="text-ink">
                              {cand.scaleFolgaDays === null ? 'Nunca serviu' : `${cand.scaleFolgaDays}d`}
                            </strong>
                          </span>
                          <span className="text-line-strong">·</span>
                          <span>
                            Neste posto: {timesHere}x
                          </span>
                          <span className="text-line-strong">·</span>
                          {cand.category === 'eligible' && (
                            <span className="text-olive font-medium">
                              Apto · {formatRestDuration(cand.restHoursAvailable)}
                            </span>
                          )}
                          {cand.category === 'intersticio_blocked' && (
                            <span className="text-alerta font-semibold wrap-break-word">
                              Interstício insuficiente: {cand.restHoursAvailable}h · serviço em{' '}
                              {formatDateBR(cand.closestConflictDate)}
                            </span>
                          )}
                          {cand.category === 'already_assigned' && (
                            <span className="text-ink-muted font-medium wrap-break-word">
                              Já escalado em: {cand.assignedPostName}
                            </span>
                          )}
                          {cand.category === 'inapto_blocked' && (
                            <span className="text-vermelha font-semibold wrap-break-word">
                              Inapto para {pickerPost.name}
                            </span>
                          )}
                        </div>

                        {tags.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 min-w-0">
                            {tags.map((t) => (
                              <ImpedimentTagBadge key={t.id} tag={t} compact />
                            ))}
                            {cand.category !== 'inapto_blocked' && (
                              <span className="text-[11px] font-medium text-olive wrap-break-word">
                                · Apto para {pickerPost.name}
                              </span>
                            )}
                            {cand.person.returnDate && (
                              <span className="text-[11px] font-mono text-ink-muted">
                                · Retorno {formatDateBR(cand.person.returnDate)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="w-full sm:w-auto shrink-0">
                        {cand.category === 'eligible' && (
                          <button
                            type="button"
                            onClick={() =>
                              handleAssignSlot(pickerTarget.postId, pickerTarget.slotId, cand.person.id)
                            }
                            className="w-full sm:w-auto min-h-[42px] lg:min-h-[32px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-olive text-white rounded-md hover:bg-olive-hover transition-colors whitespace-nowrap"
                          >
                            <Check className="h-3.5 w-3.5 shrink-0" />
                            <span>Selecionar</span>
                          </button>
                        )}
                        {cand.category === 'intersticio_blocked' && (
                          <button
                            type="button"
                            onClick={() =>
                              handleAssignSlot(
                                pickerTarget.postId,
                                pickerTarget.slotId,
                                cand.person.id,
                                `Exceção de interstício · ${cand.restHoursAvailable}h`
                              )
                            }
                            className="w-full sm:w-auto min-h-[42px] lg:min-h-[32px] inline-flex items-center justify-center px-3.5 py-2 text-xs font-medium border border-alerta-line bg-surface text-alerta rounded-md hover:bg-alerta-soft transition-colors whitespace-nowrap"
                          >
                            Escalar por Exceção
                          </button>
                        )}
                        {isDisabled && (
                          <span className="inline-block text-xs text-ink-muted font-medium px-0 sm:px-2">
                            Indisponível
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-4 sm:px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-line bg-canvas/40 flex items-center justify-between gap-3 shrink-0">
              <span className="text-xs font-mono tabular-nums text-ink-muted">
                {pickerCandidates.length}{' '}
                {pickerCandidates.length === 1 ? 'militar listado' : 'militares listados'}
              </span>
              <button
                type="button"
                onClick={() => setPickerTarget(null)}
                className="min-h-[42px] lg:min-h-[36px] px-4 py-2 text-xs font-medium border border-line rounded-md bg-surface text-ink-secondary hover:text-ink transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add Post to Day */}
      {addPostOpen && (
        <div
          className="fixed inset-0 z-50 bg-ink/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddPostOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full sm:max-w-lg max-h-[92dvh] sm:max-h-[90dvh] rounded-t-2xl sm:rounded-lg bg-surface border border-line shadow-xl flex flex-col overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-line flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-base font-display font-bold text-ink min-w-0">
                Adicionar Posto à Escala
              </h3>
              <button
                type="button"
                onClick={() => setAddPostOpen(false)}
                className="h-10 w-10 shrink-0 inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted rounded-md transition-colors"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
              <div>
                <p className="text-xs font-semibold text-ink mb-0.5">
                  Modelos Cadastrados
                </p>
                <p className="text-[11px] text-ink-muted mb-2.5">
                  Postos configurados na subunidade com vagas padrão para esta escala.
                </p>
                <div className="divide-y divide-line border border-line rounded-md overflow-hidden">
                  {data.postTemplates.map((tpl) => {
                    const defaultSlots =
                      scaleType === 'vermelha' ? tpl.defaultVermelhaSlots : tpl.defaultBrancaSlots;
                    return (
                      <div
                        key={tpl.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-canvas/70"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-ink wrap-break-word">{tpl.name}</p>
                          <p className="text-xs text-ink-muted wrap-break-word">
                            {tpl.allowedRanks.join(', ')} · Padrão: {defaultSlots}{' '}
                            {defaultSlots === 1 ? 'vaga' : 'vagas'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddPostFromTemplate(tpl)}
                          className="min-h-[40px] lg:min-h-[32px] px-3.5 py-1.5 text-xs font-medium bg-olive text-white rounded-md hover:bg-olive-hover transition-colors whitespace-nowrap shrink-0"
                        >
                          Adicionar
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <form onSubmit={handleAddCustomPost} className="pt-4 border-t border-line space-y-3">
                <div>
                  <p className="text-xs font-semibold text-ink">Posto Avulso</p>
                  <p className="text-[11px] text-ink-muted">
                    Adicionado apenas para a escala desta data.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 min-w-0">
                    <label className="block text-xs text-ink-secondary mb-1">Nome do Posto</label>
                    <input
                      type="text"
                      required
                      value={customPostName}
                      onChange={(e) => setCustomPostName(e.target.value)}
                      placeholder="Ex.: Sentinela do Paiol, Motorista de Dia"
                      className="w-full min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs text-ink-secondary mb-1">Vagas</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={customPostSlots}
                      onChange={(e) => setCustomPostSlots(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm font-mono tabular-nums border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-ink-secondary mb-1.5">
                    Graduações Elegíveis
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {allRanks.map((r) => {
                      const selected = customPostRanks.includes(r.code);
                      return (
                        <button
                          key={r.code}
                          type="button"
                          onClick={() =>
                            setCustomPostRanks((prev) =>
                              prev.includes(r.code)
                                ? prev.length > 1
                                  ? prev.filter((x) => x !== r.code)
                                  : prev
                                : [...prev, r.code]
                            )
                          }
                          className={`min-h-[40px] lg:min-h-[30px] px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                            selected
                              ? 'bg-olive text-white border-olive'
                              : 'bg-surface text-ink-secondary border-line hover:text-ink'
                          }`}
                        >
                          {r.code}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    className="w-full sm:w-auto min-h-[42px] lg:min-h-[36px] px-4 py-2 text-xs font-medium bg-ink text-white rounded-md hover:bg-ink/90 transition-colors"
                  >
                    Adicionar Posto
                  </button>
                </div>
              </form>
            </div>

            <div className="px-4 sm:px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-line bg-canvas/40 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setAddPostOpen(false)}
                className="w-full sm:w-auto min-h-[42px] lg:min-h-[36px] px-4 py-2 text-xs font-medium border border-line rounded-md bg-surface text-ink-secondary hover:text-ink transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {exportModalOpen && (
        <DocxExportModal
          roster={buildCurrentRosterObject()}
          data={data}
          onClose={() => setExportModalOpen(false)}
          onExported={(exportedNr) => {
            setAditamentoNumber(exportedNr);
            if (savedRosterForDate && !isDirty && savedRosterForDate.aditamentoNumber !== exportedNr) {
              onSaveRoster(buildCurrentRosterObject(exportedNr));
            }
          }}
          onNotify={onNotify}
        />
      )}

      {weeklyModalOpen && onSaveRostersBatch && (
        <WeeklyPlannerModal
          data={data}
          initialStartDate={selectedDate}
          onSaveBatch={(rosters) => {
            onSaveRostersBatch(rosters);
            setIsDirty(false);
          }}
          onClose={() => setWeeklyModalOpen(false)}
          onNotify={onNotify}
        />
      )}

      {swapTarget && (
        <div
          className="fixed inset-0 z-50 bg-ink/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSwapTarget(null);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            onSubmit={handleConfirmSwap}
            className="w-full sm:max-w-md max-h-[92dvh] sm:max-h-[90dvh] rounded-t-2xl sm:rounded-lg bg-surface border border-line shadow-xl flex flex-col overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-line flex items-start sm:items-center justify-between gap-3 shrink-0">
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-display font-bold text-ink">
                  Permuta ou Substituição
                </h3>
                <p className="text-xs text-ink-secondary mt-0.5 wrap-break-word">
                  Posto: <strong className="text-ink">{swapTarget.postName}</strong> · Atual:{' '}
                  <strong className="text-ink">
                    {personMap.get(swapTarget.originalMilitaryId)?.warName || 'Militar'}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwapTarget(null)}
                className="h-10 w-10 shrink-0 inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted rounded-md transition-colors"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                  Tipo de Alteração
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface-muted rounded-md border border-line">
                  <button
                    type="button"
                    onClick={() => setSwapType('permuta')}
                    className={`min-h-[42px] lg:min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                      swapType === 'permuta'
                        ? 'bg-surface text-ink border border-line shadow-xs'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    Permuta
                  </button>
                  <button
                    type="button"
                    onClick={() => setSwapType('substituicao')}
                    className={`min-h-[42px] lg:min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                      swapType === 'substituicao'
                        ? 'bg-surface text-ink border border-line shadow-xs'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    Substituição
                  </button>
                </div>
                <p className="text-[11px] text-ink-muted mt-1.5">
                  Utilize Substituição em casos de baixa médica, dispensa ou afastamento imprevisto.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Militar Substituto *
                </label>
                <select
                  required
                  value={swapReplacementId}
                  onChange={(e) => setSwapReplacementId(e.target.value)}
                  className="w-full min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                >
                  <option value="">Selecione o militar que assumirá o serviço...</option>
                  {data.personnel
                    .filter((p) => p.active && p.id !== swapTarget.originalMilitaryId)
                    .sort((a, b) => a.warName.localeCompare(b.warName, 'pt-BR'))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.number} · {p.rank} {p.warName}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-ink-secondary">
                    Motivo ou Observação
                  </label>
                  <span className="text-[11px] text-ink-muted">Opcional</span>
                </div>
                <input
                  type="text"
                  value={swapReason}
                  onChange={(e) => setSwapReason(e.target.value)}
                  placeholder="Ex.: Permuta autorizada pelo Cmt Cia ou baixa médica"
                  className="w-full min-h-[42px] lg:min-h-[38px] px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
            </div>

            <div className="px-4 sm:px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3.5 bg-canvas/40 border-t border-line flex flex-col-reverse sm:flex-row sm:justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSwapTarget(null)}
                className="w-full sm:w-auto min-h-[42px] lg:min-h-[36px] px-3.5 py-2 text-xs font-medium border border-line rounded-md bg-surface text-ink-secondary hover:text-ink transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="w-full sm:w-auto min-h-[42px] lg:min-h-[36px] px-4 py-2 text-xs font-semibold rounded-md bg-olive text-white hover:bg-olive-hover transition-colors"
              >
                Confirmar Alteração
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
