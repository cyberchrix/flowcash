import type { Metadata } from "next";
import type { ReactNode } from "react";

const title = "Availo · Démo interactive";
const description = "Explore la synthèse, les budgets et les prévisions de solde avec des données de démonstration.";
const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    type: "website",
    siteName: "Availo",
    locale: "fr_BE",
    title,
    description,
    ...(productionHost ? { url: `https://${productionHost}/demo` } : {}),
  },
};

export default function DemoLayout({ children }: { children: ReactNode }) {
  return children;
}
