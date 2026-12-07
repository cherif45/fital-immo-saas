/**
 * ============================================================
 * GÉNÉRATEUR DU HARNAIS D'IMPRESSION
 * ------------------------------------------------------------
 * Rend les composants RÉELS (OwnerBulletinModal, DailyCashReportModal)
 * avec react-dom/server et écrit deux pages HTML statiques contenant
 * le CSS réellement construit par Vite (dist/assets/index-*.css) ainsi
 * que la coque exacte de App.tsx (aside / div.flex-1…md:pl-64 / main).
 *
 * Exécuté avec tsx (esbuild) car le transformateur JSX de Playwright
 * ne peut pas être utilisé pour rendre des composants React.
 *
 *   npx tsx tests/print/render-harness.tsx
 *
 * Fichiers produits : tests/print/generated/{bulletin,daily-cash,
 * daily-cash-long,daily-cash-1page}.html
 * ============================================================
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DailyCashReportModal } from "../../src/components/DailyCashReportModal";
import { OwnerBulletinModal } from "../../src/components/OwnerBulletinModal";
import type {
  AgencySettings,
  Building,
  CashMovement,
  Invoice,
  MaintenanceTicket,
  Owner,
  OwnerDeduction,
  Payment,
  Property,
  Tenant,
  Unit,
  UserAccount,
} from "../../src/types";

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, "..", "..");
const generatedDir = path.join(here, "generated");

// ----------------------------------------------------------------
// CSS construit par Vite
// ----------------------------------------------------------------
function builtCss(): string {
  const assetsDir = path.join(rootDir, "dist", "assets");
  if (!fs.existsSync(assetsDir)) {
    throw new Error(
      "dist/assets introuvable : exécutez `npm run build` avant le harnais d'impression.",
    );
  }
  const file = fs.readdirSync(assetsDir).find((f) => /^index-.*\.css$/.test(f));
  if (!file) {
    throw new Error(
      "CSS construit introuvable (dist/assets/index-*.css) : exécutez `npm run build`.",
    );
  }
  return fs.readFileSync(path.join(assetsDir, file), "utf8");
}

function pageHtml(body: string): string {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Harnais d'impression FITAL-IMMO</title>
<style>${builtCss()}</style>
</head>
<body>
<div id="root">${body}</div>
</body>
</html>`;
}

/**
 * Coque reproduisant l'arborescence de App.tsx :
 *   div.min-h-screen.flex > aside + div.flex-1…md:pl-64 > header + main
 * `modalInsideView` = modal montée dans la vue (cas caisse),
 * sinon la modal est un frère de la colonne principale (cas bulletin).
 */
function appShell(options: {
  viewContent?: string;
  modal: ReactNode;
  modalInsideView?: boolean;
}): string {
  const view = options.modalInsideView
    ? `<div data-h="view" class="space-y-6">${options.viewContent ?? ""}${options.modal}</div>`
    : `<div data-h="view" class="space-y-6">${options.viewContent ?? ""}</div>`;
  return `<div data-h="app" class="min-h-screen bg-[#0A111D] text-[#F0EDE8] flex font-sans antialiased selection:bg-[#C9A96E]/30 selection:text-[#E8D5B0]">
  <aside data-h="sidebar" class="w-64 shrink-0 bg-[#0F1B2D] p-4 space-y-4">SIDEBAR — navigation de l'application</aside>
  <div data-h="column" class="flex-1 flex flex-col min-w-0 md:pl-64">
    <header data-h="topbar" class="sticky top-0 z-30 bg-[#0F1B2D] p-4 flex items-center justify-between">TOPBAR — barre supérieure</header>
    <main data-h="main" class="flex-1 p-3.5 sm:p-5 md:p-8 pb-24 md:pb-8 max-w-[1600px] w-full mx-auto">
      ${view}
    </main>
  </div>
${options.modalInsideView ? "" : `  ${options.modal}`}
</div>`;
}

