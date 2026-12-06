import {
  AlarmClock, Apple, BedDouble, Bus, CalendarDays, Camera, ClipboardList, Clock, Coffee, DoorOpen, Dumbbell, Flag, Footprints,
  HandHeart, House, MapPin, Megaphone, MonitorPlay, Shirt, Stethoscope, Users, UtensilsCrossed, type LucideIcon,
} from "lucide-react";
import type { IconKey } from "@/lib/roadmap/model";

/** Ballon de football (pictogramme maison, même trait que les autres icônes). */
function Ball({ size = 24, color = "currentColor", strokeWidth = 2 }: { size?: number; color?: string; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 7l4.2 3-1.6 5h-5.2l-1.6-5z" fill={color} fillOpacity="0.9" />
      <path d="M12 2v5M16.2 10l5.2-1.6M14.6 15l3.2 4.4M9.4 15l-3.2 4.4M7.8 10L2.6 8.4" />
    </svg>
  );
}

const ICONS: Record<IconKey | "calendrier" | "horloge" | "lieu", LucideIcon | typeof Ball> = {
  reveil: AlarmClock, petit_dejeuner: Coffee, repas: UtensilsCrossed, collation: Apple, reunion: ClipboardList,
  video: MonitorPlay, causerie: Megaphone, rassemblement: Users, depart: Bus, arrivee: MapPin, vestiaires: Shirt,
  echauffement: Dumbbell, retour_vestiaires: DoorOpen, entree: Footprints, coup_envoi: Ball, fin: Flag, retour: House,
  horaire: Clock, soins: Stethoscope, priere: HandHeart, media: Camera, repos: BedDouble,
  calendrier: CalendarDays, horloge: Clock, lieu: MapPin,
};

export function RoadmapIcon({ name, size = 24, color = "currentColor", strokeWidth = 2 }: { name: IconKey | "calendrier" | "horloge" | "lieu"; size?: number; color?: string; strokeWidth?: number }) {
  const I = ICONS[name] ?? Clock;
  return <I size={size} color={color} strokeWidth={strokeWidth} aria-hidden="true" />;
}
