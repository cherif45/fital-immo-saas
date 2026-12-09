/**
 * ============================================================
 * TESTS — Cohérence des montants journaliers (FITAIL-IMMO)
 * ============================================================
 *
 * Objet : prouver que la case « jour » du Calendrier d'activité
 * du tableau de bord et le rapport « Opérations Caisse du
 * jour » (DailyCashReportModal) affichent STRICTEMENT les mêmes
 * montants pour les mêmes données.
 *
 * Méthode : données 100 % synthétiques en mémoire, aucun appel
 * réseau, aucune écriture Supabase, aucun paiement fictif créé
 * en production.
 *  - côté calendrier : `computeDailyActivity` (la fonction
 *    réellement appelée par `getDailyActivity`) ;
 *  - côté rapport   : rendu du COMPOSANT RÉEL
 *    `DailyCashReportModal` en HTML statique, puis lecture des
 *    totaux affichés (« Total Encaissement », « Total
 *    Décaissement », « Solde Caisse »).
 *
 * Lancement : npx tsx --test tests/daily-amounts-consistency.test.ts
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
import {
  buildPaymentReferenceSet,
  computeDailyActivity,
  filterCashMovementsOfDay,
  filterPaymentsOfDay,
  getCashMovementDay,
  getPaymentCalendarDay,
  getReceivedAmount,
  isCollectedPayment,
  isCountableCashIn,
  isCountableCashOut,
  isPaymentLinkedMovement,
  normalizeStatusLabel,
} from "../src/lib/calculations/dailyAmounts";
import { getLocalDateString } from "../src/lib/utils";
import type { CashMovement, Payment, UserAccount } from "../src/types";

// ----------------------------------------------------------------
// Données synthétiques
// ----------------------------------------------------------------
const ANNEE = 2026;
const MOIS = 12;
const JOUR = "2026-12-09";
const VEILLE = "2026-12-08";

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
    loyerBase: 100000,
    charges: 0,
    tva: 0,
    tom: 0,
    penalites: 0,
    montantTotal: 100000,
    montantPaye: 100000,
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
    montant: 10000,
    description: "Opération de test",
    dateOperation: JOUR,
    statut: "Validé",
    ...overrides,
  } as unknown as CashMovement;
}

const currentUser = {
  id: "usr-1",
  prenom: "Awa",
  nom: "Diop",
  role: "ADMIN",
} as unknown as UserAccount;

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

/** Ligne du calendrier correspondant à un jour (format du composant). */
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

/** Comparaison calendrier ↔ rapport : c'est LE test du mission. */
function assertCalendarMatchesReport(
  payments: Payment[],
  cashMovements: CashMovement[],
  day: string,
): void {
  const row = calendarRow(payments, cashMovements, day);
  const html = renderReport(day, payments, cashMovements);

  assert.equal(
    readDisplayedTotal(html, "Total Encaissement"),
    row.encaissements,
    `encaissement différent le ${day}`,
  );
  assert.equal(
    readDisplayedTotal(html, "Total Décaissement"),
    row.decaissements,
    `décaissement différent le ${day}`,
  );
  assert.equal(
    readDisplayedTotal(html, "Solde Caisse"),
    row.solde,
    `solde différent le ${day}`,
  );
}

