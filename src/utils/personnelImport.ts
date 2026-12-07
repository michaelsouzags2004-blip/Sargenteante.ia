import { ImpedimentTag, Personnel, RankOption, ReadinessStatus } from '../types/roster';

export type BulkImportStrategy = 'skip_duplicates' | 'update_duplicates' | 'add_all';

export interface BulkImportResult {
  added: number;
  updated: number;
  skipped: number;
}

export interface ImportedPersonnelDraft {
  tempId: string;
  number: string;
  rank: string;
  warName: string;
  fullName?: string;
  platoon: string;
  impedimentTagIds: string[];
  initialLastBrancaDate?: string;
  initialLastVermelhaDate?: string;
  sourceLine?: string;
}

export interface ParseOptions {
  defaultRank: string;
  defaultPlatoon: string;
  defaultTagIds: string[];
  ranks: RankOption[];
  tags: ImpedimentTag[];
}

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeNumberKey(value: string): string {
  const cleaned = value.trim().toLowerCase();
  if (!cleaned || cleaned === '—' || cleaned === '-' || cleaned === 's/n') return '';
  return cleaned.replace(/^0+(?=\d)/, '');
}

/**
 * Finds an existing active soldier matching the incoming number or warName.
 */
export function findDuplicatePersonnel(
  candidate: { number?: string; warName: string; id?: string },
  existing: Personnel[]
): Personnel | undefined {
  const candNum = normalizeNumberKey(candidate.number || '');
  const candWar = normalizeText(candidate.warName || '');
  if (!candNum && !candWar) return undefined;

  return existing.find((p) => {
    if (!p.active) return false;
    if (candidate.id && p.id === candidate.id) return false;

    const pNum = normalizeNumberKey(p.number);
    const pWar = normalizeText(p.warName);

    if (candNum && pNum && candNum === pNum) return true;
    if (candWar && pWar && candWar === pWar) return true;
    return false;
  });
}

/**
 * Resolves a rank string (e.g. "SD EV", "3 sgt", "Cad 1", "Cabo") to a configured RankOption code.
 */
export function matchRankCode(raw: string | undefined, ranks: RankOption[], fallback: string): string {
  if (!raw || !raw.trim()) return fallback;
  const cleaned = normalizeText(raw).replace(/[º°ª.]/g, '');

  // Exact match on code or label
  for (const r of ranks) {
    const codeNorm = normalizeText(r.code).replace(/[º°ª.]/g, '');
    const labelNorm = normalizeText(r.label).replace(/[º°ª.]/g, '');
    if (cleaned === codeNorm || cleaned === labelNorm) return r.code;
  }

  // Common military aliases
  const aliasMap: Record<string, string[]> = {
    'cad 1': ['cad', 'cadete', 'cad 1', 'cad 1o', 'cadete 1', 'cadete 1o ano'],
    st: ['st', 'subten', 'subtenente'],
    '1 sgt': ['1 sgt', '1o sgt', '1 sargento', '1o sargento'],
    '2 sgt': ['2 sgt', '2o sgt', '2 sargento', '2o sargento'],
    '3 sgt': ['3 sgt', '3o sgt', '3 sargento', '3o sargento'],
    cb: ['cb', 'cabo'],
    'sd ep': ['sd ep', 'soldado ep', 'sdep'],
    'sd ev': ['sd ev', 'soldado ev', 'sdev', 'sd', 'soldado'],
  };

  for (const r of ranks) {
    const codeNorm = normalizeText(r.code).replace(/[º°ª.]/g, '');
    const aliases = aliasMap[codeNorm];
    if (aliases && aliases.includes(cleaned)) return r.code;
  }

  // Partial contains match for longer codes
  for (const r of ranks) {
    const codeNorm = normalizeText(r.code).replace(/[º°ª.]/g, '');
    if (codeNorm.length >= 3 && cleaned.includes(codeNorm)) return r.code;
  }

  return fallback;
}

