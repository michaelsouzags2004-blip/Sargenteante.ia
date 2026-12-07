import { useCallback, useEffect, useState } from 'react';
import { createCadetPersonnel, createEmptyAppData, createSeedAppData } from '../data/seedData';
import {
  AppData,
  CompanyConfig,
  DailyRoster,
  DEFAULT_RANKS,
  ImpedimentTag,
  Personnel,
  PostTemplate,
  RankOption,
} from '../types/roster';
import {
  BulkImportResult,
  BulkImportStrategy,
  mergeImportedPersonnel,
} from '../utils/personnelImport';

export type BulkPersonnelAction =
  | { type: 'add_tags'; tagIds: string[]; note?: string; returnDate?: string }
  | { type: 'remove_tags'; tagIds: string[] }
  | { type: 'set_apto' }
  | { type: 'set_platoon'; platoon: string }
  | { type: 'set_rank'; rank: string }
  | { type: 'delete' };

const STORAGE_KEY = 'sargenteacao_app_v1';

function resolveConfigRanks(rawConfig?: Partial<CompanyConfig>): RankOption[] {
  if (Array.isArray(rawConfig?.ranks) && rawConfig.ranks.length > 0) {
    return rawConfig.ranks;
  }
  const map = new Map<string, RankOption>();
  for (const r of DEFAULT_RANKS) map.set(r.code, { ...r });
  if (Array.isArray(rawConfig?.customRanks)) {
    for (const r of rawConfig.customRanks) map.set(r.code, { ...r });
  }
  return Array.from(map.values()).sort((a, b) => a.order - b.order);
}

function mapBadgeToTone(corBadge?: string): ImpedimentTag['tone'] {
  const s = (corBadge || '').toLowerCase();
  if (s.includes('rose') || s.includes('red')) return 'crimson';
  if (s.includes('pink')) return 'pink';
  if (s.includes('lime') || s.includes('green') || s.includes('emerald')) return 'olive';
  if (s.includes('amber') || s.includes('orange') || s.includes('yellow')) return 'amber';
  if (s.includes('teal') || s.includes('cyan')) return 'teal';
  if (s.includes('blue') || s.includes('indigo')) return 'indigo';
  return 'slate';
}

function loadInitialData(): AppData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedAppData();
    const parsed = JSON.parse(raw) as Partial<AppData>;
    if (!parsed || !Array.isArray(parsed.personnel) || !Array.isArray(parsed.rosters)) {
      return createSeedAppData();
    }

    const seed = createSeedAppData();

    // Migrate v1/v2/v3 local data to v4: implant updated 86 Cadetes, 9 tags with per-service rules,
    // exact tag assignments per cadet, and post templates from the user's backup data.
    if ((parsed.version ?? 1) < 4) {
      const oldPersonById = new Map(parsed.personnel.map((p) => [p.id, p]));
      const newPersonByKey = new Map<string, Personnel>();
      for (const p of seed.personnel) {
        newPersonByKey.set(`${p.number.toUpperCase()}|${p.warName.toUpperCase()}`, p);
        newPersonByKey.set(p.warName.toUpperCase(), p);
      }

      const migratedRosters = parsed.rosters.map((roster) => ({
        ...roster,
        posts: roster.posts.map((post) => ({
          ...post,
          slots: post.slots.map((slot) => {
            if (!slot.militaryId) return slot;
            const oldP = oldPersonById.get(slot.militaryId);
            if (!oldP) return slot;
            const matched =
              newPersonByKey.get(
                `${oldP.number.toUpperCase()}|${oldP.warName.toUpperCase()}`
              ) || newPersonByKey.get(oldP.warName.toUpperCase());
            return matched ? { ...slot, militaryId: matched.id } : slot;
          }),
        })),
      }));

      return {
        ...seed,
        version: 4,
        rosters: migratedRosters,
      };
    }

    return {
      version: 4,
      config: {
        ...seed.config,
        ...(parsed.config || {}),
        ranks: resolveConfigRanks(parsed.config),
        aditamento: {
          ...seed.config.aditamento!,
          ...(parsed.config?.aditamento || {}),
        },
        holidays: Array.isArray(parsed.config?.holidays)
          ? parsed.config.holidays
          : seed.config.holidays,
      },
      tags: Array.isArray(parsed.tags) && parsed.tags.length > 0 ? parsed.tags : seed.tags,
      postTemplates:
        Array.isArray(parsed.postTemplates) && parsed.postTemplates.length > 0
          ? parsed.postTemplates
          : seed.postTemplates,
      personnel: parsed.personnel,
      rosters: parsed.rosters,
    };
  } catch {
    return createSeedAppData();
  }
}

