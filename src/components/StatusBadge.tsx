import { AlertCircle, CheckCircle2, HelpCircle } from 'lucide-react';
import type { Status } from '@shared/schema';

interface StatusBadgeProps {
  status: Status;
  compact?: boolean;
}

const STATUS_META: Record<
  Status,
  {
    label: string;
    classes: string;
    iconClass: string;
    Icon: typeof CheckCircle2;
  }
> = {
  confirmed: {
    label: 'Confirmed',
    classes: 'bg-[#EBF7F0] text-[#14532D] border-[#6EB88D]',
    iconClass: 'text-[#15803D]',
    Icon: CheckCircle2,
  },
  unclear: {
    label: 'Unclear',
    classes: 'bg-[#FEF6E2] text-[#78350F] border-[#D99B26]',
    iconClass: 'text-[#B45309]',
    Icon: HelpCircle,
  },
  missing: {
    label: 'Missing',
    classes: 'bg-[#FDF0F2] text-[#881337] border-[#DE7A8D]',
    iconClass: 'text-[#BE123C]',
    Icon: AlertCircle,
  },
};

export function StatusBadge({ status, compact = false }: StatusBadgeProps) {
  const { label, classes, iconClass, Icon } = STATUS_META[status];

  return (
    <span
      className={`inline-flex items-center gap-1 rounded border font-medium ${classes} ${
        compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs'
      }`}
    >
      <Icon
        className={`${compact ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0'} ${iconClass}`}
        aria-hidden="true"
      />
      <span>{label}</span>
    </span>
  );
}
