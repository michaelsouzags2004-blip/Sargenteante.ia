import {
  AditamentoConfig,
  CompanyConfig,
  DailyRoster,
  DEFAULT_ADITAMENTO_CONFIG,
  Personnel,
} from '../types/roster';
import { diffDays, parseISODate } from './date';
import { createZipArchive, ZipEntryInput } from './zipWriter';

const MONTHS_UPPER_PT = [
  'JANEIRO',
  'FEVEREIRO',
  'MARÇO',
  'ABRIL',
  'MAIO',
  'JUNHO',
  'JULHO',
  'AGOSTO',
  'SETEMBRO',
  'OUTUBRO',
  'NOVEMBRO',
  'DEZEMBRO',
];

const WEEKDAYS_UPPER_PT = [
  'DOMINGO',
  'SEGUNDA-FEIRA',
  'TERÇA-FEIRA',
  'QUARTA-FEIRA',
  'QUINTA-FEIRA',
  'SEXTA-FEIRA',
  'SÁBADO',
];

export interface DocxImageData {
  bytes: Uint8Array;
  ext: 'png' | 'jpeg';
  widthPx: number;
  heightPx: number;
}

export interface AditamentoExportOptions {
  roster: DailyRoster;
  personnel: Personnel[];
  config: CompanyConfig;
  aditamentoNumber: string;
  issueDate: string; // YYYY-MM-DD
  courseLine?: string;
  companyLine?: string;
  commanderFullName?: string;
  commanderWarName?: string;
  commanderRank?: string;
  commanderRole?: string;
  parte2: string;
  parte3: string;
  parte4: string;
  includeEmptySlots: boolean;
  brasaoImage?: DocxImageData | null;
}

export interface TextRunSpec {
  text: string;
  bold?: boolean;
  underline?: boolean;
  sizeHalfPt?: number;
}

export interface AditamentoTableRow {
  ano: string;
  numero: string;
  nome: string;
  posto: string;
  postGroupRowIndex: number; // 0 = first row of post group
  postGroupRowCount: number; // total rows belonging to this post
}

export function resolveAditamentoConfig(config?: CompanyConfig): AditamentoConfig {
  return {
    ...DEFAULT_ADITAMENTO_CONFIG,
    ...(config?.aditamento || {}),
  };
}

/**
 * Formats YYYY-MM-DD as "8 de NOVEMBRO de 2026" (day without leading zero, month uppercase).
 */
export function formatMilitaryDateUpper(iso: string): string {
  const dt = parseISODate(iso);
  const day = dt.getDate();
  const month = MONTHS_UPPER_PT[dt.getMonth()] || '';
  const year = dt.getFullYear();
  return `${day} de ${month} de ${year}`;
}

/**
 * Formats YYYY-MM-DD as "Serviço para o dia 8 de NOVEMBRO de 2026 (DOMINGO):"
 */
export function formatMilitaryServiceHeading(iso: string): string {
  const dt = parseISODate(iso);
  const weekday = WEEKDAYS_UPPER_PT[dt.getDay()] || '';
  return `Serviço para o dia ${formatMilitaryDateUpper(iso)} (${weekday}):`;
}

/**
 * Suggests the sequential Aditamento number ("241/26") based on a reference date and number.
 */
export function suggestAditamentoNumber(
  dateISO: string,
  aditamento: AditamentoConfig
): string {
  const dt = parseISODate(dateISO);
  const yearShort = String(dt.getFullYear()).slice(-2);
  const baseDate = aditamento.baseDate || DEFAULT_ADITAMENTO_CONFIG.baseDate;
  const baseNumber = Number.isFinite(aditamento.baseNumber)
    ? aditamento.baseNumber
    : DEFAULT_ADITAMENTO_CONFIG.baseNumber;

  const baseDt = parseISODate(baseDate);
  if (dt.getFullYear() === baseDt.getFullYear()) {
    const seq = Math.max(1, baseNumber + diffDays(dateISO, baseDate));
    return `${seq}/${yearShort}`;
  }

  // Different year: estimate day-of-year so user has a clean starting point
  const jan1 = `${dt.getFullYear()}-01-01`;
  const dayOfYear = Math.max(1, diffDays(dateISO, jan1) + 1);
  return `${dayOfYear}/${yearShort}`;
}

/**
 * Extracts the ANO column display value from a military rank.
 * Examples: "Cad 1º" -> "1º", "Cad 2º" -> "2º", "3º Sgt" -> "3º Sgt".
 */
