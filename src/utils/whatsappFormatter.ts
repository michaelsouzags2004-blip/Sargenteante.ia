import { CompanyConfig, DailyRoster, Personnel } from '../types/roster';
import { formatDateBR, formatWeekdayBR } from './date';

/**
 * Formats a single daily roster into a clean WhatsApp-ready message
 * using bold headers, bulleted posts, and optional swaps/notes.
 */
export function formatRosterForWhatsApp(
  roster: DailyRoster,
  personnel: Personnel[],
  config: CompanyConfig
): string {
  const personMap = new Map(personnel.map((p) => [p.id, p]));
  const scaleLabel = roster.scaleType === 'vermelha' ? 'ESCALA VERMELHA' : 'ESCALA BRANCA';
  const holidaySuffix = roster.isHoliday
    ? ` · FERIADO${roster.holidayName ? ` (${roster.holidayName})` : ''}`
    : '';
  const company = config.aditamento?.companyLine || config.companyName || 'Subunidade';

  const lines: string[] = [
    `*${company.toUpperCase()}*`,
    `*ESCALA DE SERVIÇO — ${formatDateBR(roster.date)} (${formatWeekdayBR(roster.date).toUpperCase()})*`,
    `_${scaleLabel}${holidaySuffix}_`,
    '',
  ];

  for (const post of roster.posts) {
    lines.push(`*${post.name.toUpperCase()}*`);
    for (const slot of post.slots) {
      if (!slot.militaryId) {
        lines.push('• _Vaga descoberta_');
        continue;
      }
      const p = personMap.get(slot.militaryId);
      if (!p) {
        lines.push('• _Militar não encontrado_');
        continue;
      }
      lines.push(`• ${p.number} - ${p.rank} *${p.warName.toUpperCase()}*`);
    }
    lines.push('');
  }

  if (roster.swaps && roster.swaps.length > 0) {
    lines.push('*PERMUTAS / SUBSTITUIÇÕES:*');
    for (const swap of roster.swaps) {
      const orig = personMap.get(swap.originalMilitaryId);
      const repl = personMap.get(swap.replacementMilitaryId);
      const kind = swap.type === 'permuta' ? 'Permuta' : 'Substituição';
      const origLabel = orig ? `${orig.number} ${orig.warName}` : swap.originalMilitaryId;
      const replLabel = repl ? `${repl.number} ${repl.warName}` : swap.replacementMilitaryId;
      const reasonPart = swap.reason ? ` (${swap.reason})` : '';
      lines.push(`• ${kind} [${swap.postName}]: ${origLabel} → ${replLabel}${reasonPart}`);
    }
    lines.push('');
  }

  if (roster.notes?.trim()) {
    lines.push(`*OBS:* ${roster.notes.trim()}`);
  }

  return lines.join('\n').trim();
}

/**
 * Formats multiple daily rosters (e.g., weekly forecast) into a single WhatsApp message.
 */
export function formatWeeklyRostersForWhatsApp(
  rosters: DailyRoster[],
  personnel: Personnel[],
  config: CompanyConfig
): string {
  if (rosters.length === 0) return '';
  const personMap = new Map(personnel.map((p) => [p.id, p]));
  const sorted = [...rosters].sort((a, b) => a.date.localeCompare(b.date));
  const company = config.aditamento?.companyLine || config.companyName || 'Subunidade';

  const lines: string[] = [
    `*${company.toUpperCase()}*`,
    `*PREVISÃO DE ESCALA — ${formatDateBR(sorted[0].date)} a ${formatDateBR(sorted[sorted.length - 1].date)}*`,
    '',
  ];

  for (const roster of sorted) {
    const scaleTag = roster.scaleType === 'vermelha' ? '🔴 Vermelha' : '⚪ Branca';
    const holidayPart = roster.isHoliday
      ? ` · Feriado${roster.holidayName ? ` (${roster.holidayName})` : ''}`
      : '';
    lines.push(
      `📅 *${formatDateBR(roster.date)} (${formatWeekdayBR(roster.date)})* — ${scaleTag}${holidayPart}`
    );
    for (const post of roster.posts) {
      const names = post.slots.map((s) => {
        if (!s.militaryId) return '_Descoberta_';
        const p = personMap.get(s.militaryId);
        return p ? `${p.number} ${p.warName.toUpperCase()}` : '_?_';
      });
      lines.push(`  • *${post.name}:* ${names.join(', ')}`);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}

/**
 * Copies text to the clipboard with a clean fallback for older browsers/webviews.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy execCommand fallback
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '0';
    textarea.style.opacity = '0';
    textarea.style.fontSize = '16px';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
