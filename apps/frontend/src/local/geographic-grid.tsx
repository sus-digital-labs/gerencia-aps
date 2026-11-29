import { useState } from "react";
import { formatPecNumber } from "./pec";

export function GeographicGrid({
  cells,
  label,
  population,
}: {
  cells: { latitude: number; longitude: number; count: number }[];
  label: string;
  population: string;
}) {
  const [selected, setSelected] = useState<number>();
  if (!cells.length) {
    return (
      <p role="status" className="text-sm text-slate-600">
        Nenhuma célula atingiu o mínimo de cinco {population} neste recorte.
      </p>
    );
  }
  const width =
    Math.max(...cells.map(cell => cell.longitude)) -
    Math.min(...cells.map(cell => cell.longitude)) +
    1;
  const height =
    Math.max(...cells.map(cell => cell.latitude)) -
    Math.min(...cells.map(cell => cell.latitude)) +
    1;
  const span = Math.max(width, height) + 1;
  const west =
    Math.min(...cells.map(cell => cell.longitude)) - (span - width) / 2;
  const north =
    Math.max(...cells.map(cell => cell.latitude)) + (span - height) / 2 + 1;
  const max = Math.max(...cells.map(cell => cell.count));
  const shown = cells.reduce((total, cell) => total + cell.count, 0);
  const current = selected === undefined ? undefined : cells[selected];
  return (
    <>
      <div
        role="region"
        aria-label={`Mapa em grade de ${label}`}
        className="relative mx-auto aspect-square w-full max-w-[420px] rounded-xl border border-teal-200 bg-teal-50"
        style={{
          backgroundImage:
            "linear-gradient(var(--sb360-grid)24 1px, transparent 1px), linear-gradient(90deg, var(--sb360-grid)24 1px, transparent 1px)",
          backgroundSize: "10% 10%",
        }}
      >
        <span
          aria-hidden="true"
          className="absolute right-3 top-3 rounded bg-white/90 px-2 py-1 text-xs font-semibold text-teal-900"
        >
          ↑ Norte
        </span>
        {cells.map((cell, index) => (
          <button
            type="button"
            key={`${cell.latitude}/${cell.longitude}`}
            className="absolute grid min-h-7 min-w-7 place-items-center rounded-md border border-teal-700 bg-teal-700 text-xs font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-900 aria-pressed:ring-2 aria-pressed:ring-teal-950 aria-pressed:ring-offset-2"
            style={{
              top: `${((north - cell.latitude - 0.5) / span) * 100}%`,
              left: `${((cell.longitude + 0.5 - west) / span) * 100}%`,
              transform: "translate(-50%, -50%)",
              width: `${Math.min(90 / span, 15)}%`,
              height: `${Math.min(90 / span, 15)}%`,
              boxShadow: `inset 0 0 0 50px rgb(20 184 166 / ${0.12 + (cell.count / max) * 0.17})`,
            }}
            aria-label={`Célula ${index + 1}, ${formatPecNumber.format(cell.count)} ${label}`}
            aria-pressed={selected === index}
            onClick={() => setSelected(index)}
          >
            {formatPecNumber.format(cell.count)}
          </button>
        ))}
      </div>
      <p role="status" className="text-sm font-medium text-slate-700">
        {current
          ? `Célula ${Number(selected) + 1} com ${formatPecNumber.format(current.count)} ${label}.`
          : `${formatPecNumber.format(shown)} ${label} em ${cells.length} ${cells.length === 1 ? "célula" : "células"}.`}
      </p>
      <p className="text-xs text-slate-600">
        Cada célula mede 0,01° de latitude por 0,01° de longitude. O mapa exibe
        até 250 células com cinco ou mais {population} cada.
      </p>
    </>
  );
}
