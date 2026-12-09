/**
 * ============================================================
 * TESTS — Périmètre de données & pagination (FITAL-IMMO)
 * ============================================================
 *
 * Objet : prouver que le Calendrier d'activité et le rapport
 * « Opérations Caisse du jour » lisent EXACTEMENT les mêmes
 * lignes, y compris au-delà de 500 paiements / mouvements, et
 * que la pagination ne peut ni perdre ni dupliquer une ligne.
 *
 * Méthode : données 100 % synthétiques en mémoire, aucun appel
 * réseau, aucune écriture Supabase, aucune donnée de production.
 *  - moteur de pagination : `fetchAllRowsStable` (src/lib/
 *    pagination.ts) enchaîné sur un « serveur » synthétique qui
 *    reproduit le plafond PostgREST `max-rows` ;
 *  - côté calendrier : `computeDailyActivity` ;
 *  - côté rapport   : rendu du composant réel
 *    `DailyCashReportModal` puis lecture des totaux affichés.
 *
 * Lancement : npx tsx --test tests/daily-scope-pagination.test.ts
 * ============================================================
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { DailyCashReportModal } from "../src/components/DailyCashReportModal";
import { computeDailyActivity } from "../src/lib/calculations/dailyAmounts";
import { fetchAllRowsStable } from "../src/lib/pagination";
import type { CashMovement, Payment, UserAccount } from "../src/types";

const ANNEE = 2026;
const MOIS = 12;
const JOUR = "2026-12-09";
const VEILLE = "2026-12-08";

const currentUser = {
  id: "usr-1",
  prenom: "Awa",
  nom: "Diop",
  role: "ADMIN",
} as unknown as UserAccount;

function makePayment(overrides: Record<string, unknown> = {}): Payment {
  return {
    id: "pay-base",
    ref: "PAY-1000",
    quittanceNumero: "QUI-2000",
    locataireId: "tnt-1",
    locataireNom: "Locataire Test",
    bienId: "unit-1",
    bienNom: "Appartement 1",
    proprietaireId: "own-1",
    proprietaireNom: "Propriétaire Test",
    periode: "décembre 2026",
    loyerBase: 1000,
    charges: 0,
    tva: 0,
    tom: 0,
    penalites: 0,
    montantTotal: 1000,
    montantPaye: 1000,
    montantRestant: 0,
    statut: "Payé",
    modePaiement: "Espèces",
    moyenPaiementCode: "ESPECES",
    verificationStatut: "valide",
    datePaiement: JOUR,
    dateEcheance: JOUR,
    ...overrides,
  } as unknown as Payment;
}

function makeMovement(overrides: Record<string, unknown> = {}): CashMovement {
  return {
    id: "cm-base",
    reference: "CASH-1",
    type: "ENTREE",
    categorie: "AUTRE",
    montant: 10,
    description: "Opération de test",
    dateOperation: JOUR,
    statut: "Validé",
    ...overrides,
  } as unknown as CashMovement;
}

/** Rendu HTML réel du rapport « Opérations Caisse du jour ». */
function renderReport(
  date: string,
  payments: Payment[],
  cashMovements: CashMovement[],
): string {
  return renderToStaticMarkup(
    h(DailyCashReportModal, {
      date,
      cashMovements,
      payments,
      invoices: [],
      tenants: [],
      currentUser,
      onClose: () => {},
    }),
  );
}

/** Lit un total affiché dans le rapport (libellé → cellule suivante). */
function readDisplayedTotal(html: string, label: string): number {
  const match = html.match(new RegExp(`${label}</td><td[^>]*>([^<]*)<`));
  assert.ok(match, `libellé « ${label} » introuvable dans le rapport`);
  const digits = match[1].replace(/[^\d-]/g, "");
  assert.notEqual(digits, "", `montant vide pour « ${label} »`);
  return Number(digits);
}

/** Ligne du calendrier pour un jour. */
function calendarRow(
  payments: Payment[],
  cashMovements: CashMovement[],
  day: string,
) {
  const rows = computeDailyActivity({
    payments,
    cashMovements,
    year: ANNEE,
    month: MOIS,
  });
  const row = rows.find((r) => r.jour.startsWith(day));
  assert.ok(row, `aucune ligne de calendrier pour ${day}`);
  return row;
}

interface SyntheticServerOptions {
  /** Plafond PostgREST `max-rows` : nombre max de lignes par réponse. */
  cap?: number;
  /** Fenêtres qui se chevauchent (ordre instable côté serveur). */
  overlap?: number;
  /** Le serveur ignore l'offset et renvoie toujours la même page. */
  ignoreOffset?: boolean;
  /** Provoque une exception à l'appel n° `failAt` (1-based). */
  failAt?: number;
}

