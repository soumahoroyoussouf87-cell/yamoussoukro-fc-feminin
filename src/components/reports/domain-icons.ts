import { Medal, Clapperboard, ClipboardList, Gauge, Stethoscope, Swords, Trophy, Users, type LucideIcon } from "lucide-react";
import type { BilanDomain } from "@/lib/reports/bilan-domains";

export const DOMAIN_ICONS: Record<BilanDomain, LucideIcon> = {
  general: Medal, coach: ClipboardList, performance: Gauge, medical: Stethoscope, video: Clapperboard, competition: Trophy, tactique: Swords, joueuses: Users,
};
