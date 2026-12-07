import { Download, FileText, Loader2, Printer, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AppData, DailyRoster } from '../types/roster';
import { formatDateBR } from '../utils/date';
import {
  buildAditamentoTableRows,
  deriveCommanderRoleFromCompany,
  exportRosterToDocx,
  formatMilitaryDateUpper,
  formatMilitaryServiceHeading,
  printAditamentoAsPdf,
  resolveAditamentoConfig,
  splitCommanderNameRuns,
  suggestAditamentoNumber,
} from '../utils/docxExporter';

interface DocxExportModalProps {
  roster: DailyRoster;
  data: AppData;
  onClose: () => void;
  onExported?: (aditamentoNumber: string, filename: string) => void;
  onNotify: (message: string, tone?: 'success' | 'warning') => void;
}

export function DocxExportModal({
  roster,
  data,
  onClose,
  onExported,
  onNotify,
}: DocxExportModalProps) {
  const adit = useMemo(() => resolveAditamentoConfig(data.config), [data.config]);

  const [aditamentoNumber, setAditamentoNumber] = useState<string>(
    () => roster.aditamentoNumber || suggestAditamentoNumber(roster.date, adit)
  );
  const [issueDate, setIssueDate] = useState<string>(roster.date);
  const [courseLine, setCourseLine] = useState<string>(adit.courseLine);
  const [companyLine, setCompanyLine] = useState<string>(
    adit.companyLine ?? data.config.companyName
  );
  const [commanderFullName, setCommanderFullName] = useState<string>(adit.commanderFullName);
  const [commanderWarName, setCommanderWarName] = useState<string>(adit.commanderWarName);
  const [commanderRank, setCommanderRank] = useState<string>(adit.commanderRank);
  const [commanderRole, setCommanderRole] = useState<string>(() =>
    deriveCommanderRoleFromCompany(
      adit.commanderRole,
      adit.companyLine ?? data.config.companyName
    )
  );
  const [parte2, setParte2] = useState<string>(adit.defaultParte2);
  const [parte3, setParte3] = useState<string>(adit.defaultParte3);
  const [parte4, setParte4] = useState<string>(adit.defaultParte4);
  const [includeEmptySlots, setIncludeEmptySlots] = useState<boolean>(true);
  const [exporting, setExporting] = useState<boolean>(false);
  const [mobilePanel, setMobilePanel] = useState<'config' | 'preview'>('config');

  const handleCompanyLineChange = (nextCompany: string) => {
    setCompanyLine(nextCompany);
    setCommanderRole((prevRole) => deriveCommanderRoleFromCompany(prevRole, nextCompany));
  };

  // Close on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !exporting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exporting, onClose]);

  const tableRows = useMemo(
    () => buildAditamentoTableRows(roster, data.personnel, includeEmptySlots),
    [roster, data.personnel, includeEmptySlots]
  );

  const emptySlotCount = useMemo(
    () =>
      roster.posts.reduce(
        (acc, p) => acc + p.slots.filter((s) => !s.militaryId).length,
        0
      ),
    [roster.posts]
  );

  const commanderRuns = useMemo(
    () => splitCommanderNameRuns(commanderFullName, commanderWarName, commanderRank),
    [commanderFullName, commanderWarName, commanderRank]
  );

  const brasaoSrc = adit.customBrasaoDataUrl || './brasao-republica.png';

  const handleDownload = async () => {
    setExporting(true);
    try {
      const cleanNr =
        aditamentoNumber.trim() || suggestAditamentoNumber(roster.date, adit);
      const filename = await exportRosterToDocx({
        roster,
        personnel: data.personnel,
        config: data.config,
        aditamentoNumber: cleanNr,
        issueDate: issueDate || roster.date,
        courseLine,
        companyLine,
        commanderFullName,
        commanderWarName,
        commanderRank,
        commanderRole,
        parte2,
        parte3,
        parte4,
        includeEmptySlots,
      });
      onExported?.(cleanNr, filename);
      onNotify(`Aditamento "${filename}" gerado e baixado com sucesso.`);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao gerar arquivo .docx.';
      onNotify(msg, 'warning');
    } finally {
      setExporting(false);
    }
  };

  const handlePrintPdf = () => {
    const cleanNr =
      aditamentoNumber.trim() || suggestAditamentoNumber(roster.date, adit);
    const opened = printAditamentoAsPdf({
      roster,
      personnel: data.personnel,
      config: data.config,
      aditamentoNumber: cleanNr,
      issueDate: issueDate || roster.date,
      courseLine,
      companyLine,
      commanderFullName,
      commanderWarName,
      commanderRank,
      commanderRole,
      parte2,
      parte3,
      parte4,
      includeEmptySlots,
    });
    if (!opened) {
      onNotify('Permita pop-ups no navegador para abrir a visualização de impressão/PDF.', 'warning');
    } else {
      onExported?.(cleanNr, `Aditamento_${cleanNr}.pdf`);
    }
  };

  const renderLines = (text: string) => {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const safeLines = lines.some((l) => l.trim().length > 0) ? lines : ['- Sem alteração'];
    return safeLines.map((line, i) => (
      <p key={i} className="leading-[1.35] min-h-[1em]">
        {line}
      </p>
    ));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="docx-export-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !exporting) onClose();
      }}
    >
      <div className="w-full sm:max-w-5xl max-h-[94dvh] sm:max-h-[92dvh] rounded-t-2xl sm:rounded-lg bg-surface border border-line shadow-xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-line flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-md bg-olive-soft text-olive flex items-center justify-center shrink-0">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="docx-export-title"
                className="text-base font-display font-bold text-ink truncate"
              >
                Exportar Aditamento
              </h2>
              <p className="text-xs text-ink-secondary truncate">
                Escala de {formatDateBR(roster.date)} · Modelo oficial para Word e PDF
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={exporting}
            className="h-10 w-10 inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted rounded-md transition-colors shrink-0 disabled:opacity-50"
            aria-label="Fechar janela de exportação"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mobile / Tablet Portrait Tab Switcher */}
        <div className="lg:hidden px-4 py-2 border-b border-line bg-surface-muted/70 shrink-0">
          <div
            className="grid grid-cols-2 gap-1.5 p-1 bg-surface-muted border border-line rounded-md"
            role="tablist"
            aria-label="Alternar entre configuração e prévia A4"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobilePanel === 'config'}
              onClick={() => setMobilePanel('config')}
              className={`min-h-[42px] px-3 py-1.5 rounded text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                mobilePanel === 'config'
                  ? 'bg-surface text-ink shadow-xs border border-line/80'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              <span>Configurar</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobilePanel === 'preview'}
              onClick={() => setMobilePanel('preview')}
              className={`min-h-[42px] px-3 py-1.5 rounded text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                mobilePanel === 'preview'
                  ? 'bg-surface text-ink shadow-xs border border-line/80'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              <span>Prévia A4</span>
              <span className="text-[11px] font-mono text-ink-muted tabular-nums">
                ({tableRows.length})
              </span>
            </button>
          </div>
        </div>

        {/* Body: Left Controls + Right Live A4 Preview */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain grid grid-cols-1 lg:grid-cols-12 lg:divide-x divide-line">
          {/* Controls Column */}
          <div
            className={`${
              mobilePanel === 'config' ? 'block' : 'hidden lg:block'
            } lg:col-span-5 p-4 sm:p-5 space-y-4 bg-canvas/35 min-w-0`}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Número do Aditamento
                </label>
                <input
                  type="text"
                  value={aditamentoNumber}
                  onChange={(e) => setAditamentoNumber(e.target.value)}
                  placeholder="Ex.: 241/26"
                  className="w-full min-h-[42px] sm:min-h-[38px] px-3 py-2 sm:py-1.5 text-base sm:text-sm font-mono tabular-nums border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Data de Emissão
                </label>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="w-full min-h-[42px] sm:min-h-[38px] px-2.5 py-2 sm:py-1.5 text-base sm:text-sm font-mono tabular-nums border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Curso ou Batalhão
                </label>
                <input
                  type="text"
                  value={courseLine}
                  onChange={(e) => setCourseLine(e.target.value)}
                  placeholder="Ex.: Curso Básico"
                  className="w-full min-h-[42px] sm:min-h-[38px] px-3 py-2 sm:py-1.5 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Subunidade
                </label>
                <input
                  type="text"
                  value={companyLine}
                  onChange={(e) => handleCompanyLineChange(e.target.value)}
                  placeholder="Ex.: 3ª Companhia – Águia Guerreira"
                  className="w-full min-h-[42px] sm:min-h-[38px] px-3 py-2 sm:py-1.5 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive"
                />
              </div>
            </div>

            <div className="p-3 rounded-md border border-line bg-surface space-y-2.5">
              <div>
                <p className="text-xs font-semibold text-ink">
                  Assinatura do Comandante
                </p>
                <p className="text-[11px] text-ink-muted">
                  Dados exibidos no fechamento do documento oficial.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 sm:gap-2">
                <div className="sm:col-span-12 xl:col-span-6 min-w-0">
                  <label className="block text-[11px] text-ink-muted mb-0.5">
                    Nome Completo
                  </label>
                  <input
                    type="text"
                    value={commanderFullName}
                    onChange={(e) => setCommanderFullName(e.target.value)}
                    placeholder="Ex.: Rodrigo Ayres Chaves"
                    className="w-full min-h-[42px] lg:min-h-[36px] px-2.5 py-2 lg:py-1.5 text-base sm:text-sm border border-line rounded bg-canvas/40 text-ink focus:outline-none focus:border-olive"
                  />
                </div>
                <div className="sm:col-span-7 xl:col-span-4 min-w-0">
                  <label className="block text-[11px] text-ink-muted mb-0.5">
                    Nome de Guerra
                  </label>
                  <input
                    type="text"
                    value={commanderWarName}
                    onChange={(e) => setCommanderWarName(e.target.value)}
                    placeholder="Ex.: Ayres"
                    className="w-full min-h-[42px] lg:min-h-[36px] px-2.5 py-2 lg:py-1.5 text-base sm:text-sm border border-line rounded bg-canvas/40 text-ink focus:outline-none focus:border-olive"
                  />
                </div>
                <div className="sm:col-span-5 xl:col-span-2 min-w-0">
                  <label className="block text-[11px] text-ink-muted mb-0.5">
                    Posto
                  </label>
                  <input
                    type="text"
                    value={commanderRank}
                    onChange={(e) => setCommanderRank(e.target.value)}
                    placeholder="Cap"
                    className="w-full min-h-[42px] lg:min-h-[36px] px-2.5 py-2 lg:py-1.5 text-base sm:text-sm border border-line rounded bg-canvas/40 text-ink focus:outline-none focus:border-olive"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-ink-muted mb-0.5">
                  Função
                </label>
                <input
                  type="text"
                  value={commanderRole}
                  onChange={(e) => setCommanderRole(e.target.value)}
                  placeholder="Ex.: Cmt 3ª Cia C Bas"
                  className="w-full min-h-[42px] lg:min-h-[36px] px-2.5 py-2 lg:py-1.5 text-base sm:text-sm border border-line rounded bg-canvas/40 text-ink focus:outline-none focus:border-olive"
                />
                <p className="text-[11px] text-ink-muted mt-1">
                  Atualizada automaticamente ao alterar a subunidade.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                2ª Parte – Instrução
              </label>
              <textarea
                rows={2}
                value={parte2}
                onChange={(e) => setParte2(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive resize-y"
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-medium text-ink-secondary">
                  3ª Parte – Assuntos Gerais e Administrativos
                </label>
                {roster.notes && (
                  <button
                    type="button"
                    onClick={() => setParte3(roster.notes || '- Sem alteração')}
                    className="min-h-[40px] lg:min-h-0 px-1.5 text-xs sm:text-[11px] font-medium text-olive hover:underline whitespace-nowrap"
                  >
                    Usar observação da escala
                  </button>
                )}
              </div>
              <textarea
                rows={2}
                value={parte3}
                onChange={(e) => setParte3(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive resize-y"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                4ª Parte – Justiça e Disciplina
              </label>
              <textarea
                rows={2}
                value={parte4}
                onChange={(e) => setParte4(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-sm border border-line rounded-md bg-surface text-ink focus:outline-none focus:border-olive resize-y"
              />
            </div>

            {emptySlotCount > 0 && (
              <label className="flex items-start gap-2.5 text-xs text-ink-secondary cursor-pointer select-none py-1 min-h-[40px]">
                <input
                  type="checkbox"
                  checked={includeEmptySlots}
                  onChange={(e) => setIncludeEmptySlots(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-line-strong text-olive focus:ring-olive shrink-0"
                />
                <span>
                  Incluir {emptySlotCount}{' '}
                  {emptySlotCount === 1
                    ? 'vaga descoberta como linha em branco'
                    : 'vagas descobertas como linhas em branco'}{' '}
                  na tabela
                </span>
              </label>
            )}

            <div className="p-3 rounded-md bg-surface border border-line text-[11px] text-ink-secondary leading-relaxed">
              Cabeçalho institucional, Brasão, numeração sequencial e assinatura padrão podem ser ajustados em{' '}
              <strong className="text-ink">Configurações</strong>.
            </div>
          </div>

          {/* Live A4 Paper Preview */}
          <div
            className={`${
              mobilePanel === 'preview' ? 'block' : 'hidden lg:block'
            } lg:col-span-7 p-3 sm:p-6 bg-surface-muted/80 min-w-0`}
          >
            <div className="flex items-center justify-between mb-2.5 gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                Pré-visualização A4
              </span>
              <span className="text-[11px] font-mono text-ink-muted tabular-nums">
                {tableRows.length} {tableRows.length === 1 ? 'linha' : 'linhas'} na tabela
              </span>
            </div>

            <div
              className="mx-auto bg-white text-black shadow-md border border-line/80 px-4 sm:px-11 py-5 sm:py-9 w-full max-w-[600px] text-center overflow-hidden"
              style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
            >
              {/* Brasão */}
              <div className="flex justify-center mb-2">
                <img
                  src={brasaoSrc}
                  alt="Brasão da República"
                  className="h-[56px] w-[56px] sm:h-[66px] sm:w-[66px] object-contain"
                />
              </div>

              {/* Cabeçalho */}
              <div className="text-[10.5px] sm:text-[11px] leading-[1.3] break-words">
                {adit.ministryLine && <p>{adit.ministryLine}</p>}
                {adit.forceLine && <p>{adit.forceLine}</p>}
                {adit.omLine && <p>{adit.omLine}</p>}
                {adit.omSubtitle && <p className="text-[9.5px] sm:text-[10px] mb-1.5">{adit.omSubtitle}</p>}
                {courseLine.trim() && <p>{courseLine.trim()}</p>}
                {companyLine.trim() && <p>{companyLine.trim()}</p>}
              </div>

              {/* Aditamento Title & 1ª Parte */}
              <div className="mt-4 sm:mt-5 text-[10.5px] sm:text-[11px] leading-[1.35] break-words">
                <p>
                  ADITAMENTO Nr {aditamentoNumber.trim() || suggestAditamentoNumber(roster.date, adit)}{' '}
                  ao Boletim Interno
                </p>
                <p className="underline">1ª PARTE – SERVIÇOS DIÁRIOS</p>
              </div>

              {/* Service Date Heading */}
              <p className="mt-3 sm:mt-3.5 mb-1.5 text-[10.5px] sm:text-[11px] break-words">
                {formatMilitaryServiceHeading(roster.date)}
              </p>

              {/* Official 3-column Service Table with Merged POSTO Column */}
              <div className="w-full overflow-x-auto">
                <table className="w-full border-collapse border border-black text-[10px] sm:text-[10.5px] leading-tight">
                  <thead>
                    <tr>
                      <th className="border border-black font-normal py-1 px-1.5 w-[14%] sm:w-[11%]">Nº</th>
                      <th className="border border-black font-normal py-1 px-2 w-[40%]">NOME</th>
                      <th className="border border-black font-normal py-1 px-2 w-[46%] sm:w-[49%]">POSTO</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tableRows.length === 0 ? (
                      <tr>
                        <td className="border border-black py-1.5 px-1.5">&nbsp;</td>
                        <td className="border border-black py-1.5 px-2 text-neutral-500">
                          SEM SERVIÇO ESCALADO
                        </td>
                        <td className="border border-black py-1.5 px-2">&nbsp;</td>
                      </tr>
                    ) : (
                      tableRows.map((row, idx) => (
                        <tr key={idx}>
                          <td className="border border-black py-1 px-1.5 align-middle break-words">
                            {row.numero || '\u00A0'}
                          </td>
                          <td className="border border-black py-1 px-2 align-middle break-words">
                            {row.nome || '\u00A0'}
                          </td>
                          {row.postGroupRowIndex === 0 && (
                            <td
                              rowSpan={row.postGroupRowCount}
                              className="border border-black py-1 px-2 align-middle break-words"
                            >
                              {row.posto}
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* 2ª, 3ª, 4ª Partes */}
              <div className="mt-5 sm:mt-6 space-y-3 sm:space-y-3.5 text-[10.5px] sm:text-[11px] break-words">
                <div>
                  <p className="underline">2ª PARTE – INSTRUÇÃO</p>
                  <div className="text-[10px] sm:text-[10.5px] mt-0.5">{renderLines(parte2)}</div>
                </div>
                <div>
                  <p className="underline">3ª PARTE - ASSUNTOS GERAIS E ADMINISTRATIVOS</p>
                  <div className="text-[10px] sm:text-[10.5px] mt-0.5">{renderLines(parte3)}</div>
                </div>
                <div>
                  <p className="underline">4ª PARTE - JUSTIÇA E DISCIPLINA</p>
                  <div className="text-[10px] sm:text-[10.5px] mt-0.5">{renderLines(parte4)}</div>
                </div>
              </div>

              {/* Location & Date */}
              <div className="mt-6 sm:mt-7 text-[10.5px] sm:text-[11px] leading-[1.35] break-words">
                <p>{adit.locationLine}</p>
                <p>{formatMilitaryDateUpper(issueDate || roster.date)}</p>
              </div>

              {/* Commander Signature */}
              <div className="mt-7 sm:mt-8 text-[10.5px] sm:text-[11px] leading-[1.35] break-words">
                <p>
                  {commanderRuns.map((run, idx) =>
                    run.bold ? (
                      <strong key={idx}>{run.text}</strong>
                    ) : (
                      <span key={idx}>{run.text}</span>
                    )
                  )}
                </p>
                {commanderRole.trim() && <p>{commanderRole.trim()}</p>}
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-4 sm:px-5 pt-3 sm:pt-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-line bg-surface flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={exporting}
            className="order-3 sm:order-1 w-full sm:w-auto min-h-[42px] px-4 py-2 text-sm sm:text-xs font-medium border border-line rounded-md bg-surface text-ink-secondary hover:text-ink transition-colors inline-flex items-center justify-center"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            disabled={exporting}
            className="order-2 sm:order-2 w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-md border border-line bg-surface text-ink hover:border-olive hover:text-olive disabled:opacity-60 transition-colors"
          >
            <Printer className="h-4 w-4 shrink-0" />
            <span>Imprimir ou PDF</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={exporting}
            className="order-1 sm:order-3 w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-olive text-white hover:bg-olive-hover disabled:opacity-60 transition-colors"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            ) : (
              <Download className="h-4 w-4 shrink-0" />
            )}
            <span>{exporting ? 'Gerando documento...' : 'Baixar Word'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
