import {
  AppData,
  DEFAULT_ADITAMENTO_CONFIG,
  DEFAULT_HOLIDAYS,
  DEFAULT_RANKS,
  ImpedimentTag,
  Personnel,
  PostTemplate,
} from '../types/roster';

export const DEFAULT_IMPEDIMENT_TAGS: ImpedimentTag[] = [
  {
    id: 'tag-baixado',
    label: 'BAIXADO',
    description: 'Baixa médica hospitalar ou domiciliar; inapto temporário total.',
    tone: 'crimson',
    isDefault: true,
    scope: 'all_blocked',
  },
  {
    id: 'tag-dispensa-medica',
    label: 'DISPENSA MÉDICA',
    description: 'Atestado médico com dispensa de esforço físico e formaturas.',
    tone: 'amber',
    isDefault: true,
    scope: 'custom_posts',
    blockedPostNames: [
      'Sentinela 1 (Portão das Armas)',
      'Sentinela 2 (Reserva de Armas)',
      'Sentinela 3 (Pátio de Viaturas)',
      'Comandante da Guarda',
      'Cabo da Guarda',
      'Plantão da Companhia',
    ],
  },
  {
    id: 'tag-le',
    label: 'LE',
    description: 'Afastamento total.',
    tone: 'indigo',
    isDefault: true,
    scope: 'all_blocked',
  },
  {
    id: 'tag-restricao-b1',
    label: 'RESTRIÇÃO B1 (SEM ESFORÇO)',
    description: 'Apto apenas para serviços burocráticos ou sentados (sem porte de fuzil ou marcha).',
    tone: 'amber',
    isDefault: true,
    scope: 'custom_posts',
    blockedPostNames: [
      'Sentinela 1 (Portão das Armas)',
      'Sentinela 2 (Reserva de Armas)',
      'Sentinela 3 (Pátio de Viaturas)',
      'Comandante da Guarda',
      'Cabo da Guarda',
    ],
  },
  {
    id: 'tag-turma-cmd',
    label: 'TURMA CMD',
    description: 'Turma de comando da cia/pelotões.',
    tone: 'teal',
    isDefault: true,
    scope: 'all_blocked',
  },
  {
    id: 'tag-curso',
    label: 'CURSO',
    description: 'Matriculado em estágio técnico ou curso de especialização militar.',
    tone: 'teal',
    isDefault: true,
    scope: 'all_blocked',
  },
  {
    id: 'tag-seg-fem',
    label: 'SEG FEM',
    description: 'Cadetes do sexo feminino.',
    tone: 'pink',
    isDefault: true,
    scope: 'custom_posts',
    blockedPostNames: [
      'CB DIA SEF',
      'CB DIA 3º CP II',
      'CB DIA SU',
      'PLANTÕES SU',
      'PLANTÕES 3º CP II',
      'PLANTÕES 2⁰ CP I',
      'PERMANÊNCIA LARANJEIRAS',
    ],
  },
  {
    id: 'tag-seg-masc',
    label: 'SEG MASC',
    description: 'Cadetes do sexo masculino.',
    tone: 'olive',
    isDefault: true,
    scope: 'custom_posts',
    blockedPostNames: ['PERMANÊNCIA LARANJEIRA FEM', 'PERMANÊNCIA ALA FEM'],
  },
  {
    id: 'tag-cna',
    label: 'CNA',
    description: 'Cadete de nações amigas.',
    tone: 'slate',
    isDefault: true,
    scope: 'custom_posts',
    blockedPostNames: [
      'CB DIA SEF',
      'CB DIA 3º CP II',
      'CB DIA SU',
      'PERMANÊNCIA LARANJEIRA FEM',
      'PERMANÊNCIA ALA FEM',
    ],
  },
];

