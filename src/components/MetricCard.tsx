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
  history:   number[];
  onClick?:  () => void;
  children?: React.ReactNode;
  tc?:       ArtistTC | null;
  /** Only cards whose value is a percentage or a temperature turn red/orange when it is high.
   *  A speed such as "90 KB/s" must not be read as "90 %", so the network card turns this off. */
  colorize?: boolean;
  /** Text shown in place of the bars when the sensor cannot be read (instead of a flat line at zero). */
  noData?:   string;
}

export function MetricCard({ label, value, sub, history, onClick, children, tc, colorize = true, noData }: MetricCardProps) {
  const danger   = colorize ? colorForPct(parseFloat(value), !tc) : '';
  const labelClr = tc ? tc.accent : '#3f3f46';
  const barClr   = danger || (tc ? tc.sparkline : '#2563eb');
  const bigClr   = danger || (tc ? tc.textPrimary : undefined);

  const recent = history.slice(-20);
  const max    = Math.max(...recent, 1);

  const cardStyle: React.CSSProperties = tc
    ? { background: tc.cardBg, borderColor: tc.cardBorder, backdropFilter: tc.clear ? undefined : 'blur(12px)', WebkitBackdropFilter: tc.clear ? undefined : 'blur(12px)' }
    : {};
  // The card measures its own width, so the big number can shrink to fit (see fitFontSize).
  const rootStyle: React.CSSProperties = { ...cardStyle, containerType: 'inline-size' };

  return (
    <div onClick={onClick} style={rootStyle}
      className={cn('rounded-2xl border p-3.5 transition-all duration-150 relative flex flex-col gap-1.5',
        !tc && 'bg-white/65 backdrop-blur-md dark:bg-[#1c1c1e] border-black/[0.09] dark:border-white/[0.07]',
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
      {sub && <div className="text-[10px] whitespace-nowrap overflow-hidden text-ellipsis" style={{ color: tc ? tc.textMuted : undefined }}><span className={!tc ? 'text-black/60 dark:text-white/30' : ''}>{sub}</span></div>}
      {onClick && <div className="absolute top-3 right-3 text-[10px] font-bold" style={{ color: tc ? 'rgba(255,255,255,0.2)' : undefined }}><span className={!tc ? 'text-black/50 dark:text-white/20' : ''}>↗</span></div>}
      <div className="flex items-end gap-[2px] h-6 mt-1">
        {noData
          ? <div className="w-full self-center text-[10px]" style={{ color: tc ? tc.textMuted : undefined }}>
              <span className={!tc ? 'text-black/50 dark:text-white/20' : ''}>{noData}</span>
            </div>
          : /* No CSS transition on the bars: with a new sample every second, a 300 ms transition on
               100 bars keeps the page animating most of the time, which costs CPU and GPU. */
            recent.map((v, i) => {
              const h = Math.max(2, (v / max) * 24);
              const opacity = 0.3 + (v / max) * 0.7;
              return <div key={i} className="flex-1 rounded-[2px_2px_0_0]" style={{ height: h, background: barClr, opacity }} />;
            })}
      </div>
      {children}
    </div>
  );
}
