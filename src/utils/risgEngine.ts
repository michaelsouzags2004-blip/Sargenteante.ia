import {
  CandidateEvaluation,
  DailyRoster,
  DailyRosterPost,
  DEFAULT_RANKS,
  DutyRecord,
  HolidayEntry,
  ImpedimentTag,
  Personnel,
  PersonnelMetrics,
  PostTemplate,
  RankOption,
  ScaleType,
} from '../types/roster';
import { addDaysISO, diffDays, findHolidayForDate, inferScaleType } from './date';

function normalizePostKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Returns true if the given impediment tag makes a soldier INAPTO for postName.
 */
export function isTagBlockingPost(tag: ImpedimentTag, postName: string): boolean {
  if (tag.scope !== 'custom_posts') {
    return true; // 'all_blocked' or legacy default blocks all services
  }
  const blocked = tag.blockedPostNames || [];
  const target = normalizePostKey(postName);
  return blocked.some((name) => normalizePostKey(name) === target);
}

/**
 * Checks whether a soldier's temporary impediment period (impedimentStartDate..returnDate)
 * is active on targetDate. Permanent per-post tags (scope === 'custom_posts') always apply.
 */
export function isTemporaryImpedimentActiveOnDate(
  person: Personnel,
  targetDate?: string
): boolean {
  if (!targetDate) return true;
  if (person.impedimentStartDate && targetDate < person.impedimentStartDate) {
    return false;
  }
  if (person.returnDate && targetDate >= person.returnDate) {
    return false;
  }
  return true;
}

/**
 * Checks whether a soldier is blocked from pulling a specific postName based on
 * all assigned tags (including per-service rules like SEG MASC, SEG FEM, CNA),
 * their overall readiness status, and optional scheduled impediment date window.
 */
export function getPersonPostEligibility(
  person: Personnel,
  postName: string,
  tags: ImpedimentTag[],
  targetDate?: string
): { blocked: boolean; blockingTags: ImpedimentTag[] } {
  const tagMap = new Map(tags.map((t) => [t.id, t]));
  const assignedTags = person.impedimentTagIds
    .map((id) => tagMap.get(id))
    .filter((t): t is ImpedimentTag => Boolean(t));

  const tempActive = isTemporaryImpedimentActiveOnDate(person, targetDate);

  const blockingTags = assignedTags.filter((tag) => {
    // Permanent per-post profile tags (SEG MASC, SEG FEM, CNA, etc.) always apply
    if (tag.scope === 'custom_posts') {
      return isTagBlockingPost(tag, postName);
    }
    // Total-block tags (BAIXADO, LE, CURSO, etc.) respect scheduled start/return dates
    return tempActive && isTagBlockingPost(tag, postName);
  });

  if (blockingTags.length > 0) {
    return { blocked: true, blockingTags };
  }

  // If marked inapto with no tags attached, block while temporary impediment is active
  if (person.status === 'inapto' && assignedTags.length === 0 && tempActive) {
    return { blocked: true, blockingTags: [] };
  }

  return { blocked: false, blockingTags: [] };
}

/**
 * Summarizes a soldier's readiness across all known post names:
 * - 'apto': eligible for all known services
 * - 'partial': has per-service tags that block some services while allowing others
 * - 'inapto': blocked for all services
 */
export function getPersonReadinessMode(
  person: Personnel,
  tags: ImpedimentTag[],
  knownPostNames: string[]
): { mode: 'apto' | 'partial' | 'inapto'; allowedPosts: string[]; blockedPosts: string[] } {
  const tagMap = new Map(tags.map((t) => [t.id, t]));
  const assignedTags = person.impedimentTagIds
    .map((id) => tagMap.get(id))
    .filter((t): t is ImpedimentTag => Boolean(t));

  if (
    assignedTags.some((t) => t.scope !== 'custom_posts') ||
    (person.status === 'inapto' && assignedTags.length === 0)
  ) {
    return { mode: 'inapto', allowedPosts: [], blockedPosts: knownPostNames };
  }

  if (assignedTags.length === 0) {
    return { mode: 'apto', allowedPosts: knownPostNames, blockedPosts: [] };
  }

  const allowedPosts: string[] = [];
  const blockedPosts: string[] = [];

  for (const postName of knownPostNames) {
    const isBlocked = assignedTags.some((tag) => isTagBlockingPost(tag, postName));
    if (isBlocked) blockedPosts.push(postName);
    else allowedPosts.push(postName);
  }

  if (blockedPosts.length === 0) {
    return { mode: 'apto', allowedPosts, blockedPosts };
  }

  if (allowedPosts.length > 0) {
    return { mode: 'partial', allowedPosts, blockedPosts };
  }

  return { mode: 'inapto', allowedPosts: [], blockedPosts };
}

