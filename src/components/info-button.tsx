import type { MetricInfo } from "@/lib/help-content";

type Props = {
  metric?: string;
  info?: MetricInfo;
  size?: "xs" | "sm";
  className?: string;
  ariaLabel?: string;
};

// Inline info buttons are disabled app-wide. Keep the existing props for callers.
export function InfoButton(_props: Props) {
  return null;
}
