/**
 * ============================================================
 * TESTS CIBLÉS — Anomalie 4 : liste des biens INCOMPLÈTE dans les
 * sélecteurs Factures / Travaux.
 *
 * `App.tsx` transmet déjà `buildings`, `units` et `properties`, mais
 * `InvoicesView` n'utilisait que `properties` (un seul bien proposé).
 *
 * `src/lib/bienOptions.ts` construit la liste complète et retrouve
 * propriétaire + locataire à partir d'identifiants STABLES.
 *
 * Lancement : npx tsx --test tests/invoices-bien-options.test.ts
 * ============================================================
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildBienOptions,
  grouperBienOptions,
  resolverBien,
  trouverBienOption,
} from "../src/lib/bienOptions";
import type { BienCatalogue } from "../src/lib/bienOptions";
import type { Building, Property, Tenant, Unit } from "../src/types";

// ----------------------------------------------------------------
// Fixtures : 1 immeuble, 2 logements, 2 biens (1 rattaché, 1 libre)
// ----------------------------------------------------------------
const buildings = [
  { id: "bld-1", nom: "Résidence Kermel", proprietaireId: "prop-1", ref: "IMM-01" },
] as unknown as Building[];

const units = [
  {
    id: "unit-1",
    nom: "Appartement 1",
    buildingId: "bld-1",
    buildingNom: "Résidence Kermel",
    proprietaireId: "prop-1",
  },
  {
    id: "unit-2",
    nom: "Appartement 2",
    buildingId: "bld-1",
    buildingNom: "Résidence Kermel",
    proprietaireId: "prop-1",
    locataireActuelId: "loc-3",
    locataireActuelNom: "Karim Ba",
  },
] as unknown as Unit[];

const properties = [
  {
    id: "prp-1",
    nom: "Villa Fatick",
    quartier: "Fatick",
    buildingId: undefined,
    proprietaireId: "prop-2",
  },
  {
    id: "prp-2",
    nom: "Magasin Centre",
    quartier: "Centre",
    buildingId: "bld-1",
    proprietaireId: "prop-1",
  },
] as unknown as Property[];

const tenants = [
  {
    id: "loc-1",
    prenom: "Aïssatou",
    nom: "Ndiaye",
    bienId: "unit-1",
    proprietaireId: "prop-1",
  },
  {
    id: "loc-2",
    prenom: "Moussa",
    nom: "Diallo",
    bienId: "prp-1",
    proprietaireId: "prop-2",
  },
] as unknown as Tenant[];

const catalogue: BienCatalogue = { buildings, units, properties, tenants };

// ============================================================
// Construction de la liste
// ============================================================
test("les immeubles, les logements et les biens sont tous proposés", () => {
  const options = buildBienOptions(catalogue);
  const ids = options.map((o) => o.id);

  // L'ancien comportement (properties uniquement) ne proposait que
  // prp-1 / prp-2 : les 4 autres biens étaient invisibles.
  assert.deepEqual(
    [...ids].sort(),
    ["bld-1", "prp-1", "prp-2", "unit-1", "unit-2"],
  );
  assert.equal(new Set(ids).size, ids.length, "aucun identifiant dupliqué");
});

test("les identifiants sont STABLES : jamais le nom du bien", () => {
  const options = buildBienOptions(catalogue);

  options.forEach((option) => {
    const objet =
      buildings.find((b) => b.id === option.id) ||
      units.find((u) => u.id === option.id) ||
      properties.find((p) => p.id === option.id);
    assert.ok(objet, `option ${option.id} sans objet correspondant`);
    assert.notEqual(option.id, option.nom, "l'id ne doit jamais être le nom");
    // L'id correspond bien à l'objet, pas à un libellé.
    assert.equal((objet as { id: string }).id, option.id);
  });
});

test("regroupement clair : immeubles, logements, biens indépendants / rattachés", () => {
  const groupes = grouperBienOptions(buildBienOptions(catalogue));

  assert.deepEqual(
    groupes.map((g) => g.groupe),
    [
      "Immeubles",
      "Logements",
      "Biens indépendants",
      "Biens rattachés à un immeuble",
    ],
  );
  assert.deepEqual(
    groupes[0].options.map((o) => o.id),
    ["bld-1"],
  );
  assert.deepEqual(
    groupes[1].options.map((o) => o.id),
    ["unit-1", "unit-2"],
  );
  assert.deepEqual(
    groupes[2].options.map((o) => o.id),
    ["prp-1"],
  );
  assert.deepEqual(
    groupes[3].options.map((o) => o.id),
    ["prp-2"],
  );
});

test("trouverBienOption : recherche par identifiant", () => {
  const options = buildBienOptions(catalogue);

  assert.equal(trouverBienOption(options, "unit-2")?.nom, "Appartement 2");
  assert.equal(trouverBienOption(options, "nom-inexistant"), undefined);
  assert.equal(trouverBienOption(options, undefined), undefined);
  assert.equal(trouverBienOption(options, "Résidence Kermel"), undefined);
});

// ============================================================
// Résolution propriétaire + locataire
// ============================================================
test("immeuble sélectionné : propriétaire et locataire retrouvés", () => {
  const resolu = resolverBien(catalogue, "bld-1");

  assert.ok(resolu);
  assert.equal(resolu!.bienId, "bld-1");
  assert.equal(resolu!.bienNom, "Résidence Kermel");
  assert.equal(resolu!.proprietaireId, "prop-1");
  assert.equal(resolu!.categorie, "immeuble");
  // Locataire d'UNE des unités de l'immeuble.
  assert.equal(resolu!.locataireId, "loc-1");
  assert.equal(resolu!.locataireNom, "Aïssatou Ndiaye");
});

test("logement sélectionné : propriétaire + locataire occupant", () => {
  const resolu = resolverBien(catalogue, "unit-1");

  assert.ok(resolu);
  assert.equal(resolu!.bienId, "unit-1");
  assert.equal(resolu!.bienNom, "Appartement 1");
  assert.equal(resolu!.proprietaireId, "prop-1");
  assert.equal(resolu!.locataireId, "loc-1");
  assert.equal(resolu!.locataireNom, "Aïssatou Ndiaye");
});

test("logement sans locataire dans la liste : repli sur locataireActuel", () => {
  const resolu = resolverBien(catalogue, "unit-2");

  assert.ok(resolu);
  assert.equal(resolu!.locataireId, "loc-3");
  assert.equal(resolu!.locataireNom, "Karim Ba");
  assert.equal(resolu!.proprietaireId, "prop-1");
});

test("bien indépendant sélectionné : son propre propriétaire", () => {
  const resolu = resolverBien(catalogue, "prp-1");

  assert.ok(resolu);
  assert.equal(resolu!.bienId, "prp-1");
  assert.equal(resolu!.bienNom, "Villa Fatick");
  assert.equal(resolu!.proprietaireId, "prop-2");
  assert.equal(resolu!.locataireId, "loc-2");
  assert.equal(resolu!.locataireNom, "Moussa Diallo");
});

test("bien rattaché à un immeuble : conservé et correctement résolu", () => {
  const resolu = resolverBien(catalogue, "prp-2");

  assert.ok(resolu);
  assert.equal(resolu!.bienId, "prp-2");
  assert.equal(resolu!.categorie, "bien");
  assert.equal(resolu!.proprietaireId, "prop-1");
});

test("identifiant inconnu ou vide : aucune résolution inventée", () => {
  assert.equal(resolverBien(catalogue, "id-inexistant"), null);
  assert.equal(resolverBien(catalogue, ""), null);
  assert.equal(resolverBien(catalogue, undefined), null);
});

test("catalogue vide : aucune option, aucun crash", () => {
  const vide: BienCatalogue = {
    buildings: [],
    units: [],
    properties: [],
    tenants: [],
  };

  assert.deepEqual(buildBienOptions(vide), []);
  assert.deepEqual(grouperBienOptions([]), []);
  assert.equal(resolverBien(vide, "bld-1"), null);
});
