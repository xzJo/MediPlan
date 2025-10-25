import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";

type LoaderProps = {
  label?: string;
  size?: "sm" | "md" | "lg";
  fullscreen?: boolean;
  className?: string;
};

const sizeMap = {
  sm: "h-4 w-4",
  md: "h-6 w-6",
  lg: "h-10 w-10",
} as const;

export function Loader({
  label,
  size = "md",
  fullscreen = false,
  className,
}: LoaderProps) {
  const t = useTranslations("Loader");

  const finalLabel = label ?? t("loading");

  const spinner = (
    <div
      aria-hidden="true"
      className={cn(
        "animate-spin rounded-full border-2 border-muted-foreground/20 border-t-primary",
        sizeMap[size]
      )}
    />
  );

  const content = (
    <div className={cn("flex items-center gap-3", className)}>
      {spinner}
      <span className="text-sm text-muted-foreground">{finalLabel}</span>
    </div>
  );

  if (fullscreen) {
    return (
      <main className="grid min-h-screen items-center justify-center bg-background text-foreground">
        <div
          role="status"
          aria-live="polite"
          aria-busy="true"
          className="flex flex-col items-center text-center"
        >
          {spinner}
          <p className="mt-4 text-sm text-muted-foreground">
            {t("redirecting")}
          </p>
        </div>
      </main>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="text-foreground"
    >
      {content}
    </div>
  );
}

export default Loader;
