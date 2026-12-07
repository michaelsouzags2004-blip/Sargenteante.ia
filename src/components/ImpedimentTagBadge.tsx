import { ImpedimentTag, TagTone } from '../types/roster';

const TONE_STYLES: Record<TagTone, string> = {
  crimson: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
  amber: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
  slate: 'bg-[#F1F3F1] text-[#334137] border-[#D4DCD5]',
  teal: 'bg-[#F0FDFA] text-[#115E59] border-[#99F6E4]',
  indigo: 'bg-[#EEF2FF] text-[#3730A3] border-[#C7D2FE]',
  pink: 'bg-[#FDF2F8] text-[#9D174D] border-[#FBCFE8]',
  olive: 'bg-[#ECF3EE] text-[#2B4C35] border-[#C6DBC9]',
};

interface ImpedimentTagBadgeProps {
  tag: ImpedimentTag;
  compact?: boolean;
}

export function ImpedimentTagBadge({ tag, compact = false }: ImpedimentTagBadgeProps) {
  const toneClass = TONE_STYLES[tag.tone] || TONE_STYLES.slate;
  return (
    <span
      title={tag.description || tag.label}
      className={`inline-flex items-center max-w-full min-w-0 border font-medium whitespace-nowrap shrink-0 rounded-[3px] ${toneClass} ${
        compact ? 'px-1.5 py-0.5 text-[11px] leading-tight' : 'px-2 py-0.5 text-xs leading-tight'
      }`}
    >
      <span className="truncate">{tag.label}</span>
    </span>
  );
}
