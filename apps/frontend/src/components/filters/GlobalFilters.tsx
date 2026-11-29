import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Calendar, Building2, Users, RotateCcw, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const months = [
  { value: 1, label: 'Janeiro' },
  { value: 2, label: 'Fevereiro' },
  { value: 3, label: 'Março' },
  { value: 4, label: 'Abril' },
  { value: 5, label: 'Maio' },
  { value: 6, label: 'Junho' },
  { value: 7, label: 'Julho' },
  { value: 8, label: 'Agosto' },
  { value: 9, label: 'Setembro' },
  { value: 10, label: 'Outubro' },
  { value: 11, label: 'Novembro' },
  { value: 12, label: 'Dezembro' },
];

const currentYear = new Date().getFullYear();
const years = Array.from({ length: 5 }, (_, i) => currentYear - i);

interface Unit {
  id: string;
  name: string;
}

interface Team {
  id: string;
  name: string;
}

export interface Filters {
  month?: number;
  year?: number;
  unitId?: string | null;
  teamId?: string | null;
  microarea?: string | null;
}

interface GlobalFiltersProps {
  filters: Filters;
  onFilterChange: (filters: Filters) => void;
  units?: Unit[];
  teams?: Team[];
  onReset: () => void;
  pecScope?: boolean;
  maxCompetence?: string;
  hidePeriod?: boolean;
  /** Campos próprios da tela (indicador, meses…) no mesmo cartão de filtros, acima do recorte universal. */
  children?: ReactNode;
}

/** Gatilho de filtro: largura da coluna, 44px de toque no celular e nome longo truncado antes da seta. */
const triggerClass = "w-full gap-2 text-left max-sm:min-h-11 [&>span]:min-w-0 [&>span]:truncate";

function FieldLabel({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />{children}
    </span>
  );
}

/**
 * Filtros universais (competência, unidade, equipe) em grade: uma coluna no celular, duas no tablet e uma linha no
 * desktop, com rótulo visível em cada campo. Os nomes acessíveis (Mês, Ano, Unidade, Equipe) seguem iguais aos rótulos.
 */
export default function GlobalFilters({
  filters,
  onFilterChange,
  units = [],
  teams = [],
  onReset,
  pecScope = false,
  maxCompetence,
  hidePeriod = false,
  children,
}: GlobalFiltersProps) {
  const handleChange = (key: keyof Filters, value: Filters[keyof Filters]) => {
    onFilterChange({ ...filters, [key]: value });
  };

  return (
    <Card className="shadow-none">
      <CardContent className="space-y-4 p-4">
        {children && <div className="border-b pb-4">{children}</div>}
        <div className={cn("grid grid-cols-1 items-end gap-3 sm:grid-cols-2",
          hidePeriod ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" : "lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_minmax(0,1fr)_auto]")}>
          {!hidePeriod && <fieldset className="min-w-0 space-y-1">
            <legend className="mb-1"><FieldLabel icon={Calendar}>Competência</FieldLabel></legend>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,6rem)] gap-2">
              <Select
                value={String(filters.month || new Date().getMonth() + 1)}
                onValueChange={(v) => handleChange('month', parseInt(v))}
              >
                <SelectTrigger aria-label="Mês" className={triggerClass}>
                  <SelectValue placeholder="Mês" />
                </SelectTrigger>
                <SelectContent>
                  {months.filter(m => !maxCompetence || `${filters.year}-${String(m.value).padStart(2, "0")}` <= maxCompetence).map(m => (
                    <SelectItem key={m.value} value={String(m.value)}>{m.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={String(filters.year || currentYear)}
                onValueChange={(v) => handleChange('year', parseInt(v))}
              >
                <SelectTrigger aria-label="Ano" className={cn(triggerClass, "tabular-nums")}>
                  <SelectValue placeholder="Ano" />
                </SelectTrigger>
                <SelectContent>
                  {years.filter(y => !pecScope || y >= 2025).map(y => (
                    <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </fieldset>}

          <div className="min-w-0 space-y-1">
            <FieldLabel icon={Building2}>Unidade</FieldLabel>
            <Select
              value={filters.unitId || 'all'}
              onValueChange={(v) => handleChange('unitId', v === 'all' ? null : v)}
            >
              <SelectTrigger aria-label="Unidade" className={triggerClass}>
                <SelectValue placeholder={pecScope ? "Unidade" : "Todas as Unidades"} />
              </SelectTrigger>
              <SelectContent>
                {!pecScope && <SelectItem value="all">Todas as Unidades</SelectItem>}
                {units.map(unit => (
                  <SelectItem key={unit.id} value={unit.id}>{unit.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 space-y-1">
            <FieldLabel icon={Users}>Equipe</FieldLabel>
            <Select
              value={filters.teamId || 'all'}
              onValueChange={(v) => handleChange('teamId', v === 'all' ? null : v)}
            >
              <SelectTrigger aria-label="Equipe" className={triggerClass}>
                <SelectValue placeholder={pecScope ? "Equipe" : "Todas as Equipes"} />
              </SelectTrigger>
              <SelectContent>
                {!pecScope && <SelectItem value="all">Todas as Equipes</SelectItem>}
                {teams.map(team => (
                  <SelectItem key={team.id} value={team.id}>{team.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button variant="ghost" size="sm" onClick={onReset}
            className={cn("w-full gap-2 text-muted-foreground max-sm:min-h-11 sm:w-auto sm:justify-self-start lg:justify-self-end",
              hidePeriod ? "" : "sm:col-span-2 lg:col-span-1")}>
            <RotateCcw className="size-4" aria-hidden="true" />
            Limpar filtros
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