export function getAllRanks(ranks?: RankOption[]): RankOption[] {
  const source = Array.isArray(ranks) && ranks.length > 0 ? ranks : DEFAULT_RANKS;
  return [...source].sort((a, b) => a.order - b.order);
}

export function getRankOrder(rankCode: string, ranks?: RankOption[]): number {
  const found = getAllRanks(ranks).find((r) => r.code === rankCode);
  return found ? found.order : 99;
}

/**
 * Computes full RISG metrics for every soldier relative to referenceDate.
 * If ignoreRosterDate is provided (e.g. when building/editing that exact day's roster),
 * duties saved on that specific date are excluded so the soldier doesn't conflict with themselves.
 */
export function computeAllMetrics(
  personnel: Personnel[],
  rosters: DailyRoster[],
  referenceDate: string,
  ignoreRosterDate?: string
): Record<string, PersonnelMetrics> {
  const historyByMilitary: Record<string, DutyRecord[]> = {};
  for (const p of personnel) {
    historyByMilitary[p.id] = [];
  }

  // Sort rosters chronologically descending for clean history
  const sortedRosters = [...rosters].sort((a, b) => b.date.localeCompare(a.date));

  for (const roster of sortedRosters) {
    if (ignoreRosterDate && roster.date === ignoreRosterDate) continue;

    for (const post of roster.posts) {
      for (const slot of post.slots) {
        if (!slot.militaryId) continue;
        if (!historyByMilitary[slot.militaryId]) {
          historyByMilitary[slot.militaryId] = [];
        }
        historyByMilitary[slot.militaryId].push({
          rosterId: roster.id,
          date: roster.date,
          scaleType: roster.scaleType,
          postName: post.name,
          isHoliday: roster.isHoliday,
          holidayName: roster.holidayName,
        });
      }
    }
  }

  const result: Record<string, PersonnelMetrics> = {};

  for (const person of personnel) {
    const allDuties = historyByMilitary[person.id] || [];
    const pastDuties = allDuties.filter((d) => d.date < referenceDate);

    let lastBrancaDate: string | null = person.initialLastBrancaDate && person.initialLastBrancaDate < referenceDate
      ? person.initialLastBrancaDate
      : null;
    let lastVermelhaDate: string | null = person.initialLastVermelhaDate && person.initialLastVermelhaDate < referenceDate
      ? person.initialLastVermelhaDate
      : null;
    let lastAnyDutyDate: string | null = lastBrancaDate;
    if (lastVermelhaDate && (!lastAnyDutyDate || lastVermelhaDate > lastAnyDutyDate)) {
      lastAnyDutyDate = lastVermelhaDate;
    }

    let totalBranca = 0;
    let totalVermelha = 0;
    const postCounts: Record<string, number> = {};
    const lastPostDates: Record<string, string> = {};

    for (const d of allDuties) {
      if (d.scaleType === 'branca') totalBranca += 1;
      if (d.scaleType === 'vermelha') totalVermelha += 1;

      postCounts[d.postName] = (postCounts[d.postName] || 0) + 1;
      if (!lastPostDates[d.postName] || d.date > lastPostDates[d.postName]) {
        lastPostDates[d.postName] = d.date;
      }
    }

    for (const d of pastDuties) {
      if (d.scaleType === 'branca') {
        if (!lastBrancaDate || d.date > lastBrancaDate) lastBrancaDate = d.date;
      } else {
        if (!lastVermelhaDate || d.date > lastVermelhaDate) lastVermelhaDate = d.date;
      }
      if (!lastAnyDutyDate || d.date > lastAnyDutyDate) {
        lastAnyDutyDate = d.date;
      }
    }

    // Calculate minimum rest hours against ALL duties (past and any already-scheduled future rosters)
    // and baseline dates, to strictly enforce interstício in both directions.
    let minRestHours: number | null = null;
    let closestDutyDate: string | null = null;

    const candidateConflictDates: string[] = allDuties.map((d) => d.date);
    if (person.initialLastBrancaDate) candidateConflictDates.push(person.initialLastBrancaDate);
    if (person.initialLastVermelhaDate) candidateConflictDates.push(person.initialLastVermelhaDate);

    for (const dDate of candidateConflictDates) {
      const daysApart = Math.abs(diffDays(referenceDate, dDate));
      const restHours = daysApart === 0 ? -24 : (daysApart - 1) * 24;
      if (minRestHours === null || restHours < minRestHours) {
        minRestHours = restHours;
        closestDutyDate = dDate;
      }
    }

    const folgaBrancaDays = lastBrancaDate ? diffDays(referenceDate, lastBrancaDate) : null;
    const folgaVermelhaDays = lastVermelhaDate ? diffDays(referenceDate, lastVermelhaDate) : null;

    const isReturnDatePassed =
      person.status === 'inapto' &&
      Boolean(person.returnDate) &&
      (person.returnDate as string) <= referenceDate;

    result[person.id] = {
      militaryId: person.id,
      lastBrancaDate,
      lastVermelhaDate,
      lastAnyDutyDate,
      closestDutyDate,
      folgaBrancaDays,
      folgaVermelhaDays,
      minRestHours,
      totalBranca,
      totalVermelha,
      totalDuties: allDuties.length,
      postCounts,
      lastPostDates,
      history: allDuties,
      isReturnDatePassed,
    };
  }

  return result;
}

