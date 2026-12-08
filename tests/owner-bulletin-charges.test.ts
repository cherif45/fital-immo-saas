/**
 * ============================================================
 * TESTS CIBLÉS — Anomalie 2 : charges propriétaire ABSENTES du
 * bulletin, et risque de DOUBLE COMPTAGE d'une facture de travaux
 * déjà transformée en charge par `handleAddInvoice`.
 *
 * Helpers testés :
 *   - `src/lib/bulletinCharges.ts` : sélection des charges du
 *     bulletin (propriétaire + période + statut « Validé ») et
 *     références déjà comptabilisées ;
 *   - `src/lib/bulletinScope.ts`  : construction des lignes de
 *     décaissement avec anti-doublon.
 *
 * Lancement : npx tsx --test tests/owner-bulletin-charges.test.ts
 * ============================================================
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  referencesChargesCouvertes,
  selectChargesBulletin,
} from "../src/lib/bulletinCharges";
import { buildDecaissementsLignes } from "../src/lib/bulletinScope";
import type { BuildingScope } from "../src/lib/bulletinScope";
import type { OwnerCharge } from "../src/types";

// ----------------------------------------------------------------
// Fixtures
// ----------------------------------------------------------------
const PROPRIETAIRE = "prop-1";
const AUTRE_PROPRIETAIRE = "prop-2";
const PERIODE = "novembre 2026";

function charge(overrides: Partial<OwnerCharge>): OwnerCharge {
  return {
    id: "chg-1",
    proprietaireId: PROPRIETAIRE,
    periode: PERIODE,
    typeCharge: "TRAVAUX",
    libelle: "Travaux toiture",
    montant: 145000,
    dateCharge: "2026-11-05",
    statut: "Validé",
    ...overrides,
  };
}

const scope: BuildingScope = {
  selectedBuildingId: "",
  units: [{ id: "unit-1", buildingId: "bld-1" }],
  properties: [{ id: "prp-1", buildingId: "bld-1" }],
  buildings: [{ id: "bld-1" }],
};

// ============================================================
// Sélection des charges du bulletin
// ============================================================
test("selectChargesBulletin : propriétaire + période + statut « Validé »", () => {
  const charges: OwnerCharge[] = [
    charge({ id: "chg-ok" }),
    charge({ id: "chg-autre-periode", periode: "octobre 2026" }),
    charge({ id: "chg-autre-proprio", proprietaireId: AUTRE_PROPRIETAIRE }),
    charge({ id: "chg-en-attente", statut: "En attente" }),
    charge({ id: "chg-annulee", statut: "Annulé" }),
  ];

  const retenues = selectChargesBulletin(charges, {
    proprietaireId: PROPRIETAIRE,
    periodeBulletin: PERIODE,
  });

  assert.deepEqual(
    retenues.map((c) => c.id),
    ["chg-ok"],
  );
});

test("selectChargesBulletin : période comparable quel que soit le format", () => {
  const charges: OwnerCharge[] = [
    charge({ id: "chg-fr", periode: "novembre 2026" }),
    charge({ id: "chg-iso", periode: "2026-11" }),
    charge({ id: "chg-casse", periode: "Novembre 2026" }),
  ];

  const retenues = selectChargesBulletin(charges, {
    proprietaireId: PROPRIETAIRE,
    periodeBulletin: "2026-11",
  });

  assert.equal(retenues.length, 3);
});

test("selectChargesBulletin : entrées invalides ignorées sans crash", () => {
  assert.deepEqual(
    selectChargesBulletin(undefined, {
      proprietaireId: PROPRIETAIRE,
      periodeBulletin: PERIODE,
    }),
    [],
  );
  assert.deepEqual(
    selectChargesBulletin(null, {
      proprietaireId: PROPRIETAIRE,
      periodeBulletin: PERIODE,
    }),
    [],
  );
});

// ============================================================
// Anti-double-comptage facture ↔ charge
// ============================================================
test("referencesChargesCouvertes : refs de factures déjà comptabilisées", () => {
  const refs = referencesChargesCouvertes([
    charge({ id: "a", referenceDocument: "FAC-TRV-0001" }),
    charge({ id: "b", referenceDocument: "  FAC-TRV-0002  " }),
    charge({ id: "c", referenceDocument: undefined }),
  ]);

  assert.deepEqual([...refs].sort(), ["FAC-TRV-0001", "FAC-TRV-0002"]);
});

test("facture déjà transformée en charge : comptée UNE SEULE fois", () => {
  // handleAddInvoice crée la charge avec referenceDocument = ref de la facture.
  const factureRef = "FAC-TRV-0001";
  const charges = [
    charge({ id: "chg-de-la-facture", referenceDocument: factureRef }),
  ];
  const factures = [
    {
      id: "inv-1",
      libelle: "Travaux FAC-TRV-0001",
      montant: 145000,
      bienId: "prp-1",
      documentRef: factureRef,
    },
  ];

  const lignes = buildDecaissementsLignes({
    deductions: [],
    charges: charges.map((c) => ({
      id: c.id,
      libelle: c.libelle,
      montant: c.montant,
      documentRef: c.referenceDocument,
    })),
    invoices: factures,
    maintenance: [],
    scope,
  });

  assert.deepEqual(lignes.map((l) => l.id), ["chg-de-la-facture"]);
  // Aucun double comptage : le montant total est celui de la charge.
  assert.equal(
    lignes.reduce((sum, l) => sum + l.montant, 0),
    145000,
  );
});

test("facture SANS charge correspondante : toujours décaissée", () => {
  const lignes = buildDecaissementsLignes({
    deductions: [],
    charges: [],
    invoices: [
      {
        id: "inv-2",
        libelle: "Autre FAC-TRV-0002",
        montant: 60000,
        bienId: "prp-1",
        documentRef: "FAC-TRV-0002",
      },
    ],
    maintenance: [],
    scope,
  });

  assert.deepEqual(lignes.map((l) => l.id), ["inv-2"]);
});

test("charges + factures distinctes : toutes présentes, aucune en double", () => {
  const lignes = buildDecaissementsLignes({
    deductions: [
      { id: "ded-1", libelle: "Assurance", montant: 25000 },
    ],
    charges: [
      {
        id: "chg-1",
        libelle: "Prêt bancaire",
        montant: 50000,
        documentRef: undefined,
      },
      {
        id: "chg-2",
        libelle: "Travaux toiture",
        montant: 145000,
        documentRef: "FAC-TRV-0001",
      },
    ],
    invoices: [
      {
        id: "inv-couvert",
        libelle: "Travaux FAC-TRV-0001",
        montant: 145000,
        bienId: "prp-1",
        documentRef: "FAC-TRV-0001",
      },
      {
        id: "inv-libre",
        libelle: "Frais de dossier",
        montant: 30000,
        bienId: undefined,
        documentRef: "FAC-0009",
      },
    ],
    maintenance: [
      { id: "mnt-1", libelle: "Réfection", montant: 87500, bienId: "prp-1" },
    ],
    scope,
  });

  const ids = lignes.map((l) => l.id);
  assert.deepEqual(ids, [
    "ded-1",
    "chg-1",
    "chg-2",
    "inv-libre",
    "mnt-1",
  ]);
  assert.equal(new Set(ids).size, ids.length, "aucune ligne dupliquée");
  assert.equal(
    lignes.reduce((sum, l) => sum + l.montant, 0),
    25000 + 50000 + 145000 + 30000 + 87500,
  );
});

test("opérations sans référence ne masquent aucune facture", () => {
  const lignes = buildDecaissementsLignes({
    deductions: [],
    charges: [
      // Charge sans référence document : elle s'ajoute, elle ne
      // remplace aucune facture.
      { id: "chg-sans-ref", libelle: "Charge diverses", montant: 10000 },
    ],
    invoices: [
      {
        id: "inv-x",
        libelle: "Autre FAC-X",
        montant: 20000,
        bienId: "prp-1",
        documentRef: "FAC-X",
      },
    ],
    maintenance: [],
    scope,
  });

  assert.deepEqual(lignes.map((l) => l.id), ["chg-sans-ref", "inv-x"]);
});