/**
 * Matches comma/slash/plus-separated tag labels to existing ImpedimentTag IDs.
 */
export function matchTagIds(raw: string | string[] | undefined, tags: ImpedimentTag[]): string[] {
  if (!raw) return [];
  const tokens = Array.isArray(raw)
    ? raw
    : raw
        .split(/[,;/+|]+/)
        .map((t) => t.trim())
        .filter(Boolean);

  const matched = new Set<string>();
  for (const token of tokens) {
    const norm = normalizeText(token);
    if (!norm) continue;
    const found = tags.find((tag) => {
      const tagNorm = normalizeText(tag.label);
      return tagNorm === norm || tagNorm.includes(norm) || norm.includes(tagNorm);
    });
    if (found) matched.add(found.id);
  }
  return Array.from(matched);
}

/**
 * Normalizes DD/MM/YYYY, DD-MM-YYYY, or YYYY-MM-DD into YYYY-MM-DD.
 */
export function normalizeImportDate(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  // YYYY-MM-DD
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const brMatch = trimmed.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (brMatch) {
    const [, d, m, yRaw] = brMatch;
    const y = yRaw.length === 2 ? `20${yRaw}` : yRaw;
    const monthNum = parseInt(m, 10);
    const dayNum = parseInt(d, 10);
    if (monthNum >= 1 && monthNum <= 12 && dayNum >= 1 && dayNum <= 31) {
      return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
  }

  return undefined;
}

type ColumnRole =
  | 'rank'
  | 'number'
  | 'warName'
  | 'fullName'
  | 'platoon'
  | 'tags'
  | 'initialBranca'
  | 'initialVermelha';

function detectHeaderColumnRole(cell: string): ColumnRole | null {
  const n = normalizeText(cell).replace(/[º°ª.]/g, '');
  if (!n) return null;
  if (/(grad|posto|patente)/.test(n)) return 'rank';
  if (/^(n|nr|num|numero|antiguidade|id)$/.test(n) || n.includes('numero')) return 'number';
  if (n.includes('guerra') || n === 'nome' || n === 'militar' || n === 'cadete') return 'warName';
  if (n.includes('completo')) return 'fullName';
  if (/(pelotao|pel|fracao|arma|quadro|su|cia|companhia|turma)/.test(n)) return 'platoon';
  if (/(etiqueta|tag|impedimento|segmento|situacao|status|obs)/.test(n)) return 'tags';
  if (n.includes('branca')) return 'initialBranca';
  if (n.includes('vermelha')) return 'initialVermelha';
  return null;
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  if (delimiter === '\t' || delimiter === '|') {
    return line.split(delimiter).map((c) => c.trim());
  }

  // RFC-4180 aware split for comma or semicolon
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function detectDelimiter(lines: string[]): string | null {
  const sample = lines.slice(0, 15);
  const candidates = ['\t', ';', '|', ','];
  let bestDelim: string | null = null;
  let bestScore = 0;

  for (const delim of candidates) {
    let linesWithDelim = 0;
    let totalParts = 0;
    for (const line of sample) {
      const count = line.split(delim).length - 1;
      if (count > 0) {
        linesWithDelim++;
        totalParts += count;
      }
    }
    const score = linesWithDelim * 10 + totalParts;
    if (linesWithDelim >= Math.ceil(sample.length * 0.4) && score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }

  return bestDelim;
}

function parseFreeformLine(line: string, options: ParseOptions): Omit<ImportedPersonnelDraft, 'tempId'> | null {
  let working = line.trim();
  if (!working) return null;

  // Strip bullet points or list indices like "1) " or "- "
  working = working.replace(/^[-•*]\s+/, '').trim();

  // Extract parenthetical tags if present, e.g. "(SEG MASC, BAIXADO)"
  const extraTagIds = new Set<string>(options.defaultTagIds);
  working = working.replace(/\(([^)]+)\)/g, (_match, inside: string) => {
    const matched = matchTagIds(inside, options.tags);
    for (const id of matched) extraTagIds.add(id);
    return matched.length > 0 ? ' ' : ` ${inside} `;
  });

  // Extract platoon patterns like "1º Pel", "2° PEL", "Pel Ap", "Cmdo", "C BAS"
  let platoon = options.defaultPlatoon;
  const pelMatch = working.match(/\b(\d+[º°ª]?\s*pel(?:ot[aã]o)?|pel\s+ap|cmdo|c\s*bas|su)\b/i);
  if (pelMatch) {
    platoon = pelMatch[1].replace(/\s+/g, ' ').trim();
    working = working.replace(pelMatch[0], ' ');
  }

  // Try matching rank at start of string (longest rank code first)
  let rank = options.defaultRank;
  const sortedRanks = [...options.ranks].sort((a, b) => b.code.length - a.code.length);
  const rankCandidates = [
    ...sortedRanks.map((r) => r.code),
    '1º Sgt',
    '2º Sgt',
    '3º Sgt',
    '1 Sgt',
    '2 Sgt',
    '3 Sgt',
    'Cad 1º',
    'Cad',
    'Sd EV',
    'Sd EP',
    'Cb',
    'ST',
    'Sd',
  ];
  for (const rc of rankCandidates) {
    const escaped = rc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const re = new RegExp(`^${escaped}\\b[\\s.-]*`, 'i');
    if (re.test(working)) {
      rank = matchRankCode(rc, options.ranks, options.defaultRank);
      working = working.replace(re, '').trim();
      break;
    }
  }

  // Extract leading or trailing number (e.g., "204 Cavalcante", "Nº 204 - Cavalcante", "Cavalcante 204")
  let number = '';
  const leadNum = working.match(/^(?:n[º°.]?\s*)?(\d{1,6}[a-z]?)(?:\s*[-–—:]\s*|\s+)(.+)$/i);
  if (leadNum) {
    number = leadNum[1].trim();
    working = leadNum[2].trim();
  } else {
    const trailNum = working.match(/^(.+?)(?:\s*[-–—:]\s*|\s+)(?:n[º°.]?\s*)?(\d{1,6}[a-z]?)$/i);
    if (trailNum && !/^\d+$/.test(trailNum[1].trim())) {
      working = trailNum[1].trim();
      number = trailNum[2].trim();
    }
  }

  // Clean leftover separators
  const warName = working.replace(/^[-–—:|,;\s]+|[-–—:|,;\s]+$/g, '').replace(/\s+/g, ' ').trim();
  if (!warName) return null;

  return {
    number: number || '—',
    rank,
    warName,
    platoon,
    impedimentTagIds: Array.from(extraTagIds),
    sourceLine: line,
  };
}

/**
 * Parses rows (from CSV, TSV, Excel, or pasted text) into structured ImportedPersonnelDraft items.
 */
export function parseRowsToPersonnelDrafts(
  rows: string[][],
  options: ParseOptions
): ImportedPersonnelDraft[] {
  const nonEmptyRows = rows
    .map((r) => r.map((c) => String(c ?? '').trim()))
    .filter((r) => r.some((c) => c.length > 0));

  if (nonEmptyRows.length === 0) return [];

  // Check if first row is a header
  const firstRowRoles = nonEmptyRows[0].map((cell) => detectHeaderColumnRole(cell));
  const detectedHeaderCount = firstRowRoles.filter(Boolean).length;
  const hasHeader = detectedHeaderCount >= 2;

  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;
  const roleByIndex: Array<ColumnRole | null> = hasHeader ? firstRowRoles : [];

  const drafts: ImportedPersonnelDraft[] = [];

  dataRows.forEach((cells, rowIdx) => {
    const mergedTags = new Set<string>(options.defaultTagIds);
    let rank = options.defaultRank;
    let number = '';
    let warName = '';
    let fullName: string | undefined;
    let platoon = options.defaultPlatoon;
    let initialLastBrancaDate: string | undefined;
    let initialLastVermelhaDate: string | undefined;

    if (hasHeader) {
      cells.forEach((val, idx) => {
        if (!val) return;
        const role = roleByIndex[idx];
        switch (role) {
          case 'rank':
            rank = matchRankCode(val, options.ranks, options.defaultRank);
            break;
          case 'number':
            number = val;
            break;
          case 'warName':
            warName = val;
            break;
          case 'fullName':
            fullName = val;
            break;
          case 'platoon':
            platoon = val;
            break;
          case 'tags':
            for (const tid of matchTagIds(val, options.tags)) mergedTags.add(tid);
            break;
          case 'initialBranca':
            initialLastBrancaDate = normalizeImportDate(val);
            break;
          case 'initialVermelha':
            initialLastVermelhaDate = normalizeImportDate(val);
            break;
          default:
            break;
        }
      });
      if (!warName && fullName) {
        warName = fullName.split(/\s+/)[0] || fullName;
      }
    } else if (cells.length === 1) {
      const parsed = parseFreeformLine(cells[0], options);
      if (parsed) {
        drafts.push({
          ...parsed,
          tempId: `imp-${Date.now()}-${rowIdx}-${Math.random().toString(36).slice(2, 6)}`,
        });
      }
      return;
    } else {
      // Heuristic mapping when no header is present
      // Common layouts:
      // 2 cols: [Numero, Nome] OR [Grad, Nome] OR [Nome, Pelotao]
      // 3 cols: [Grad, Numero, Nome] OR [Numero, Nome, Pelotao]
      // 4+ cols: [Grad, Numero, Nome, Pelotao, Etiquetas?, UltBranca?, UltVermelha?]
      //       OR [Numero, Nome, Pelotao, Etiquetas?]
      const isRankCell = (c: string) =>
        matchRankCode(c, options.ranks, '__NO_MATCH__') !== '__NO_MATCH__';
      const isNumCell = (c: string) => /^(?:n[º°.]?\s*)?\d{1,6}[a-z]?$/i.test(c.trim());

      const used = new Set<number>();

      // Detect dates at the end if any
      const dateIndices: number[] = [];
      cells.forEach((c, i) => {
        if (normalizeImportDate(c)) dateIndices.push(i);
      });
      if (dateIndices.length >= 1) {
        initialLastBrancaDate = normalizeImportDate(cells[dateIndices[0]]);
        used.add(dateIndices[0]);
      }
      if (dateIndices.length >= 2) {
        initialLastVermelhaDate = normalizeImportDate(cells[dateIndices[1]]);
        used.add(dateIndices[1]);
      }

      // Detect rank cell in first 2 columns
      for (let i = 0; i < Math.min(2, cells.length); i++) {
        if (!used.has(i) && cells[i] && isRankCell(cells[i])) {
          rank = matchRankCode(cells[i], options.ranks, options.defaultRank);
          used.add(i);
          break;
        }
      }

      // Detect number cell in first 3 columns
      for (let i = 0; i < Math.min(3, cells.length); i++) {
        if (!used.has(i) && cells[i] && isNumCell(cells[i])) {
          number = cells[i].replace(/^n[º°.]?\s*/i, '').trim();
          used.add(i);
          break;
        }
      }

      // Remaining non-empty cells in order: warName, platoon, tags, fullName
      const remaining = cells
        .map((val, idx) => ({ val, idx }))
        .filter((item) => !used.has(item.idx) && item.val.length > 0);

      if (remaining.length >= 1) {
        warName = remaining[0].val;
      }
      if (remaining.length >= 2) {
        // Check if second remaining cell is actually tags
        const tagMatches = matchTagIds(remaining[1].val, options.tags);
        if (tagMatches.length > 0 && remaining.length === 2) {
          for (const tid of tagMatches) mergedTags.add(tid);
        } else {
          platoon = remaining[1].val;
        }
      }
      if (remaining.length >= 3) {
        const tagMatches = matchTagIds(remaining[2].val, options.tags);
        if (tagMatches.length > 0) {
          for (const tid of tagMatches) mergedTags.add(tid);
        } else {
          fullName = remaining[2].val;
        }
      }
      if (remaining.length >= 4) {
        const tagMatches = matchTagIds(remaining[3].val, options.tags);
        for (const tid of tagMatches) mergedTags.add(tid);
      }
    }

    if (!warName.trim()) return;

    drafts.push({
      tempId: `imp-${Date.now()}-${rowIdx}-${Math.random().toString(36).slice(2, 6)}`,
      number: number.trim() || '—',
      rank,
      warName: warName.trim(),
      fullName: fullName?.trim() || undefined,
      platoon: platoon.trim() || options.defaultPlatoon || 'SU',
      impedimentTagIds: Array.from(mergedTags),
      initialLastBrancaDate,
      initialLastVermelhaDate,
      sourceLine: cells.join(' | '),
    });
  });

  return drafts;
}

/**
 * Parses pasted text (from Excel, Google Sheets, WhatsApp, CSV, or plain list) into drafts.
 */
export function parsePersonnelText(rawText: string, options: ParseOptions): ImportedPersonnelDraft[] {
  const cleaned = rawText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const delimiter = detectDelimiter(lines);
  if (delimiter) {
    const rows = lines.map((line) => splitDelimitedLine(line, delimiter));
    return parseRowsToPersonnelDrafts(rows, options);
  }

  // Freeform line-by-line parsing
  const drafts: ImportedPersonnelDraft[] = [];
  lines.forEach((line, idx) => {
    const parsed = parseFreeformLine(line, options);
    if (parsed) {
      drafts.push({
        ...parsed,
        tempId: `imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      });
    }
  });
  return drafts;
}

/**
 * Converts an ImportedPersonnelDraft into a full Personnel object, automatically
 * setting status='inapto' when any assigned tag blocks all services.
 */
export function draftToPersonnel(
  draft: ImportedPersonnelDraft,
  tags: ImpedimentTag[]
): Personnel {
  const tagMap = new Map(tags.map((t) => [t.id, t]));
  const hasTotalBlock = draft.impedimentTagIds.some((tid) => {
    const tag = tagMap.get(tid);
    return tag && tag.scope !== 'custom_posts';
  });
  const status: ReadinessStatus = hasTotalBlock ? 'inapto' : 'apto';

  return {
    id: `mil-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    number: draft.number.trim() || '—',
    rank: draft.rank,
    warName: draft.warName.trim(),
    fullName: draft.fullName?.trim() || undefined,
    platoon: draft.platoon.trim() || 'SU',
    status,
    impedimentTagIds: [...draft.impedimentTagIds],
    initialLastBrancaDate: draft.initialLastBrancaDate || undefined,
    initialLastVermelhaDate: draft.initialLastVermelhaDate || undefined,
    active: true,
  };
}

/**
 * Merges incoming personnel into existing personnel according to the duplicate strategy.
 */
export function mergeImportedPersonnel(
  existing: Personnel[],
  incoming: Personnel[],
  strategy: BulkImportStrategy,
  tags: ImpedimentTag[]
): { nextPersonnel: Personnel[]; result: BulkImportResult } {
  const next = [...existing];
  const tagMap = new Map(tags.map((t) => [t.id, t]));
  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const candidate of incoming) {
    const dup = strategy === 'add_all' ? undefined : findDuplicatePersonnel(candidate, next);

    if (!dup) {
      next.push(candidate);
      added++;
      continue;
    }

    if (strategy === 'skip_duplicates') {
      skipped++;
      continue;
    }

    // strategy === 'update_duplicates': preserve existing id so roster history remains linked
    const mergedTagIds =
      candidate.impedimentTagIds.length > 0
        ? Array.from(new Set([...dup.impedimentTagIds, ...candidate.impedimentTagIds]))
        : dup.impedimentTagIds;

    const hasTotalBlock = mergedTagIds.some((tid) => {
      const t = tagMap.get(tid);
      return t && t.scope !== 'custom_posts';
    });

    const idx = next.findIndex((p) => p.id === dup.id);
    if (idx >= 0) {
      next[idx] = {
        ...dup,
        number: candidate.number !== '—' ? candidate.number : dup.number,
        rank: candidate.rank || dup.rank,
        warName: candidate.warName || dup.warName,
        fullName: candidate.fullName || dup.fullName,
        platoon: candidate.platoon || dup.platoon,
        impedimentTagIds: mergedTagIds,
        status: hasTotalBlock ? 'inapto' : dup.status,
        initialLastBrancaDate: candidate.initialLastBrancaDate || dup.initialLastBrancaDate,
        initialLastVermelhaDate: candidate.initialLastVermelhaDate || dup.initialLastVermelhaDate,
      };
      updated++;
    }
  }

  return {
    nextPersonnel: next,
    result: { added, updated, skipped },
  };
}

/**
 * Downloads a PT-BR Excel-ready CSV template (UTF-8 BOM + semicolon separator).
 */
export function downloadPersonnelCsvTemplate(ranks: RankOption[], tags: ImpedimentTag[]): void {
  const sampleRank = ranks[0]?.code || 'Sd EV';
  const sampleTag1 = tags.find((t) => t.scope === 'custom_posts')?.label || tags[0]?.label || '';
  const sampleTag2 = tags.find((t) => t.scope !== 'custom_posts')?.label || '';

  const rows = [
    [
      'Grad',
      'Numero',
      'Nome de Guerra',
      'Pelotao',
      'Nome Completo',
      'Etiquetas',
      'Ult Branca',
      'Ult Vermelha',
    ],
    [
      sampleRank,
      '101',
      'SILVA',
      '1º Pel',
      'João Pedro Silva',
      sampleTag1,
      '15/11/2026',
      '08/11/2026',
    ],
    [
      sampleRank,
      '102',
      'OLIVEIRA',
      '2º Pel',
      'Maria Eduarda Oliveira',
      sampleTag2,
      '',
      '',
    ],
  ];

  const csvContent =
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((cell) => {
            const str = String(cell ?? '');
            return /[;"\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
          })
          .join(';')
      )
      .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'modelo-efetivo-sargenteacao.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Zero-dependency browser XLSX parser using native DecompressionStream('deflate-raw') + DOMParser.
 * Supports standard Excel .xlsx workbooks (reads the first worksheet + sharedStrings).
 */
async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error(
      'Seu navegador não suporta leitura direta de .xlsx. Salve a planilha como CSV (.csv) e importe novamente.'
    );
  }
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

async function unzipXlsxEntries(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Arquivo .xlsx inválido ou corrompido.');
  }

  const cdCount = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map<string, string>();

  let ptr = cdOffset;
  for (let i = 0; i < cdCount; i++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;

    const method = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const fileName = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    // Only extract the XML files we actually need
    const isNeeded =
      fileName === 'xl/sharedStrings.xml' ||
      fileName === 'xl/worksheets/sheet1.xml' ||
      /^xl\/worksheets\/sheet\d+\.xml$/i.test(fileName);

    if (!isNeeded) continue;

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compressedSize);

    let fileBytes: Uint8Array;
    if (method === 0) {
      fileBytes = rawSlice;
    } else if (method === 8) {
      fileBytes = await inflateRawBytes(rawSlice);
    } else {
      continue;
    }
    entries.set(fileName, decoder.decode(fileBytes));
  }

  return entries;
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function excelSerialToIsoDate(serial: number): string | null {
  // Valid Excel serial dates between 2000-01-01 (36526) and 2100-01-01 (73051)
  if (!Number.isFinite(serial) || serial < 36526 || serial > 73051) return null;
  const utcDays = Math.floor(serial - 25569);
  const date = new Date(utcDays * 86400 * 1000);
  if (Number.isNaN(date.getTime())) return null;
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function parseXlsxFileToRows(file: File): Promise<string[][]> {
  const buffer = await file.arrayBuffer();
  const entries = await unzipXlsxEntries(buffer);

  const parser = new DOMParser();

  // Parse shared strings
  const sharedStrings: string[] = [];
  const sharedXml = entries.get('xl/sharedStrings.xml');
  if (sharedXml) {
    const doc = parser.parseFromString(sharedXml, 'application/xml');
    const siNodes = doc.getElementsByTagName('si');
    for (let i = 0; i < siNodes.length; i++) {
      const tNodes = siNodes[i].getElementsByTagName('t');
      let text = '';
      for (let j = 0; j < tNodes.length; j++) {
        text += tNodes[j].textContent || '';
      }
      sharedStrings.push(text);
    }
  }

  // Pick first worksheet
  const sheetXml =
    entries.get('xl/worksheets/sheet1.xml') ||
    Array.from(entries.entries())
      .filter(([name]) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
      .sort(([a], [b]) => a.localeCompare(b))[0]?.[1];

  if (!sheetXml) {
    throw new Error('Nenhuma planilha encontrada dentro do arquivo .xlsx.');
  }

  const sheetDoc = parser.parseFromString(sheetXml, 'application/xml');
  const rowNodes = sheetDoc.getElementsByTagName('row');
  const rows: string[][] = [];

  for (let r = 0; r < rowNodes.length; r++) {
    const cellNodes = rowNodes[r].getElementsByTagName('c');
    const rowValues: string[] = [];

    for (let c = 0; c < cellNodes.length; c++) {
      const cell = cellNodes[c];
      const ref = cell.getAttribute('r') || '';
      const colIdx = ref ? colRefToIndex(ref) : c;
      const cellType = cell.getAttribute('t');

      let value = '';
      if (cellType === 's') {
        const vText = cell.getElementsByTagName('v')[0]?.textContent;
        const idx = vText ? parseInt(vText, 10) : -1;
        value = idx >= 0 ? sharedStrings[idx] ?? '' : '';
      } else if (cellType === 'inlineStr') {
        const tNodes = cell.getElementsByTagName('t');
        for (let k = 0; k < tNodes.length; k++) {
          value += tNodes[k].textContent || '';
        }
      } else {
        value = cell.getElementsByTagName('v')[0]?.textContent || '';
        // If column header later detects a date column, also keep ISO if looks like Excel serial in col >= 6
        if (colIdx >= 6 && /^\d{5}(?:\.\d+)?$/.test(value)) {
          const asDate = excelSerialToIsoDate(parseFloat(value));
          if (asDate) value = asDate;
        }
      }

      while (rowValues.length < colIdx) rowValues.push('');
      rowValues[colIdx] = value.trim();
    }

    if (rowValues.some((v) => v.length > 0)) {
      rows.push(rowValues);
    }
  }

  return rows;
}

/**
 * Reads a CSV, TSV, TXT, or XLSX file and parses personnel drafts.
 */
export async function parseSpreadsheetFile(
  file: File,
  options: ParseOptions
): Promise<ImportedPersonnelDraft[]> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.xlsx')) {
    const rows = await parseXlsxFileToRows(file);
    return parseRowsToPersonnelDrafts(rows, options);
  }

  if (lowerName.endsWith('.xls')) {
    throw new Error(
      'Arquivos .xls antigos (Excel 97-2003) não são suportados diretamente. Salve como .xlsx ou .csv no Excel.'
    );
  }

  // Text-based (.csv, .tsv, .txt): try UTF-8 first, fallback to ISO-8859-1 if replacement chars appear
  const buffer = await file.arrayBuffer();
  let text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  if (text.includes('\uFFFD')) {
    text = new TextDecoder('iso-8859-1').decode(buffer);
  }
  return parsePersonnelText(text, options);
}
