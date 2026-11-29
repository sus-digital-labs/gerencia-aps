interface IndicatorGaugeProps {
  value: number | null;
  /** Cor do arco (saturada); o rótulo usa sempre a tinta do texto para manter o contraste. */
  color?: string;
  size?: number;
  /** Rótulo no centro do arco. Desligado quando o valor já aparece impresso ao lado (evita dois arredondamentos). */
  showLabel?: boolean;
}

export default function IndicatorGauge({ value, color, size = 80, showLabel = true }: IndicatorGaugeProps) {
  const percentage = Math.min(100, Math.max(0, value ?? 0));
  const radius = size / 2 - 8;
  const circumference = radius * Math.PI;
  const arc = `M ${8} ${size / 2} A ${radius} ${radius} 0 0 1 ${size - 8} ${size / 2}`;

  return (
    <div className="relative" style={{ width: size, height: size / 2 + 10 }}>
      <svg width={size} height={size / 2 + 10}>
        <path d={arc} fill="none" stroke="var(--border)" strokeWidth="8" strokeLinecap="round" />
        {value !== null && <path
          d={arc}
          fill="none"
          stroke={color ?? "var(--primary)"}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference - (percentage / 100) * circumference}
          className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700 motion-safe:ease-out"
        />}
      </svg>
      {showLabel && <div className="absolute inset-0 flex items-end justify-center pb-1" style={{ fontSize: size / 5 }}>
        <span className={`font-bold tabular-nums ${value === null ? "text-muted-foreground" : "text-foreground"}`}>
          {value === null ? "—" : `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(value)}%`}
        </span>
      </div>}
    </div>
  );
}