// ----------------------------------------------------------------
// Données de test (réalistes, aucune donnée écrite en base)
// ----------------------------------------------------------------
function localToday(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Période « mois dernier » : même format que celui passé par App.tsx. */
function previousMonthPeriod(): string {
  const d = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
  return d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

const owner = {
  id: "own-1",
  prenom: "Mamadou",
  nom: "Diallo",
  telephone: "+221 77 000 00 00",
  tauxCommission: 10,
} as unknown as Owner;

const buildings = [
  {
    id: "bld-1",
    ref: "IMP-0001",
    proprietaireId: "own-1",
    nom: "Résidence Ndiaye",
    adresse: "Rue 12 x 45, Plateau, Dakar",
    type: "Immeuble",
    nombreEtages: 3,
    statut: "Actif",
    tauxCommission: 10,
  },
  {
    id: "bld-2",
    ref: "IMP-0002",
    proprietaireId: "own-1",
    nom: "Villa Fass",
    adresse: "Avenue Cheikh Anta Diop, Fass, Dakar",
    type: "Immeuble",
    nombreEtages: 2,
    statut: "Actif",
    tauxCommission: 10,
  },
] as unknown as Building[];

const units = [
  {
    id: "unit-1",
    buildingId: "bld-1",
    proprietaireId: "own-1",
    nom: "Appartement 1",
    type: "Appartement",
    etage: "RDC",
    loyerBase: 150000,
    charges: 10000,
    statut: "Occupé",
    locataireActuelId: "tnt-1",
  },
  {
    id: "unit-2",
    buildingId: "bld-1",
    proprietaireId: "own-1",
    nom: "Appartement 2",
    type: "Appartement",
    etage: "1er",
    loyerBase: 125000,
    charges: 8000,
    statut: "Occupé",
    locataireActuelId: "tnt-2",
  },
  {
    id: "unit-3",
    buildingId: "bld-2",
    proprietaireId: "own-1",
    nom: "Studio A",
    type: "Studio",
    etage: "RDC",
    loyerBase: 90000,
    charges: 5000,
    statut: "Occupé",
    locataireActuelId: "tnt-3",
  },
  {
    id: "unit-4",
    buildingId: "bld-2",
    proprietaireId: "own-1",
    nom: "Studio B",
    type: "Studio",
    etage: "1er",
    loyerBase: 85000,
    charges: 5000,
    statut: "Occupé",
    locataireActuelId: "tnt-4",
  },
] as unknown as Unit[];

const period = previousMonthPeriod();
const periodValue = (() => {
  const d = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}`;
})();

const tenants = [
  {
    id: "tnt-1",
    ref: "LOC-0042",
    prenom: "Aïssatou",
    nom: "Ndiaye",
    bienId: "unit-1",
    bienNom: "Appartement 1",
    proprietaireId: "own-1",
    dateEntree: "2023-04-01",
    loyerMensuel: 150000,
    statut: "Actif",
  },
  {
    id: "tnt-2",
    ref: "LOC-0043",
    prenom: "Ibrahima",
    nom: "Sarr",
    bienId: "unit-2",
    bienNom: "Appartement 2",
    proprietaireId: "own-1",
    dateEntree: "2024-01-15",
    loyerMensuel: 125000,
    statut: "Actif",
  },
  {
    id: "tnt-3",
    ref: "LOC-0044",
    prenom: "Fatou",
    nom: "Diop",
    bienId: "unit-3",
    bienNom: "Studio A",
    proprietaireId: "own-1",
    dateEntree: "2024-06-01",
    loyerMensuel: 90000,
    statut: "Actif",
  },
  {
    id: "tnt-4",
    ref: "LOC-0045",
    prenom: "Ousmane",
    nom: "Fall",
    bienId: "unit-4",
    bienNom: "Studio B",
    proprietaireId: "own-1",
    dateEntree: "2025-02-01",
    loyerMensuel: 85000,
    statut: "Actif",
  },
] as unknown as Tenant[];

const payments = ["tnt-1", "tnt-2", "tnt-3", "tnt-4"].map((id, i) => ({
  id: `pay-${i + 1}`,
  ref: `PAY-${1000 + i}`,
  quittanceNumero: `QUI-${2000 + i}`,
  locataireId: id,
  locataireNom: `${tenants[i].prenom} ${tenants[i].nom}`,
  bienId: units[i].id,
  bienNom: units[i].nom,
  proprietaireId: "own-1",
  periode: period,
  statut: "Payé",
  montantPaye: [150000, 125000, 90000, 85000][i],
  montantTotal: [150000, 125000, 90000, 85000][i],
  montantRestant: 0,
  loyerBase: [150000, 125000, 90000, 85000][i],
  charges: 0,
  tva: 0,
  penalites: 0,
  modePaiement: "Espèces",
  moyenPaiementCode: "ESPECES",
  datePaiement: `${periodValue}-05`,
  observation: "",
})) as unknown as Payment[];

/**
 * Versement de CAUTION (même période) : exerce la rubrique
 * « Encaissements » du bulletin — une ligne réelle au lieu de
 * l'état vide « Aucun encaissement ».
 */
const cautionPayment = {
  id: "pay-5",
  ref: "PAY-1004",
  quittanceNumero: "QUI-2004",
  locataireId: "tnt-1",
  locataireNom: "Aïssatou Ndiaye",
  bienId: "unit-1",
  bienNom: "Appartement 1",
  proprietaireId: "own-1",
  periode: period,
  statut: "Payé",
  montantPaye: 50000,
  montantTotal: 50000,
  montantRestant: 0,
  modePaiement: "Espèces",
  moyenPaiementCode: "ESPECES",
  datePaiement: `${periodValue}-05`,
  observation: "Caution versée à l'entrée",
} as unknown as Payment;

/** Décaissement imputable au propriétaire (pas de bienId dans ce modèle). */
const deductions = [
  {
    id: "ded-1",
    proprietaireId: "own-1",
    periode: period,
    typeDeduction: "AUTRE",
    libelle: "Assurance habitation Résidence Ndiaye",
    montant: 25000,
    dateDeduction: `${periodValue}-03`,
  },
] as unknown as OwnerDeduction[];

/** Facture « Travaux » rattachée au bien du bâtiment bld-2. */
const invoiceB2 = {
  id: "inv-b2",
  ref: "FAC-2026-0142",
  numero: "FAC-2026-0142",
  type: "Travaux",
  proprietaireId: "own-1",
  proprietaireNom: "Mamadou Diallo",
  bienId: "prp-2",
  bienNom: "Villa Fass",
  natureTravaux: "toiture",
  total: 145000,
  montantTotal: 145000,
  statut: "Émise",
  periode: period,
  dateFacture: `${periodValue}-12`,
  createdAt: `${periodValue}-12T10:15:00.000Z`,
} as unknown as Invoice;

/** Intervention de maintenance rattachée au bien du bâtiment bld-2. */
const maintenanceB2 = {
  id: "mnt-b2",
  ref: "INT-0091",
  bienId: "prp-2",
  bienNom: "Villa Fass",
  proprietaireId: "own-1",
  proprietaireNom: "Mamadou Diallo",
  titre: "Réfection de la toiture — Studio B",
  description: "Remplacement de la tôle endommagée après les pluies.",
  priorite: "Haute",
  statut: "Traité et Réglé",
  imputableA: "Propriétaire",
  coutReel: 87500,
  dateReglement: `${periodValue}-18`,
} as unknown as MaintenanceTicket;

const properties = [
  {
    id: "prp-1",
    ref: "BIEN-0001",
    nom: "Résidence Ndiaye",
    type: "Immeuble",
    adresse: "Rue 12 x 45, Plateau, Dakar",
    quartier: "Plateau",
    ville: "Dakar",
    proprietaireId: "own-1",
    loyerBase: 275000,
    charges: 18000,
    statut: "Occupé",
    buildingId: "bld-1",
  },
  {
    id: "prp-2",
    ref: "BIEN-0002",
    nom: "Villa Fass",
    type: "Immeuble",
    adresse: "Avenue Cheikh Anta Diop, Fass, Dakar",
    quartier: "Fass",
    ville: "Dakar",
    proprietaireId: "own-1",
    loyerBase: 175000,
    charges: 10000,
    statut: "Occupé",
    buildingId: "bld-2",
  },
] as unknown as Property[];

const settings = {
  nomAgence: "FITAL-IMMO",
  slogan1: "GÉRANCE - LOCATION - VENTE",
  gerantNom: "Awa Diop",
  gerantTitre: "Gérant",
  agencyId: "agc-1",
} as unknown as AgencySettings;

// Pas d'agencyId : au rendu statique (react-dom/server) les effets React
// ne s'exécutent pas — avec un agencyId, l'état initial serait « loading »
// et tous les tableaux du bulletin resteraient vides. Sans agencyId le
// composant démarre en mode « local » (vrai chemin de l'application) et
// affiche les props : c'est ce qui permet de vérifier l'impression des
// lignes locataire / encaissement réelles.
const currentUser = {
  id: "usr-1",
  prenom: "Awa",
  nom: "Diop",
  role: "ADMIN",
} as unknown as UserAccount;

// ----------------------------------------------------------------
// Rendu des composants réels
// ----------------------------------------------------------------
function bulletinMarkup(): string {
  return renderToStaticMarkup(
    h(OwnerBulletinModal, {
      owner,
      properties,
      buildings,
      units,
      tenants,
      payments: [...payments, cautionPayment],
      invoices: [invoiceB2],
      maintenance: [maintenanceB2],
      deductions,
      selectedPeriod: period,
      currentUser,
      settings,
      onClose: () => {},
    }),
  );
}

function dailyCashMarkup(
  date: string,
  options: { long?: boolean; minimal?: boolean } = {},
): string {
  // Rapport LONG (≥2 pages imprimées) : chaque opération porte un
  // marqueur unique (LONG-xx / LONGCM-xx) pour prouver, page par page,
  // qu'aucune n'est perdue ni dupliquée (Problème 3 — pagination).
  const long = options.long === true;
  // Rapport MINIMAL (aucune opération) : c'est le seul format qui
  // tient sur UNE page A4 (12mm) — il sert à vérifier que le cas
  // « une seule page » reste intact : titre, « Page 1 / 1 »,
  // sections et pied de page présents exactement une fois.
  const minimal = options.minimal === true;
  const longPayments = long
    ? Array.from({ length: 30 }, (_, i) => {
        const n = String(i + 1).padStart(2, "0");
        return {
          id: `pay-long-${n}`,
          ref: `PAY-L${n}`,
          quittanceNumero: `QUI-L${n}`,
          locataireId: `tnt-l${n}`,
          locataireNom: `Locataire LONG-${n}`,
          bienId: "unit-1",
          periode: period,
          statut: "Payé",
          montantPaye: 100000 + i * 1000,
          datePaiement: `${date}T0${(i % 9) + 1}:00:00.000Z`,
          modePaiement: "Espèces",
          moyenPaiementCode: "ESPECES",
        };
      })
    : [];
  const longCashMovements = long
    ? Array.from({ length: 10 }, (_, i) => {
        const n = String(i + 1).padStart(2, "0");
        return i % 2 === 0
          ? {
              id: `cm-long-e${n}`,
              type: "ENTREE",
              categorie: "AUTRE",
              montant: 5000,
              description: `Encaissement LONGCM-${n}`,
              dateOperation: date,
              createdAt: `${date}T10:00:00.000Z`,
            }
          : {
              id: `cm-long-s${n}`,
              type: "SORTIE",
              categorie: "DEPENSE_MENAGE",
              montant: 2500,
              description: `Décaissement LONGCM-${n}`,
              dateOperation: date,
              createdAt: `${date}T12:00:00.000Z`,
            };
      })
    : [];

  const cashMovements = [
    ...longCashMovements,
    {
      id: "cm-1",
      type: "ENTREE",
      categorie: "AUTRE",
      montant: 12500,
      description: "Vente de matériel de bureau",
      dateOperation: date,
      createdAt: `${date}T11:05:00.000Z`,
    },
    {
      id: "cm-2",
      type: "SORTIE",
      categorie: "DEPENSE_MENUE",
      montant: 7500,
      description: "Achat fournitures",
      dateOperation: date,
      createdAt: `${date}T14:20:00.000Z`,
    },
  ] as unknown as CashMovement[];

  const dayPayments = [
    ...longPayments,
    {
      id: "pay-day-1",
      ref: "PAY-2201",
      quittanceNumero: "QUI-3301",
      locataireId: "tnt-1",
      locataireNom: "Aïssatou Ndiaye",
      bienId: "unit-1",
      periode: period,
      statut: "Payé",
      montantPaye: 150000,
      datePaiement: `${date}T08:30:00.000Z`,
      modePaiement: "Espèces",
      moyenPaiementCode: "ESPECES",
    },
    {
      id: "pay-day-2",
      ref: "PAY-2202",
      quittanceNumero: "QUI-3302",
      locataireId: "tnt-3",
      locataireNom: "Fatou Diop",
      bienId: "unit-3",
      periode: period,
      statut: "Payé",
      montantPaye: 90000,
      datePaiement: `${date}T10:10:00.000Z`,
      modePaiement: "Wave",
      moyenPaiementCode: "WAVE",
    },
  ] as unknown as Payment[];

  const dayBefore = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  })();

  const dayInvoices = [
    {
      id: "inv-day-1",
      ref: "FAC-2026-0151",
      numero: "FAC-2026-0151",
      type: "Travaux",
      proprietaireNom: "Mamadou Diallo",
      locataireNom: "Aïssatou Ndiaye",
      total: 45000,
      montantTotal: 45000,
      statut: "Émise",
      createdAt: `${date}T09:15:00.000Z`,
      dateFacture: date,
    },
    {
      id: "inv-day-2",
      ref: "FAC-2026-0152",
      numero: "FAC-2026-0152",
      type: "Frais de dossier",
      locataireNom: "Ousmane Fall",
      total: 25000,
      montantTotal: 25000,
      statut: "Émise",
      createdAt: `${date}T11:40:00.000Z`,
      dateFacture: date,
    },
    {
      // Facture SANS createdAt (ancienne donnée / stockage local) mais
      // datée d'aujourd'hui : elle doit apparaître dans le rapport
      // (fix Problème 2 — l'ancien filtre exigeait createdAt).
      id: "inv-day-3",
      ref: "FAC-2026-0153",
      numero: "FAC-2026-0153",
      type: "Autre",
      locataireNom: "Fatou Diop",
      total: 15000,
      montantTotal: 15000,
      statut: "Émise",
      dateFacture: date,
    },
    {
      // Facture émise la veille : elle n'appartient PAS au rapport du jour.
      id: "inv-prev-day",
      ref: "FAC-2026-0149",
      numero: "FAC-2026-0149",
      type: "Travaux",
      total: 99000,
      montantTotal: 99000,
      statut: "Émise",
      dateFacture: dayBefore,
      createdAt: `${dayBefore}T09:00:00.000Z`,
    },
  ] as unknown as Invoice[];

  return renderToStaticMarkup(
    h(DailyCashReportModal, {
      date,
      // Rapport minimal : aucune opération du jour (cas « une page »).
      cashMovements: minimal ? [] : cashMovements,
      payments: minimal ? [] : dayPayments,
      invoices: minimal ? [] : dayInvoices,
      tenants,
      currentUser,
      onClose: () => {},
    }),
  );
}

// ----------------------------------------------------------------
// Écriture des pages
// ----------------------------------------------------------------
fs.mkdirSync(generatedDir, { recursive: true });

const bulletinHtml = pageHtml(appShell({ modal: bulletinMarkup() }));
fs.writeFileSync(path.join(generatedDir, "bulletin.html"), bulletinHtml, "utf8");

const today = localToday();
const dailyHtml = pageHtml(
  appShell({
    viewContent: `<div class="bg-[#111C2E] p-6 rounded-2xl border border-white/5 shadow-xl">CONTENU DE LA VUE CAISSE</div>`,
    modal: dailyCashMarkup(today),
    modalInsideView: true,
  }),
);
fs.writeFileSync(path.join(generatedDir, "daily-cash.html"), dailyHtml, "utf8");

// Rapport LONG (≥2 pages imprimées) pour la vérification de pagination
// : titre répété, numéros de page, opérations ni perdues ni dupliquées.
const dailyLongHtml = pageHtml(
  appShell({
    viewContent: `<div class="bg-[#111C2E] p-6 rounded-2xl border border-white/5 shadow-xl">CONTENU DE LA VUE CAISSE</div>`,
    modal: dailyCashMarkup(today, { long: true }),
    modalInsideView: true,
  }),
);
fs.writeFileSync(path.join(generatedDir, "daily-cash-long.html"), dailyLongHtml, "utf8");

// Rapport MINIMAL (aucune opération) : le seul format qui tient sur
// une seule page A4 — vérification du cas « Page 1 / 1 » intact.
const daily1PageHtml = pageHtml(
  appShell({
    viewContent: `<div class="bg-[#111C2E] p-6 rounded-2xl border border-white/5 shadow-xl">CONTENU DE LA VUE CAISSE</div>`,
    modal: dailyCashMarkup(today, { minimal: true }),
    modalInsideView: true,
  }),
);
fs.writeFileSync(path.join(generatedDir, "daily-cash-1page.html"), daily1PageHtml, "utf8");

console.log(
  `Harnais d'impression généré dans ${generatedDir} (bulletin.html, daily-cash.html, daily-cash-long.html, daily-cash-1page.html) — date du rapport : ${today}`,
);