// ----------------------------------------------------------------
// 1. Égalité stricte calendrier ↔ rapport
// ----------------------------------------------------------------
test("calendrier et rapport « Opérations Caisse du jour » donnent les mêmes montants", () => {
  const payments: Payment[] = [
    // Encaissé
    makePayment({ id: "pay-1", ref: "PAY-1", quittanceNumero: "QUI-1", statut: "Payé", montantPaye: 150000, montantTotal: 150000 }),
    // Paiement partiel encaissé
    makePayment({ id: "pay-2", ref: "PAY-2", quittanceNumero: "QUI-2", statut: "Partiel", montantPaye: 50000, montantRestant: 50000 }),
    // Vérification en attente : PAS encaissé
    makePayment({ id: "pay-3", ref: "PAY-3", quittanceNumero: "QUI-3", statut: "Payé", montantPaye: 80000, verificationStatut: "en_attente" }),
    // Vérification rejetée : PAS encaissé
    makePayment({ id: "pay-4", ref: "PAY-4", quittanceNumero: "QUI-4", statut: "Payé", montantPaye: 60000, verificationStatut: "rejete" }),
    // Paiement ANNULÉ (statut Payé conservé) : PAS encaissé
    makePayment({ id: "pay-5", ref: "PAY-5", quittanceNumero: "QUI-5", statut: "Payé", montantPaye: 70000, verificationStatut: "annule" }),
    // Impayé avec montantPaye > 0 : PAS encaissé
    makePayment({ id: "pay-6", ref: "PAY-6", quittanceNumero: "QUI-6", statut: "Impayé", montantPaye: 90000 }),
    // Payé sans montantPaye : repli sur montantTotal
    makePayment({ id: "pay-7", ref: "PAY-7", quittanceNumero: "QUI-7", statut: "Payé", montantPaye: 0, montantTotal: 120000 }),
    // Jour précédent : hors rapport du jour
    makePayment({ id: "pay-8", ref: "PAY-8", quittanceNumero: "QUI-8", statut: "Payé", montantPaye: 30000, datePaiement: VEILLE }),
  ];

  const movements: CashMovement[] = [
    // Encaissement autonome (hors paiement)
    makeMovement({ id: "cm-1", reference: "CASH-1", type: "ENTREE", montant: 25000, description: "Vente de matériel" }),
    // Miroir d'un paiement : le paiement fait déjà foi
    makeMovement({ id: "cm-2", reference: "CASH-2", type: "ENCAISSEMENT", montant: 150000, paiementId: "pay-1", categorie: "ENCAISSEMENT_LOYER" }),
    // Décaissements autonomes
    makeMovement({ id: "cm-3", reference: "CASH-3", type: "SORTIE", montant: 7500, categorie: "DEPENSE_MENUE" }),
    makeMovement({ id: "cm-4", reference: "CASH-4", type: "DECAISSEMENT", montant: 12000, categorie: "AVANCE_PROPRIETAIRE" }),
    // Décaissement lié à un paiement : exclu (sinon double comptage)
    makeMovement({ id: "cm-5", reference: "CASH-5", type: "SORTIE", montant: 50000, paiementId: "pay-2" }),
    // Encaissement ANNULÉ : exclu
    makeMovement({ id: "cm-6", reference: "CASH-6", type: "ENTREE", montant: 40000, statut: "Annulé" }),
    // Miroir reconnu par la référence de quittance (sans paiementId)
    makeMovement({ id: "cm-7", reference: "CASH-7", type: "ENCAISSEMENT", montant: 30000, justificatifRef: "QUI-8" }),
    // Montant nul : jamais comptabilisé
    makeMovement({ id: "cm-8", reference: "CASH-8", type: "SORTIE", montant: 0 }),
    // Jour précédent : hors rapport du jour
    makeMovement({ id: "cm-9", reference: "CASH-9", type: "ENTREE", montant: 30000, dateOperation: VEILLE }),
  ];

  const row = calendarRow(payments, movements, JOUR);

  // Contrôle manuel des attendus (sinon le test ne prouve rien).
  // Encaissé : 150 000 (Payé) + 50 000 (Partiel) + 120 000 (repli)
  //          + 25 000 (entrée autonome) = 345 000
  // Décaissé : 7 500 + 12 000 = 19 500
  assert.equal(row.encaissements, 345000);
  assert.equal(row.decaissements, 19500);
  assert.equal(row.solde, 325500);
  assert.equal(row.nb_paiements, 3);

  assertCalendarMatchesReport(payments, movements, JOUR);

  // La veille ne porte que sa propre activité.
  const rowVeille = calendarRow(payments, movements, VEILLE);
  // 30 000 (paiement) + 30 000 (entrée autonome de la veille)
  assert.equal(rowVeille.encaissements, 60000);
  assert.equal(rowVeille.decaissements, 0);
  assertCalendarMatchesReport(payments, movements, VEILLE);
});