/**
 * « Serveur » synthétique : respecte `.range(offset, limit)` en
 * bornant la réponse à `cap` lignes (comme PostgREST avec
 * `max-rows`), et compte les appels.
 */
function makeSyntheticServer<T extends { id: string }>(
  rows: T[],
  options: SyntheticServerOptions = {},
) {
  const cap = options.cap ?? Number.POSITIVE_INFINITY;
  const overlap = options.overlap ?? 0;
  let calls = 0;

  const fetchPage = async (offset: number, limit: number): Promise<T[]> => {
    calls += 1;
    if (options.failAt && calls === options.failAt) {
      throw new Error("panne réseau simulée");
    }
    if (options.ignoreOffset) return rows.slice(0, Math.min(limit, cap));
    const start = Math.max(0, offset - overlap);
    const size = Math.min(limit, cap);
    return rows.slice(start, start + size);
  };

  return { fetchPage, callCount: () => calls };
}

// ----------------------------------------------------------------
// 1. Volume supérieur à 500 lignes
// ----------------------------------------------------------------
test("volume > 500 : toutes les pages sont parcourues, sans perte ni doublon", async () => {
  const rows = Array.from({ length: 1200 }, (_, i) => ({
    id: `row-${String(i).padStart(4, "0")}`,
  }));
  const server = makeSyntheticServer(rows);

  const result = await fetchAllRowsStable({
    fetchPage: server.fetchPage,
    getId: (row) => row.id,
    pageSize: 500,
  });

  assert.equal(result.complete, true, `pagination incomplète (${result.reason})`);
  assert.equal(result.rows.length, 1200, "des lignes ont été perdues");
  assert.equal(new Set(result.rows.map((r) => r.id)).size, 1200, "doublon détecté");
  // 3 pages de données + 1 page vide de fin :
  assert.equal(server.callCount(), 4);
  // Aucune ligne oubliée ni répétée, dans l'ordre du serveur :
  assert.deepEqual(
    result.rows.map((r) => r.id),
    rows.map((r) => r.id),
  );
});

// ----------------------------------------------------------------
// 2. Plafond PostgREST (max-rows) plus petit que la page
// ----------------------------------------------------------------
test("plafond serveur < taille de page : aucun trou dans la pagination", async () => {
  const rows = Array.from({ length: 1200 }, (_, i) => ({
    id: `row-${String(i).padStart(4, "0")}`,
  }));
  // max-rows = 100 alors que la page demandée vaut 500 : le
  // serveur ne renvoie que 100 lignes par requête.
  const server = makeSyntheticServer(rows, { cap: 100 });

  const result = await fetchAllRowsStable({
    fetchPage: server.fetchPage,
    getId: (row) => row.id,
    pageSize: 500,
  });

  assert.equal(result.complete, true, `pagination incomplète (${result.reason})`);
  assert.equal(result.rows.length, 1200, "une lacune est apparue (offset avancé de 500)");
  assert.deepEqual(
    result.rows.map((r) => r.id),
    rows.map((r) => r.id),
    "l'ordre et le contenu ne correspondent pas au jeu complet",
  );
});

// ----------------------------------------------------------------
// 3. Frontière : nombre exact de multiples de la page
// ----------------------------------------------------------------
test("frontière de pagination : nombre exact de multiples de la page", async () => {
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    id: `row-${String(i).padStart(4, "0")}`,
  }));
  const server = makeSyntheticServer(rows);

  const result = await fetchAllRowsStable({
    fetchPage: server.fetchPage,
    getId: (row) => row.id,
    pageSize: 500,
  });

  // 1000 = 2 × 500 : la 3e requête (vide) doit clore la boucle
  // sans boucler à l'infini ni inventer de ligne.
  assert.equal(result.rows.length, 1000);
  assert.equal(result.complete, true);
  assert.equal(result.pages, 3);
  assert.equal(server.callCount(), 3);
});

