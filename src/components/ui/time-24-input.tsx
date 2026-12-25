import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Time24InputProps {
  value: string;
  onChange: (value: string) => void;
  allowEmpty?: boolean;
  className?: string;
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

export function Time24Input({ value, onChange, allowEmpty = false, className }: Time24InputProps) {
  const hasValue = Boolean(value && value.includes(':'));
  const [rawH, rawM] = hasValue ? value.split(':') : ['', ''];
  const hour = HOURS.includes(rawH) ? rawH : allowEmpty ? '' : '08';
  const minute = MINUTES.includes(rawM) ? rawM : allowEmpty ? '' : '00';

  const handleHourChange = (nextH: string) => {
    if (!nextH) {
      onChange('');
      return;
    }
    onChange(`${nextH}:${minute || '00'}`);
  };

  const handleMinuteChange = (nextM: string) => {
    if (!nextM) {
      onChange('');
      return;
    }
    onChange(`${hour || '08'}:${nextM}`);
  };

  return (
    <div
      className={cn(
        'flex items-center justify-between gap-1 rounded-xl border border-border bg-secondary px-2.5 h-10 text-xs font-semibold tabular-nums',
        className
      )}
    >
      <div className="flex items-center gap-1 flex-1">
        <select
          aria-label="Jam (24 jam)"
          value={hour}
          onChange={(e) => handleHourChange(e.target.value)}
          className="bg-transparent text-foreground focus:outline-none cursor-pointer py-1 pr-1"
        >
          {allowEmpty && <option value="">--</option>}
          {HOURS.map((h) => (
            <option key={h} value={h} className="bg-card text-foreground">
              {h}
            </option>
          ))}
        </select>
        <span className="text-muted-foreground">:</span>
        <select
          aria-label="Menit"
          value={minute}
          onChange={(e) => handleMinuteChange(e.target.value)}
          className="bg-transparent text-foreground focus:outline-none cursor-pointer py-1 pl-1"
        >
          {allowEmpty && <option value="">--</option>}
          {MINUTES.map((m) => (
            <option key={m} value={m} className="bg-card text-foreground">
              {m}
            </option>
          ))}
        </select>
      </div>
      <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
    </div>
  );
}