/**
 * Sorts soldiers by RISG priority for a given scale (Branca or Vermelha):
 * 1. Longest folga on the target scale (never served = highest priority, then oldest date / most days).
 * 2. Longest overall rest across any scale.
 * 3. Fewest total duties on target scale.
 * 4. Post rotation tie-breaker (when targetPostName is provided): fewest times in that post, then oldest date in that post.
 * 5. RISG tie-breaker: mais moderno primeiro (higher rank order, then higher numeric number, then alphabetical).
 */
export function compareByRisgPriority(
  a: { person: Personnel; metrics: PersonnelMetrics },
  b: { person: Personnel; metrics: PersonnelMetrics },
  scaleType: ScaleType,
  customRanks: RankOption[] = [],
  targetPostName?: string
): number {
  const folgaA = scaleType === 'branca' ? a.metrics.folgaBrancaDays : a.metrics.folgaVermelhaDays;
  const folgaB = scaleType === 'branca' ? b.metrics.folgaBrancaDays : b.metrics.folgaVermelhaDays;

  // Never served on this scale comes FIRST
  if (folgaA === null && folgaB !== null) return -1;
  if (folgaA !== null && folgaB === null) return 1;

  // Higher folga days comes FIRST
  if (folgaA !== null && folgaB !== null && folgaA !== folgaB) {
    return folgaB - folgaA;
  }

  // Tie-breaker 1: longest overall rest (minRestHours / lastAnyDutyDate)
  const anyA = a.metrics.lastAnyDutyDate;
  const anyB = b.metrics.lastAnyDutyDate;
  if (anyA === null && anyB !== null) return -1;
  if (anyA !== null && anyB === null) return 1;
  if (anyA && anyB && anyA !== anyB) {
    return anyA.localeCompare(anyB); // older date = more rested
  }

  // Tie-breaker 2: fewest total duties on this scale
  const countA = scaleType === 'branca' ? a.metrics.totalBranca : a.metrics.totalVermelha;
  const countB = scaleType === 'branca' ? b.metrics.totalBranca : b.metrics.totalVermelha;
  if (countA !== countB) {
    return countA - countB;
  }

  // Tie-breaker 3: Post rotation (avoid repeating the same soldier on the same post)
  if (targetPostName) {
    const postCntA = a.metrics.postCounts[targetPostName] || 0;
    const postCntB = b.metrics.postCounts[targetPostName] || 0;
    if (postCntA !== postCntB) {
      return postCntA - postCntB;
    }
    const postDateA = a.metrics.lastPostDates[targetPostName] || null;
    const postDateB = b.metrics.lastPostDates[targetPostName] || null;
    if (postDateA === null && postDateB !== null) return -1;
    if (postDateA !== null && postDateB === null) return 1;
    if (postDateA && postDateB && postDateA !== postDateB) {
      return postDateA.localeCompare(postDateB);
    }
  }

  // Tie-breaker 4 (RISG): mais moderno primeiro (higher rank order number = more junior)
  const rankOrderA = getRankOrder(a.person.rank, customRanks);
  const rankOrderB = getRankOrder(b.person.rank, customRanks);
  if (rankOrderA !== rankOrderB) {
    return rankOrderB - rankOrderA;
  }

  // Tie-breaker 5: higher numeric ID (mais moderno na turma) then warName
  const numA = parseInt(a.person.number.replace(/\D/g, ''), 10);
  const numB = parseInt(b.person.number.replace(/\D/g, ''), 10);
  if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
    return numB - numA;
  }

  return a.person.warName.localeCompare(b.person.warName, 'pt-BR');
}