// ----------------------------------------------------------------
// 4. Doublons entre pages
// ----------------------------------------------------------------
test("fenêtres qui se chevauchent : les doublons sont éliminés", async () => {
  const rows = Array.from({ length: 700 }, (_, i) => ({
    id: `row-${String(i).padStart(4, "0")}`,
  }));
  // Chaque page recommence 50 lignes avant la fin de la
  // précédente (simulation d'ordre instable côté serveur).
  const server = makeSyntheticServer(rows, { overlap: 50, cap: 200 });

  const result = await fetchAllRowsStable({
    fetchPage: server.fetchPage,
    getId: (row) => row.id,
    pageSize: 200,
  });

  assert.equal(result.rows.length, 700, "un doublon subsiste");
  assert.equal(new Set(result.rows.map((r) => r.id)).size, 700);
  assert.equal(result.complete, true);
});

// ----------------------------------------------------------------
// 5. Serveur qui ignore l'offset
// ----------------------------------------------------------------
test("serveur qui ignore .range : anomalie signalée, pas de boucle infinie", async () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    id: `row-${i}`,
  }));
  const server = makeSyntheticServer(rows, { ignoreOffset: true });

  const result = await fetchAllRowsStable({
    fetchPage: server.fetchPage,
    getId: (row) => row.id,
    pageSize: 5,
    maxPages: 50,
  });

  assert.equal(result.complete, false, "une pagination bloquée ne peut pas être déclarée complète");
  assert.equal(result.reason, "page-identique");
  // Seule la première page (5 lignes) était neuve : la suivante
  // renvoie exactement les mêmes lignes → arrêt immédiat.
  assert.equal(result.rows.length, 5);
  // 1re page neuve + 2e page déjà vue → arrêt immédiat.
  assert.equal(server.callCount(), 2);
});

// ----------------------------------------------------------------
// 6. Erreur en cours de parcours
// ----------------------------------------------------------------
test("panne sur la 2e page : partiel signalé, exception non propagée", async () => {
  const rows = Array.from({ length: 900 }, (_, i) => ({
    id: `row-${String(i).padStart(4, "0")}`,
  }));
  const server = makeSyntheticServer(rows, { failAt: 2 });

  const result = await fetchAllRowsStable({
    fetchPage: server.fetchPage,
    getId: (row) => row.id,
    pageSize: 500,
  });

  assert.equal(result.complete, false);
  assert.equal(result.reason, "erreur");
  assert.match(result.error ?? "", /panne réseau simulée/);
  assert.equal(result.rows.length, 500, "les lignes déjà lues sont conservées");
});

// ----------------------------------------------------------------
// 7. Jeu vide + garde-fous
// ----------------------------------------------------------------
test("jeu vide : une seule requête, déclaré complet", async () => {
  const server = makeSyntheticServer<{ id: string }>([]);
  const result = await fetchAllRowsStable({
    fetchPage: server.fetchPage,
    getId: (row) => row.id,
    pageSize: 500,
  });
  assert.equal(result.rows.length, 0);
  assert.equal(result.complete, true);
  assert.equal(server.callCount(), 1);
});

test("garde-fous maxRows / maxPages : jamais de boucle illimitée", async () => {
  const rows = Array.from({ length: 3000 }, (_, i) => ({
    id: `row-${String(i).padStart(4, "0")}`,
  }));

  const parLignes = await fetchAllRowsStable({
    fetchPage: makeSyntheticServer(rows).fetchPage,
    getId: (row) => row.id,
    pageSize: 500,
    maxRows: 1200,
  });
  assert.equal(parLignes.complete, false);
  assert.equal(parLignes.reason, "max-lignes");
  assert.equal(parLignes.rows.length, 1200);

  const parPages = await fetchAllRowsStable({
    fetchPage: makeSyntheticServer(rows).fetchPage,
    getId: (row) => row.id,
    pageSize: 500,
    maxPages: 2,
  });
  assert.equal(parPages.complete, false);
  assert.equal(parPages.reason, "max-pages");
  assert.equal(parPages.rows.length, 1000);
});