export function formatAnoCell(rank: string): string {
  const trimmed = rank.trim();
  const cadMatch = trimmed.match(/^Cad(?:ete)?\s+(\d+[º°]?)/i);
  if (cadMatch) {
    const raw = cadMatch[1].replace('°', 'º');
    return raw.endsWith('º') ? raw : `${raw}º`;
  }
  return trimmed;
}

/**
 * Splits commander signature line into runs following EB standard:
 * war name and rank in bold (e.g., "Rodrigo " + **Ayres** + " Chaves - " + **Cap**).
 */
export function splitCommanderNameRuns(
  fullName: string,
  warName: string,
  rank: string
): TextRunSpec[] {
  const runs: TextRunSpec[] = [];
  const cleanFull = fullName.trim();
  const cleanWar = warName.trim();
  const cleanRank = rank.trim();

  if (cleanFull) {
    if (cleanWar) {
      const idx = cleanFull.toLocaleLowerCase('pt-BR').indexOf(cleanWar.toLocaleLowerCase('pt-BR'));
      if (idx >= 0) {
        const before = cleanFull.slice(0, idx);
        const match = cleanFull.slice(idx, idx + cleanWar.length);
        const after = cleanFull.slice(idx + cleanWar.length);
        if (before) runs.push({ text: before, bold: false });
        runs.push({ text: match, bold: true });
        if (after) runs.push({ text: after, bold: false });
      } else {
        runs.push({ text: cleanFull, bold: false });
      }
    } else {
      runs.push({ text: cleanFull, bold: false });
    }
  }

  if (cleanRank) {
    if (runs.length > 0) {
      runs.push({ text: ' - ', bold: false });
    }
    runs.push({ text: cleanRank, bold: true });
  }

  return runs;
}

/**
 * Updates a commander role string (e.g. "Cmt 3ª Cia C Bas") when the company line changes
 * (e.g. "2ª Companhia – Leão" -> "Cmt 2ª Cia C Bas").
 */
export function deriveCommanderRoleFromCompany(
  currentRole: string,
  companyLine: string
): string {
  const cleanCompany = companyLine.trim();
  const cleanRole = currentRole.trim();
  if (!cleanCompany) return cleanRole;

  const ordMatch = cleanCompany.match(/^(\d+[ªº°]?)\s*(?:Companhia|Cia)\b/i);
  if (ordMatch) {
    const ord = ordMatch[1].replace('°', 'ª').replace('º', 'ª');
    const shortCia = ord.endsWith('ª') ? `${ord} Cia` : `${ord}ª Cia`;
    if (/^(Cmt\s+)\d+[ªº°]?\s*(?:Companhia|Cia)\b/i.test(cleanRole)) {
      return cleanRole.replace(/^(Cmt\s+)\d+[ªº°]?\s*(?:Companhia|Cia)\b/i, `$1${shortCia}`);
    }
    return `Cmt ${shortCia}`;
  }

  const beforeDash = cleanCompany.split(/\s*[–—-]\s*/)[0].trim();
  return `Cmt ${beforeDash || cleanCompany}`;
}

/**
 * Builds flattened table rows with post-group metadata for vertical cell merging.
 */