/**
 * Evaluates all active personnel matching allowedRanks for a specific post on targetDate.
 */
export function evaluateCandidatesForPost(
  personnel: Personnel[],
  metricsMap: Record<string, PersonnelMetrics>,
  scaleType: ScaleType,
  allowedRanks: string[],
  intersticioHours: number,
  assignedMap: Map<string, string>, // militaryId -> postName already assigned on this day
  ranks: RankOption[] = [],
  postName = '',
  tags: ImpedimentTag[] = [],
  targetDate?: string
): CandidateEvaluation[] {
  const rankSet = new Set(allowedRanks);
  const list: CandidateEvaluation[] = [];

  for (const person of personnel) {
    if (!person.active) continue;
    if (rankSet.size > 0 && !rankSet.has(person.rank)) continue;

    const metrics = metricsMap[person.id];
    if (!metrics) continue;

    const scaleFolgaDays = scaleType === 'branca' ? metrics.folgaBrancaDays : metrics.folgaVermelhaDays;
    const lastScaleDate = scaleType === 'branca' ? metrics.lastBrancaDate : metrics.lastVermelhaDate;
    const assignedPostName = assignedMap.get(person.id);
    const postEligibility = postName
      ? getPersonPostEligibility(person, postName, tags, targetDate)
      : {
          blocked:
            person.status === 'inapto' && isTemporaryImpedimentActiveOnDate(person, targetDate),
          blockingTags: [],
        };

    let category: CandidateEvaluation['category'] = 'eligible';

    if (postEligibility.blocked) {
      category = 'inapto_blocked';
    } else if (assignedPostName) {
      category = 'already_assigned';
    } else if (metrics.minRestHours !== null && metrics.minRestHours < intersticioHours) {
      category = 'intersticio_blocked';
    }

    list.push({
      person,
      metrics,
      category,
      scaleFolgaDays,
      lastScaleDate,
      assignedPostName,
      restHoursAvailable: metrics.minRestHours,
      closestConflictDate: metrics.closestDutyDate,
      blockingTags: postEligibility.blockingTags,
    });
  }

  const categoryPriority: Record<CandidateEvaluation['category'], number> = {
    eligible: 1,
    intersticio_blocked: 2,
    already_assigned: 3,
    inapto_blocked: 4,
  };

  return list.sort((a, b) => {
    const catDiff = categoryPriority[a.category] - categoryPriority[b.category];
    if (catDiff !== 0) return catDiff;
    return compareByRisgPriority(a, b, scaleType, ranks, postName || undefined);
  });
}

export interface AutoBuildResult {
  posts: DailyRosterPost[];
  filledCount: number;
  unfilledCount: number;
  warnings: string[];
}