// ----------------------------------------------------------------
// 8. Parité des deux écrans au-delà de 500 lignes
// ----------------------------------------------------------------
test("parité > 500 lignes : calendrier et rapport affichent les mêmes totaux", async () => {
  // 600 paiements du jour + 700 mouvements du jour : plus que la
  // page de 500 et que l'ancien plafond de 500 paiements.
  const payments: Payment[] = Array.from({ length: 600 }, (_, i) =>
    makePayment({
      id: `pay-${i}`,
      ref: `PAY-${i}`,
      quittanceNumero: `QUI-${i}`,
      montantPaye: 1000,
      montantTotal: 1000,
      datePaiement: JOUR,
    }),
  );
  const movements: CashMovement[] = [
    ...Array.from({ length: 400 }, (_, i) =>
      makeMovement({
        id: `in-${i}`,
        reference: `IN-${i}`,
        type: "ENTREE",
        montant: 10,
        dateOperation: JOUR,
      }),
    ),
    ...Array.from({ length: 300 }, (_, i) =>
      makeMovement({
        id: `out-${i}`,
        reference: `OUT-${i}`,
        type: "SORTIE",
        montant: 5,
        dateOperation: JOUR,
      }),
    ),
  ];

  // Périmètre lu par fetchDailyScope : pages de 500 avec plafond
  // PostgREST de 100 lignes par réponse.
  const paymentsServer = makeSyntheticServer(payments, { cap: 100 });
  const movementsServer = makeSyntheticServer(movements, { cap: 100 });

  const [scopePayments, scopeMovements] = await Promise.all([
    fetchAllRowsStable({
      fetchPage: paymentsServer.fetchPage,
      getId: (row) => row.id,
      pageSize: 500,
    }),
    fetchAllRowsStable({
      fetchPage: movementsServer.fetchPage,
      getId: (row) => row.id,
      pageSize: 500,
    }),
  ]);

  assert.equal(scopePayments.complete, true);
  assert.equal(scopeMovements.complete, true);
  assert.equal(scopePayments.rows.length, 600);
  assert.equal(scopeMovements.rows.length, 700);

  const row = calendarRow(scopePayments.rows, scopeMovements.rows, JOUR);
  const html = renderReport(JOUR, scopePayments.rows, scopeMovements.rows);

  // Attendus calculés à la main : 600 × 1 000 + 400 × 10 ; 300 × 5.
  assert.equal(row.encaissements, 604_000);
  assert.equal(row.decaissements, 1_500);
  assert.equal(row.solde, 602_500);
  assert.equal(row.nb_paiements, 600);

  // LE test : les deux écrans sont strictement égaux.
  assert.equal(readDisplayedTotal(html, "Total Encaissement"), row.encaissements);
  assert.equal(readDisplayedTotal(html, "Total Décaissement"), row.decaissements);
  assert.equal(readDisplayedTotal(html, "Solde Caisse"), row.solde);
});

// ----------------------------------------------------------------
// 9. L'ancien périmètre (500 derniers) créait un écart
// ----------------------------------------------------------------
test("ancien périmètre tronqué → écart ; périmètre complet → égalité", () => {
  // 500 paiements RÉCENTS d'un autre jour + 100 paiements plus
  // anciens du jour à contrôler (cas typique d'une agence avec
  // plus de 500 paiements).
  const recents: Payment[] = Array.from({ length: 500 }, (_, i) =>
    makePayment({
      id: `recent-${i}`,
      ref: `RECENT-${i}`,
      quittanceNumero: `QUI-R-${i}`,
      montantPaye: 2000,
      datePaiement: VEILLE,
    }),
  );
  const duJour: Payment[] = Array.from({ length: 100 }, (_, i) =>
    makePayment({
      id: `ancien-${i}`,
      ref: `ANCIEN-${i}`,
      quittanceNumero: `QUI-A-${i}`,
      montantPaye: 1000,
      datePaiement: JOUR,
    }),
  );
  const tous = [...recents, ...duJour];

  const row = calendarRow(tous, [], JOUR);
  assert.equal(row.encaissements, 100_000);

  // AVANT : le rapport ne recevait que les 500 derniers paiements
  // (chargement global `.limit(500)`) → il affichait 0 alors que
  // le calendrier affichait 100 000.
  const htmlTronque = renderReport(JOUR, tous.slice(0, 500), []);
  assert.equal(readDisplayedTotal(htmlTronque, "Total Encaissement"), 0);
  assert.notEqual(
    readDisplayedTotal(htmlTronque, "Total Encaissement"),
    row.encaissements,
    "le scénario doit reproduire l'écart historique",
  );

  // APRÈS : le rapport lit le périmètre complet (fetchDailyScope)
  // → égalité stricte avec le calendrier.
  const htmlComplet = renderReport(JOUR, tous, []);
  assert.equal(readDisplayedTotal(htmlComplet, "Total Encaissement"), row.encaissements);
});