export const DEFAULT_POST_TEMPLATES: PostTemplate[] = [
  {
    id: 'post-cb-dia-su',
    name: 'CB DIA SU',
    allowedRanks: ['Cad 1º'],
    defaultBrancaSlots: 1,
    defaultVermelhaSlots: 1,
    description: 'Cabo de Dia da Subunidade (1 vaga padrão).',
  },
  {
    id: 'post-plantoes-su',
    name: 'PLANTÕES SU',
    allowedRanks: ['Cad 1º'],
    defaultBrancaSlots: 3,
    defaultVermelhaSlots: 3,
    description: 'Plantões da Companhia (3 vagas padrão).',
  },
  {
    id: 'post-sgt-dia-su',
    name: 'SGT DIA SU',
    allowedRanks: ['Cad 1º'],
    defaultBrancaSlots: 0,
    defaultVermelhaSlots: 0,
    description: 'Sargento de Dia da Subunidade (adicionar quando necessário).',
  },
  {
    id: 'post-cb-dia-sef',
    name: 'CB DIA SEF',
    allowedRanks: ['Cad 1º'],
    defaultBrancaSlots: 0,
    defaultVermelhaSlots: 0,
  },
  {
    id: 'post-cb-dia-3cp2',
    name: 'CB DIA 3º CP II',
    allowedRanks: ['Cad 1º'],
    defaultBrancaSlots: 0,
    defaultVermelhaSlots: 0,
  },
  {
    id: 'post-plantoes-3cp2',
    name: 'PLANTÕES 3º CP II',
    allowedRanks: ['Cad 1º'],
    defaultBrancaSlots: 0,
    defaultVermelhaSlots: 0,
  },
  {
    id: 'post-plantoes-2cp1',
    name: 'PLANTÕES 2⁰ CP I',
    allowedRanks: ['Cad 1º'],
    defaultBrancaSlots: 0,
    defaultVermelhaSlots: 0,
  },
  {
    id: 'post-perm-laranjeiras',
    name: 'PERMANÊNCIA LARANJEIRAS',
    allowedRanks: ['Cad 1º'],
    defaultBrancaSlots: 0,
    defaultVermelhaSlots: 0,
  },
  {
    id: 'post-perm-laranjeira-fem',
    name: 'PERMANÊNCIA LARANJEIRA FEM',
    allowedRanks: ['Cad 1º'],
    defaultBrancaSlots: 0,
    defaultVermelhaSlots: 0,
  },
  {
    id: 'post-perm-ala-fem',
    name: 'PERMANÊNCIA ALA FEM',
    allowedRanks: ['Cad 1º'],
    defaultBrancaSlots: 0,
    defaultVermelhaSlots: 0,
  },
];

const TAG_ID_BY_LABEL: Record<string, string> = Object.fromEntries(
  DEFAULT_IMPEDIMENT_TAGS.map((t) => [t.label.toUpperCase(), t.id])
);

const ALL_BLOCKED_TAG_IDS = new Set(
  DEFAULT_IMPEDIMENT_TAGS.filter((t) => t.scope !== 'custom_posts').map((t) => t.id)
);

