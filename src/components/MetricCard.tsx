import { colorForPct, fitFontSize, cn } from '@/lib/utils';

interface ArtistTC {
  cardBg: string; cardBorder: string; textPrimary: string; textMuted: string; sparkline: string; accent: string;
  /** The box shows the sharp picture (clear boxes), so nothing behind it is blurred. */
  clear?: boolean;
  flat?: boolean;
}
interface MetricCardProps {
  label:     string;
  value:     string;
  sub?:      string;
  /** How full the bar is, 0 to 100. */
  pct:       number;
  onClick?:  () => void;
  children?: React.ReactNode;
  tc?:       ArtistTC | null;
  /** Only cards whose value is a percentage or a temperature turn red/orange when it is high.
   *  A speed such as "90 KB/s" must not be read as "90 %", so the network card turns this off. */
  colorize?: boolean;
  /** Text shown in place of the bars when the sensor cannot be read (instead of a flat line at zero). */
  noData?:   string;
}

export function MetricCard({ label, value, sub, pct, onClick, children, tc, colorize = true, noData }: MetricCardProps) {
  const danger   = colorize ? colorForPct(parseFloat(value), !tc) : '';
  const labelClr = tc ? tc.accent : '#3f3f46';
  const barClr   = danger || (tc ? tc.sparkline : '#2563eb');
  const bigClr   = danger || (tc ? tc.textPrimary : undefined);

  const fill = Math.min(100, Math.max(0, pct || 0));

  const cardStyle: React.CSSProperties = tc
    ? { background: tc.cardBg, borderColor: tc.cardBorder, backdropFilter: tc.flat || tc.clear ? undefined : 'blur(12px)', WebkitBackdropFilter: tc.flat || tc.clear ? undefined : 'blur(12px)' }
    : {};
  // The card measures its own width, so the big number can shrink to fit (see fitFontSize).
  const rootStyle: React.CSSProperties = { ...cardStyle, containerType: 'inline-size' };

  return (
    <div onClick={onClick} style={rootStyle}
      className={cn('rounded-2xl border p-3.5 transition-all duration-150 relative flex flex-col gap-1.5',
        !tc && 'bg-white/65 dark:bg-[#1c1c1e] border-black/[0.09] dark:border-white/[0.07]',
        onClick && 'cursor-pointer',
        onClick && !tc && 'hover:bg-black/[0.02] dark:hover:bg-white/[0.03]',
        onClick && tc && 'hover:opacity-90',
      )}>
      <div className="text-[9px] font-bold tracking-[0.12em] uppercase" style={{ color: labelClr, textShadow: tc && !tc.flat ? '0 1px 4px rgba(0,0,0,0.8)' : undefined }}>{label}</div>
      {/* One line with a fixed height: a long value gets a smaller font instead of a taller card.
          The ellipsis is only a safety net in case the font size could not be applied. */}
      <div className="h-[38px] flex items-center min-w-0">
        <div className="font-extrabold leading-none tracking-tight whitespace-nowrap overflow-hidden text-ellipsis max-w-full"
          style={{ fontSize: fitFontSize(value.length),
                   color: bigClr || (tc ? tc.textPrimary : undefined),
                   textShadow: tc && !tc.flat ? '0 1px 8px rgba(0,0,0,0.9), 0 0 20px rgba(0,0,0,0.7)' : undefined }}>
          <span className={!tc && !danger ? 'text-[#1a1a1a] dark:text-[#e8e8ea]' : ''}>{value}</span>
        </div>
      </div>
      {noData
        ? <div className="h-[5px] flex items-center text-[10px]" style={{ color: tc ? tc.textMuted : undefined }}>
            <span className={!tc ? 'text-black/50 dark:text-white/20' : ''}>{noData}</span>
          </div>
        : <div className="h-[5px] rounded-full overflow-hidden" style={{ background: tc ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.09)' }}>
            <div data-fill className="bar-fill h-full rounded-full" style={{ width: `${fill}%`, background: barClr }} />
          </div>}
      {sub && <div className="text-[10px] whitespace-nowrap overflow-hidden text-ellipsis" style={{ color: tc ? tc.textMuted : undefined }}><span className={!tc ? 'text-black/60 dark:text-white/30' : ''}>{sub}</span></div>}
      {children}
    </div>
  );
}
