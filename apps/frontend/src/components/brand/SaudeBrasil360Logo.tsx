import logoPrincipal from "@/assets/brand/saude-brasil-360-logo.svg";
import logoNegativa from "@/assets/brand/saude-brasil-360-logo-negativa.svg";
import logoMono from "@/assets/brand/saude-brasil-360-logo-mono.svg";
import simbolo360 from "@/assets/brand/saude-brasil-360-simbolo.svg";
import { cn } from "@/lib/utils";

type LogoVariant = "principal" | "negativa" | "mono" | "symbol";

const SOURCES: Record<LogoVariant, string> = {
  principal: logoPrincipal,
  negativa: logoNegativa,
  mono: logoMono,
  symbol: simbolo360,
};

/**
 * Marca oficial Saúde Brasil 360 conforme Manual de Identidade Visual (SET. 2025).
 * Respeita a redução mínima de 120 px para a marca completa e usa o símbolo 360 isolado apenas em espaços compactos.
 */
export function SaudeBrasil360Logo({
  variant = "principal",
  className,
  alt = "Saúde Brasil 360",
}: {
  variant?: LogoVariant;
  className?: string;
  alt?: string;
}) {
  const isFullBrand = variant !== "symbol";
  return (
    <img
      src={SOURCES[variant]}
      alt={alt}
      draggable={false}
      className={cn(
        "select-none shrink-0 object-contain",
        isFullBrand ? "min-w-[120px] h-auto" : "aspect-square",
        className,
      )}
    />
  );
}