export function buildAditamentoTableRows(
  roster: DailyRoster,
  personnel: Personnel[],
  includeEmptySlots: boolean
): AditamentoTableRow[] {
  const personMap = new Map(personnel.map((p) => [p.id, p]));
  const rows: AditamentoTableRow[] = [];

  for (const post of roster.posts) {
    const visibleSlots = includeEmptySlots
      ? post.slots
      : post.slots.filter((slot) => Boolean(slot.militaryId));

    if (visibleSlots.length === 0) continue;

    const postLabel = post.name.toUpperCase();
    visibleSlots.forEach((slot, idx) => {
      const person = slot.militaryId ? personMap.get(slot.militaryId) || null : null;
      rows.push({
        ano: person ? formatAnoCell(person.rank) : '',
        numero: person ? person.number : '',
        nome: person ? person.warName.toUpperCase() : '',
        posto: postLabel,
        postGroupRowIndex: idx,
        postGroupRowCount: visibleSlots.length,
      });
    });
  }

  return rows;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildRunXml(run: TextRunSpec, defaultSizeHalfPt = 22): string {
  const sz = run.sizeHalfPt ?? defaultSizeHalfPt;
  // Strict ECMA-376 CT_RPr order: rFonts -> b/bCs -> color -> sz/szCs -> u
  const rPrParts = [
    '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>',
    run.bold ? '<w:b/><w:bCs/>' : '',
    '<w:color w:val="000000"/>',
    `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`,
    run.underline ? '<w:u w:val="single"/>' : '',
  ].filter(Boolean);

  const needsPreserve = /^\s|\s$|\s{2,}/.test(run.text);
  const spaceAttr = needsPreserve ? ' xml:space="preserve"' : '';
  return `<w:r><w:rPr>${rPrParts.join('')}</w:rPr><w:t${spaceAttr}>${escapeXml(run.text)}</w:t></w:r>`;
}

interface ParagraphOpts {
  align?: 'center' | 'left' | 'right' | 'both';
  spaceBefore?: number;
  spaceAfter?: number;
  lineSpacing?: number;
  keepNext?: boolean;
  defaultSizeHalfPt?: number;
}

function buildParagraphXml(runs: TextRunSpec[], opts: ParagraphOpts = {}): string {
  const align = opts.align ?? 'center';
  const before = opts.spaceBefore ?? 0;
  const after = opts.spaceAfter ?? 0;
  const line = opts.lineSpacing ?? 240; // 240 = single spacing

  // Strict ECMA-376 CT_PPr order: keepNext -> spacing -> jc
  const pPrParts = [
    opts.keepNext ? '<w:keepNext/>' : '',
    `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>`,
    `<w:jc w:val="${align}"/>`,
  ].filter(Boolean);

  const runsXml = runs.map((r) => buildRunXml(r, opts.defaultSizeHalfPt ?? 22)).join('');
  return `<w:p><w:pPr>${pPrParts.join('')}</w:pPr>${runsXml}</w:p>`;
}

function buildMultiLinePartXml(
  title: string,
  body: string,
  spaceBeforeTitle: number
): string {
  const parts: string[] = [];
  parts.push(
    buildParagraphXml([{ text: title, underline: true }], {
      spaceBefore: spaceBeforeTitle,
      spaceAfter: 30,
      keepNext: true,
      defaultSizeHalfPt: 22,
    })
  );

  const rawLines = body.replace(/\r\n/g, '\n').split('\n');
  const lines = rawLines.some((l) => l.trim().length > 0)
    ? rawLines
    : ['- Sem alteração'];

  lines.forEach((lineText) => {
    parts.push(
      buildParagraphXml([{ text: lineText }], {
        spaceBefore: 0,
        spaceAfter: 20,
        defaultSizeHalfPt: 21,
      })
    );
  });

  return parts.join('');
}

function buildBrasaoParagraphXml(image: DocxImageData): string {
  // Fit cleanly inside 2.55 cm × 2.55 cm square (918000 EMU) preserving aspect ratio
  const maxEmu = 918000;
  const wPx = Math.max(1, image.widthPx);
  const hPx = Math.max(1, image.heightPx);
  let cx = maxEmu;
  let cy = maxEmu;
  if (wPx >= hPx) {
    cy = Math.round((hPx / wPx) * maxEmu);
  } else {
    cx = Math.round((wPx / hPx) * maxEmu);
  }

  return [
    '<w:p>',
    '<w:pPr><w:spacing w:before="0" w:after="100" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>',
    '<w:r>',
    '<w:drawing>',
    '<wp:inline distT="0" distB="0" distL="0" distR="0">',
    `<wp:extent cx="${cx}" cy="${cy}"/>`,
    '<wp:effectExtent l="0" t="0" r="0" b="0"/>',
    '<wp:docPr id="1" name="Brasao da Republica"/>',
    '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>',
    '<a:graphic>',
    '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">',
    '<pic:pic>',
    '<pic:nvPicPr>',
    '<pic:cNvPr id="0" name="brasao"/>',
    '<pic:cNvPicPr/>',
    '</pic:nvPicPr>',
    '<pic:blipFill>',
    '<a:blip r:embed="rId2"/>',
    '<a:stretch><a:fillRect/></a:stretch>',
    '</pic:blipFill>',
    '<pic:spPr>',
    `<a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>`,
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>',
    '</pic:spPr>',
    '</pic:pic>',
    '</a:graphicData>',
    '</a:graphic>',
    '</wp:inline>',
    '</w:drawing>',
    '</w:r>',
    '</w:p>',
  ].join('');
}

function buildTableCellXml(
  text: string,
  widthTwips: number,
  vMerge?: 'restart' | 'continue'
): string {
  const tcPrParts = [
    `<w:tcW w:w="${widthTwips}" w:type="dxa"/>`,
    vMerge === 'restart' ? '<w:vMerge w:val="restart"/>' : '',
    vMerge === 'continue' ? '<w:vMerge/>' : '',
    '<w:vAlign w:val="center"/>',
  ].filter(Boolean);

  const paragraph =
    vMerge === 'continue' || !text
      ? '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr></w:p>'
      : buildParagraphXml([{ text }], {
          align: 'center',
          spaceBefore: 0,
          spaceAfter: 0,
          defaultSizeHalfPt: 21,
        });

  return `<w:tc><w:tcPr>${tcPrParts.join('')}</w:tcPr>${paragraph}</w:tc>`;
}

function buildServiceTableXml(rows: AditamentoTableRow[]): string {
  // Exact A4 inner width with 2.5cm L/R margins: 16.0 cm = 9071 twips
  // 3 columns: Nº (10.1%), NOME (39.1%), POSTO (50.8%)
  const colWidths = [920, 3550, 4601];
  const totalWidth = colWidths.reduce((sum, w) => sum + w, 0);

  const borderAttrs = 'w:val="single" w:sz="4" w:space="0" w:color="000000"';
  // Strict ECMA-376 CT_TblPrBase order: tblW -> jc -> tblBorders -> tblLayout -> tblCellMar
  const tblPr = [
    '<w:tblPr>',
    `<w:tblW w:w="${totalWidth}" w:type="dxa"/>`,
    '<w:jc w:val="center"/>',
    '<w:tblBorders>',
    `<w:top ${borderAttrs}/>`,
    `<w:left ${borderAttrs}/>`,
    `<w:bottom ${borderAttrs}/>`,
    `<w:right ${borderAttrs}/>`,
    `<w:insideH ${borderAttrs}/>`,
    `<w:insideV ${borderAttrs}/>`,
    '</w:tblBorders>',
    '<w:tblLayout w:type="fixed"/>',
    '<w:tblCellMar>',
    '<w:top w:w="50" w:type="dxa"/>',
    '<w:left w:w="75" w:type="dxa"/>',
    '<w:bottom w:w="50" w:type="dxa"/>',
    '<w:right w:w="75" w:type="dxa"/>',
    '</w:tblCellMar>',
    '</w:tblPr>',
  ].join('');

  const tblGrid = `<w:tblGrid>${colWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`;

  const headerRow = [
    '<w:tr>',
    '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>',
    buildTableCellXml('Nº', colWidths[0]),
    buildTableCellXml('NOME', colWidths[1]),
    buildTableCellXml('POSTO', colWidths[2]),
    '</w:tr>',
  ].join('');

  const dataRowsXml =
    rows.length === 0
      ? [
          '<w:tr>',
          '<w:trPr><w:cantSplit/></w:trPr>',
          buildTableCellXml('', colWidths[0]),
          buildTableCellXml('SEM SERVIÇO ESCALADO', colWidths[1]),
          buildTableCellXml('', colWidths[2]),
          '</w:tr>',
        ].join('')
      : rows
          .map((row) => {
            let vMerge: 'restart' | 'continue' | undefined;
            if (row.postGroupRowCount > 1) {
              vMerge = row.postGroupRowIndex === 0 ? 'restart' : 'continue';
            }

            return [
              '<w:tr>',
              '<w:trPr><w:cantSplit/></w:trPr>',
              buildTableCellXml(row.numero, colWidths[0]),
              buildTableCellXml(row.nome, colWidths[1]),
              buildTableCellXml(vMerge === 'continue' ? '' : row.posto, colWidths[2], vMerge),
              '</w:tr>',
            ].join('');
          })
          .join('');

  return `<w:tbl>${tblPr}${tblGrid}${headerRow}${dataRowsXml}</w:tbl>`;
}

/**
 * Generates the complete OOXML (.docx) binary buffer synchronously.
 */
export function buildAditamentoDocxBytes(options: AditamentoExportOptions): Uint8Array {
  const {
    roster,
    personnel,
    config,
    aditamentoNumber,
    issueDate,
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
    brasaoImage,
  } = options;

  const adit = resolveAditamentoConfig(config);
  const effectiveCourseLine = (courseLine ?? adit.courseLine).trim();
  const effectiveCompanyLine = (companyLine ?? adit.companyLine ?? config.companyName).trim();
  const tableRows = buildAditamentoTableRows(roster, personnel, includeEmptySlots);
  const hasBrasao = Boolean(brasaoImage && brasaoImage.bytes.length > 0);

  const bodyParts: string[] = [];

  // 1. Brasão da República
  if (hasBrasao && brasaoImage) {
    bodyParts.push(buildBrasaoParagraphXml(brasaoImage));
  }

  // 2. Cabeçalho institucional
  if (adit.ministryLine.trim()) {
    bodyParts.push(
      buildParagraphXml([{ text: adit.ministryLine.trim() }], {
        spaceBefore: 0,
        spaceAfter: 0,
        defaultSizeHalfPt: 22,
      })
    );
  }
  if (adit.forceLine.trim()) {
    bodyParts.push(
      buildParagraphXml([{ text: adit.forceLine.trim() }], {
        spaceBefore: 0,
        spaceAfter: 0,
        defaultSizeHalfPt: 22,
      })
    );
  }
  if (adit.omLine.trim()) {
    bodyParts.push(
      buildParagraphXml([{ text: adit.omLine.trim() }], {
        spaceBefore: 0,
        spaceAfter: 0,
        defaultSizeHalfPt: 22,
      })
    );
  }
  if (adit.omSubtitle.trim()) {
    bodyParts.push(
      buildParagraphXml([{ text: adit.omSubtitle.trim() }], {
        spaceBefore: 0,
        spaceAfter: 70,
        defaultSizeHalfPt: 20,
      })
    );
  }
  if (effectiveCourseLine) {
    bodyParts.push(
      buildParagraphXml([{ text: effectiveCourseLine }], {
        spaceBefore: 0,
        spaceAfter: 20,
        defaultSizeHalfPt: 22,
      })
    );
  }
  if (effectiveCompanyLine) {
    bodyParts.push(
      buildParagraphXml([{ text: effectiveCompanyLine }], {
        spaceBefore: 0,
        spaceAfter: 0,
        defaultSizeHalfPt: 22,
      })
    );
  }

  // 3. Título do Aditamento e 1ª Parte
  const nrText = aditamentoNumber.trim() || suggestAditamentoNumber(roster.date, adit);
  bodyParts.push(
    buildParagraphXml([{ text: `ADITAMENTO Nr ${nrText} ao Boletim Interno` }], {
      spaceBefore: 260,
      spaceAfter: 20,
      keepNext: true,
      defaultSizeHalfPt: 22,
    })
  );
  bodyParts.push(
    buildParagraphXml([{ text: '1ª PARTE – SERVIÇOS DIÁRIOS', underline: true }], {
      spaceBefore: 0,
      spaceAfter: 180,
      keepNext: true,
      defaultSizeHalfPt: 22,
    })
  );

  // 4. Data do serviço e Tabela
  bodyParts.push(
    buildParagraphXml([{ text: formatMilitaryServiceHeading(roster.date) }], {
      spaceBefore: 0,
      spaceAfter: 80,
      keepNext: true,
      defaultSizeHalfPt: 22,
    })
  );
  bodyParts.push(buildServiceTableXml(tableRows));

  // 5. Partes 2, 3 e 4
  bodyParts.push(buildMultiLinePartXml('2ª PARTE – INSTRUÇÃO', parte2, 300));
  bodyParts.push(
    buildMultiLinePartXml('3ª PARTE - ASSUNTOS GERAIS E ADMINISTRATIVOS', parte3, 180)
  );
  bodyParts.push(buildMultiLinePartXml('4ª PARTE - JUSTIÇA E DISCIPLINA', parte4, 180));

  // 6. Local e Data
  const locationText = adit.locationLine.trim() || DEFAULT_ADITAMENTO_CONFIG.locationLine;
  bodyParts.push(
    buildParagraphXml([{ text: locationText }], {
      spaceBefore: 340,
      spaceAfter: 0,
      keepNext: true,
      defaultSizeHalfPt: 22,
    })
  );
  bodyParts.push(
    buildParagraphXml([{ text: formatMilitaryDateUpper(issueDate || roster.date) }], {
      spaceBefore: 0,
      spaceAfter: 0,
      defaultSizeHalfPt: 22,
    })
  );

  // 7. Assinatura do Comandante
  const effectiveCmdFull = (commanderFullName ?? adit.commanderFullName).trim();
  const effectiveCmdWar = (commanderWarName ?? adit.commanderWarName).trim();
  const effectiveCmdRank = (commanderRank ?? adit.commanderRank).trim();
  const effectiveCmdRole = (commanderRole ?? adit.commanderRole).trim();

  const commanderRuns = splitCommanderNameRuns(
    effectiveCmdFull,
    effectiveCmdWar,
    effectiveCmdRank
  );
  if (commanderRuns.length > 0) {
    bodyParts.push(
      buildParagraphXml(commanderRuns, {
        spaceBefore: 400,
        spaceAfter: 0,
        keepNext: true,
        defaultSizeHalfPt: 22,
      })
    );
  }
  if (effectiveCmdRole) {
    bodyParts.push(
      buildParagraphXml([{ text: effectiveCmdRole }], {
        spaceBefore: 0,
        spaceAfter: 0,
        defaultSizeHalfPt: 22,
      })
    );
  }

  // A4 Portrait (210mm x 297mm = 11906 x 16838 twips), Margins: Top 1.8cm, Bottom 2.0cm, L/R 2.5cm
  const sectPr = [
    '<w:sectPr>',
    '<w:pgSz w:w="11906" w:h="16838"/>',
    '<w:pgMar w:top="1020" w:right="1417" w:bottom="1134" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/>',
    '</w:sectPr>',
  ].join('');

  const documentXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<w:document',
    ' xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',
    ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
    ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"',
    ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"',
    ' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">',
    '<w:body>',
    bodyParts.join(''),
    sectPr,
    '</w:body>',
    '</w:document>',
  ].join('');

  const stylesXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
    '<w:docDefaults>',
    '<w:rPrDefault><w:rPr>',
    '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>',
    '<w:sz w:val="22"/><w:szCs w:val="22"/>',
    '<w:lang w:val="pt-BR" w:eastAsia="pt-BR" w:bidi="ar-SA"/>',
    '</w:rPr></w:rPrDefault>',
    '<w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault>',
    '</w:docDefaults>',
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal">',
    '<w:name w:val="Normal"/>',
    '<w:qFormat/>',
    '</w:style>',
    '</w:styles>',
  ].join('');

  const mediaExt = brasaoImage?.ext || 'png';
  const mediaFileName = `brasao.${mediaExt}`;

  const contentTypesXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Default Extension="png" ContentType="image/png"/>',
    '<Default Extension="jpeg" ContentType="image/jpeg"/>',
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>',
    '</Types>',
  ].join('');

  const rootRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>',
    '</Relationships>',
  ].join('');

  const docRelsItems = [
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
  ];
  if (hasBrasao) {
    docRelsItems.push(
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${mediaFileName}"/>`
    );
  }
  const docRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    docRelsItems.join(''),
    '</Relationships>',
  ].join('');

  const entries: ZipEntryInput[] = [
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'word/_rels/document.xml.rels', data: docRelsXml },
    { name: 'word/styles.xml', data: stylesXml },
    { name: 'word/document.xml', data: documentXml },
  ];

  if (hasBrasao && brasaoImage) {
    entries.push({
      name: `word/media/${mediaFileName}`,
      data: brasaoImage.bytes,
    });
  }

  return createZipArchive(entries);
}

function readPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return {
      width: view.getUint32(16, false),
      height: view.getUint32(20, false),
    };
  }
  return null;
}

function readJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 8 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    // SOF0 / SOF2 markers carry dimensions
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
      const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
      return { width, height };
    }
    const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (segLen < 2) break;
    offset += 2 + segLen;
  }
  return null;
}

function decodeDataUrlToImage(dataUrl: string): DocxImageData | null {
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
  if (!match) return null;
  const ext: 'png' | 'jpeg' = match[1].toLowerCase() === 'png' ? 'png' : 'jpeg';
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const dims = ext === 'png' ? readPngDimensions(bytes) : readJpegDimensions(bytes);
  return {
    bytes,
    ext,
    widthPx: dims?.width || 360,
    heightPx: dims?.height || 360,
  };
}

/**
 * Loads the Brasão image (custom uploaded data URL or default public/brasao-republica.png).
 */
export async function loadBrasaoImage(customDataUrl?: string): Promise<DocxImageData | null> {
  if (customDataUrl) {
    const decoded = decodeDataUrlToImage(customDataUrl);
    if (decoded) return decoded;
  }

  try {
    const resp = await fetch('./brasao-republica.png');
    if (!resp.ok) return null;
    const buffer = await resp.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const dims = readPngDimensions(bytes);
    return {
      bytes,
      ext: 'png',
      widthPx: dims?.width || 360,
      heightPx: dims?.height || 360,
    };
  } catch {
    return null;
  }
}

