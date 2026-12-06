import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  FileUp,
  KeyRound,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { AppData, ImpedimentTag, Personnel } from '../types/roster';
import {
  extractPersonnelWithAI,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
} from '../utils/aiPersonnelExtractor';
import {
  BulkImportResult,
  BulkImportStrategy,
  downloadPersonnelCsvTemplate,
  draftToPersonnel,
  findDuplicatePersonnel,
  ImportedPersonnelDraft,
  parsePersonnelText,
  parseSpreadsheetFile,
} from '../utils/personnelImport';
import { getAllRanks } from '../utils/risgEngine';
import { ImpedimentTagBadge } from './ImpedimentTagBadge';

type ImportTab = 'paste' | 'spreadsheet' | 'ai';

interface BatchImportModalProps {
  data: AppData;
  existingPlatoons: string[];
  onImport: (incoming: Personnel[], strategy: BulkImportStrategy) => BulkImportResult;
  onClose: () => void;
  onNotify: (message: string, tone?: 'success' | 'warning') => void;
}

export function BatchImportModal({
  data,
  existingPlatoons,
  onImport,
  onClose,
  onNotify,
}: BatchImportModalProps) {
  const allRanks = useMemo(() => getAllRanks(data.config.ranks), [data.config.ranks]);
  const tagMap = useMemo(() => new Map(data.tags.map((t) => [t.id, t])), [data.tags]);

  const [activeTab, setActiveTab] = useState<ImportTab>('paste');

  // Shared batch defaults
  const [defaultRank, setDefaultRank] = useState<string>(allRanks[0]?.code || 'Sd EV');
  const [defaultPlatoon, setDefaultPlatoon] = useState<string>(existingPlatoons[0] || '1º Pel');
  const [defaultTagIds, setDefaultTagIds] = useState<string[]>([]);

  // Paste tab
  const [rawPaste, setRawPaste] = useState('');

  // Spreadsheet tab
  const [sheetFileName, setSheetFileName] = useState<string | null>(null);
  const [sheetLoading, setSheetLoading] = useState(false);
  const sheetInputRef = useRef<HTMLInputElement | null>(null);

  // AI tab
  const [apiKey, setApiKey] = useState<string>(() => getStoredGeminiApiKey());
  const [showKeyInput, setShowKeyInput] = useState<boolean>(() => !getStoredGeminiApiKey());
  const [aiText, setAiText] = useState('');
  const [aiFile, setAiFile] = useState<File | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const aiFileInputRef = useRef<HTMLInputElement | null>(null);

  // Error & Editable Preview
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<ImportedPersonnelDraft[]>([]);
  const [duplicateStrategy, setDuplicateStrategy] =
    useState<BulkImportStrategy>('skip_duplicates');
  const [expandedTagRowId, setExpandedTagRowId] = useState<string | null>(null);

  const toggleDefaultTag = (tagId: string) => {
    setDefaultTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  // Duplicate analysis for preview table
  const draftsWithDupInfo = useMemo(() => {
    return drafts.map((draft) => ({
      draft,
      duplicateOf: findDuplicatePersonnel(
        { number: draft.number, warName: draft.warName },
        data.personnel
      ),
    }));
  }, [drafts, data.personnel]);

  const duplicateCount = useMemo(
    () => draftsWithDupInfo.filter((item) => Boolean(item.duplicateOf)).length,
    [draftsWithDupInfo]
  );

  const newCount = drafts.length - duplicateCount;

  const livePasteLineCount = useMemo(() => {
    return rawPaste
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean).length;
  }, [rawPaste]);

  const handleParsePaste = () => {
    setErrorMsg(null);
    if (!rawPaste.trim()) {
      setErrorMsg('Cole ao menos uma linha com nomes de militares para analisar.');
      return;
    }
    const parsed = parsePersonnelText(rawPaste, {
      defaultRank,
      defaultPlatoon,
      defaultTagIds,
      ranks: allRanks,
      tags: data.tags,
    });
    if (parsed.length === 0) {
      setErrorMsg(
        'Não foi possível identificar militares no texto colado. Verifique o formato, como número e nome de guerra.'
      );
      return;
    }
    setDrafts(parsed);
  };

  const handleSpreadsheetUpload = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setSheetLoading(true);
    setSheetFileName(file.name);
    try {
      const parsed = await parseSpreadsheetFile(file, {
        defaultRank,
        defaultPlatoon,
        defaultTagIds,
        ranks: allRanks,
        tags: data.tags,
      });
      if (parsed.length === 0) {
        setErrorMsg('Nenhum militar válido foi encontrado na planilha enviada.');
      } else {
        setDrafts(parsed);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao ler a planilha.');
    } finally {
      setSheetLoading(false);
    }
  };

  const handleSaveApiKey = () => {
    setStoredGeminiApiKey(apiKey);
    if (apiKey.trim()) {
      setShowKeyInput(false);
      onNotify('Chave Gemini salva localmente neste navegador.');
    } else {
      onNotify('Chave Gemini removida do navegador.', 'warning');
    }
  };

  const handleExtractAI = async () => {
    setErrorMsg(null);
    if (!apiKey.trim()) {
      setShowKeyInput(true);
      setErrorMsg('Informe e salve sua chave de API do Google Gemini antes de extrair.');
      return;
    }
    if (!aiText.trim() && !aiFile) {
      setErrorMsg('Envie uma foto ou PDF, ou cole o texto da relação nominal para extração.');
      return;
    }

    setStoredGeminiApiKey(apiKey);
    setAiLoading(true);
    try {
      const extracted = await extractPersonnelWithAI({
        apiKey,
        text: aiText,
        file: aiFile,
        ranks: allRanks,
        tags: data.tags,
        defaultRank,
        defaultPlatoon,
        defaultTagIds,
      });
      setDrafts(extracted);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Erro ao consultar a IA. Verifique a conexão e sua chave de API.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const updateDraftField = (
    tempId: string,
    patch: Partial<ImportedPersonnelDraft>
  ) => {
    setDrafts((prev) => prev.map((d) => (d.tempId === tempId ? { ...d, ...patch } : d)));
  };

  const toggleDraftTag = (tempId: string, tagId: string) => {
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.tempId !== tempId) return d;
        const exists = d.impedimentTagIds.includes(tagId);
        return {
          ...d,
          impedimentTagIds: exists
            ? d.impedimentTagIds.filter((id) => id !== tagId)
            : [...d.impedimentTagIds, tagId],
        };
      })
    );
  };

  const removeDraftRow = (tempId: string) => {
    setDrafts((prev) => prev.filter((d) => d.tempId !== tempId));
  };

  const handleConfirmImport = () => {
    const validDrafts = drafts.filter((d) => d.warName.trim().length > 0);
    if (validDrafts.length === 0) {
      setErrorMsg('Nenhum militar válido na lista para importar.');
      return;
    }

    const incoming = validDrafts.map((d) => draftToPersonnel(d, data.tags));
    const result = onImport(incoming, duplicateStrategy);

    const parts: string[] = [];
    if (result.added > 0) {
      parts.push(result.added === 1 ? '1 adicionado' : `${result.added} adicionados`);
    }
    if (result.updated > 0) {
      parts.push(result.updated === 1 ? '1 atualizado' : `${result.updated} atualizados`);
    }
    if (result.skipped > 0) {
      parts.push(
        result.skipped === 1 ? '1 duplicado ignorado' : `${result.skipped} duplicados ignorados`
      );
    }

    onNotify(
      parts.length > 0
        ? `Importação concluída: ${parts.join(' · ')}.`
        : 'Nenhuma alteração realizada.',
      result.added === 0 && result.updated === 0 ? 'warning' : 'success'
    );
    onClose();
  };

  const effectiveImportCount =
    duplicateStrategy === 'skip_duplicates' ? newCount : drafts.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-ink/50">
      <div className="bg-surface border border-line rounded-md w-full max-w-4xl max-h-[92vh] flex flex-col shadow-xl">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-4 shrink-0">
          <div>
            <h3 className="text-base font-display font-bold text-ink">
              Importar Efetivo em Lote
            </h3>
            <p className="text-xs text-ink-secondary mt-0.5">
              Cole uma relação, envie uma planilha Excel ou CSV, ou extraia dados de imagem e PDF com IA.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-ink-muted hover:text-ink rounded shrink-0"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Source Mode Tabs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 bg-surface-muted border border-line rounded-md">
            {(
              [
                {
                  id: 'paste',
                  label: 'Colar Lista',
                  sub: 'Excel, Sheets ou texto',
                  icon: ClipboardPaste,
                },
                {
                  id: 'spreadsheet',
                  label: 'Enviar Planilha',
                  sub: 'Arquivos CSV ou Excel',
                  icon: FileSpreadsheet,
                },
                {
                  id: 'ai',
                  label: 'Extrair com IA',
                  sub: 'Foto, PDF ou texto livre',
                  icon: Sparkles,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setErrorMsg(null);
                  }}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded text-left transition-colors ${
                    isActive
                      ? 'bg-surface text-ink shadow-xs border border-line/80'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${isActive ? 'text-olive' : 'text-ink-muted'}`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{tab.label}</p>
                    <p className="text-[11px] text-ink-muted truncate">{tab.sub}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Shared Batch Defaults */}
          <div className="p-3.5 bg-canvas border border-line rounded-md space-y-3">
            <div>
              <p className="text-xs font-semibold text-ink">
                Valores Padrão do Lote
              </p>
              <p className="text-[11px] text-ink-muted mt-0.5">
                Aplicados automaticamente quando a linha importada não informar o dado.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-ink-muted mb-1">
                  Posto ou Graduação Padrão
                </label>
                <select
                  value={defaultRank}
                  onChange={(e) => setDefaultRank(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-line rounded bg-surface text-ink focus:outline-none focus:border-olive"
                >
                  {allRanks.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.code} — {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-ink-muted mb-1">
                  Pelotão ou Fração Padrão
                </label>
                <input
                  type="text"
                  list="batch-platoon-suggestions"
                  value={defaultPlatoon}
                  onChange={(e) => setDefaultPlatoon(e.target.value)}
                  placeholder="Ex.: 1º Pel, C BAS"
                  className="w-full px-2.5 py-1.5 text-xs border border-line rounded bg-surface text-ink focus:outline-none focus:border-olive"
                />
                <datalist id="batch-platoon-suggestions">
                  {existingPlatoons.map((pl) => (
                    <option key={pl} value={pl} />
                  ))}
                </datalist>
              </div>
            </div>

            {data.tags.length > 0 && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-[11px] font-medium text-ink-muted">
                    Etiquetas Padrão
                  </label>
                  <span className="text-[11px] text-ink-muted">Opcional</span>
                </div>
                <p className="text-[11px] text-ink-muted mb-2">
                  Aplicadas a todos os militares deste lote, como segmento ou restrição comum.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {data.tags.map((tag) => {
                    const selected = defaultTagIds.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => toggleDefaultTag(tag.id)}
                        className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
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
              </div>
            )}
          </div>

          {/* Tab 1: Paste */}
          {activeTab === 'paste' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <label className="text-xs font-semibold text-ink">
                    Lista de Militares
                  </label>
                  <p className="text-[11px] text-ink-muted">
                    Informe um militar por linha.
                  </p>
                </div>
                <span className="text-[11px] text-ink-muted font-mono tabular-nums">
                  {livePasteLineCount} {livePasteLineCount === 1 ? 'linha' : 'linhas'}
                </span>
              </div>
              <textarea
                rows={6}
                value={rawPaste}
                onChange={(e) => setRawPaste(e.target.value)}
                placeholder={`Aceita copiar direto do Excel/Sheets ou formatos simples como:\n204\tSILVA\t1º Pel\nSd EV;205;OLIVEIRA;1º Pel;SEG MASC\nCb 102 CAVALCANTE - 2º Pel\n301 PEREIRA`}
                className="w-full px-3 py-2.5 text-xs font-mono border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive leading-relaxed"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-ink-muted">
                  Reconhece automaticamente tabulação do Excel, ponto e vírgula, vírgula, barra e cabeçalhos.
                </p>
                <button
                  type="button"
                  onClick={handleParsePaste}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-olive text-white hover:bg-olive-hover transition-colors"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Pré-visualizar Lista</span>
                </button>
              </div>
            </div>
          )}

          {/* Tab 2: Spreadsheet Upload */}
          {activeTab === 'spreadsheet' && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-olive-soft/60 border border-olive/20 rounded-md">
                <div>
                  <p className="text-xs font-semibold text-ink">
                    Planilha Modelo
                  </p>
                  <p className="text-[11px] text-ink-secondary mt-0.5">
                    Baixe o arquivo CSV pronto para Excel com colunas de Graduação, Nº, Nome de Guerra, Pelotão, Etiquetas e Folgas Iniciais.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => downloadPersonnelCsvTemplate(allRanks, data.tags)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-surface border border-olive/30 text-olive hover:bg-olive-soft whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Baixar Modelo CSV</span>
                </button>
              </div>

              <input
                ref={sheetInputRef}
                type="file"
                accept=".csv,.tsv,.txt,.xlsx,.xls"
                onChange={(e) => {
                  void handleSpreadsheetUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => sheetInputRef.current?.click()}
                disabled={sheetLoading}
                className="w-full p-6 border-2 border-dashed border-line-strong hover:border-olive rounded-md bg-canvas/50 hover:bg-olive-soft/30 transition-colors flex flex-col items-center justify-center gap-2 text-center"
              >
                {sheetLoading ? (
                  <Loader2 className="h-6 w-6 text-olive animate-spin" />
                ) : (
                  <Upload className="h-6 w-6 text-olive" />
                )}
                <span className="text-xs font-semibold text-ink">
                  {sheetFileName
                    ? `Arquivo carregado: ${sheetFileName}`
                    : 'Selecionar arquivo Excel, CSV ou TSV'}
                </span>
                <span className="text-[11px] text-ink-muted">
                  {sheetFileName
                    ? 'Clique novamente para substituir o arquivo. Processamento 100% local.'
                    : 'Processamento local no navegador — nenhum dado é enviado para fora.'}
                </span>
              </button>
            </div>
          )}

          {/* Tab 3: AI Extraction */}
          {activeTab === 'ai' && (
            <div className="space-y-3">
              {/* Local Gemini API Key Config */}
              <div className="p-3 bg-canvas border border-line rounded-md space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <KeyRound className="h-3.5 w-3.5 text-olive" />
                    <span>Chave da API Google Gemini</span>
                    {apiKey.trim() && !showKeyInput && (
                      <span className="text-[11px] font-normal text-olive bg-olive-soft px-1.5 py-0.5 rounded">
                        Configurada localmente
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowKeyInput((prev) => !prev)}
                    className="text-xs text-olive hover:underline"
                  >
                    {showKeyInput ? 'Ocultar' : 'Alterar chave'}
                  </button>
                </div>

                {showKeyInput && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="Cole sua chave de API do Google Gemini"
                        className="flex-1 px-2.5 py-1.5 text-xs font-mono border border-line rounded bg-surface text-ink focus:outline-none focus:border-olive"
                      />
                      <button
                        type="button"
                        onClick={handleSaveApiKey}
                        className="px-3 py-1.5 text-xs font-semibold rounded bg-ink text-white hover:opacity-90 whitespace-nowrap"
                      >
                        Salvar Chave
                      </button>
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      Armazenada somente no navegador local e utilizada diretamente na requisição à API do Gemini, sem retenção de dados.
                    </p>
                  </div>
                )}
              </div>

              {/* File + Freeform Text input for AI */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-semibold text-ink">
                      Imagem ou PDF
                    </label>
                    <span className="text-[11px] text-ink-muted">Opcional</span>
                  </div>
                  <input
                    ref={aiFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) => setAiFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                  <div className="border border-dashed border-line-strong rounded-md p-4 bg-canvas/50 flex flex-col items-center justify-center gap-2 text-center min-h-[126px]">
                    <FileUp className="h-5 w-5 text-olive" />
                    {aiFile ? (
                      <>
                        <p className="text-xs font-medium text-ink truncate max-w-full">
                          {aiFile.name}
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => aiFileInputRef.current?.click()}
                            className="text-[11px] text-olive hover:underline"
                          >
                            Trocar arquivo
                          </button>
                          <button
                            type="button"
                            onClick={() => setAiFile(null)}
                            className="text-[11px] text-vermelha hover:underline"
                          >
                            Remover
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => aiFileInputRef.current?.click()}
                          className="text-xs font-semibold text-olive hover:underline"
                        >
                          Selecionar foto ou PDF
                        </button>
                        <p className="text-[11px] text-ink-muted">
                          Aceita JPG, PNG, WebP ou PDF de relações nominais e boletins.
                        </p>
                      </>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-semibold text-ink">
                      Texto Livre
                    </label>
                    <span className="text-[11px] text-ink-muted">Opcional</span>
                  </div>
                  <textarea
                    rows={5}
                    value={aiText}
                    onChange={(e) => setAiText(e.target.value)}
                    placeholder="Cole mensagens do WhatsApp, trechos de boletim ou relações nominais..."
                    className="w-full px-3 py-2 text-xs border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive min-h-[126px]"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleExtractAI()}
                  disabled={aiLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-olive text-white hover:bg-olive-hover disabled:opacity-60 transition-colors"
                >
                  {aiLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Analisando com Gemini...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Extrair Efetivo com IA</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div className="p-3 rounded-md bg-vermelha-soft border border-vermelha-line text-xs text-vermelha flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Editable Preview Table */}
          {drafts.length > 0 && (
            <div className="border border-line rounded-md overflow-hidden">
              <div className="px-4 py-3 bg-canvas border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-ink">Pré-visualização</span>
                  <span className="px-2 py-0.5 rounded bg-surface-muted text-ink-secondary font-mono text-[11px] font-semibold tabular-nums">
                    {drafts.length} {drafts.length === 1 ? 'militar' : 'militares'}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-olive-soft text-olive font-mono text-[11px] font-semibold tabular-nums">
                    {newCount} {newCount === 1 ? 'novo' : 'novos'}
                  </span>
                  {duplicateCount > 0 && (
                    <span className="px-2 py-0.5 rounded bg-alerta-soft border border-alerta-line text-alerta font-mono text-[11px] font-semibold tabular-nums">
                      {duplicateCount} {duplicateCount === 1 ? 'duplicado' : 'duplicados'}
                    </span>
                  )}
                </div>

                {duplicateCount > 0 && (
                  <div className="flex items-center gap-2">
                    <label className="text-[11px] text-ink-secondary whitespace-nowrap">
                      Se duplicado:
                    </label>
                    <select
                      value={duplicateStrategy}
                      onChange={(e) => setDuplicateStrategy(e.target.value as BulkImportStrategy)}
                      className="text-xs px-2 py-1 border border-line rounded bg-surface text-ink focus:outline-none focus:border-olive"
                    >
                      <option value="skip_duplicates">Pular duplicados</option>
                      <option value="update_duplicates">Atualizar existentes preservando histórico</option>
                      <option value="add_all">Adicionar mesmo assim</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-surface-muted border-b border-line text-left text-ink-muted z-10">
                    <tr>
                      <th className="px-2.5 py-2 font-medium w-28">Graduação</th>
                      <th className="px-2.5 py-2 font-medium w-20">Nº</th>
                      <th className="px-2.5 py-2 font-medium min-w-[150px]">Nome de Guerra</th>
                      <th className="px-2.5 py-2 font-medium w-28">Pelotão</th>
                      <th className="px-2.5 py-2 font-medium min-w-[170px]">Etiquetas</th>
                      <th className="px-2.5 py-2 font-medium w-10 text-right" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {draftsWithDupInfo.map(({ draft, duplicateOf }) => {
                      const rowTags = draft.impedimentTagIds
                        .map((id) => tagMap.get(id))
                        .filter((t): t is ImpedimentTag => Boolean(t));
                      const isExpanded = expandedTagRowId === draft.tempId;

                      return (
                        <tr
                          key={draft.tempId}
                          className={
                            duplicateOf
                              ? 'bg-alerta-soft/45'
                              : 'bg-surface hover:bg-canvas/40'
                          }
                        >
                          <td className="px-2 py-1.5 align-top">
                            <select
                              value={draft.rank}
                              onChange={(e) =>
                                updateDraftField(draft.tempId, { rank: e.target.value })
                              }
                              className="w-full px-1.5 py-1 text-xs border border-line rounded bg-surface text-ink"
                            >
                              {!allRanks.some((r) => r.code === draft.rank) && (
                                <option value={draft.rank}>{draft.rank}</option>
                              )}
                              {allRanks.map((r) => (
                                <option key={r.code} value={r.code}>
                                  {r.code}
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="px-2 py-1.5 align-top">
                            <input
                              type="text"
                              value={draft.number}
                              onChange={(e) =>
                                updateDraftField(draft.tempId, { number: e.target.value })
                              }
                              className="w-full px-1.5 py-1 text-xs font-mono border border-line rounded bg-surface text-ink"
                            />
                          </td>

                          <td className="px-2 py-1.5 align-top">
                            <input
                              type="text"
                              value={draft.warName}
                              onChange={(e) =>
                                updateDraftField(draft.tempId, { warName: e.target.value })
                              }
                              className="w-full px-1.5 py-1 text-xs font-medium border border-line rounded bg-surface text-ink"
                            />
                            {duplicateOf && (
                              <p className="text-[10px] text-alerta font-medium mt-0.5">
                                Já existe: {duplicateOf.rank} {duplicateOf.warName} · Nº{' '}
                                {duplicateOf.number}
                              </p>
                            )}
                          </td>

                          <td className="px-2 py-1.5 align-top">
                            <input
                              type="text"
                              value={draft.platoon}
                              onChange={(e) =>
                                updateDraftField(draft.tempId, { platoon: e.target.value })
                              }
                              className="w-full px-1.5 py-1 text-xs border border-line rounded bg-surface text-ink"
                            />
                          </td>

                          <td className="px-2 py-1.5 align-top">
                            <div className="flex flex-wrap items-center gap-1">
                              {rowTags.map((t) => (
                                <ImpedimentTagBadge key={t.id} tag={t} compact />
                              ))}
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedTagRowId(isExpanded ? null : draft.tempId)
                                }
                                className="text-[11px] text-olive hover:underline px-1"
                              >
                                {isExpanded ? 'Fechar' : '+ Etiqueta'}
                              </button>
                            </div>
                            {isExpanded && (
                              <div className="mt-1.5 p-1.5 bg-canvas border border-line rounded flex flex-wrap gap-1">
                                {data.tags.map((t) => {
                                  const active = draft.impedimentTagIds.includes(t.id);
                                  return (
                                    <button
                                      key={t.id}
                                      type="button"
                                      onClick={() => toggleDraftTag(draft.tempId, t.id)}
                                      className={`px-1.5 py-0.5 text-[10px] rounded border ${
                                        active
                                          ? 'bg-ink text-white border-ink'
                                          : 'bg-surface text-ink-secondary border-line'
                                      }`}
                                    >
                                      {active ? '✓ ' : ''}
                                      {t.label}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </td>

                          <td className="px-2 py-1.5 align-top text-right">
                            <button
                              type="button"
                              onClick={() => removeDraftRow(draft.tempId)}
                              title="Remover da prévia"
                              className="p-1 text-ink-muted hover:text-vermelha rounded"
                              aria-label={`Remover ${draft.warName} da prévia`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-line bg-canvas/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div>
            {drafts.length > 0 && (
              <button
                type="button"
                onClick={() => setDrafts([])}
                className="text-xs text-ink-muted hover:text-vermelha"
              >
                Limpar pré-visualização
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-line rounded-md bg-surface text-ink-secondary hover:text-ink"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={drafts.length === 0 || effectiveImportCount === 0}
              onClick={handleConfirmImport}
              className="px-4 py-2 text-xs font-semibold rounded-md bg-olive text-white hover:bg-olive-hover disabled:opacity-50 transition-colors"
            >
              {duplicateStrategy === 'update_duplicates' && duplicateCount > 0
                ? `Importar e Atualizar ${drafts.length} ${drafts.length === 1 ? 'Militar' : 'Militares'}`
                : `Importar ${effectiveImportCount} ${effectiveImportCount === 1 ? 'Militar' : 'Militares'}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
