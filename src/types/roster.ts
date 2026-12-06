export type ScaleType = 'branca' | 'vermelha';

export type ReadinessStatus = 'apto' | 'inapto';

export type TagTone = 'crimson' | 'amber' | 'slate' | 'teal' | 'indigo' | 'pink' | 'olive';

export interface RankOption {
  code: string;
  label: string;
  order: number; // Lower = more senior (ST=1 ... Sd EV=7)
}

export const DEFAULT_RANKS: RankOption[] = [
  { code: 'Cad 1º', label: 'Cadete 1º Ano', order: 1 },
  { code: 'ST', label: 'Subtenente', order: 2 },
  { code: '1º Sgt', label: '1º Sargento', order: 3 },
  { code: '2º Sgt', label: '2º Sargento', order: 4 },
  { code: '3º Sgt', label: '3º Sargento', order: 5 },
  { code: 'Cb', label: 'Cabo', order: 6 },
  { code: 'Sd EP', label: 'Soldado EP', order: 7 },
  { code: 'Sd EV', label: 'Soldado EV', order: 8 },
];

export type TagScope = 'all_blocked' | 'custom_posts';

export interface ImpedimentTag {
  id: string;
  label: string;
  description?: string;
  tone: TagTone;
  isDefault?: boolean;
  scope?: TagScope; // 'all_blocked' (default) or 'custom_posts'
  blockedPostNames?: string[]; // post names where personnel with this tag are INAPTO
}

export interface Personnel {
  id: string;
  number: string; // Número / Identificação numérica na SU
  rank: string; // e.g. '1º Sgt', 'Cb', 'Sd EP', 'Sd EV' or custom
  warName: string; // Nome de Guerra
  fullName?: string;
  platoon: string; // Pelotão / Fração (e.g. '1º Pel', '2º Pel', 'Pel Ap', 'Cmdo')
  status: ReadinessStatus;
  impedimentTagIds: string[];
  impedimentNote?: string;
  impedimentStartDate?: string; // YYYY-MM-DD optional start of scheduled impediment
  returnDate?: string; // YYYY-MM-DD optional expected return (auto-apto on/after this date)
  initialLastBrancaDate?: string; // Optional baseline for migration
  initialLastVermelhaDate?: string; // Optional baseline for migration
  active: boolean;
}

export interface PostTemplate {
  id: string;
  name: string;
  allowedRanks: string[];
  defaultBrancaSlots: number;
  defaultVermelhaSlots: number;
  description?: string;
}

export interface DailyRosterSlot {
  id: string;
  militaryId: string | null;
  manualOverride?: boolean;
  overrideReason?: string;
}

export interface DailyRosterPost {
  id: string;
  templateId?: string;
  name: string;
  allowedRanks: string[];
  slots: DailyRosterSlot[];
}

export interface DutySwapRecord {
  id: string;
  postName: string;
  originalMilitaryId: string;
  replacementMilitaryId: string;
  type: 'permuta' | 'substituicao';
  reason?: string;
  createdAt: string; // ISO timestamp
}

export interface DailyRoster {
  id: string;
  date: string; // YYYY-MM-DD
  scaleType: ScaleType;
  isHoliday: boolean;
  holidayName?: string;
  intersticioHours: number; // 0, 24, 48, 72, or custom hours
  posts: DailyRosterPost[];
  swaps?: DutySwapRecord[];
  notes?: string;
  aditamentoNumber?: string; // Ex.: "241/26"
  savedAt: string; // ISO timestamp
}

export interface HolidayEntry {
  id: string;
  date: string; // "MM-DD" when recurring=true, or "YYYY-MM-DD" for specific year
  name: string;
  recurring: boolean;
}

