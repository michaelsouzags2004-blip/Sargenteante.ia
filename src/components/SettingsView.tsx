import {
  Calendar,
  Download,
  FileText,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  AditamentoConfig,
  AppData,
  CompanyConfig,
  DEFAULT_ADITAMENTO_CONFIG,
  DEFAULT_HOLIDAYS,
  DEFAULT_RANKS,
  HolidayEntry,
  ImpedimentTag,
  PostTemplate,
  TagScope,
  TagTone,
} from '../types/roster';
import { formatDateBR, todayISO } from '../utils/date';
import {
  deriveCommanderRoleFromCompany,
  resolveAditamentoConfig,
  splitCommanderNameRuns,
} from '../utils/docxExporter';
import { getAllRanks } from '../utils/risgEngine';
import { ImpedimentTagBadge } from './ImpedimentTagBadge';

interface SettingsViewProps {
  data: AppData;
  onUpdateConfig: (partial: Partial<CompanyConfig>) => void;
  onUpsertPostTemplate: (tpl: PostTemplate) => void;
  onDeletePostTemplate: (id: string) => void;
  onUpsertTag: (tag: ImpedimentTag) => void;
  onDeleteTag: (id: string) => void;
  onImportJson: (raw: string) => { ok: boolean; error?: string };
  onMarkBackupExported?: () => void;
  onResetToEmpty: () => void;
  onResetToDemo: () => void;
  onNotify: (message: string, tone?: 'success' | 'warning') => void;
}

