import {
  Backpack,
  GlassWater,
  Headphones,
  IdCard,
  Laptop,
  type LucideIcon,
  Package,
  Smartphone,
  Umbrella,
  Wallet,
} from "lucide-react";

// categories.icon holds the lucide name; unknown names fall back to a parcel.
const icons: Record<string, LucideIcon> = {
  "glass-water": GlassWater,
  headphones: Headphones,
  umbrella: Umbrella,
  smartphone: Smartphone,
  "id-card": IdCard,
  wallet: Wallet,
  backpack: Backpack,
  laptop: Laptop,
  package: Package,
};

export function CategoryIcon({ icon, className }: { icon: string; className?: string }) {
  const Icon = icons[icon] ?? Package;
  return <Icon className={className} strokeWidth={1.75} aria-hidden="true" />;
}
