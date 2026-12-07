/**
 * ============================================================
 * TESTS CIBLÉS — Problème 3 : décaissement contaminant les autres
 * biens / immeubles du même propriétaire (bulletin de versement).
 *
 * Le helper pur `src/lib/bulletinScope.ts` est exactement celui que
 * OwnerBulletinModal utilise pour construire ses lignes de
 * décaissement : ces tests vérifient la règle d'imputation ET les
 * montants / soldes de chaque immeuble indépendamment.
 *
 * Lancement : npx tsx --test tests/bulletin-building-scope.test.ts
 * ============================================================
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildDecaissementsLignes,
  isInBuildingScope,
} from "../src/lib/bulletinScope";
import type { BuildingScope, DecaissementSource } from "../src/lib/bulletinScope";

// ----------------------------------------------------------------
// Jeu de données : UN propriétaire, DEUX immeubles, DEUX biens.
// ----------------------------------------------------------------
const units = [
  { id: "unit-1", buildingId: "bld-1" },
  { id: "unit-2", buildingId: "bld-1" },
  { id: "unit-3", buildingId: "bld-2" },
  { id: "unit-4", buildingId: "bld-2" },
];

const properties = [
  { id: "prp-1", buildingId: "bld-1" },
  { id: "prp-2", buildingId: "bld-2" },
];

const buildingsList = [{ id: "bld-1" }, { id: "bld-2" }];

const scopeBld1: BuildingScope = {
  selectedBuildingId: "bld-1",
  units,
  properties,
  buildings: buildingsList,
};
const scopeBld2: BuildingScope = {
  selectedBuildingId: "bld-2",
  units,
  properties,
  buildings: buildingsList,
};
const scopeTous: BuildingScope = {
  selectedBuildingId: "",
  units,
  properties,
  buildings: buildingsList,
};

/** Déduction propriétaire : le modèle OwnerDeduction n'a PAS de bienId. */
const deductions: DecaissementSource[] = [
  { id: "ded-1", libelle: "Assurance habitation", montant: 25000 },
];

const invoices: DecaissementSource[] = [
  // Décaissement sur le bien de l'immeuble 1.
  { id: "inv-1", libelle: "Travaux FAC-2026-0142", montant: 145000, bienId: "prp-1" },
  // Décaissement sur le bien de l'immeuble 2.
  { id: "inv-2", libelle: "Travaux FAC-2026-0155", montant: 60000, bienId: "prp-2" },
];

const maintenance: DecaissementSource[] = [
  // Intervention imputable au propriétaire, bien de l'immeuble 1.
  { id: "mnt-1", libelle: "Réfection toiture", montant: 87500, bienId: "prp-1" },
];

function total(lignes: { montant: number }[]): number {
  return lignes.reduce((sum, ligne) => sum + ligne.montant, 0);
}

// ============================================================
// Règle d'imputation (matrice complète)
// ============================================================
test("sans immeuble sélectionné : toutes les opérations sont incluses", () => {
  assert.equal(isInBuildingScope("prp-1", scopeTous), true);
  assert.equal(isInBuildingScope("prp-2", scopeTous), true);
  assert.equal(isInBuildingScope(undefined, scopeTous), true);
});

test("opération sans bienId : toujours incluse (niveau propriétaire)", () => {
  assert.equal(isInBuildingScope(undefined, scopeBld1), true);
  assert.equal(isInBuildingScope("", scopeBld1), true);
  assert.equal(isInBuildingScope(undefined, scopeBld2), true);
});

test("bienId = immeuble sélectionné : inclus (lien direct)", () => {
  assert.equal(isInBuildingScope("bld-1", scopeBld1), true);
  assert.equal(isInBuildingScope("bld-2", scopeBld1), false);
  assert.equal(isInBuildingScope("bld-2", scopeBld2), true);
});

test("bienId = unité : rattachée à SON immeuble uniquement", () => {
  assert.equal(isInBuildingScope("unit-1", scopeBld1), true);
  assert.equal(isInBuildingScope("unit-3", scopeBld1), false);
  assert.equal(isInBuildingScope("unit-3", scopeBld2), true);
  assert.equal(isInBuildingScope("unit-1", scopeBld2), false);
});

test("bienId = bien portant un buildingId : rattaché à SON immeuble", () => {
  assert.equal(isInBuildingScope("prp-1", scopeBld1), true);
  assert.equal(isInBuildingScope("prp-1", scopeBld2), false);
  assert.equal(isInBuildingScope("prp-2", scopeBld2), true);
  assert.equal(isInBuildingScope("prp-2", scopeBld1), false);
});