/**
 * Automatically fills all empty slots across the day's posts respecting:
 * - Only APTO personnel for each specific post (respecting per-post impediment tag rules & scheduled dates)
 * - Allowed ranks per post
 * - Minimum interstício configured for the day
 * - Priority to longest folga on the day's scale (Branca or Vermelha) + post rotation tie-breaker
 * - No soldier duplicated across posts on the same day
 *
 * Processes posts with the fewest eligible candidates first so specialized posts
 * don't starve or get blocked by general posts.
 */
export function autoBuildDailyRoster(
  personnel: Personnel[],
  metricsMap: Record<string, PersonnelMetrics>,
  scaleType: ScaleType,
  posts: DailyRosterPost[],
  intersticioHours: number,
  ranks: RankOption[] = [],
  preserveManualSlots = true,
  tags: ImpedimentTag[] = [],
  targetDate?: string
): AutoBuildResult {
  // Clone posts cleanly
  const clonedPosts: DailyRosterPost[] = posts.map((post) => ({
    ...post,
    slots: post.slots.map((slot) => ({ ...slot })),
  }));

  const assignedMap = new Map<string, string>();
  const warnings: string[] = [];

  // Keep valid preserved manual slots if requested
  for (const post of clonedPosts) {
    for (const slot of post.slots) {
      if (preserveManualSlots && slot.manualOverride && slot.militaryId) {
        const person = personnel.find((p) => p.id === slot.militaryId && p.active);
        const eligibility = person
          ? getPersonPostEligibility(person, post.name, tags, targetDate)
          : { blocked: true, blockingTags: [] };
        if (person && !eligibility.blocked && !assignedMap.has(person.id)) {
          assignedMap.set(person.id, post.name);
        } else {
          slot.militaryId = null;
          slot.manualOverride = false;
          slot.overrideReason = undefined;
        }
      } else {
        slot.militaryId = null;
        slot.manualOverride = false;
        slot.overrideReason = undefined;
      }
    }
  }

  // Order post indices by scarcity (fewest eligible candidates first)
  const postIndices = clonedPosts.map((_, idx) => idx);
  postIndices.sort((idxA, idxB) => {
    const postA = clonedPosts[idxA];
    const postB = clonedPosts[idxB];
    const eligA = evaluateCandidatesForPost(
      personnel,
      metricsMap,
      scaleType,
      postA.allowedRanks,
      intersticioHours,
      assignedMap,
      ranks,
      postA.name,
      tags,
      targetDate
    ).filter((c) => c.category === 'eligible').length;

    const eligB = evaluateCandidatesForPost(
      personnel,
      metricsMap,
      scaleType,
      postB.allowedRanks,
      intersticioHours,
      assignedMap,
      ranks,
      postB.name,
      tags,
      targetDate
    ).filter((c) => c.category === 'eligible').length;

    return eligA - eligB;
  });

  let filledCount = 0;
  let unfilledCount = 0;

  for (const idx of postIndices) {
    const post = clonedPosts[idx];
    let missingInPost = 0;

    for (const slot of post.slots) {
      if (slot.militaryId) {
        filledCount += 1;
        continue;
      }

      const candidates = evaluateCandidatesForPost(
        personnel,
        metricsMap,
        scaleType,
        post.allowedRanks,
        intersticioHours,
        assignedMap,
        ranks,
        post.name,
        tags,
        targetDate
      );

      const best = candidates.find((c) => c.category === 'eligible');
      if (best) {
        slot.militaryId = best.person.id;
        slot.manualOverride = false;
        assignedMap.set(best.person.id, post.name);
        filledCount += 1;
      } else {
        missingInPost += 1;
        unfilledCount += 1;
      }
    }

    if (missingInPost > 0) {
      const blockedByIntersticio = evaluateCandidatesForPost(
        personnel,
        metricsMap,
        scaleType,
        post.allowedRanks,
        intersticioHours,
        assignedMap,
        ranks,
        post.name,
        tags,
        targetDate
      ).filter((c) => c.category === 'intersticio_blocked').length;

      const missingLabel =
        missingInPost === 1 ? '1 vaga descoberta' : `${missingInPost} vagas descobertas`;
      if (blockedByIntersticio > 0) {
        const blockedLabel =
          blockedByIntersticio === 1
            ? '1 militar apto bloqueado'
            : `${blockedByIntersticio} militares aptos bloqueados`;
        warnings.push(
          `${post.name}: ${missingLabel} — há ${blockedLabel} pelo interstício de ${intersticioHours}h.`
        );
      } else {
        warnings.push(
          `${post.name}: ${missingLabel} por falta de efetivo apto nas graduações elegíveis: ${post.allowedRanks.join(', ')}.`
        );
      }
    }
  }

  return {
    posts: clonedPosts,
    filledCount,
    unfilledCount,
    warnings,
  };
}