export function SettingsView({
  data,
  onUpdateConfig,
  onUpsertPostTemplate,
  onDeletePostTemplate,
  onUpsertTag,
  onDeleteTag,
  onImportJson,
  onMarkBackupExported,
  onResetToEmpty,
  onResetToDemo,
  onNotify,
}: SettingsViewProps) {
  // Company Config Form
  const [companyName, setCompanyName] = useState(data.config.companyName);
  const [unitName, setUnitName] = useState(data.config.unitName);
  const [defaultIntersticio, setDefaultIntersticio] = useState(data.config.defaultIntersticioHours);

  // Aditamento (.docx) Document Config Form
  const [aditDraft, setAditDraft] = useState<AditamentoConfig>(() =>
    resolveAditamentoConfig(data.config)
  );
  const brasaoInputRef = useRef<HTMLInputElement | null>(null);

  // Custom Rank Form
  const [newRankCode, setNewRankCode] = useState('');
  const [newRankLabel, setNewRankLabel] = useState('');

  // Post Template Form
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplRanks, setTplRanks] = useState<string[]>(() =>
    data.config.ranks.length > 0 ? [data.config.ranks[0].code] : ['Cad 1º']
  );
  const [tplBranca, setTplBranca] = useState(1);
  const [tplVermelha, setTplVermelha] = useState(1);

  // Impediment Tag Form (create + edit)
  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [tagLabel, setTagLabel] = useState('');
  const [tagTone, setTagTone] = useState<TagTone>('crimson');
  const [tagScope, setTagScope] = useState<TagScope>('all_blocked');
  const [tagBlockedPosts, setTagBlockedPosts] = useState<string[]>([]);

  // Danger zone inline confirmations
  const [confirmResetMode, setConfirmResetMode] = useState<'empty' | 'demo' | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allRanks = useMemo(
    () => getAllRanks(data.config.ranks),
    [data.config.ranks]
  );

  // All known service post names (templates + any posts used in saved rosters)
  const allKnownPostNames = useMemo(() => {
    const set = new Set<string>();
    for (const tpl of data.postTemplates) set.add(tpl.name);
    for (const r of data.rosters) {
      for (const p of r.posts) set.add(p.name);
    }
    return Array.from(set);
  }, [data.postTemplates, data.rosters]);

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateConfig({
      companyName: companyName.trim(),
      unitName: unitName.trim(),
      defaultIntersticioHours: Math.max(0, Number(defaultIntersticio) || 0),
    });
    onNotify('Configurações da Subunidade salvas.');
  };

  const handleSaveAditamento = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateConfig({
      aditamento: {
        ...aditDraft,
        ministryLine: aditDraft.ministryLine.trim(),
        forceLine: aditDraft.forceLine.trim(),
        omLine: aditDraft.omLine.trim(),
        omSubtitle: aditDraft.omSubtitle.trim(),
        courseLine: aditDraft.courseLine.trim(),
        companyLine: (aditDraft.companyLine ?? '').trim(),
        locationLine: aditDraft.locationLine.trim(),
        commanderFullName: aditDraft.commanderFullName.trim(),
        commanderWarName: aditDraft.commanderWarName.trim(),
        commanderRank: aditDraft.commanderRank.trim(),
        commanderRole: aditDraft.commanderRole.trim(),
        baseNumber: Math.max(1, Number(aditDraft.baseNumber) || 1),
      },
    });
    onNotify('Modelo do Aditamento salvo com sucesso.');
  };

  const handleBrasaoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg)$/i.test(file.type)) {
      onNotify('Envie uma imagem PNG ou JPG para o Brasão.', 'warning');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const next = { ...aditDraft, customBrasaoDataUrl: reader.result };
        setAditDraft(next);
        onUpdateConfig({ aditamento: next });
        onNotify('Brasão personalizado aplicado ao modelo .docx.');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleResetAditamentoDefaults = () => {
    const fresh = { ...DEFAULT_ADITAMENTO_CONFIG };
    setAditDraft(fresh);
    onUpdateConfig({ aditamento: fresh });
    onNotify('Modelo padrão do Aditamento restaurado.');
  };

  const commanderPreviewRuns = useMemo(
    () =>
      splitCommanderNameRuns(
        aditDraft.commanderFullName,
        aditDraft.commanderWarName,
        aditDraft.commanderRank
      ),
    [aditDraft.commanderFullName, aditDraft.commanderWarName, aditDraft.commanderRank]
  );

  const handleAddRank = (e: React.FormEvent) => {
    e.preventDefault();
    const code = newRankCode.trim();
    const label = newRankLabel.trim() || code;
    if (!code) return;
    if (allRanks.some((r) => r.code.toLowerCase() === code.toLowerCase())) {
      onNotify('Esta graduação já existe na lista.', 'warning');
      return;
    }
    const maxOrder = allRanks.reduce((max, r) => Math.max(max, r.order), 0);
    onUpdateConfig({
      ranks: [...allRanks, { code, label, order: maxOrder + 1 }],
    });
    setNewRankCode('');
    setNewRankLabel('');
    onNotify(`Graduação "${code}" adicionada.`);
  };

  const handleRemoveRank = (code: string) => {
    if (allRanks.length <= 1) {
      onNotify('Mantenha pelo menos uma graduação cadastrada.', 'warning');
      return;
    }
    onUpdateConfig({
      ranks: allRanks.filter((r) => r.code !== code),
    });
    onNotify(`Graduação "${code}" excluída.`);
  };

  const handleRestoreDefaultRanks = () => {
    onUpdateConfig({
      ranks: DEFAULT_RANKS.map((r) => ({ ...r })),
    });
    onNotify('Graduações padrão restauradas.');
  };

  const startEditTemplate = (tpl: PostTemplate) => {
    setEditingTplId(tpl.id);
    setTplName(tpl.name);
    setTplRanks([...tpl.allowedRanks]);
    setTplBranca(tpl.defaultBrancaSlots);
    setTplVermelha(tpl.defaultVermelhaSlots);
  };

  const resetTemplateForm = () => {
    setEditingTplId(null);
    setTplName('');
    setTplRanks(allRanks.length > 0 ? [allRanks[0].code] : ['Cad 1º']);
    setTplBranca(1);
    setTplVermelha(1);
  };

  const handleSubmitTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const name = tplName.trim();
    if (!name || tplRanks.length === 0) return;

    onUpsertPostTemplate({
      id: editingTplId || `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      allowedRanks: tplRanks,
      defaultBrancaSlots: Math.max(0, tplBranca),
      defaultVermelhaSlots: Math.max(0, tplVermelha),
    });
    onNotify(editingTplId ? `Posto "${name}" atualizado.` : `Modelo de posto "${name}" criado.`);
    resetTemplateForm();
  };

  const startEditTag = (tag: ImpedimentTag) => {
    setEditingTagId(tag.id);
    setTagLabel(tag.label);
    setTagTone(tag.tone);
    setTagScope(tag.scope || 'all_blocked');
    setTagBlockedPosts(tag.blockedPostNames ? [...tag.blockedPostNames] : []);
  };

  const resetTagForm = () => {
    setEditingTagId(null);
    setTagLabel('');
    setTagTone('crimson');
    setTagScope('all_blocked');
    setTagBlockedPosts([]);
  };

  const setPostStatusOnTag = (postName: string, status: 'apto' | 'inapto') => {
    setTagBlockedPosts((prev) => {
      const exists = prev.includes(postName);
      if (status === 'inapto') {
        return exists ? prev : [...prev, postName];
      }
      return prev.filter((name) => name !== postName);
    });
  };

  const handleSubmitTag = (e: React.FormEvent) => {
    e.preventDefault();
    const label = tagLabel.trim();
    if (!label) return;
    const existing = editingTagId ? data.tags.find((t) => t.id === editingTagId) : undefined;
    onUpsertTag({
      id: editingTagId || `tag-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      label,
      description: existing?.description,
      tone: tagTone,
      isDefault: existing?.isDefault,
      scope: tagScope,
      blockedPostNames: tagScope === 'custom_posts' ? tagBlockedPosts : undefined,
    });
    onNotify(editingTagId ? `Etiqueta "${label}" atualizada.` : `Etiqueta "${label}" adicionada.`);
    resetTagForm();
  };

  // Holiday Calendar Form
  const [holDate, setHolDate] = useState('');
  const [holName, setHolName] = useState('');
  const [holRecurring, setHolRecurring] = useState(true);

  const holidays = useMemo<HolidayEntry[]>(
    () => (Array.isArray(data.config.holidays) ? data.config.holidays : DEFAULT_HOLIDAYS),
    [data.config.holidays]
  );

  const handleAddHoliday = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = holName.trim();
    if (!holDate || !cleanName) return;
    const storedDate = holRecurring ? holDate.slice(5, 10) : holDate;
    const entry: HolidayEntry = {
      id: `hol-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      date: storedDate,
      name: cleanName,
      recurring: holRecurring,
    };
    onUpdateConfig({ holidays: [...holidays, entry] });
    setHolDate('');
    setHolName('');
    onNotify(`Feriado "${cleanName}" adicionado ao calendário.`);
  };

  const handleRemoveHoliday = (id: string) => {
    onUpdateConfig({ holidays: holidays.filter((h) => h.id !== id) });
    onNotify('Feriado removido do calendário.');
  };

  const handleRestoreDefaultHolidays = () => {
    onUpdateConfig({ holidays: DEFAULT_HOLIDAYS.map((h) => ({ ...h })) });
    onNotify('Feriados nacionais padrão restaurados.');
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sargenteacao-backup-${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onMarkBackupExported?.();
    onNotify('Backup JSON baixado com sucesso.');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = onImportJson(content);
      if (res.ok) {
        onNotify('Backup restaurado com sucesso.');
      } else {
        onNotify(res.error || 'Erro ao importar arquivo.', 'warning');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-5 border-b border-line">
        <p className="text-xs text-ink-muted font-mono tabular-nums">
          Armazenamento local · {data.postTemplates.length}{' '}
          {data.postTemplates.length === 1 ? 'posto padrão' : 'postos padrão'} · {data.tags.length}{' '}
          {data.tags.length === 1 ? 'etiqueta' : 'etiquetas'}
        </p>
        <h1 className="text-2xl font-display font-bold tracking-tight text-ink mt-1">
          Configurações
        </h1>
        <p className="text-sm text-ink-secondary mt-1">
          Gerencie modelos de postos, etiquetas de impedimento, graduações, modelo do Aditamento, feriados e backup local.
        </p>
      </div>

      {/* Section 1: Post Templates */}
      <section className="bg-surface border border-line rounded-md overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-line">
          <h2 className="text-base font-display font-semibold text-ink">
            Postos de Serviço
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            Defina os postos padrão da subunidade, graduações elegíveis e vagas para Escala Branca e Vermelha.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-line">
          {/* Existing Post Templates */}
          <div className="md:col-span-6 lg:col-span-7 divide-y divide-line min-w-0">
            {data.postTemplates.length === 0 ? (
              <p className="p-6 text-xs text-ink-muted text-center">
                Nenhum posto padrão cadastrado. Crie um posto no formulário ao lado.
              </p>
            ) : (
              data.postTemplates.map((tpl) => {
                const isSelected = editingTplId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className={`px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row md:flex-col lg:flex-row sm:items-center md:items-stretch lg:items-center justify-between gap-2.5 sm:gap-3 transition-colors ${
                      isSelected ? 'bg-olive-soft/70' : 'hover:bg-canvas/60'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink break-words">
                        {tpl.name}
                        {isSelected && (
                          <span className="ml-2 text-xs font-medium text-olive">· Editando</span>
                        )}
                      </p>
                      <p className="text-xs text-ink-secondary mt-0.5 break-words">
                        Graduações: <strong className="text-ink">{tpl.allowedRanks.join(', ')}</strong>
                      </p>
                      <p className="text-xs font-mono tabular-nums text-ink-muted mt-0.5">
                        Branca: {tpl.defaultBrancaSlots}{' '}
                        {tpl.defaultBrancaSlots === 1 ? 'vaga' : 'vagas'} · Vermelha:{' '}
                        {tpl.defaultVermelhaSlots}{' '}
                        {tpl.defaultVermelhaSlots === 1 ? 'vaga' : 'vagas'}
                      </p>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditTemplate(tpl)}
                        title={`Editar posto ${tpl.name}`}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[40px] lg:min-h-[32px] text-xs font-medium border border-line rounded bg-surface text-ink-secondary hover:text-olive hover:border-olive transition-colors"
                        aria-label={`Editar ${tpl.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingTplId === tpl.id) resetTemplateForm();
                          onDeletePostTemplate(tpl.id);
                          onNotify(`Posto "${tpl.name}" removido dos modelos.`);
                        }}
                        title={`Excluir posto ${tpl.name}`}
                        className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] lg:min-h-[32px] lg:min-w-[32px] p-1.5 text-ink-muted hover:text-vermelha rounded transition-colors"
                        aria-label={`Excluir ${tpl.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Add / Edit Post Template Form */}
          <form onSubmit={handleSubmitTemplate} className="md:col-span-6 lg:col-span-5 p-4 sm:p-5 space-y-4 bg-canvas/35 min-w-0">
            <h3 className="text-sm font-display font-semibold text-ink">
              {editingTplId ? 'Editar Posto' : 'Novo Posto'}
            </h3>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Nome do Posto *
              </label>
              <input
                type="text"
                required
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="Ex.: Cabo de Dia, Plantão da Companhia"
                className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                Graduações Elegíveis *
              </label>
              <div className="flex flex-wrap gap-1.5">
                {allRanks.map((r) => {
                  const active = tplRanks.includes(r.code);
                  return (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() =>
                        setTplRanks((prev) =>
                          prev.includes(r.code)
                            ? prev.length > 1
                              ? prev.filter((x) => x !== r.code)
                              : prev
                            : [...prev, r.code]
                        )
                      }
                      className={`inline-flex items-center justify-center min-h-[40px] lg:min-h-0 px-3 py-1.5 lg:px-2.5 lg:py-1 text-xs font-medium rounded border transition-colors ${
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Vagas na Branca
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={tplBranca}
                  onChange={(e) => setTplBranca(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm font-mono tabular-nums border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Vagas na Vermelha
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={tplVermelha}
                  onChange={(e) => setTplVermelha(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm font-mono tabular-nums border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2 pt-1">
              {editingTplId && (
                <button
                  type="button"
                  onClick={resetTemplateForm}
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center px-3 py-2 text-xs font-medium border border-line rounded-md text-ink-secondary hover:text-ink bg-surface"
                >
                  Cancelar
                </button>
              )}
              <button
                type="submit"
                className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-olive text-white rounded-md hover:bg-olive-hover"
              >
                {editingTplId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                <span>{editingTplId ? 'Atualizar Posto' : 'Salvar Posto'}</span>
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Section 2: Impediment Tags & Custom Ranks */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
        {/* Impediment Tags */}
        <section className="bg-surface border border-line rounded-md p-4 sm:p-5 flex flex-col justify-between space-y-4 min-w-0">
          <div className="min-w-0">
            <h2 className="text-base font-display font-semibold text-ink">
              Etiquetas de Impedimento
            </h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Defina se cada etiqueta impede todos os serviços ou apenas postos específicos.
            </p>

            <div className="mt-4 divide-y divide-line border border-line rounded-md overflow-hidden">
              {data.tags.map((tag) => {
                const isEditing = editingTagId === tag.id;
                const isCustomScope = tag.scope === 'custom_posts';
                const blockedList = tag.blockedPostNames || [];
                const allowedList = allKnownPostNames.filter((p) => !blockedList.includes(p));

                return (
                  <div
                    key={tag.id}
                    className={`px-4 sm:px-5 py-3 flex flex-col sm:flex-row md:flex-col lg:flex-row sm:items-center md:items-stretch lg:items-center justify-between gap-2.5 sm:gap-3 transition-colors ${
                      isEditing ? 'bg-olive-soft/60' : 'hover:bg-canvas/50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <ImpedimentTagBadge tag={tag} />
                        {isEditing && (
                          <span className="text-[11px] font-medium text-olive">· Editando</span>
                        )}
                      </div>
                      {tag.description && (
                        <p className="text-[11px] text-ink-muted mt-1 break-words">{tag.description}</p>
                      )}
                      <p className="text-[11px] text-ink-secondary mt-1 break-words">
                        {!isCustomScope ? (
                          <span>Inapto em todos os serviços</span>
                        ) : (
                          <>
                            <span className="text-vermelha font-medium">
                              Inapto: {blockedList.length > 0 ? blockedList.join(', ') : 'Nenhum'}
                            </span>
                            {allowedList.length > 0 && (
                              <>
                                <span className="mx-1.5 text-line-strong">·</span>
                                <span className="text-olive font-medium">
                                  Apto: {allowedList.join(', ')}
                                </span>
                              </>
                            )}
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditTag(tag)}
                        title={`Editar etiqueta ${tag.label}`}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 min-h-[40px] lg:min-h-[32px] text-xs font-medium border border-line rounded bg-surface text-ink-secondary hover:text-olive hover:border-olive transition-colors"
                        aria-label={`Editar etiqueta ${tag.label}`}
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingTagId === tag.id) resetTagForm();
                          onDeleteTag(tag.id);
                          onNotify(`Etiqueta "${tag.label}" removida.`);
                        }}
                        title={`Excluir etiqueta ${tag.label}`}
                        className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] lg:min-h-[32px] lg:min-w-[32px] p-1.5 text-ink-muted hover:text-vermelha rounded transition-colors"
                        aria-label={`Remover etiqueta ${tag.label}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSubmitTag} className="pt-4 border-t border-line space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">
                {editingTagId ? 'Editar Etiqueta' : 'Nova Etiqueta'}
              </p>
              {editingTagId && (
                <button
                  type="button"
                  onClick={resetTagForm}
                  className="min-h-[40px] lg:min-h-0 inline-flex items-center px-2 text-xs text-ink-muted hover:text-ink"
                >
                  Cancelar edição
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row md:flex-col lg:flex-row gap-2">
              <input
                type="text"
                required
                value={tagLabel}
                onChange={(e) => setTagLabel(e.target.value)}
                placeholder="Ex.: Restrição Física, Sem Armamento, Baixado..."
                className="w-full min-w-0 flex-1 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
              />
              <select
                value={tagTone}
                onChange={(e) => setTagTone(e.target.value as TagTone)}
                className="w-full sm:w-auto md:w-full lg:w-auto px-2.5 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
              >
                <option value="crimson">Vermelho</option>
                <option value="amber">Âmbar</option>
                <option value="olive">Verde-oliva</option>
                <option value="pink">Rosa</option>
                <option value="teal">Verde-água</option>
                <option value="indigo">Azul</option>
                <option value="slate">Cinza</option>
              </select>
            </div>

            {/* Scope selector */}
            <div className="space-y-2">
              <div>
                <p className="text-xs font-medium text-ink-secondary">
                  Abrangência do Impedimento
                </p>
                <p className="text-[11px] text-ink-muted">
                  Escolha entre bloqueio total ou definição de aptidão por posto de serviço.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1 bg-surface-muted rounded-md border border-line">
                <button
                  type="button"
                  onClick={() => setTagScope('all_blocked')}
                  className={`min-h-[40px] lg:min-h-[34px] px-2.5 py-1.5 text-xs font-medium rounded transition-colors ${
                    tagScope === 'all_blocked'
                      ? 'bg-surface text-ink shadow-xs border border-line'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Bloqueio Total
                </button>
                <button
                  type="button"
                  onClick={() => setTagScope('custom_posts')}
                  className={`min-h-[40px] lg:min-h-[34px] px-2.5 py-1.5 text-xs font-medium rounded transition-colors ${
                    tagScope === 'custom_posts'
                      ? 'bg-surface text-ink shadow-xs border border-line'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Por Posto de Serviço
                </button>
              </div>

              {tagScope === 'custom_posts' && (
                <div className="border border-line rounded-md divide-y divide-line bg-canvas/50 max-h-64 overflow-y-auto">
                  {allKnownPostNames.length === 0 && tagBlockedPosts.length === 0 ? (
                    <p className="p-3 text-xs text-ink-muted">
                      Cadastre pelo menos um modelo de posto acima para definir aptidão por serviço.
                    </p>
                  ) : (
                    Array.from(new Set([...allKnownPostNames, ...tagBlockedPosts])).map((postName) => {
                      const isInapto = tagBlockedPosts.includes(postName);
                      return (
                        <div
                          key={postName}
                          className="px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-medium text-ink min-w-0 flex-1 break-words">{postName}</span>
                          <div className="inline-flex items-center p-0.5 bg-surface border border-line rounded shrink-0 ml-auto">
                            <button
                              type="button"
                              onClick={() => setPostStatusOnTag(postName, 'apto')}
                              className={`min-h-[40px] lg:min-h-[28px] px-3 lg:px-2.5 py-1 inline-flex items-center justify-center text-[11px] font-semibold rounded-[3px] transition-colors ${
                                !isInapto
                                  ? 'bg-olive text-white'
                                  : 'text-ink-secondary hover:text-ink'
                              }`}
                            >
                              Apto
                            </button>
                            <button
                              type="button"
                              onClick={() => setPostStatusOnTag(postName, 'inapto')}
                              className={`min-h-[40px] lg:min-h-[28px] px-3 lg:px-2.5 py-1 inline-flex items-center justify-center text-[11px] font-semibold rounded-[3px] transition-colors ${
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
                    })
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:justify-end">
              <button
                type="submit"
                className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center px-4 py-2 text-xs font-medium bg-olive text-white rounded-md hover:bg-olive-hover whitespace-nowrap"
              >
                {editingTagId ? 'Salvar Etiqueta' : 'Adicionar Etiqueta'}
              </button>
            </div>
          </form>
        </section>

        {/* Ranks Configuration */}
        <section className="bg-surface border border-line rounded-md p-4 sm:p-5 flex flex-col justify-between space-y-4 min-w-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-display font-semibold text-ink">
                  Graduações e Postos
                </h2>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Personalize as graduações utilizadas pela sua subunidade.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRestoreDefaultRanks}
                className="min-h-[40px] lg:min-h-0 inline-flex items-center text-xs font-medium text-ink-muted hover:text-olive whitespace-nowrap shrink-0"
              >
                Restaurar padrão
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              {allRanks.map((r) => (
                <span
                  key={r.code}
                  className="inline-flex items-center gap-1.5 max-w-full pl-2.5 pr-1 py-0.5 lg:pr-2 lg:py-1 border border-line rounded bg-canvas/60 text-ink"
                >
                  <strong className="shrink-0">{r.code}</strong>
                  <span className="text-ink-muted truncate min-w-0">· {r.label}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveRank(r.code)}
                    disabled={allRanks.length <= 1}
                    title={`Excluir graduação ${r.code}`}
                    className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 text-ink-muted hover:text-vermelha disabled:opacity-30 ml-0.5 transition-colors shrink-0"
                    aria-label={`Remover ${r.code}`}
                  >
                    <Trash2 className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <form onSubmit={handleAddRank} className="pt-4 border-t border-line space-y-2.5">
            <div>
              <p className="text-xs font-semibold text-ink">
                Nova Graduação ou Posto
              </p>
              <p className="text-[11px] text-ink-muted">
                Informe a sigla e a descrição, como Asp Of, 2º Ten ou Sd Rec.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row md:flex-col xl:flex-row gap-2">
              <input
                type="text"
                required
                value={newRankCode}
                onChange={(e) => setNewRankCode(e.target.value)}
                placeholder="Sigla, ex.: 2º Ten"
                className="w-full sm:w-32 md:w-full xl:w-32 min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
              />
              <input
                type="text"
                value={newRankLabel}
                onChange={(e) => setNewRankLabel(e.target.value)}
                placeholder="Descrição, ex.: 2º Tenente"
                className="w-full min-w-0 flex-1 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
              />
              <button
                type="submit"
                className="w-full sm:w-auto md:w-full xl:w-auto min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center px-3.5 py-2 text-xs font-medium bg-olive text-white rounded-md hover:bg-olive-hover whitespace-nowrap"
              >
                Adicionar
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Section 3: Company Info & Local Backup */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
        <form
          onSubmit={handleSaveConfig}
          className="bg-surface border border-line rounded-md p-4 sm:p-5 space-y-4 flex flex-col justify-between min-w-0"
        >
          <div className="space-y-4 min-w-0">
            <div>
              <h2 className="text-base font-display font-semibold text-ink">
                Subunidade e Interstício
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Identificação institucional e descanso mínimo padrão aplicado ao abrir novas escalas.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Subunidade
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Organização Militar
                </label>
                <input
                  type="text"
                  value={unitName}
                  onChange={(e) => setUnitName(e.target.value)}
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row md:flex-col lg:flex-row sm:items-end md:items-stretch lg:items-end justify-between gap-3 sm:gap-4 pt-3 border-t border-line">
            <div className="w-full sm:w-48 md:w-full lg:flex-1 lg:max-w-52 min-w-0">
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Interstício Padrão
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  max={240}
                  step={24}
                  value={defaultIntersticio}
                  onChange={(e) => setDefaultIntersticio(Number(e.target.value) || 0)}
                  aria-label="Interstício padrão em horas"
                  className="w-full min-w-0 px-3 pr-14 py-2 text-base sm:text-sm font-mono tabular-nums border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-muted pointer-events-none">
                  horas
                </span>
              </div>
            </div>

            <button
              type="submit"
              className="w-full sm:w-auto md:w-full lg:w-auto min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-olive text-white rounded-md hover:bg-olive-hover whitespace-nowrap shrink-0"
            >
              <Save className="h-4 w-4" />
              <span>Salvar Dados</span>
            </button>
          </div>
        </form>

        {/* Backup & Reset */}
        <section className="bg-surface border border-line rounded-md p-4 sm:p-5 flex flex-col justify-between space-y-4 min-w-0">
          <div className="min-w-0">
            <h2 className="text-base font-display font-semibold text-ink">
              Dados Locais e Backup
            </h2>
            <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
              Todos os registros ficam armazenados exclusivamente neste navegador. Exporte cópias em JSON para segurança ou transferência de computador.
            </p>

            <div className="mt-4 flex flex-col sm:flex-row md:flex-col xl:flex-row flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleExportJson}
                className="w-full sm:w-auto md:w-full xl:w-auto min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-olive text-white rounded-md hover:bg-olive-hover whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                <span>Exportar Backup</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full sm:w-auto md:w-full xl:w-auto min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium border border-line bg-surface text-ink rounded-md hover:bg-surface-muted whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                <span>Importar Backup</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-line space-y-3">
            <div>
              <p className="text-xs font-semibold text-ink">
                Reinicialização dos Dados
              </p>
              <p className="text-[11px] text-ink-muted">
                Zere o banco local ou restaure o efetivo padrão de demonstração com 86 Cadetes 1º Ano.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row md:flex-col xl:flex-row flex-wrap sm:items-center md:items-stretch xl:items-center gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmResetMode('empty')}
                className="w-full sm:w-auto md:w-full xl:w-auto min-h-[40px] lg:min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-vermelha-line text-vermelha rounded-md hover:bg-vermelha-soft whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Limpar Todos os Dados</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetMode('demo')}
                className="w-full sm:w-auto md:w-full xl:w-auto min-h-[40px] lg:min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line text-ink-secondary hover:text-ink rounded-md hover:bg-surface-muted whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Restaurar Efetivo Padrão</span>
              </button>
            </div>

            {confirmResetMode && (
              <div className="p-3 rounded-md bg-alerta-soft border border-alerta-line flex flex-col sm:flex-row md:flex-col xl:flex-row sm:items-center md:items-stretch xl:items-center justify-between gap-2.5 text-xs">
                <span className="text-ink font-medium min-w-0 break-words">
                  {confirmResetMode === 'empty'
                    ? 'Isso apagará todo o efetivo e histórico atual para começar do zero. Confirmar?'
                    : 'Isso restaurará os 86 Cadetes 1º Ano com todas as etiquetas da 3ª Cia e limpará o histórico atual. Confirmar?'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (confirmResetMode === 'empty') {
                        onResetToEmpty();
                        onNotify('Dados limpos. Subunidade pronta para cadastro.');
                      } else {
                        onResetToDemo();
                        onNotify('Efetivo de 86 Cadetes 1º Ano e etiquetas recarregados.');
                      }
                      setConfirmResetMode(null);
                    }}
                    className="flex-1 sm:flex-initial md:flex-1 xl:flex-initial min-h-[40px] lg:min-h-[32px] inline-flex items-center justify-center px-3 py-1.5 font-semibold bg-vermelha text-white rounded whitespace-nowrap"
                  >
                    Sim, confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetMode(null)}
                    className="flex-1 sm:flex-initial md:flex-1 xl:flex-initial min-h-[40px] lg:min-h-[32px] inline-flex items-center justify-center px-3 py-1.5 border border-line bg-surface text-ink rounded whitespace-nowrap"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Section 4: Modelo do Aditamento */}
      <form
        onSubmit={handleSaveAditamento}
        className="bg-surface border border-line rounded-md overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <FileText className="h-5 w-5 text-olive mt-0.5 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-display font-semibold text-ink">
                Modelo do Aditamento
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Configure cabeçalho institucional, Brasão, numeração automática e assinatura do Comandante para exportação em Word e PDF.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetAditamentoDefaults}
            className="min-h-[40px] lg:min-h-0 inline-flex items-center text-xs font-medium text-ink-muted hover:text-olive whitespace-nowrap self-start sm:self-center shrink-0"
          >
            Restaurar padrão AMAN
          </button>
        </div>

        <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Header & Location */}
          <div className="md:col-span-6 lg:col-span-7 space-y-4 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Ministério
                </label>
                <input
                  type="text"
                  value={aditDraft.ministryLine}
                  onChange={(e) => setAditDraft((p) => ({ ...p, ministryLine: e.target.value }))}
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Força
                </label>
                <input
                  type="text"
                  value={aditDraft.forceLine}
                  onChange={(e) => setAditDraft((p) => ({ ...p, forceLine: e.target.value }))}
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
              <div className="sm:col-span-2 min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Organização Militar
                </label>
                <input
                  type="text"
                  value={aditDraft.omLine}
                  onChange={(e) => setAditDraft((p) => ({ ...p, omLine: e.target.value }))}
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Subtítulo da OM
                </label>
                <input
                  type="text"
                  value={aditDraft.omSubtitle}
                  onChange={(e) => setAditDraft((p) => ({ ...p, omSubtitle: e.target.value }))}
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Curso ou Batalhão
                </label>
                <input
                  type="text"
                  value={aditDraft.courseLine}
                  onChange={(e) => setAditDraft((p) => ({ ...p, courseLine: e.target.value }))}
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Subunidade
                </label>
                <input
                  type="text"
                  value={aditDraft.companyLine ?? data.config.companyName}
                  onChange={(e) => {
                    const nextCompany = e.target.value;
                    setAditDraft((p) => ({
                      ...p,
                      companyLine: nextCompany,
                      commanderRole: deriveCommanderRoleFromCompany(p.commanderRole, nextCompany),
                    }));
                  }}
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-line grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3">
              <div className="sm:col-span-2 md:col-span-1 lg:col-span-2 xl:col-span-1 min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Local de Expedição
                </label>
                <input
                  type="text"
                  value={aditDraft.locationLine}
                  onChange={(e) => setAditDraft((p) => ({ ...p, locationLine: e.target.value }))}
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
                <p className="text-[11px] text-ink-muted mt-1">Exibido no rodapé.</p>
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Número Base
                </label>
                <input
                  type="number"
                  min={1}
                  value={aditDraft.baseNumber}
                  onChange={(e) =>
                    setAditDraft((p) => ({
                      ...p,
                      baseNumber: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm font-mono tabular-nums border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
                <p className="text-[11px] text-ink-muted mt-1">Início da numeração.</p>
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Data de Referência
                </label>
                <input
                  type="date"
                  value={aditDraft.baseDate}
                  onChange={(e) => setAditDraft((p) => ({ ...p, baseDate: e.target.value }))}
                  className="w-full min-w-0 max-w-full px-3 py-2 text-base sm:text-sm font-mono tabular-nums border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
                <p className="text-[11px] text-ink-muted mt-1">Data do número base.</p>
              </div>
            </div>
          </div>

          {/* Commander Signature & Brasão */}
          <div className="md:col-span-6 lg:col-span-5 space-y-4 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Nome Completo do Comandante
                </label>
                <input
                  type="text"
                  value={aditDraft.commanderFullName}
                  onChange={(e) =>
                    setAditDraft((p) => ({ ...p, commanderFullName: e.target.value }))
                  }
                  placeholder="Ex.: Rodrigo Ayres Chaves"
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Nome de Guerra
                </label>
                <input
                  type="text"
                  value={aditDraft.commanderWarName}
                  onChange={(e) =>
                    setAditDraft((p) => ({ ...p, commanderWarName: e.target.value }))
                  }
                  placeholder="Ex.: Ayres"
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
                <p className="text-[11px] text-ink-muted mt-1">Destacado em negrito.</p>
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Posto
                </label>
                <input
                  type="text"
                  value={aditDraft.commanderRank}
                  onChange={(e) => setAditDraft((p) => ({ ...p, commanderRank: e.target.value }))}
                  placeholder="Ex.: Cap"
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
                <p className="text-[11px] text-ink-muted mt-1">Destacado em negrito.</p>
              </div>
              <div className="sm:col-span-2 min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Cargo ou Função
                </label>
                <input
                  type="text"
                  value={aditDraft.commanderRole}
                  onChange={(e) => setAditDraft((p) => ({ ...p, commanderRole: e.target.value }))}
                  placeholder="Ex.: Cmt 3ª Cia C Bas"
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
                <p className="text-[11px] text-ink-muted mt-1">Segunda linha da assinatura.</p>
              </div>
            </div>

            {/* Signature & Brasão Preview */}
            <div className="p-3.5 rounded-md border border-line bg-canvas/50 flex flex-col sm:flex-row md:flex-col xl:flex-row sm:items-center md:items-stretch xl:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={aditDraft.customBrasaoDataUrl || './brasao-republica.png'}
                  alt="Brasão do Aditamento"
                  className="h-12 w-12 object-contain bg-white border border-line rounded p-1 shrink-0"
                />
                <div className="min-w-0 text-xs">
                  <p className="text-[11px] text-ink-muted">Prévia da assinatura:</p>
                  <p className="text-ink truncate">
                    {commanderPreviewRuns.map((run, i) =>
                      run.bold ? <strong key={i}>{run.text}</strong> : <span key={i}>{run.text}</span>
                    )}
                  </p>
                  <p className="text-ink-secondary truncate">{aditDraft.commanderRole}</p>
                </div>
              </div>

              <div className="flex flex-col gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => brasaoInputRef.current?.click()}
                  className="min-h-[40px] lg:min-h-[32px] inline-flex items-center justify-center px-3 py-1.5 text-[11px] font-medium border border-line rounded bg-surface text-ink hover:border-olive hover:text-olive transition-colors whitespace-nowrap"
                >
                  Trocar Brasão
                </button>
                {aditDraft.customBrasaoDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...aditDraft, customBrasaoDataUrl: undefined };
                      setAditDraft(next);
                      onUpdateConfig({ aditamento: next });
                      onNotify('Brasão padrão restaurado.');
                    }}
                    className="min-h-[40px] lg:min-h-0 inline-flex items-center justify-center text-[11px] text-ink-muted hover:text-vermelha text-center"
                  >
                    Usar padrão
                  </button>
                )}
                <input
                  ref={brasaoInputRef}
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={handleBrasaoUpload}
                  className="hidden"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3.5 bg-canvas/35 border-t border-line flex flex-col sm:flex-row sm:justify-end">
          <button
            type="submit"
            className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-olive text-white rounded-md hover:bg-olive-hover whitespace-nowrap"
          >
            <Save className="h-4 w-4" />
            <span>Salvar Modelo</span>
          </button>
        </div>
      </form>

      {/* Section 5: Calendário de Feriados */}
      <section className="bg-surface border border-line rounded-md overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Calendar className="h-5 w-5 text-vermelha mt-0.5 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-display font-semibold text-ink">
                Calendário de Feriados
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Datas cadastradas são classificadas automaticamente como Escala Vermelha no montador e na previsão semanal.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRestoreDefaultHolidays}
            className="min-h-[40px] lg:min-h-0 inline-flex items-center text-xs font-medium text-ink-muted hover:text-olive whitespace-nowrap self-start sm:self-center shrink-0"
          >
            Restaurar feriados nacionais
          </button>
        </div>

        <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-6">
          <div className="md:col-span-6 lg:col-span-7 min-w-0">
            <div className="divide-y divide-line border border-line rounded-md overflow-hidden">
              {holidays.length === 0 ? (
                <p className="p-4 text-xs text-ink-muted text-center">
                  Nenhum feriado cadastrado.
                </p>
              ) : (
                holidays.map((h) => {
                  const dateLabel = h.recurring
                    ? `${h.date.slice(3, 5)}/${h.date.slice(0, 2)}`
                    : formatDateBR(h.date);
                  return (
                    <div
                      key={h.id}
                      className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 bg-canvas/35 hover:bg-canvas/70 transition-colors"
                    >
                      <div className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-mono text-vermelha font-semibold shrink-0">
                          {dateLabel}
                        </span>
                        <span className="font-medium text-ink min-w-0 break-words">{h.name}</span>
                        {h.recurring && (
                          <span className="text-[10px] font-medium text-ink-muted uppercase tracking-wide shrink-0">
                            · Anual
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveHoliday(h.id)}
                        className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] lg:min-h-[32px] lg:min-w-[32px] p-1.5 text-ink-muted hover:text-vermelha rounded transition-colors shrink-0"
                        aria-label={`Remover feriado ${h.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <form onSubmit={handleAddHoliday} className="md:col-span-6 lg:col-span-5 space-y-3 min-w-0">
            <div>
              <p className="text-xs font-semibold text-ink">Adicionar Feriado</p>
              <p className="text-[11px] text-ink-muted">
                Inclua feriados locais ou pontos facultativos da guarnição.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 xl:grid-cols-2 gap-2.5">
              <input
                type="date"
                required
                value={holDate}
                onChange={(e) => setHolDate(e.target.value)}
                className="w-full min-w-0 max-w-full px-3 py-2 text-base sm:text-sm font-mono border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
              />
              <input
                type="text"
                required
                value={holName}
                onChange={(e) => setHolName(e.target.value)}
                placeholder="Ex.: Aniversário da OM"
                className="w-full min-w-0 px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
              />
            </div>
            <div className="flex flex-col sm:flex-row md:flex-col xl:flex-row sm:items-center md:items-stretch xl:items-center justify-between gap-2.5">
              <label className="inline-flex items-center gap-2 min-h-[40px] lg:min-h-0 text-xs text-ink-secondary cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={holRecurring}
                  onChange={(e) => setHolRecurring(e.target.checked)}
                  className="h-4 w-4 rounded border-line-strong text-olive focus:ring-olive"
                />
                <span>Repete todo ano</span>
              </label>
              <button
                type="submit"
                className="w-full sm:w-auto md:w-full xl:w-auto min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-olive text-white rounded-md hover:bg-olive-hover whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Adicionar Feriado</span>
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