test("bien sans buildingId ou référence inconnue : inclus (non résolu)", () => {
  const scope: BuildingScope = {
    selectedBuildingId: "bld-2",
    units,
    properties: [{ id: "prp-sans-immeuble" }],
  };
  // Bien réel mais sans immeuble renseigné : on ne masque pas.
  assert.equal(isInBuildingScope("prp-sans-immeuble", scope), true);
  // Référence totalement inconnue : on ne devine pas, on inclut.
  assert.equal(isInBuildingScope("toto-inexistant", scope), true);
  assert.equal(isInBuildingScope("toto-inexistant", scopeBld1), true);
});

// ============================================================
// Scénario client : décaissement sur le bien 1 sans effet sur le bien 2
// ============================================================
test("décaissement du bien 1 absent du bulletin de l'immeuble 2", () => {
  const lignes2 = buildDecaissementsLignes({
    deductions,
    invoices,
    maintenance,
    scope: scopeBld2,
  });
  const ids2 = lignes2.map((l) => l.id);

  // L'opération de l'immeuble 1 n'apparaît PAS sur l'immeuble 2…
  assert.equal(ids2.includes("inv-1"), false);
  assert.equal(ids2.includes("mnt-1"), false);
  // …mais la déduction propriétaire (sans bienId) reste visible.
  assert.deepEqual(ids2, ["ded-1", "inv-2"]);
});

test("montants de chaque immeuble calculés indépendamment", () => {
  const lignes1 = buildDecaissementsLignes({
    deductions,
    invoices,
    maintenance,
    scope: scopeBld1,
  });
  const lignes2 = buildDecaissementsLignes({
    deductions,
    invoices,
    maintenance,
    scope: scopeBld2,
  });

  // Immeuble 1 : déduction + facture + intervention de SON bien.
  assert.equal(total(lignes1), 25000 + 145000 + 87500); // 257 500
  // Immeuble 2 : déduction + facture de SON bien uniquement.
  assert.equal(total(lignes2), 25000 + 60000); // 85 000

  // Vue d'ensemble (aucune sélection) : tout est présent, une seule fois.
  const lignesTous = buildDecaissementsLignes({
    deductions,
    invoices,
    maintenance,
    scope: scopeTous,
  });
  assert.equal(total(lignesTous), 25000 + 145000 + 87500 + 60000); // 317 500
  assert.equal(lignesTous.length, 4);
});

test("soldes nets : indépendants entre les 2 immeubles du propriétaire", () => {
  // Miroir de OwnerBulletinModal : net = totalNet - décaissements + encaissements.
  const net = (totalNet: number, lignes: { montant: number }[], encaissements: number) =>
    totalNet - total(lignes) + encaissements;

  const sourcesCompletes = { deductions, invoices, maintenance };
  // Lignes de loyer propres à chaque immeuble (données indépendantes).
  const totalNet1 = 250000;
  const totalNet2 = 150000;
  const encaissements1 = 10000;
  const encaissements2 = 5000;

  const lignes1 = buildDecaissementsLignes({ ...sourcesCompletes, scope: scopeBld1 });
  const lignes2 = buildDecaissementsLignes({ ...sourcesCompletes, scope: scopeBld2 });

  assert.equal(net(totalNet1, lignes1, encaissements1), 250000 - 257500 + 10000); // 2 500
  assert.equal(net(totalNet2, lignes2, encaissements2), 150000 - 85000 + 5000); // 70 000

  // Supprimer les opérations de l'immeuble 2 ne change NI le montant
  // NI le solde de l'immeuble 1 (et inversement).
  const sansIm2 = {
    deductions,
    invoices: invoices.filter((i) => i.bienId === "prp-1"),
    maintenance,
  };
  const lignes1SansIm2 = buildDecaissementsLignes({ ...sansIm2, scope: scopeBld1 });
  assert.equal(total(lignes1SansIm2), total(lignes1));
  assert.equal(net(totalNet1, lignes1SansIm2, encaissements1), net(totalNet1, lignes1, encaissements1));

  const sansIm1 = {
    deductions,
    invoices: invoices.filter((i) => i.bienId === "prp-2"),
    maintenance: [],
  };
  const lignes2SansIm1 = buildDecaissementsLignes({ ...sansIm1, scope: scopeBld2 });
  assert.equal(total(lignes2SansIm1), total(lignes2));
  assert.equal(net(totalNet2, lignes2SansIm1, encaissements2), net(totalNet2, lignes2, encaissements2));
});

test("ancienne opération sans bienId : jamais rattachée arbitrairement", () => {
  // Elle reste visible sur les DEUX immeubles (niveau propriétaire).
  for (const scope of [scopeBld1, scopeBld2, scopeTous]) {
    const lignes = buildDecaissementsLignes({
      deductions,
      invoices: [],
      maintenance: [],
      scope,
    });
    assert.deepEqual(
      lignes.map((l) => l.id),
      ["ded-1"],
    );
  }
});
