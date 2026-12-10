/**
 * ============================================================
 * GÉNÉRATEUR DU HARNAIS D'IMPRESSION
 * ------------------------------------------------------------
 * Rend les composants RÉELS (OwnerBulletinModal, DailyCashReportModal)
 * avec react-dom/server et écrit les pages HTML statiques contenant
 * le CSS réellement construit par Vite (dist/assets/index-*.css) ainsi
 * que la coque exacte de App.tsx (aside / div.flex-1…md:pl-64 / main).
 *
 * Exécuté avec tsx (esbuild) car le transformateur JSX de Playwright
 * ne peut pas être utilisé pour rendre des composants React.
 *
 *   npx tsx tests/print/render-harness.tsx
 *
 * Fichiers produits :
 *   - tests/print/generated/bulletin.html         (rendu STATIQUE)
 *   - tests/print/generated/bulletin-live.html    (page INTERACTIVE :
 *     même coque + point de montage, chargée avec le bundle
 *     `bulletin-client.js` compilé depuis `client-entry.tsx` — elle
 *     permet de cliquer sur le sélecteur d'arriérés)
 *   - tests/print/generated/daily-cash{,-long,-1page}.html
 *
 * Les données de test sont partagées avec le bundle interactif via
 * `tests/print/harness-data.ts`.
 * ============================================================
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DailyCashReportModal } from "../../src/components/DailyCashReportModal";
import { OwnerBulletinModal } from "../../src/components/OwnerBulletinModal";
import type { CashMovement, Invoice, Payment } from "../../src/types";
import {
  arrieresPayments,
  cautionPayment,
  cashMovementsFor,
  currentUser,
  deductions,
  invoiceB2,
  maintenanceB2,
  owner,
  buildings,
  localToday,
  period,
  properties,
  settings,
  tenants,
  units,
  payments,
} from "./harness-data";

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

function pageHtml(
  body: string,
  options: { mountPoint?: string; scripts?: string[] } = {},
): string {
  const scripts = (options.scripts || [])
    .map((src) => `<script src="${src}"></script>`)
    .join("\n");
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
${scripts}
</body>
</html>`;
}

/**
 * Coque reproduisant l'arborescence de App.tsx :
 *   div.min-h-screen.flex > aside + div.flex-1…md:pl-64 > header + main
 * `modalInsideView` = modal montée dans la vue (cas caisse),
 * sinon la modal est un frère de la colonne principale (cas bulletin).
 * `mountPoint` = emplacement vide dans lequel le bundle interactif
 * (`client-entry.tsx`) monte le composant réel côté client.
 */
function appShell(options: {
  viewContent?: string;
  modal?: ReactNode;
  modalInsideView?: boolean;
  /** `undefined` = pas de montage interactif ; string (même vide) = oui. */
  mountPoint?: string;
}): string {
  const modalMarkup =
    options.mountPoint !== undefined
      ? `<div data-h="mount">${options.mountPoint}</div>`
      : (options.modal ?? "");
  const view = options.modalInsideView
    ? `<div data-h="view" class="space-y-6">${options.viewContent ?? ""}${modalMarkup}</div>`
    : `<div data-h="view" class="space-y-6">${options.viewContent ?? ""}</div>`;
  return `<div data-h="app" class="min-h-screen bg-[#0A111D] text-[#F0EDE8] flex font-sans antialiased selection:bg-[#C9A96E]/30 selection:text-[#E8D5B0]">
  <aside data-h="sidebar" class="w-64 shrink-0 bg-[#0F1B2D] p-4 space-y-4">SIDEBAR — navigation de l'application</aside>
  <div data-h="column" class="flex-1 flex flex-col min-w-0 md:pl-64">
    <header data-h="topbar" class="sticky top-0 z-30 bg-[#0F1B2D] p-4 flex items-center justify-between">TOPBAR — barre supérieure</header>
    <main data-h="main" class="flex-1 p-3.5 sm:p-5 md:p-8 pb-24 md:pb-8 max-w-[1600px] w-full mx-auto">
      ${view}
    </main>
  </div>
${options.modalInsideView ? "" : `  ${modalMarkup}`}
</div>`;
}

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
      // Loyers de la période + CAUTION + ARRIÉRÉS RÉELS : ces
      // derniers ne doivent JAMAIS apparaître automatiquement dans
      // le bulletin (scénario A du test).
      payments: [...payments, ...arrieresPayments, cautionPayment],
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
    ...cashMovementsFor(date),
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

// Page INTERACTIVE : même coque, point de montage vide rempli par le
// bundle `bulletin-client.js` (compilé depuis `client-entry.tsx` par
// `tests/print/build-client.mjs`) — c'est elle qui permet de cliquer
// sur « + Ajouter des locataires en arriéré » dans les tests.
const bulletinLiveHtml = pageHtml(
  appShell({ mountPoint: "" }),
  { scripts: ["./bulletin-client.js"] },
);
fs.writeFileSync(
  path.join(generatedDir, "bulletin-live.html"),
  bulletinLiveHtml,
  "utf8",
);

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
  `Harnais d'impression généré dans ${generatedDir} (bulletin.html, bulletin-live.html, daily-cash.html, daily-cash-long.html, daily-cash-1page.html) — date du rapport : ${today}`,
);