// ----------------------------------------------------------------
// 10. Contrats de câblage (source)
// ----------------------------------------------------------------
test("le rapport et le calendrier partagent bien fetchDailyScope", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const root = path.join(here, "..");

  const service = fs.readFileSync(
    path.join(root, "src", "lib", "supabase", "service.ts"),
    "utf8",
  );
  const cashRegister = fs.readFileSync(
    path.join(root, "src", "components", "CashRegisterView.tsx"),
    "utf8",
  );
  const pagination = fs.readFileSync(
    path.join(root, "src", "lib", "pagination.ts"),
    "utf8",
  );
  const calendrier = fs.readFileSync(
    path.join(root, "src", "components", "DashboardCalendar.tsx"),
    "utf8",
  );
  const rapport = fs.readFileSync(
    path.join(root, "src", "components", "DailyCashReportModal.tsx"),
    "utf8",
  );

  // Le rapport du jour lit le MÊMES fonction que le calendrier.
  assert.ok(service.includes("export async function fetchDailyScope"));
  assert.ok(cashRegister.includes("fetchDailyScope("), "CashRegisterView n'utilise pas fetchDailyScope");
  assert.ok(cashRegister.includes("reportScope.payments"), "le rapport ne reçoit pas le périmètre");
  assert.ok(cashRegister.includes("reportScope.cashMovements"));
  // En l'absence de périmètre confirmé complet, repli sur les
  // données déjà en mémoire (aucun écran vide inventé).
  assert.ok(cashRegister.includes("reportScope ? reportScope.payments : payments"));

  // Le rapport ne s'ouvre qu'après résolution du périmètre :
  // aucun état intermédiaire où le rapport afficherait un jeu
  // tronqué pendant que le calendrier affiche le jeu complet.
  assert.ok(cashRegister.includes("reportScopeReady"));
  assert.ok(
    cashRegister.includes("showDailyReport && reportScopeReady"),
    "le rapport doit être conditionné à la résolution du périmètre",
  );
  assert.ok(
    cashRegister.includes("showDailyReport && !reportScopeReady"),
    "un état de chargement doit exister avant l'ouverture du rapport",
  );

  // Le module de pagination est pur : ni Supabase, ni écriture.
  assert.equal(pagination.includes("supabase"), false, "pagination.ts doit rester pur");
  for (const ecriture of [".insert(", ".update(", ".delete(", ".upsert(", ".rpc("]) {
    assert.equal(pagination.includes(ecriture), false, `écriture détectée : ${ecriture}`);
  }

  // ---- États d'erreur / repli signalé (jamais silencieux) ----
  // Calendrier : échec ou périmètre incomplet → état d'erreur
  // explicite, sans KPI ni grille de totaux à zéro.
  assert.ok(calendrier.includes("loadError"), "DashboardCalendar n'a pas d'état d'erreur");
  assert.ok(calendrier.includes(".catch("), "le rejet de getDailyActivity doit être capté");
  assert.ok(
    calendrier.includes("Données indisponibles"),
    "un message d'indisponibilité doit être affiché",
  );

  // Rapport : le repli sur les données mémoire est SIGNALÉ.
  assert.ok(rapport.includes("scopeFallback"), "le rapport n'a pas de marqueur de repli");
  assert.ok(
    rapport.includes("Données non confirmées"),
    "le repli doit être visible dans le rapport",
  );
  assert.ok(
    cashRegister.includes("scopeFallback={Boolean(currentUser?.agencyId) && !reportScope}"),
    "CashRegisterView doit transmettre l'état du repli au rapport",
  );
});

// ----------------------------------------------------------------
// 11. Repli du rapport visible (rendu réel)
// ----------------------------------------------------------------
test("repli du rapport : bannière « Données non confirmée » affichée uniquement en cas de périmètre non lu", () => {
  const paiements = [makePayment({ id: "pay-1", ref: "PAY-1", montantPaye: 5000 })];
  const mouvements: CashMovement[] = [];

  const htmlRepli = renderToStaticMarkup(
    h(DailyCashReportModal, {
      date: JOUR,
      cashMovements: mouvements,
      payments: paiements,
      invoices: [],
      tenants: [],
      currentUser,
      onClose: () => {},
      scopeFallback: true,
    }),
  );
  assert.ok(
    htmlRepli.includes("Données non confirmées"),
    "le repli doit être signalé visuellement",
  );
  assert.ok(htmlRepli.includes("peuvent être incomplets"));

  const htmlComplet = renderReport(JOUR, paiements, mouvements);
  assert.equal(
    htmlComplet.includes("Données non confirmées"),
    false,
    "aucun avertissement lorsque le périmètre est complet",
  );
  // Le signal n'influence jamais les totaux affichés.
  assert.equal(readDisplayedTotal(htmlRepli, "Total Encaissement"), 5000);
  assert.equal(readDisplayedTotal(htmlComplet, "Total Encaissement"), 5000);
});