export function buildAditamentoFilename(aditamentoNumber: string, dateISO: string): string {
  const safeNr = aditamentoNumber
    .trim()
    .replace(/[\/\\:*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const [y, m, d] = dateISO.split('-');
  const datePart = y && m && d ? `${d}-${m}-${y}` : dateISO;
  return safeNr
    ? `Aditamento_Nr_${safeNr}_Escala_${datePart}.docx`
    : `Aditamento_Escala_${datePart}.docx`;
}

/**
 * Builds the .docx Aditamento file and triggers download in the browser.
 */
export async function exportRosterToDocx(
  options: Omit<AditamentoExportOptions, 'brasaoImage'>
): Promise<string> {
  const adit = resolveAditamentoConfig(options.config);
  const brasaoImage = await loadBrasaoImage(adit.customBrasaoDataUrl);
  const bytes = buildAditamentoDocxBytes({
    ...options,
    brasaoImage,
  });

  const filename = buildAditamentoFilename(options.aditamentoNumber, options.roster.date);
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}

function escapeHtmlForPrint(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderPartLinesHtml(text: string): string {
  const rawLines = text.replace(/\r\n/g, '\n').split('\n');
  const lines = rawLines.some((l) => l.trim().length > 0) ? rawLines : ['- Sem alteração'];
  return lines.map((line) => `<p class="part-line">${escapeHtmlForPrint(line)}</p>`).join('');
}

/**
 * Opens a clean A4 print window matching the official Aditamento layout
 * so the user can print directly or save as PDF without formatting drift.
 */
export function printAditamentoAsPdf(
  options: Omit<AditamentoExportOptions, 'brasaoImage'>
): boolean {
  const {
    roster,
    personnel,
    config,
    aditamentoNumber,
    issueDate,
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
  } = options;

  const adit = resolveAditamentoConfig(config);
  const effectiveCourse = (courseLine ?? adit.courseLine).trim();
  const effectiveCompany = (companyLine ?? adit.companyLine ?? config.companyName).trim();
  const effectiveCmdFull = (commanderFullName ?? adit.commanderFullName).trim();
  const effectiveCmdWar = (commanderWarName ?? adit.commanderWarName).trim();
  const effectiveCmdRank = (commanderRank ?? adit.commanderRank).trim();
  const effectiveCmdRole = (commanderRole ?? adit.commanderRole).trim();
  const nrText = aditamentoNumber.trim() || suggestAditamentoNumber(roster.date, adit);

  const tableRows = buildAditamentoTableRows(roster, personnel, includeEmptySlots);
  const commanderRuns = splitCommanderNameRuns(
    effectiveCmdFull,
    effectiveCmdWar,
    effectiveCmdRank
  );
  const commanderHtml = commanderRuns
    .map((r) => (r.bold ? `<strong>${escapeHtmlForPrint(r.text)}</strong>` : escapeHtmlForPrint(r.text)))
    .join('');

  const brasaoUrl = adit.customBrasaoDataUrl || new URL('./brasao-republica.png', window.location.href).href;

  const rowsHtml =
    tableRows.length === 0
      ? `<tr><td>&nbsp;</td><td>SEM SERVIÇO ESCALADO</td><td>&nbsp;</td></tr>`
      : tableRows
          .map((row) => {
            const postoCell =
              row.postGroupRowIndex === 0
                ? `<td rowspan="${row.postGroupRowCount}">${escapeHtmlForPrint(row.posto)}</td>`
                : '';
            return `<tr><td>${escapeHtmlForPrint(row.numero) || '&nbsp;'}</td><td>${escapeHtmlForPrint(row.nome) || '&nbsp;'}</td>${postoCell}</tr>`;
          })
          .join('');

  const title = buildAditamentoFilename(nrText, roster.date).replace(/\.docx$/i, '');

  const buildHtml = (autoPrint: boolean) => `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlForPrint(title)}</title>
  <style>
    @page { size: A4 portrait; margin: 1.8cm 2.5cm 2cm 2.5cm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: Arial, Helvetica, sans-serif;
      color: #000;
      background: #fff;
      text-align: center;
      font-size: 11pt;
      line-height: 1.3;
    }
    .no-print {
      position: sticky;
      top: 0;
      z-index: 100;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 16px;
      background: #F7F8F7;
      border-bottom: 1px solid #E2E6E2;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 13px;
      color: #141A15;
      text-align: left;
    }
    .no-print-title {
      font-weight: 600;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .no-print-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .no-print-btn {
      min-height: 40px;
      padding: 8px 14px;
      border-radius: 6px;
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      touch-action: manipulation;
    }
    .no-print-btn-primary {
      background: #2B4C35;
      color: #fff;
      border: 1px solid #2B4C35;
    }
    .no-print-btn-secondary {
      background: #fff;
      color: #141A15;
      border: 1px solid #CBD2CC;
    }
    .doc-sheet {
      max-width: 21cm;
      margin: 0 auto;
      padding: 16px 20px 32px;
    }
    @media print {
      .no-print { display: none !important; }
      .doc-sheet { max-width: none; margin: 0; padding: 0; }
    }
    p { margin: 0; }
    .brasao { width: 2.55cm; height: 2.55cm; object-fit: contain; margin-bottom: 6pt; }
    .om-sub { font-size: 10pt; margin-bottom: 4pt; }
    .adit-title { margin-top: 14pt; }
    .underline { text-decoration: underline; }
    .service-heading { margin-top: 10pt; margin-bottom: 5pt; }
    table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-size: 10.5pt;
    }
    th, td {
      border: 0.75pt solid #000;
      padding: 3.5pt 4pt;
      text-align: center;
      vertical-align: middle;
      font-weight: normal;
      word-wrap: break-word;
    }
    .part-block { margin-top: 14pt; }
    .part-line { font-size: 10.5pt; margin-top: 1.5pt; }
    .location { margin-top: 18pt; }
    .signature { margin-top: 22pt; }
  </style>
</head>
<body>
  <div class="no-print">
    <span class="no-print-title">${escapeHtmlForPrint(title)}</span>
    <div class="no-print-actions">
      <button type="button" class="no-print-btn no-print-btn-primary" onclick="window.print()">Imprimir / Salvar PDF</button>
      <button type="button" class="no-print-btn no-print-btn-secondary" onclick="window.close()">Fechar</button>
    </div>
  </div>

  <div class="doc-sheet">
    <img class="brasao" src="${escapeHtmlForPrint(brasaoUrl)}" alt="Brasão da República" />
    ${adit.ministryLine ? `<p>${escapeHtmlForPrint(adit.ministryLine)}</p>` : ''}
    ${adit.forceLine ? `<p>${escapeHtmlForPrint(adit.forceLine)}</p>` : ''}
    ${adit.omLine ? `<p>${escapeHtmlForPrint(adit.omLine)}</p>` : ''}
    ${adit.omSubtitle ? `<p class="om-sub">${escapeHtmlForPrint(adit.omSubtitle)}</p>` : ''}
    ${effectiveCourse ? `<p>${escapeHtmlForPrint(effectiveCourse)}</p>` : ''}
    ${effectiveCompany ? `<p>${escapeHtmlForPrint(effectiveCompany)}</p>` : ''}

    <div class="adit-title">
      <p>ADITAMENTO Nr ${escapeHtmlForPrint(nrText)} ao Boletim Interno</p>
      <p class="underline">1ª PARTE – SERVIÇOS DIÁRIOS</p>
    </div>

    <p class="service-heading">${escapeHtmlForPrint(formatMilitaryServiceHeading(roster.date))}</p>

    <table>
      <colgroup>
        <col style="width: 10.5%;" />
        <col style="width: 39.5%;" />
        <col style="width: 50%;" />
      </colgroup>
      <thead>
        <tr>
          <th>Nº</th>
          <th>NOME</th>
          <th>POSTO</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="part-block">
      <p class="underline">2ª PARTE – INSTRUÇÃO</p>
      ${renderPartLinesHtml(parte2)}
    </div>
    <div class="part-block">
      <p class="underline">3ª PARTE - ASSUNTOS GERAIS E ADMINISTRATIVOS</p>
      ${renderPartLinesHtml(parte3)}
    </div>
    <div class="part-block">
      <p class="underline">4ª PARTE - JUSTIÇA E DISCIPLINA</p>
      ${renderPartLinesHtml(parte4)}
    </div>

    <div class="location">
      <p>${escapeHtmlForPrint(adit.locationLine)}</p>
      <p>${escapeHtmlForPrint(formatMilitaryDateUpper(issueDate || roster.date))}</p>
    </div>

    <div class="signature">
      ${commanderHtml ? `<p>${commanderHtml}</p>` : ''}
      ${effectiveCmdRole ? `<p>${escapeHtmlForPrint(effectiveCmdRole)}</p>` : ''}
    </div>
  </div>
${
  autoPrint
    ? `
  <script>
    window.addEventListener('load', function() {
      setTimeout(function() { window.print(); }, 250);
    });
  </script>`
    : ''
}
</body>
</html>`;

  let printWin: Window | null = null;
  try {
    printWin = window.open('', '_blank', 'width=850,height=1050');
  } catch {
    printWin = null;
  }

  if (printWin) {
    printWin.document.open();
    printWin.document.write(buildHtml(true));
    printWin.document.close();
    return true;
  }

  // Fallback for popup-blocked browsers / standalone PWAs / mobile WebViews
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';

  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!iframeDoc) {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
    return false;
  }

  let printed = false;
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    try {
      iframe.contentWindow?.addEventListener('afterprint', cleanup, { once: true });
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      window.setTimeout(cleanup, 60000);
    } catch {
      cleanup();
    }
  };

  iframe.addEventListener('load', () => window.setTimeout(triggerPrint, 100), { once: true });
  iframeDoc.open();
  iframeDoc.write(buildHtml(false));
  iframeDoc.close();
  window.setTimeout(triggerPrint, 500);
  return true;
}
