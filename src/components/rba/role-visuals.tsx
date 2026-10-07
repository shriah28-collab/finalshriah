import { Briefcase, Calculator, ClipboardCheck, Crown, FileText, Package, Shield, ShoppingCart, Store, Truck, Users, Warehouse } from "lucide-react";
import { cn } from "@/lib/utils";

export const ROLE_ICONS: Record<string, any> = {
  shield: Shield, users: Users, store: Store, cart: ShoppingCart, truck: Truck, warehouse: Warehouse,
  package: Package, file: FileText, calculator: Calculator, briefcase: Briefcase, audit: ClipboardCheck, crown: Crown,
};

export const ROLE_COLORS: Record<string, string> = {
  primary: "bg-primary/15 text-primary",
  neutral: "bg-muted text-foreground",
  accent: "bg-accent text-accent-foreground",
  secondary: "bg-secondary text-secondary-foreground",
  danger: "bg-destructive/15 text-destructive",
};

export function RoleIcon({ icon, className }: { icon: string; className?: string }) {
  const I = ROLE_ICONS[icon] ?? Shield;
  return <I className={className} />;
}

export function RoleBadge({ name, color, icon, muted }: { name: string; color: string; icon: string; muted?: boolean }) {
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", ROLE_COLORS[color] ?? ROLE_COLORS.primary, muted && "opacity-50 line-through")}>
      <RoleIcon icon={icon} className="h-3 w-3 shrink-0" />
      <span className="truncate">{name}</span>
    </span>
  );
}
