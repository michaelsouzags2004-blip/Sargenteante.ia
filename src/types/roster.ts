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
  returnDate?: string; // YYYY-MM-DD optional expected return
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

export interface DailyRoster {
  id: string;
  date: string; // YYYY-MM-DD
  scaleType: ScaleType;
  isHoliday: boolean;
  holidayName?: string;
  intersticioHours: number; // 0, 24, 48, 72, or custom hours
  posts: DailyRosterPost[];
  notes?: string;
  savedAt: string; // ISO timestamp
}

export interface CompanyConfig {
  companyName: string;
  unitName: string;
  sargenteanteName: string;
  commanderName: string;
  defaultIntersticioHours: number;
  ranks: RankOption[];
  customRanks?: RankOption[];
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