test("le rapport affiche exactement les paiements encaissés du jour", () => {
  const payments: Payment[] = [
    makePayment({ id: "p-ok", quittanceNumero: "QUI-OK", locataireNom: "Alice Encaisse", statut: "Payé", montantPaye: 150000 }),
    makePayment({ id: "p-attente", quittanceNumero: "QUI-ATT", locataireNom: "Bob Attente", statut: "Payé", montantPaye: 80000, verificationStatut: "en_attente" }),
    makePayment({ id: "p-annule", quittanceNumero: "QUI-ANN", locataireNom: "Carla Annule", statut: "Payé", montantPaye: 70000, verificationStatut: "annule" }),
    makePayment({ id: "p-rejete", quittanceNumero: "QUI-REJ", locataireNom: "Dilan Rejete", statut: "Payé", montantPaye: 60000, verificationStatut: "rejete" }),
  ];

  const html = renderReport(JOUR, payments, []);
  const row = calendarRow(payments, [], JOUR);

  // Les trois paiements non encaissés n'apparaissent nulle part.
  assert.equal(html.includes("Alice Encaisse"), true);
  assert.equal(html.includes("Bob Attente"), false);
  assert.equal(html.includes("Carla Annule"), false);
  assert.equal(html.includes("Dilan Rejete"), false);
  assert.equal(readDisplayedTotal(html, "Total Encaissement"), 150000);
  assert.equal(row.encaissements, 150000);
  assert.equal(row.nb_paiements, 1);

  // Le tableau « Loyers_Encaissés » compte le même nombre de lignes
  // que la case du calendrier.
  const start = html.indexOf("Loyers_Encaissés");
  const end = html.indexOf("Factures émises");
  assert.ok(start >= 0 && end > start);
  const section = html.slice(start, end);
  const nbRows = (section.match(/<tr class="border border-neutral-300">/g) ?? []).length;
  assert.equal(nbRows, row.nb_paiements);
});

// ----------------------------------------------------------------
// 2. Règle métier : statuts et montants
// ----------------------------------------------------------------
test("statut / vérification : seuls Payé et Partiel validés sont encaissés", () => {
  const encaisses: Array<[Record<string, unknown>, boolean]> = [
    [{ statut: "Payé", verificationStatut: "valide" }, true],
    [{ statut: "Payé" }, true],
    [{ statut: "Partiel", verificationStatut: "valide" }, true],
    [{ statut: "Payé", verificationStatut: "en_attente" }, false],
    [{ statut: "Payé", verificationStatut: "rejete" }, false],
    [{ statut: "Payé", verificationStatut: "annule" }, false],
    [{ statut: "Partiel", verificationStatut: "annule" }, false],
    [{ statut: "Impayé" }, false],
    [{ statut: "En attente" }, false],
    [{ statut: "Payé", verificationStatut: "echoue" }, false],
  ];

  for (const [overrides, attendu] of encaisses) {
    const payment = makePayment(overrides);
    assert.equal(
      isCollectedPayment(payment),
      attendu,
      `statut ${JSON.stringify(overrides)}`,
    );
  }
});

test("normalisation des libellés : casse, accents et espaces", () => {
  assert.equal(normalizeStatusLabel("Payé"), "paye");
  assert.equal(normalizeStatusLabel("  PAYE "), "paye");
  assert.equal(normalizeStatusLabel("Paye\u0301"), "paye");
  assert.equal(normalizeStatusLabel(undefined), "");

  // Un libellé mal orthographié n'entre jamais dans un encaissement.
  assert.equal(isCollectedPayment(makePayment({ statut: "Payé" })), true);
  assert.equal(isCollectedPayment(makePayment({ statut: "paye" })), true);
  assert.equal(isCollectedPayment(makePayment({ statut: "Payéé" })), false);
});

test("montant encaissé : montantPaye, avec repli sur montantTotal", () => {
  assert.equal(getReceivedAmount(makePayment({ montantPaye: 150000 })), 150000);
  assert.equal(
    getReceivedAmount(makePayment({ statut: "Payé", montantPaye: 0, montantTotal: 120000 })),
    120000,
  );
  // Sans montantPaye, un partiel n'est pas majoré arbitrairement.
  assert.equal(
    getReceivedAmount(makePayment({ statut: "Partiel", montantPaye: 0, montantTotal: 120000 })),
    0,
  );
  assert.equal(getReceivedAmount(makePayment({ montantPaye: 0, montantTotal: 0 })), 0);
});

