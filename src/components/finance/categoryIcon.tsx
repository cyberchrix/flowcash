import type { ComponentType } from "react";
import {
  ArrowsRightLeftIcon,
  BanknotesIcon,
  BuildingLibraryIcon,
  BuildingStorefrontIcon,
  CreditCardIcon,
  GiftIcon,
  GlobeAltIcon,
  ReceiptPercentIcon,
  TicketIcon,
  ShieldCheckIcon,
  EllipsisHorizontalIcon,
  HomeIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  TagIcon,
  TruckIcon,
  TvIcon,
  UsersIcon,
} from "@heroicons/react/24/outline";

function PawIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className={className} aria-hidden="true">
      <ellipse cx="7" cy="8" rx="1.6" ry="2.1" />
      <ellipse cx="12" cy="6.2" rx="1.6" ry="2.1" />
      <ellipse cx="17" cy="8" rx="1.6" ry="2.1" />
      <ellipse cx="5.2" cy="12.2" rx="1.5" ry="1.9" />
      <path strokeLinecap="round" d="M8.2 14.2c.6 2.8 2 4.3 3.8 4.3s3.2-1.5 3.8-4.3c-1.2-.8-2.4-1.1-3.8-1.1s-2.6.3-3.8 1.1Z" />
    </svg>
  );
}

function CigaretteIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className={className} aria-hidden="true">
      <path strokeLinecap="round" d="M4.5 9.25c.7-.8.7-1.7 0-2.5M7.25 9.25c.7-.8.7-1.7 0-2.5" />
      <rect x="3" y="11.25" width="15" height="4.5" rx="1" />
      <path strokeLinecap="round" d="M14 11.25v4.5" />
    </svg>
  );
}

function RestaurantIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M3 4v5a3 3 0 0 0 6 0V4M6 4v16" />
      <path d="M12 5h10l-5 7-5-7Zm5 7v8m-3 0h6" />
    </svg>
  );
}

function CarIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="m4 10 2-4a2 2 0 0 1 1.8-1h8.4A2 2 0 0 1 18 6l2 4" />
      <rect x="3" y="10" width="18" height="8" rx="2" />
      <path d="M5 18v2m14-2v2M6.5 14h2m7 0h2" />
    </svg>
  );
}

function ConsumerCreditIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M20.5 12a8.5 8.5 0 1 1-2.5-6l2 2m0-4v4h-4" />
      <path d="M15 8.5a3.5 3.5 0 0 0-5.5 3v1a3.5 3.5 0 0 0 5.5 3M8 11h5m-5 2h4" />
    </svg>
  );
}

function FuelPumpIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M4 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15M2.5 20h13" />
      <path d="M7 7h4v4H7zM14 13h2a1 1 0 0 1 1 1v2a2 2 0 0 0 4 0v-6l-3-3m3 3h-2a1 1 0 0 1-1-1V7" />
    </svg>
  );
}

const ICONS: [string, ComponentType<{ className?: string }>][] = [
  ["INSURANCE", ShieldCheckIcon],
  ["ASSURANCE", ShieldCheckIcon],
  ["GIFT", GiftIcon],
  ["LEISURE", TicketIcon],
  ["LOISIRS", TicketIcon],
  ["TRAVEL", GlobeAltIcon],
  ["VOYAGE", GlobeAltIcon],
  ["VETERIN", PawIcon],
  ["BANK FEE", ReceiptPercentIcon],
  ["SERVICES FINANCIERS", BuildingLibraryIcon],
  ["FINANCIAL SERVICES", BuildingLibraryIcon],
  ["WITHDRAWAL", BuildingLibraryIcon],
  ["RETRAIT", BuildingLibraryIcon],
  ["HOUSING", HomeIcon],
  ["LODGING", HomeIcon],
  ["HOME", HomeIcon],
  ["LOGEMENT", HomeIcon],
  ["MAISON", HomeIcon],
  ["CHILD", UsersIcon],
  ["ENFANT", UsersIcon],
  ["SUBSCRIPTION", TvIcon],
  ["ABONNEMENT", TvIcon],
  ["TRANSPORT", TruckIcon],
  ["VIE QUOTIDIENNE", ShoppingBagIcon],
  ["EVERYDAY LIFE", ShoppingBagIcon],
  ["GROCER", ShoppingCartIcon],
  ["COURSE", ShoppingCartIcon],
  ["ALIMENT", ShoppingCartIcon],
  ["RESTAURANT", RestaurantIcon],
  ["FUEL", FuelPumpIcon],
  ["CARBURANT", FuelPumpIcon],
  ["ESSENCE", FuelPumpIcon],
  ["TOBACCO", CigaretteIcon],
  ["TABAC", CigaretteIcon],
  ["CREDIT CONSO", ConsumerCreditIcon],
  ["CONSUMER CREDIT", ConsumerCreditIcon],
  ["CONSUMER LOAN", ConsumerCreditIcon],
  ["EMPRUNT", ConsumerCreditIcon],
  ["LOANS", ConsumerCreditIcon],
  ["CREDIT", CreditCardIcon],
  ["TRANSFER", ArrowsRightLeftIcon],
  ["VIREMENT", ArrowsRightLeftIcon],
  ["SALARY", BanknotesIcon],
  ["SALAIRE", BanknotesIcon],
  ["CONVENIENCE", BuildingStorefrontIcon],
  ["OTHER", EllipsisHorizontalIcon],
  ["AUTRE", EllipsisHorizontalIcon],
];

function iconFor(name: string) {
  const normalized = name.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
  if (/\b(?:ASSURANCES?\W+(?:AUTO|MOTO)|(?:CAR|AUTO|MOTORCYCLE)\s+INSURANCE)\b/.test(normalized)) {
    return CarIcon;
  }
  const icon = ICONS.find(([needle]) => normalized.includes(needle))?.[1];
  if (icon) return icon;
  return normalized === "CAR" || /\bAUTO ET MOTO\b/.test(normalized) ? CarIcon : TagIcon;
}

export function CategoryIcon({ name, className = "h-6 w-6" }: { name: string; className?: string }) {
  const Icon = iconFor(name);
  return <Icon className={className} aria-hidden="true" />;
}