// Efetivo oficial da 3ª Companhia – Águia Guerreira (86 Cadetes 1º Ano - C BAS)
// Formato: [numero, nomeDeGuerra, etiquetas[]]
const COMPANY_CADETS: Array<[string, string, string[]]> = [
  ['2101', 'SHAJAC', ['SEG MASC']],
  ['2200', 'FOUDA', ['CNA', 'SEG MASC']],
  ['2203', 'QUIVE', ['SEG MASC']],
  ['2207', 'IITA', ['CNA', 'SEG MASC']],
  ['8284', 'GARCIA', ['SEG MASC']],
  ['8331', 'MIKAEL', ['SEG MASC']],
  ['8424', 'LAURENTINO', ['SEG MASC']],
  ['8443', 'FRAGA', ['SEG MASC']],
  ['8580', 'GATTINI', ['SEG MASC']],
  ['8648', 'MARINHO', ['SEG MASC']],
  ['8689', 'BOÉZZIO', ['SEG MASC']],
  ['9013', "SANT'ANA", ['SEG MASC']],
  ['9024', 'CASTRO', ['SEG MASC']],
  ['9043', 'RAFAEL ARAUJO', ['SEG MASC']],
  ['9050', 'GUSTAVO GUILHERME', ['SEG MASC']],
  ['9079', 'RUIZ', ['SEG MASC']],
  ['9096', 'FONSECA', ['SEG MASC']],
  ['9118', 'FUCHS', ['SEG MASC']],
  ['9119', 'FUCHS', ['SEG MASC']],
  ['9129', 'MEDEIROS', ['SEG MASC', 'TURMA CMD']],
  ['9135', 'GONZALEZ', ['SEG MASC']],
  ['9147', 'M.ANHALT', ['SEG MASC']],
  ['9154', 'N. MAGALHAES', ['SEG MASC']],
  ['9184', 'GUILHERME FREITAS', ['SEG MASC']],
  ['9186', 'WERNER', ['SEG MASC']],
  ['9189', 'FERREIRA', ['SEG MASC']],
  ['9214', 'NEVES', ['SEG MASC']],
  ['9216', 'FARANI', ['SEG MASC']],
  ['9222', 'FATURI', ['SEG MASC']],
  ['9229', 'AMORIM', ['SEG MASC', 'BAIXADO']],
  ['9231', 'ZANCANARO', ['SEG MASC']],
  ['9250', 'DEDIEMES', ['SEG MASC']],
  ['9252', 'AZEVEDO', ['SEG MASC']],
  ['9268', 'DUTRA', ['SEG MASC']],
  ['9277', 'F.PEDRINI', ['SEG MASC']],
  ['9280', 'LASCH', ['SEG MASC']],
  ['9283', 'LÓ', ['SEG MASC']],
  ['9289', 'PIRES', ['SEG MASC']],
  ['9290', 'MENEGHETTI', ['SEG MASC']],
  ['9293', 'MACEDO', ['SEG MASC']],
  ['9306', 'JORGE DIAS', ['SEG MASC']],
  ['9307', 'WOLFSTEIN TRUPPEL', ['SEG MASC']],
  ['9321', 'REOLON', ['SEG MASC']],
  ['9355', 'CERQUEIRA', ['SEG MASC']],
  ['9367', 'CAPITULINO', ['SEG MASC']],
  ['9384', 'RAISON', ['SEG MASC']],
  ['9384B', 'VINÍCIUS CUNHA', ['SEG MASC']],
  ['9391', 'BRUM', ['SEG MASC']],
  ['9402', 'M FARIAS', ['SEG MASC']],
  ['9438', 'DÓREA', ['SEG MASC']],
  ['9473', 'CAVALCANTE', ['SEG MASC']],
  ['9482', 'CAIQUE ABREU', ['SEG MASC']],
  ['9484', 'ANTÔNIO', ['SEG MASC']],
  ['9491', 'SOUZA GOMES', ['SEG MASC']],
  ['9500', 'SOLANO', ['SEG MASC']],
  ['9519', 'VIDAL', ['SEG MASC']],
  ['9539', 'VICTOR HUGO', ['SEG MASC']],
  ['9541', 'BULZING', ['SEG MASC']],
  ['9551', 'ARTHUR ANDRADE', ['SEG MASC']],
  ['9571', 'DURLO', ['SEG MASC']],
  ['9572', 'CAIO HENRIQUE', ['SEG MASC']],
  ['9588', 'XIMENES', ['SEG MASC']],
  ['9591', 'LEVI ALVES', ['SEG MASC']],
  ['9592', 'MOACIR', ['SEG MASC']],
  ['9594', 'NAPOLEAO', ['SEG MASC']],
  ['9596', 'MOISÉS', ['SEG MASC']],
  ['9633', 'JOAO VICTOR', ['SEG MASC']],
  ['9652', 'MIGUEL OLIVEIRA', ['SEG MASC', 'BAIXADO']],
  ['9673', 'GARAROBA', ['SEG MASC', 'BAIXADO']],
  ['9674', 'RYAN', ['SEG MASC']],
  ['9694', 'RABELO', ['SEG MASC']],
  ['9734', 'DE DEUS', ['SEG MASC']],
  ['9746', 'NOGUEIRA', ['SEG MASC']],
  ['9748', 'CABRAL', ['SEG MASC']],
  ['9752', 'MARQUES', ['SEG MASC']],
  ['9754', 'ROBERTH ELIAS', ['SEG MASC']],
  ['9764', 'ABREU', ['SEG MASC']],
  ['9766', 'SANTIAGO', ['SEG MASC']],
  ['9773', 'PATRICK OLIVEIRA', ['SEG MASC', 'TURMA CMD']],
  ['9789', 'SUZUKI', ['SEG FEM']],
  ['9797', 'BEATRIZ MENEZES', ['SEG FEM', 'TURMA CMD']],
  ['9820', 'YASMIN', ['SEG FEM', 'LE']],
  ['9848', 'GOULART', ['SEG FEM']],
  ['9852', 'ESTER ALFAIA', ['SEG FEM']],
  ['9901', 'JULIANA', ['SEG FEM']],
  ['9902', 'NADINE', ['SEG FEM']],
];