// ----------------------------------------------------------------
// 3. Règle métier : mouvements de caisse
// ----------------------------------------------------------------
test("mouvements de caisse : entrées, sorties, annulations, miroirs", () => {
  const refs = buildPaymentReferenceSet([makePayment({ id: "p1", ref: "PAY-1", quittanceNumero: "QUI-1" })]);

  const entree = makeMovement({ type: "ENTREE", montant: 5000 });
  const encaissement = makeMovement({ type: "ENCAISSEMENT", montant: 5000 });
  const sortie = makeMovement({ type: "SORTIE", montant: 5000 });
  const decaissement = makeMovement({ type: "DECAISSEMENT", montant: 5000 });

  assert.equal(isCountableCashIn(entree, refs), true);
  assert.equal(isCountableCashIn(encaissement, refs), true);
  assert.equal(isCountableCashOut(sortie, refs), true);
  assert.equal(isCountableCashOut(decaissement, refs), true);

  // Miroir de paiement (paiementId ou référence de quittance)
  assert.equal(isPaymentLinkedMovement(makeMovement({ paiementId: "p1" }), refs), true);
  assert.equal(isPaymentLinkedMovement(makeMovement({ justificatifRef: "QUI-1" }), refs), true);
  assert.equal(isPaymentLinkedMovement(makeMovement({ justificatifRef: "QUI-AUTRE" }), refs), false);
  assert.equal(isCountableCashIn(makeMovement({ type: "ENCAISSEMENT", paiementId: "p1" }), refs), false);
  assert.equal(isCountableCashOut(makeMovement({ type: "SORTIE", paiementId: "p1" }), refs), false);

  // Annulation / montant nul
  assert.equal(isCountableCashIn(makeMovement({ type: "ENTREE", statut: "Annulé" }), refs), false);
  assert.equal(isCountableCashOut(makeMovement({ type: "SORTIE", statut: "Annulé" }), refs), false);
  assert.equal(isCountableCashOut(makeMovement({ type: "SORTIE", montant: 0 }), refs), false);

  // Aucun mouvement inventé : les tableaux d'entrée ne sont pas modifiés.
  const entrees = [entree, sortie];
  const copie = entrees.map((m) => ({ ...m }));
  filterCashMovementsOfDay(entrees, JOUR);
  assert.deepEqual(entrees, copie);
});

// ----------------------------------------------------------------
// 4. Pas de double comptage
// ----------------------------------------------------------------
test("aucun double comptage : identifiants dupliqués et miroirs de paiement", () => {
  const paiement = makePayment({ id: "dup", montantPaye: 100000 });
  const miroir = makeMovement({
    id: "cm-miroir",
    type: "ENCAISSEMENT",
    montant: 100000,
    paiementId: "dup",
    categorie: "ENCAISSEMENT_LOYER",
  });

  // Le même paiement transmis deux fois n'est compté qu'une fois.
  const avecDoublon = [paiement, { ...paiement }];
  const row = calendarRow(avecDoublon, [], JOUR);
  assert.equal(row.encaissements, 100000);
  assert.equal(row.nb_paiements, 1);
  assert.equal(filterPaymentsOfDay(avecDoublon, JOUR).length, 1);

  // Paiement + son mouvement miroir : une seule fois.
  const rowMiroir = calendarRow([paiement], [miroir], JOUR);
  assert.equal(rowMiroir.encaissements, 100000);
  assert.equal(rowMiroir.decaissements, 0);

  assertCalendarMatchesReport([paiement, { ...paiement }], [miroir], JOUR);
});