export interface WeeklyBuildDayResult {
  roster: DailyRoster;
  filledCount: number;
  unfilledCount: number;
  warnings: string[];
  wasExisting: boolean;
}

/**
 * Sequentially builds multiple consecutive daily rosters (e.g., 7-day weekly forecast),
 * propagating each day's assignments into the running history so folgas, post rotation,
 * scheduled impediments, holidays, and interstício are strictly respected across the entire period.
 */
export function autoBuildWeeklyRosters(params: {
  startDate: string;
  days: number;
  personnel: Personnel[];
  existingRosters: DailyRoster[];
  postTemplates: PostTemplate[];
  intersticioHours: number;
  ranks: RankOption[];
  tags: ImpedimentTag[];
  holidays?: HolidayEntry[];
  overwriteExisting?: boolean;
}): WeeklyBuildDayResult[] {
  const {
    startDate,
    days,
    personnel,
    existingRosters,
    postTemplates,
    intersticioHours,
    ranks,
    tags,
    holidays,
    overwriteExisting = false,
  } = params;

  const runningByDate = new Map<string, DailyRoster>(
    existingRosters.map((r) => [r.date, r])
  );
  const results: WeeklyBuildDayResult[] = [];
  const totalDays = Math.max(1, Math.min(31, days));

  for (let i = 0; i < totalDays; i++) {
    const dateISO = addDaysISO(startDate, i);
    const existing = runningByDate.get(dateISO);

    if (existing && !overwriteExisting) {
      const filledCount = existing.posts.reduce(
        (acc, p) => acc + p.slots.filter((s) => Boolean(s.militaryId)).length,
        0
      );
      const totalSlots = existing.posts.reduce((acc, p) => acc + p.slots.length, 0);
      results.push({
        roster: existing,
        filledCount,
        unfilledCount: totalSlots - filledCount,
        warnings: [],
        wasExisting: true,
      });
      continue;
    }

    const holiday = findHolidayForDate(dateISO, holidays);
    const isHoliday = Boolean(holiday);
    const scaleType = inferScaleType(dateISO, isHoliday);

    const templatePosts: DailyRosterPost[] = [];
    for (const tpl of postTemplates) {
      const count =
        scaleType === 'vermelha' ? tpl.defaultVermelhaSlots : tpl.defaultBrancaSlots;
      if (count <= 0) continue;
      templatePosts.push({
        id: `post-${dateISO}-${tpl.id}`,
        templateId: tpl.id,
        name: tpl.name,
        allowedRanks: [...tpl.allowedRanks],
        slots: Array.from({ length: count }, (_, idx) => ({
          id: `slot-${dateISO}-${tpl.id}-${idx}`,
          militaryId: null,
        })),
      });
    }

    const metricsMap = computeAllMetrics(
      personnel,
      Array.from(runningByDate.values()),
      dateISO,
      dateISO
    );

    const buildRes = autoBuildDailyRoster(
      personnel,
      metricsMap,
      scaleType,
      templatePosts,
      intersticioHours,
      ranks,
      false,
      tags,
      dateISO
    );

    const dayRoster: DailyRoster = {
      id: existing?.id || `roster-${dateISO}`,
      date: dateISO,
      scaleType,
      isHoliday,
      holidayName: holiday?.name,
      intersticioHours,
      posts: buildRes.posts,
      notes: existing?.notes,
      aditamentoNumber: existing?.aditamentoNumber,
      savedAt: new Date().toISOString(),
    };

    runningByDate.set(dateISO, dayRoster);
    results.push({
      roster: dayRoster,
      filledCount: buildRes.filledCount,
      unfilledCount: buildRes.unfilledCount,
      warnings: buildRes.warnings,
      wasExisting: false,
    });
  }

  return results;
}