export function createCadetPersonnel(): Personnel[] {
  return COMPANY_CADETS.map(([number, warName, tagLabels]) => {
    const tagIds = tagLabels
      .map((label) => TAG_ID_BY_LABEL[label.toUpperCase()])
      .filter((id): id is string => Boolean(id));
    const hasTotalBlock = tagIds.some((id) => ALL_BLOCKED_TAG_IDS.has(id));

    return {
      id: `cad-${number.toLowerCase()}`,
      number,
      rank: 'Cad 1º',
      warName,
      platoon: 'C BAS',
      status: hasTotalBlock ? 'inapto' : 'apto',
      impedimentTagIds: tagIds,
      active: true,
    };
  });
}

export function createEmptyAppData(): AppData {
  return {
    version: 4,
    config: {
      companyName: '3ª Companhia – Águia Guerreira',
      unitName: 'AMAN — Curso Básico',
      sargenteanteName: '',
      commanderName: 'Cap Rodrigo Ayres Chaves',
      defaultIntersticioHours: 48,
      ranks: DEFAULT_RANKS.map((r) => ({ ...r })),
      aditamento: { ...DEFAULT_ADITAMENTO_CONFIG },
      holidays: DEFAULT_HOLIDAYS.map((h) => ({ ...h })),
    },
    tags: DEFAULT_IMPEDIMENT_TAGS.map((t) => ({
      ...t,
      blockedPostNames: t.blockedPostNames ? [...t.blockedPostNames] : undefined,
    })),
    postTemplates: DEFAULT_POST_TEMPLATES.map((p) => ({
      ...p,
      allowedRanks: [...p.allowedRanks],
    })),
    personnel: [],
    rosters: [],
  };
}

export function createSeedAppData(): AppData {
  return {
    version: 4,
    config: {
      companyName: '3ª Companhia – Águia Guerreira',
      unitName: 'AMAN — Curso Básico',
      sargenteanteName: '',
      commanderName: 'Cap Rodrigo Ayres Chaves',
      defaultIntersticioHours: 48,
      ranks: [{ code: 'Cad 1º', label: 'Cadete 1º Ano', order: 1 }],
      aditamento: { ...DEFAULT_ADITAMENTO_CONFIG },
      holidays: DEFAULT_HOLIDAYS.map((h) => ({ ...h })),
    },
    tags: DEFAULT_IMPEDIMENT_TAGS.map((t) => ({
      ...t,
      blockedPostNames: t.blockedPostNames ? [...t.blockedPostNames] : undefined,
    })),
    postTemplates: DEFAULT_POST_TEMPLATES.map((p) => ({
      ...p,
      allowedRanks: [...p.allowedRanks],
    })),
    personnel: createCadetPersonnel(),
    rosters: [],
  };
}
