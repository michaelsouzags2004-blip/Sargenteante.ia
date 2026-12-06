import { GoogleGenAI } from '@google/genai';
import { ImpedimentTag, RankOption } from '../types/roster';
import {
  ImportedPersonnelDraft,
  matchRankCode,
  matchTagIds,
  normalizeImportDate,
} from './personnelImport';

const GEMINI_KEY_STORAGE = 'sargenteacao_gemini_api_key';

export function getStoredGeminiApiKey(): string {
  try {
    const saved = window.localStorage.getItem(GEMINI_KEY_STORAGE)?.trim();
    if (saved) return saved;
  } catch {
    // Ignore storage read errors
  }
  const envKey = (import.meta.env?.VITE_GEMINI_API_KEY as string | undefined)?.trim();
  return envKey || '';
}

export function setStoredGeminiApiKey(apiKey: string): void {
  try {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      window.localStorage.removeItem(GEMINI_KEY_STORAGE);
    } else {
      window.localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    }
  } catch {
    // Ignore storage write errors
  }
}

export interface AiExtractInput {
  apiKey: string;
  text?: string;
  file?: File | null;
  ranks: RankOption[];
  tags: ImpedimentTag[];
  defaultRank: string;
  defaultPlatoon: string;
  defaultTagIds: string[];
}

interface RawAiPersonnelItem {
  number?: string;
  rank?: string;
  warName?: string;
  fullName?: string;
  platoon?: string;
  tags?: string[];
  initialLastBrancaDate?: string;
  initialLastVermelhaDate?: string;
}

const PERSONNEL_EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    personnel: {
      type: 'array',
      description: 'Lista de militares extraídos do texto, imagem ou documento PDF.',
      items: {
        type: 'object',
        properties: {
          number: {
            type: 'string',
            description: 'Número de identificação/antiguidade do militar (ex.: "204", "1105"). Deixe vazio se não houver.',
          },
          rank: {
            type: 'string',
            description: 'Posto ou graduação do militar (use um dos códigos fornecidos na lista de graduações).',
          },
          warName: {
            type: 'string',
            description: 'Nome de guerra do militar (obrigatório).',
          },
          fullName: {
            type: 'string',
            description: 'Nome completo, se constar no documento.',
          },
          platoon: {
            type: 'string',
            description: 'Pelotão, fração, arma/quadro ou subunidade (ex.: "1º Pel", "2º Pel", "C BAS").',
          },
          tags: {
            type: 'array',
            items: { type: 'string' },
            description: 'Etiquetas de impedimento ou segmento identificadas que correspondam às etiquetas configuradas.',
          },
          initialLastBrancaDate: {
            type: 'string',
            description: 'Data do último serviço na Escala Branca no formato YYYY-MM-DD, se informada.',
          },
          initialLastVermelhaDate: {
            type: 'string',
            description: 'Data do último serviço na Escala Vermelha no formato YYYY-MM-DD, se informada.',
          },
        },
        required: ['warName'],
      },
    },
  },
  required: ['personnel'],
};

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

function extractOutputText(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const obj = interaction as {
    output_text?: string | null;
    steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  };

  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text.trim();
  }

  if (Array.isArray(obj.steps)) {
    const chunks: string[] = [];
    for (const step of obj.steps) {
      if (step.type === 'model_output' && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part.type === 'text' && typeof part.text === 'string') {
            chunks.push(part.text);
          }
        }
      }
    }
    return chunks.join('\n').trim();
  }

  return '';
}