// ----------------------------------------------------------------
// 5. Frontières de mois / de jour
// ----------------------------------------------------------------
test("frontières : jours du mois, mois voisins, dates limites", () => {
  const premierJour = makePayment({ id: "p-1er", montantPaye: 1000, datePaiement: "2026-12-01" });
  const dernierJour = makePayment({ id: "p-31", montantPaye: 2000, datePaiement: "2026-12-31" });
  const moisPrecedent = makePayment({ id: "p-nov", montantPaye: 4000, datePaiement: "2026-11-30" });
  const moisSuivant = makePayment({ id: "p-jan", montantPaye: 8000, datePaiement: "2027-01-01" });

  const paiements = [premierJour, dernierJour, moisPrecedent, moisSuivant];
  const decembre = computeDailyActivity({ payments: paiements, cashMovements: [], year: 2026, month: 12 });

  // Une ligne par jour, format attendu par le composant calendrier.
  assert.equal(decembre.length, 31);
  assert.equal(decembre[0].jour, "2026-12-01 00:00:00");
  assert.equal(decembre[30].jour, "2026-12-31 00:00:00");

  // Aucun débordement d'un mois sur l'autre.
  const totalDecembre = decembre.reduce((sum, r) => sum + r.encaissements, 0);
  assert.equal(totalDecembre, 3000);
  assert.equal(decembre[0].encaissements, 1000);
  assert.equal(decembre[30].encaissements, 2000);

  const novembre = computeDailyActivity({ payments: paiements, cashMovements: [], year: 2026, month: 11 });
  assert.equal(novembre.length, 30);
  assert.equal(novembre.reduce((s, r) => s + r.encaissements, 0), 4000);

  const janvier = computeDailyActivity({ payments: paiements, cashMovements: [], year: 2027, month: 1 });
  assert.equal(janvier.length, 31);
  assert.equal(janvier[0].encaissements, 8000);

  // Février : 28 jours en 2026, 29 en 2024 (bissextile).
  assert.equal(computeDailyActivity({ payments: [], cashMovements: [], year: 2026, month: 2 }).length, 28);
  assert.equal(computeDailyActivity({ payments: [], cashMovements: [], year: 2024, month: 2 }).length, 29);

  // Mois invalide : aucune ligne (aucun crash).
  assert.deepEqual(computeDailyActivity({ payments: [], cashMovements: [], year: 2026, month: 13 }), []);

  // Aucune donnée d'entrée modifiée.
  const copie = paiements.map((p) => ({ ...p }));
  computeDailyActivity({ payments: paiements, cashMovements: [], year: 2026, month: 12 });
  assert.deepEqual(paiements, copie);
});

test("horodatage : calendrier et rapport retiennent le même jour local", () => {
  // Un horodatage n'est pas un jour : la règle est la date locale,
  // la même des deux côtés (getCalendarDate).
  const horodatage = "2026-12-09T12:00:00.000Z";
  const paiement = makePayment({
    id: "p-horo",
    datePaiement: undefined as unknown as string,
    dateHeurePaiement: horodatage,
    montantPaye: 45000,
  });

  const jourLocal = getLocalDateString(new Date(horodatage));
  assert.equal(getPaymentCalendarDay(paiement), jourLocal);

  const rows = computeDailyActivity({ payments: [paiement], cashMovements: [], year: ANNEE, month: MOIS });
  const concerne = rows.filter((r) => r.encaissements > 0);
  assert.equal(concerne.length, 1);
  assert.ok(concerne[0].jour.startsWith(jourLocal));

  // Le rapport du même jour affiche la même somme.
  const html = renderReport(jourLocal, [paiement], []);
  assert.equal(readDisplayedTotal(html, "Total Encaissement"), 45000);
});

test("mouvement de caisse : date d'opération, repli dateHeure / createdAt", () => {
  assert.equal(getCashMovementDay(makeMovement({ dateOperation: "2026-12-09" })), "2026-12-09");
  assert.equal(
    getCashMovementDay(makeMovement({ dateOperation: undefined, dateHeure: "2026-12-08T10:00:00.000Z" })),
    getLocalDateString(new Date("2026-12-08T10:00:00.000Z")),
  );
  assert.equal(getCashMovementDay(makeMovement({ dateOperation: undefined, dateHeure: undefined })), "");
  // Aucune date exploitable : le mouvement n'est jamais inventé.
  assert.equal(filterCashMovementsOfDay([makeMovement({ dateOperation: undefined, dateHeure: undefined })], JOUR).length, 0);
});

