import {
  BookOpen,
  Home,
  ArrowUp,
  ArrowDown,
  Layout,
  Quote,
  Hash,
  Asterisk,
  Globe,
  Gauge,
  Award,
  Zap,
  Rocket,
  Target,
  Flame,
  Layers,
  Trophy,
  Crown,
  TrendingUp,
  Activity,
  Flag,
  Compass,
  type LucideIcon,
} from "lucide-react";

const ICON_MAP: Record<string, LucideIcon> = {
  compass: Compass,
  home: Home,
  "arrow-up": ArrowUp,
  "arrow-down": ArrowDown,
  layout: Layout,
  quote: Quote,
  hash: Hash,
  asterisk: Asterisk,
  globe: Globe,
  gauge: Gauge,
  award: Award,
  "book-open": BookOpen,
  zap: Zap,
  rocket: Rocket,
  target: Target,
  flame: Flame,
  layers: Layers,
  trophy: Trophy,
  crown: Crown,
  "trending-up": TrendingUp,
  activity: Activity,
  flag: Flag,
  book: BookOpen,
  shift: Layout,
};

export function iconByName(name: string | undefined, size: number = 20): React.ReactNode {
  if (!name) return null;
  const Icon = ICON_MAP[name];
  if (Icon) return <Icon size={size} />;
  return <span>{name}</span>;
}