export async function extractPersonnelWithAI(
  params: AiExtractInput
): Promise<ImportedPersonnelDraft[]> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    throw new Error('Informe sua chave de API do Google Gemini para usar a extração por IA.');
  }

  const trimmedText = (params.text || '').trim();
  const file = params.file || null;

  if (!trimmedText && !file) {
    throw new Error('Cole um texto ou envie uma foto/PDF para extrair o efetivo.');
  }

  if (file && file.size > 18 * 1024 * 1024) {
    throw new Error('Arquivo muito grande (máximo recomendado: 18 MB).');
  }

  const rankList = params.ranks.map((r) => `${r.code} (${r.label})`).join(', ');
  const tagList = params.tags
    .map((t) => `${t.label}${t.description ? `: ${t.description}` : ''}`)
    .join(' | ');

  const systemInstruction = [
    'Você é um assistente de sargenteação militar especializado em extrair relações nominais de efetivo.',
    'Extraia TODOS os militares encontrados no texto, imagem ou PDF fornecido e retorne exclusivamente JSON válido conforme o schema.',
    `Graduações configuradas no app: ${rankList}. Prefira exatamente esses códigos quando reconhecer a graduação; se não constar, use "${params.defaultRank}".`,
    `Pelotão/Fração padrão caso não conste: "${params.defaultPlatoon}".`,
    `Etiquetas configuradas no app: ${tagList || 'Nenhuma'}. Associe apenas etiquetas compatíveis que estejam claramente indicadas no material (por exemplo: baixado, dispensa médica, LE, curso, segmento feminino/masculino, CNA).`,
    'Preserve acentos e grafia correta dos nomes de guerra. Não invente militares nem dados inexistentes.',
  ].join('\n');

  const inputBlocks: Array<Record<string, unknown>> = [];

  if (file) {
    const base64Data = await fileToBase64(file);
    const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');

    if (mimeType === 'application/pdf') {
      inputBlocks.push({
        type: 'document',
        data: base64Data,
        mime_type: 'application/pdf',
      });
    } else if (mimeType.startsWith('image/')) {
      inputBlocks.push({
        type: 'image',
        data: base64Data,
        mime_type: mimeType,
      });
    } else {
      throw new Error('Formato não suportado para IA. Envie uma imagem (JPG, PNG, WEBP) ou PDF.');
    }
  }

  const promptText = trimmedText
    ? `Extraia todos os militares da relação abaixo (e do arquivo anexo, se houver):\n\n${trimmedText}`
    : 'Extraia todos os militares presentes na imagem ou documento PDF anexo.';

  inputBlocks.push({ type: 'text', text: promptText });

  const ai = new GoogleGenAI({ apiKey });
  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction: systemInstruction,
    input: inputBlocks as Parameters<typeof ai.interactions.create>[0]['input'],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: PERSONNEL_EXTRACTION_SCHEMA,
    },
    store: false,
  });

  const rawOutput = extractOutputText(interaction);
  if (!rawOutput) {
    throw new Error('A IA não retornou dados estruturados. Tente novamente com um recorte mais nítido.');
  }

  let parsedJson: { personnel?: RawAiPersonnelItem[] };
  try {
    const cleanJson = rawOutput.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    parsedJson = JSON.parse(cleanJson) as { personnel?: RawAiPersonnelItem[] };
  } catch {
    throw new Error('Não foi possível interpretar a resposta JSON da IA. Tente novamente.');
  }

  const items = Array.isArray(parsedJson.personnel) ? parsedJson.personnel : [];
  if (items.length === 0) {
    throw new Error('Nenhum militar foi identificado no conteúdo enviado.');
  }

  return items
    .filter((item) => Boolean(item.warName && item.warName.trim()))
    .map((item, idx) => {
      const mergedTags = new Set<string>(params.defaultTagIds);
      for (const tid of matchTagIds(item.tags, params.tags)) {
        mergedTags.add(tid);
      }

      return {
        tempId: `ai-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        number: (item.number || '').trim() || '—',
        rank: matchRankCode(item.rank, params.ranks, params.defaultRank),
        warName: (item.warName || '').trim(),
        fullName: item.fullName?.trim() || undefined,
        platoon: (item.platoon || '').trim() || params.defaultPlatoon || 'SU',
        impedimentTagIds: Array.from(mergedTags),
        initialLastBrancaDate: normalizeImportDate(item.initialLastBrancaDate),
        initialLastVermelhaDate: normalizeImportDate(item.initialLastVermelhaDate),
      };
    });
}