// ----------------------------------------------------------------
// 6. Contrat de lecture (source) : sans RPC, sans écriture
// ----------------------------------------------------------------
test("fetchDailyScope / getDailyActivity : lecture seule, paginée, sans RPC ni écriture", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const source = fs.readFileSync(
    path.join(here, "..", "src", "lib", "supabase", "service.ts"),
    "utf8",
  );

  // Fenêtre : les deux fonctions qui constituent le périmètre
  // lu par le calendrier ET par le rapport du jour.
  const debutScope = source.indexOf("export async function fetchDailyScope");
  assert.ok(debutScope >= 0, "fetchDailyScope introuvable");
  const finScope = source.indexOf("\n}", debutScope);
  assert.ok(finScope > debutScope, "fin de fetchDailyScope introuvable");

  const debutActivity = source.indexOf("export async function getDailyActivity");
  assert.ok(debutActivity >= 0, "getDailyActivity introuvable");
  const finActivity = source.indexOf("\n}", debutActivity);
  assert.ok(finActivity > debutActivity, "fin de getDailyActivity introuvable");

  const corps =
    source.slice(debutScope, finScope) + "\n" + source.slice(debutActivity, finActivity);
  const corpsScope = source.slice(debutScope, finScope);
  const corpsActivity = source.slice(debutActivity, finActivity);

  // 1. Plus d'appel à la fonction SQL `get_daily_activity`
  //    (sa règle divergente était la cause de l'écart) :
  assert.equal(corps.includes(".rpc("), false, "un appel RPC subsiste");

  // 2. Les deux lectures sont filtrées par agence (isolation
  //    multi-tenant) :
  assert.equal(
    (corps.match(/\.eq\("agency_id", agencyId\)/g) ?? []).length,
    2,
    "les deux requêtes doivent filtrer sur agency_id",
  );

  // 3. Lecture seule : aucune écriture dans la fonction.
  for (const ecriture of [".insert(", ".update(", ".delete(", ".upsert("]) {
    assert.equal(corps.includes(ecriture), false, `écriture détectée : ${ecriture}`);
  }

  // 4. Les paiements supprimés logiquement sont exclus.
  assert.ok(corps.includes('.is("deleted_at", null)'));

  // 5. L'agrégation passe par la règle canonique partagée.
  assert.ok(corps.includes("computeDailyActivity("));

  // 6. Les deux lectures sont PARCOURUES page par page (aucune
  //    fenêtre unique tronquée par le plafond PostgREST) :
  assert.ok(
    (corpsScope.match(/fetchAllRowsStable/g) ?? []).length >= 2,
    "les deux requêtes doivent passer par la pagination stable",
  );

  // 7. Ordre stable : colonne business + identifiant unique
  //    (tie-break) sur les deux tables → pas d'omission ni de
  //    doublon entre deux pages :
  assert.equal(
    (corpsScope.match(/\.order\("id", \{ ascending: true \}\)/g) ?? []).length,
    2,
    "chaque requête doit être ordonnée par id en second critère",
  );

  // 8. Aucun `.limit()` silencieux sur ce périmètre :
  assert.equal(corpsScope.includes(".limit("), false, "un .limit() tronquerait le périmètre");

  // 9. Le calendrier lit bien le MÊME périmètre que le rapport :
  assert.ok(corpsActivity.includes("fetchDailyScope("));
  // ... et refuse d'afficher des totaux tronqués :
  assert.ok(corpsActivity.includes("!scope.complete"));
  // 10. Périmètre incomplet → REJET explicite (l'écran affiche un
  //     état d'erreur) : jamais un `[]` présenté comme « mois sans
  //     activité » avec des totaux à zéro définitifs.
  assert.ok(
    corpsActivity.includes('throw new Error("PÉRIMÈTRE_INCOMPLET")'),
    "getDailyActivity doit rejeter lorsque le périmètre est incomplet",
  );
});

test("l'ensemble de règles est bien importé par les écrans concernés", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const root = path.join(here, "..", "src", "components");
  const ecrans = [
    "DailyCashReportModal.tsx",
    "DashboardView.tsx",
    "PaymentMethodReportsView.tsx",
    "ReportsView.tsx",
    "CashierDashboardView.tsx",
    "CashRegisterView.tsx",
  ];

  for (const ecran of ecrans) {
    const contenu = fs.readFileSync(path.join(root, ecran), "utf8");
    assert.ok(
      contenu.includes("lib/calculations/dailyAmounts"),
      `${ecran} n'utilise pas la règle canonique partagée`,
    );
  }

  // Le calendrier consomme getDailyActivity (plus la RPC
  // `get_daily_activity`, source de l'écart).
  const calendrier = fs.readFileSync(path.join(root, "DashboardCalendar.tsx"), "utf8");
  assert.ok(calendrier.includes("getDailyActivity("));
  assert.equal(calendrier.includes("get_daily_activity"), false);
});
