/**
 * ============================================================
 * TESTS CIBLÉS — Problème 2 : tableau « Factures émises » vide
 * dans le rapport de caisse du jour.
 *
 * Vérifie le filtre réellement utilisé par DailyCashReportModal
 * (`filterInvoicesOfDay`) : date métier prioritaire
 * (dateFacture → dateEmission → createdAt), une facture dans une
 * seule journée, aucune facture inventée, et le tableau
 * d'encaissement / solde de caisse qui ne doit pas en dépendre.
 *
 * Lancement : npx tsx --test tests/daily-cash-invoices-date.test.ts
 * ============================================================
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { filterInvoicesOfDay } from "../src/components/DailyCashReportModal";
import type { Invoice } from "../src/types";

const AUJOURDHUI = "2026-12-06";
const VEILLE = "2026-12-05";

function makeInvoice(overrides: Record<string, unknown>): Invoice {
  return {
    id: "inv-x",
    ref: "FAC-TEST-1",
    type: "Autre",
    total: 10000,
    statut: "Émise",
    ...overrides,
  } as unknown as Invoice;
}

test("facture sans createdAt mais datée d'aujourd'hui : visible (le fix)", () => {
  const facture = makeInvoice({
    id: "inv-sans-creation",
    ref: "FAC-2026-0153",
    dateFacture: AUJOURDHUI,
  });
  // L'ancien filtre (createdAt obligatoire) excluait cette facture.
  assert.equal(facture.createdAt, undefined);

  const rapport = filterInvoicesOfDay([facture], AUJOURDHUI);
  assert.deepEqual(
    rapport.map((i) => i.id),
    ["inv-sans-creation"],
  );
});

test("facture créée aujourd'hui mais émise la veille : rapport de la veille uniquement", () => {
  const facture = makeInvoice({
    id: "inv-retro",
    dateFacture: VEILLE,
    createdAt: `${AUJOURDHUI}T09:00:00.000Z`,
  });

  // Date métier prioritaire sur la date de création.
  assert.deepEqual(
    filterInvoicesOfDay([facture], VEILLE).map((i) => i.id),
    ["inv-retro"],
  );
  assert.deepEqual(filterInvoicesOfDay([facture], AUJOURDHUI), []);
});

test("repli sur dateEmission quand dateFacture est absente", () => {
  const facture = makeInvoice({
    id: "inv-emission",
    dateEmission: AUJOURDHUI,
    createdAt: `${VEILLE}T23:30:00.000Z`,
  });

  assert.deepEqual(
    filterInvoicesOfDay([facture], AUJOURDHUI).map((i) => i.id),
    ["inv-emission"],
  );
  assert.deepEqual(filterInvoicesOfDay([facture], VEILLE), []);
});

test("facture d'un autre jour : absente du rapport du jour", () => {
  const facture = makeInvoice({
    id: "inv-autre-jour",
    dateFacture: VEILLE,
    createdAt: `${VEILLE}T10:00:00.000Z`,
  });

  assert.deepEqual(filterInvoicesOfDay([facture], AUJOURDHUI), []);
});

test("facture sans aucune date exploitable : jamais inventée dans un rapport", () => {
  const facture = makeInvoice({ id: "inv-sans-date" });

  assert.deepEqual(filterInvoicesOfDay([facture], AUJOURDHUI), []);
  assert.deepEqual(filterInvoicesOfDay([facture], VEILLE), []);
});

test("mélange de factures : seules celles du jour, sans doublon", () => {
  const factures = [
    makeInvoice({ id: "a", dateFacture: AUJOURDHUI, createdAt: `${AUJOURDHUI}T08:00:00.000Z` }),
    makeInvoice({ id: "b", dateFacture: VEILLE }),
    makeInvoice({ id: "c", dateEmission: AUJOURDHUI }),
    makeInvoice({ id: "d" }), // aucune date
    // Doublon de « a » (même identifiant) : une seule entrée.
    makeInvoice({ id: "a", dateFacture: AUJOURDHUI }),
  ];

  assert.deepEqual(
    filterInvoicesOfDay(factures, AUJOURDHUI).map((i) => i.id),
    ["a", "c"],
  );
});

test("le filtre ne modifie ni le tableau d'entrée ni les autres données", () => {
  const factures = [
    makeInvoice({ id: "a", dateFacture: AUJOURDHUI }),
    makeInvoice({ id: "b", dateFacture: VEILLE }),
  ];
  const copie = factures.map((f) => ({ ...f }));

  filterInvoicesOfDay(factures, AUJOURDHUI);

  // Aucune mutation : les totaux d'encaissement / solde de caisse,
  // qui n'utilisent pas ce tableau, restent inchangés par construction.
  assert.deepEqual(factures, copie);
});