export const DEFAULT_HOLIDAYS: HolidayEntry[] = [
  { id: 'hol-01-01', date: '01-01', name: 'Confraternização Universal', recurring: true },
  { id: 'hol-04-21', date: '04-21', name: 'Tiradentes', recurring: true },
  { id: 'hol-05-01', date: '05-01', name: 'Dia do Trabalho', recurring: true },
  { id: 'hol-09-07', date: '09-07', name: 'Independência do Brasil', recurring: true },
  { id: 'hol-10-12', date: '10-12', name: 'Nossa Senhora Aparecida', recurring: true },
  { id: 'hol-11-02', date: '11-02', name: 'Finados', recurring: true },
  { id: 'hol-11-15', date: '11-15', name: 'Proclamação da República', recurring: true },
  { id: 'hol-11-20', date: '11-20', name: 'Dia da Consciência Negra', recurring: true },
  { id: 'hol-12-25', date: '12-25', name: 'Natal', recurring: true },
];

export interface AditamentoConfig {
  ministryLine: string;
  forceLine: string;
  omLine: string;
  omSubtitle: string;
  courseLine: string;
  companyLine?: string;
  locationLine: string;
  commanderFullName: string;
  commanderWarName: string;
  commanderRank: string;
  commanderRole: string;
  baseNumber: number;
  baseDate: string; // YYYY-MM-DD reference for automatic sequential numbering
  defaultParte2: string;
  defaultParte3: string;
  defaultParte4: string;
  customBrasaoDataUrl?: string;
}

export const DEFAULT_ADITAMENTO_CONFIG: AditamentoConfig = {
  ministryLine: 'MINISTÉRIO DA DEFESA',
  forceLine: 'EXÉRCITO BRASILEIRO',
  omLine: 'ACADEMIA MILITAR DAS AGULHAS NEGRAS',
  omSubtitle: '(Academia Real Militar/1811)',
  courseLine: 'Curso Básico',
  companyLine: '3ª Companhia – Águia Guerreira',
  locationLine: 'Quartel em Agulhas Negras, RJ,',
  commanderFullName: 'Rodrigo Ayres Chaves',
  commanderWarName: 'Ayres',
  commanderRank: 'Cap',
  commanderRole: 'Cmt 3ª Cia C Bas',
  baseNumber: 241,
  baseDate: '2026-11-08',
  defaultParte2: '- Sem alteração',
  defaultParte3: '- Sem alteração',
  defaultParte4: '- Sem alteração',
};

export interface CompanyConfig {
  companyName: string;
  unitName: string;
  sargenteanteName: string;
  commanderName: string;
  defaultIntersticioHours: number;
  ranks: RankOption[];
  customRanks?: RankOption[];
  aditamento?: AditamentoConfig;
  holidays?: HolidayEntry[];
  lastBackupAt?: string; // ISO timestamp of last JSON export
}

export interface AppData {
  version: number;
  config: CompanyConfig;
  tags: ImpedimentTag[];
  postTemplates: PostTemplate[];
  personnel: Personnel[];
  rosters: DailyRoster[];
}

export interface DutyRecord {
  rosterId: string;
  date: string;
  scaleType: ScaleType;
  postName: string;
  isHoliday: boolean;
  holidayName?: string;
}

export interface PersonnelMetrics {
  militaryId: string;
  lastBrancaDate: string | null;
  lastVermelhaDate: string | null;
  lastAnyDutyDate: string | null;
  closestDutyDate: string | null;
  folgaBrancaDays: number | null; // null = nunca serviu na branca (prioridade máxima)
  folgaVermelhaDays: number | null; // null = nunca serviu na vermelha (prioridade máxima)
  minRestHours: number | null; // null = sem serviço anterior/próximo registrado
  totalBranca: number;
  totalVermelha: number;
  totalDuties: number;
  postCounts: Record<string, number>;
  lastPostDates: Record<string, string>;
  history: DutyRecord[];
  isReturnDatePassed: boolean;
}

export interface CandidateEvaluation {
  person: Personnel;
  metrics: PersonnelMetrics;
  category: 'eligible' | 'intersticio_blocked' | 'inapto_blocked' | 'already_assigned';
  scaleFolgaDays: number | null; // folga na escala alvo (branca ou vermelha)
  lastScaleDate: string | null;
  assignedPostName?: string;
  restHoursAvailable: number | null;
  closestConflictDate: string | null;
  blockingTags?: ImpedimentTag[];
}

export type NavSection = 'dashboard' | 'builder' | 'personnel' | 'history' | 'settings';