export function useSargenteacaoStore() {
  const [data, setData] = useState<AppData>(loadInitialData);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [data]);

  const upsertPersonnel = useCallback((person: Personnel) => {
    setData((prev) => {
      const exists = prev.personnel.some((p) => p.id === person.id);
      return {
        ...prev,
        personnel: exists
          ? prev.personnel.map((p) => (p.id === person.id ? person : p))
          : [...prev.personnel, person],
      };
    });
  }, []);

  const deletePersonnel = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      personnel: prev.personnel.filter((p) => p.id !== id),
    }));
  }, []);

  const updatePersonnelReadiness = useCallback(
    (
      id: string,
      status: 'apto' | 'inapto',
      impedimentTagIds: string[],
      impedimentNote?: string,
      returnDate?: string,
      impedimentStartDate?: string
    ) => {
      setData((prev) => {
        const tagMap = new Map(prev.tags.map((t) => [t.id, t]));
        const hasTotalBlock = impedimentTagIds.some((tid) => {
          const tag = tagMap.get(tid);
          return tag && tag.scope !== 'custom_posts';
        });
        const resolvedStatus: 'apto' | 'inapto' = hasTotalBlock ? 'inapto' : status;

        return {
          ...prev,
          personnel: prev.personnel.map((p) =>
            p.id === id
              ? {
                  ...p,
                  status: resolvedStatus,
                  impedimentTagIds,
                  impedimentNote: impedimentNote?.trim() || undefined,
                  impedimentStartDate:
                    resolvedStatus === 'inapto' ? impedimentStartDate || undefined : undefined,
                  returnDate: resolvedStatus === 'inapto' ? returnDate || undefined : undefined,
                }
              : p
          ),
        };
      });
    },
    []
  );

  const bulkImportPersonnel = useCallback(
    (incoming: Personnel[], strategy: BulkImportStrategy): BulkImportResult => {
      const preview = mergeImportedPersonnel(data.personnel, incoming, strategy, data.tags);
      setData((prev) => {
        const { nextPersonnel } = mergeImportedPersonnel(
          prev.personnel,
          incoming,
          strategy,
          prev.tags
        );
        return {
          ...prev,
          personnel: nextPersonnel,
        };
      });
      return preview.result;
    },
    [data.personnel, data.tags]
  );

  const bulkUpdatePersonnel = useCallback(
    (ids: string[], action: BulkPersonnelAction) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);

      setData((prev) => {
        if (action.type === 'delete') {
          return {
            ...prev,
            personnel: prev.personnel.filter((p) => !idSet.has(p.id)),
          };
        }

        const tagMap = new Map(prev.tags.map((t) => [t.id, t]));

        return {
          ...prev,
          personnel: prev.personnel.map((p) => {
            if (!idSet.has(p.id)) return p;

            switch (action.type) {
              case 'add_tags': {
                const nextTags = Array.from(new Set([...p.impedimentTagIds, ...action.tagIds]));
                const hasTotalBlock = nextTags.some((tid) => {
                  const tag = tagMap.get(tid);
                  return tag && tag.scope !== 'custom_posts';
                });
                const nextStatus = hasTotalBlock ? 'inapto' : p.status;
                return {
                  ...p,
                  status: nextStatus,
                  impedimentTagIds: nextTags,
                  impedimentNote:
                    action.note !== undefined && action.note.trim()
                      ? action.note.trim()
                      : p.impedimentNote,
                  returnDate:
                    nextStatus === 'inapto' && action.returnDate
                      ? action.returnDate
                      : p.returnDate,
                };
              }
              case 'remove_tags': {
                const removeSet = new Set(action.tagIds);
                const nextTags = p.impedimentTagIds.filter((tid) => !removeSet.has(tid));
                const hasTotalBlock = nextTags.some((tid) => {
                  const tag = tagMap.get(tid);
                  return tag && tag.scope !== 'custom_posts';
                });
                const nextStatus = hasTotalBlock ? 'inapto' : 'apto';
                return {
                  ...p,
                  status: nextStatus,
                  impedimentTagIds: nextTags,
                  impedimentStartDate: nextStatus === 'inapto' ? p.impedimentStartDate : undefined,
                  returnDate: nextStatus === 'inapto' ? p.returnDate : undefined,
                };
              }
              case 'set_apto': {
                const keptCustomTags = p.impedimentTagIds.filter((tid) => {
                  const tag = tagMap.get(tid);
                  return tag && tag.scope === 'custom_posts';
                });
                return {
                  ...p,
                  status: 'apto',
                  impedimentTagIds: keptCustomTags,
                  impedimentStartDate: undefined,
                  returnDate: undefined,
                };
              }
              case 'set_platoon': {
                const platoon = action.platoon.trim();
                return platoon ? { ...p, platoon } : p;
              }
              case 'set_rank': {
                return action.rank ? { ...p, rank: action.rank } : p;
              }
            }
          }),
        };
      });
    },
    []
  );

  const updatePersonnelInitialDates = useCallback(
    (
      id: string,
      dates: { initialLastBrancaDate?: string; initialLastVermelhaDate?: string }
    ) => {
      setData((prev) => ({
        ...prev,
        personnel: prev.personnel.map((p) =>
          p.id === id
            ? {
                ...p,
                initialLastBrancaDate:
                  dates.initialLastBrancaDate !== undefined
                    ? dates.initialLastBrancaDate || undefined
                    : p.initialLastBrancaDate,
                initialLastVermelhaDate:
                  dates.initialLastVermelhaDate !== undefined
                    ? dates.initialLastVermelhaDate || undefined
                    : p.initialLastVermelhaDate,
              }
            : p
        ),
      }));
    },
    []
  );

  const upsertTag = useCallback((tag: ImpedimentTag) => {
    setData((prev) => {
      const exists = prev.tags.some((t) => t.id === tag.id);
      const nextTags = exists
        ? prev.tags.map((t) => (t.id === tag.id ? tag : t))
        : [...prev.tags, tag];
      const nextTagMap = new Map(nextTags.map((t) => [t.id, t]));

      const nextPersonnel = prev.personnel.map((p) => {
        if (!p.impedimentTagIds.includes(tag.id)) return p;
        const hasTotalBlock = p.impedimentTagIds.some((tid) => {
          const found = nextTagMap.get(tid);
          return found && found.scope !== 'custom_posts';
        });
        if (hasTotalBlock && p.status !== 'inapto') {
          return { ...p, status: 'inapto' as const };
        }
        return p;
      });

      return {
        ...prev,
        tags: nextTags,
        personnel: nextPersonnel,
      };
    });
  }, []);

  const deleteTag = useCallback((tagId: string) => {
    setData((prev) => ({
      ...prev,
      tags: prev.tags.filter((t) => t.id !== tagId),
      personnel: prev.personnel.map((p) => ({
        ...p,
        impedimentTagIds: p.impedimentTagIds.filter((id) => id !== tagId),
      })),
    }));
  }, []);

  const upsertPostTemplate = useCallback((template: PostTemplate) => {
    setData((prev) => {
      const exists = prev.postTemplates.some((t) => t.id === template.id);
      return {
        ...prev,
        postTemplates: exists
          ? prev.postTemplates.map((t) => (t.id === template.id ? template : t))
          : [...prev.postTemplates, template],
      };
    });
  }, []);

  const deletePostTemplate = useCallback((templateId: string) => {
    setData((prev) => ({
      ...prev,
      postTemplates: prev.postTemplates.filter((t) => t.id !== templateId),
    }));
  }, []);

  const saveRoster = useCallback((roster: DailyRoster) => {
    setData((prev) => {
      const exists = prev.rosters.some((r) => r.date === roster.date);
      const nextRosters = exists
        ? prev.rosters.map((r) => (r.date === roster.date ? roster : r))
        : [...prev.rosters, roster];
      nextRosters.sort((a, b) => b.date.localeCompare(a.date));
      return {
        ...prev,
        rosters: nextRosters,
      };
    });
  }, []);

  const saveRostersBatch = useCallback((incoming: DailyRoster[]) => {
    if (incoming.length === 0) return;
    setData((prev) => {
      const byDate = new Map(prev.rosters.map((r) => [r.date, r]));
      for (const r of incoming) {
        byDate.set(r.date, r);
      }
      const nextRosters = Array.from(byDate.values()).sort((a, b) =>
        b.date.localeCompare(a.date)
      );
      return {
        ...prev,
        rosters: nextRosters,
      };
    });
  }, []);

  const deleteRoster = useCallback((date: string) => {
    setData((prev) => ({
      ...prev,
      rosters: prev.rosters.filter((r) => r.date !== date),
    }));
  }, []);

  const updateConfig = useCallback((partial: Partial<CompanyConfig>) => {
    setData((prev) => ({
      ...prev,
      config: { ...prev.config, ...partial },
    }));
  }, []);

  const markBackupExported = useCallback(() => {
    setData((prev) => ({
      ...prev,
      config: { ...prev.config, lastBackupAt: new Date().toISOString() },
    }));
  }, []);

  const importJsonData = useCallback((rawJson: string): { ok: boolean; error?: string } => {
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') {
        return { ok: false, error: 'Arquivo JSON inválido.' };
      }

      // Support external sis_escalas_backup format (efetivo + regras + postosDisponiveis)
      if (Array.isArray(parsed.efetivo)) {
        const seed = createSeedAppData();
        const rawRegras = Array.isArray(parsed.regras)
          ? (parsed.regras as Array<{
              nomeEtiqueta: string;
              descricao?: string;
              corBadge?: string;
              bloqueiaTodas?: boolean;
              bloqueiaFuncoes?: Record<string, boolean>;
            }>)
          : [];

        const importedTags: ImpedimentTag[] =
          rawRegras.length > 0
            ? rawRegras.map((r, i) => ({
                id: `tag-imp-${i}-${r.nomeEtiqueta.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
                label: r.nomeEtiqueta,
                description: r.descricao || undefined,
                tone: mapBadgeToTone(r.corBadge),
                scope: r.bloqueiaTodas === false ? 'custom_posts' : 'all_blocked',
                blockedPostNames:
                  r.bloqueiaTodas === false
                    ? Object.entries(r.bloqueiaFuncoes || {})
                        .filter(([, blocked]) => Boolean(blocked))
                        .map(([name]) => name)
                    : undefined,
              }))
            : seed.tags;

        const tagByLabel = new Map(importedTags.map((t) => [t.label.toUpperCase(), t]));

        const rawEfetivo = parsed.efetivo as Array<{
          numero: string;
          nomeDeGuerra: string;
          armaQuadroServico?: string;
          etiquetasAtuais?: string[];
          ativo?: boolean;
        }>;

        const importedPersonnel: Personnel[] = rawEfetivo.map((m) => {
          const matchedTags = (m.etiquetasAtuais || [])
            .map((lbl) => tagByLabel.get(lbl.toUpperCase()))
            .filter((t): t is ImpedimentTag => Boolean(t));
          const hasTotalBlock = matchedTags.some((t) => t.scope !== 'custom_posts');
          return {
            id: `cad-${String(m.numero).toLowerCase()}`,
            number: String(m.numero),
            rank: 'Cad 1º',
            warName: m.nomeDeGuerra,
            platoon: m.armaQuadroServico || 'C BAS',
            status: hasTotalBlock ? 'inapto' : 'apto',
            impedimentTagIds: matchedTags.map((t) => t.id),
            active: m.ativo !== false,
          };
        });

        setData((prev) => ({
          ...prev,
          version: 4,
          tags: importedTags,
          personnel: importedPersonnel,
        }));
        return { ok: true };
      }

      const appParsed = parsed as Partial<AppData>;
      if (!Array.isArray(appParsed.personnel) || !Array.isArray(appParsed.rosters)) {
        return { ok: false, error: 'Arquivo JSON inválido: estrutura de efetivo ou escalas ausente.' };
      }
      const base = createEmptyAppData();
      setData({
        version: 4,
        config: {
          ...base.config,
          ...(appParsed.config || {}),
          ranks: resolveConfigRanks(appParsed.config),
          aditamento: {
            ...base.config.aditamento!,
            ...(appParsed.config?.aditamento || {}),
          },
          holidays: Array.isArray(appParsed.config?.holidays)
            ? appParsed.config.holidays
            : base.config.holidays,
        },
        tags: Array.isArray(appParsed.tags) && appParsed.tags.length > 0 ? appParsed.tags : base.tags,
        postTemplates:
          Array.isArray(appParsed.postTemplates) && appParsed.postTemplates.length > 0
            ? appParsed.postTemplates
            : base.postTemplates,
        personnel: appParsed.personnel,
        rosters: appParsed.rosters,
      });
      return { ok: true };
    } catch {
      return { ok: false, error: 'Não foi possível ler o arquivo JSON. Verifique o formato.' };
    }
  }, []);

  const resetToEmpty = useCallback(() => {
    setData(createEmptyAppData());
  }, []);

  const resetToDemo = useCallback(() => {
    setData(createSeedAppData());
  }, []);

  return {
    data,
    upsertPersonnel,
    deletePersonnel,
    updatePersonnelReadiness,
    bulkImportPersonnel,
    bulkUpdatePersonnel,
    updatePersonnelInitialDates,
    upsertTag,
    deleteTag,
    upsertPostTemplate,
    deletePostTemplate,
    saveRoster,
    saveRostersBatch,
    deleteRoster,
    updateConfig,
    markBackupExported,
    importJsonData,
    resetToEmpty,
    resetToDemo,
  };
}
