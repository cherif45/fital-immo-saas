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
  listerCategories,
  optionsPourCategorie,
  immeublesDeOptions,
  logementsDeImmeuble,
  libelleProgressif,
  premiereCategorie,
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

// ============================================================
// SÉLECTEUR PROGRESSIF (Problème 2) : catégorie → immeuble →
// logements de cet immeuble, libellés contextualisés.
// ============================================================

/** 2 immeubles (dont un SANS quartier) + 2 chambres homonymes. */
const catalog2: BienCatalogue = {
  buildings: [
    {
      id: "bld-a",
      nom: "Résidence A",
      quartier: "Grand Standing",
      proprietaireId: "prop-1",
    },
    {
      id: "bld-b",
      nom: "Résidence B",
      // Aucun quartier / adresse / ville : ne jamais inventer.
      proprietaireId: "prop-2",
    },
  ] as unknown as Building[],
  units: [
    {
      id: "unit-a2",
      nom: "Chambre 02",
      type: "Chambre simple",
      buildingId: "bld-a",
      proprietaireId: "prop-1",
    },
    {
      id: "unit-b2",
      nom: "Chambre 02",
      type: "Chambre simple",
      buildingId: "bld-b",
      proprietaireId: "prop-2",
    },
    {
      id: "unit-a3",
      nom: "Appartement 1er étage",
      buildingId: "bld-a",
      proprietaireId: "prop-1",
    },
  ] as unknown as Unit[],
  properties: [
    {
      id: "prp-libre",
      nom: "Boutique indépendante",
      quartier: "Mbour 1",
      proprietaireId: "prop-3",
    },
    {
      id: "prp-att",
      nom: "Garage",
      buildingId: "bld-b",
      proprietaireId: "prop-2",
    },
  ] as unknown as Property[],
  tenants: [] as unknown as Tenant[],
};

test("progressif : seules les catégories réellement présentes sont proposées", () => {
  const options = buildBienOptions(catalog2);
  const categories = listerCategories(options);

  assert.deepEqual(
    categories.map((c) => c.id),
    ["immeuble", "unite", "bien", "bien-rattache"],
  );
  assert.equal(premiereCategorie(options), "immeuble");
  assert.equal(premiereCategorie([]), null);
});

test("progressif : après le choix d'un immeuble, SEULS ses logements", () => {
  const options = buildBienOptions(catalog2);
  const immeubles = immeublesDeOptions(options);

  assert.deepEqual(
    immeubles.map((o) => o.id),
    ["bld-a", "bld-b"],
  );

  // Aucun immeuble choisi → aucun logement proposé.
  assert.deepEqual(logementsDeImmeuble(options, undefined), []);
  assert.deepEqual(logementsDeImmeuble(options, ""), []);

  const logementsA = logementsDeImmeuble(options, "bld-a");
  const logementsB = logementsDeImmeuble(options, "bld-b");

  assert.deepEqual(logementsA.map((o) => o.id), ["unit-a2", "unit-a3"]);
  assert.deepEqual(logementsB.map((o) => o.id), ["unit-b2"]);
  // Jamais de logement d'un autre immeuble dans la liste.
  assert.ok(!logementsA.some((o) => o.immeubleId === "bld-b"));
  assert.ok(!logementsB.some((o) => o.immeubleId === "bld-a"));
});

test("progressif : 2 chambres homonymes restent différenciées", () => {
  const options = buildBienOptions(catalog2);
  const chambres = options.filter((o) => o.nom === "Chambre 02");

  assert.equal(chambres.length, 2, "deux chambres portent le même nom");
  assert.notEqual(chambres[0].id, chambres[1].id, "ids stables distincts");

  const libelles = chambres.map((c) => libelleProgressif(c));
  assert.notEqual(libelles[0], libelles[1], "libellés distincts");

  const a = chambres.find((c) => c.id === "unit-a2")!;
  const b = chambres.find((c) => c.id === "unit-b2")!;
  assert.ok(libelleProgressif(a).includes("Résidence A"));
  assert.ok(libelleProgressif(b).includes("Résidence B"));
  // Le libellé n'est PAS un identifiant : l'id reste stable.
  assert.ok(!libelleProgressif(a).includes(a.id));
});

test("progressif : immeuble affiché avec son quartier réel", () => {
  const options = buildBienOptions(catalog2);
  const resA = options.find((o) => o.id === "bld-a")!;
  const resB = options.find((o) => o.id === "bld-b")!;

  assert.equal(libelleProgressif(resA), "Immeuble Résidence A — Grand Standing");
  // Sans quartier : on n'en fabrique JAMAIS un.
  assert.equal(libelleProgressif(resB), "Immeuble Résidence B");
  assert.ok(!libelleProgressif(resB).includes("—"));
});

test("progressif : logement = nom + immeuble + quartier de l'immeuble", () => {
  const options = buildBienOptions(catalog2);
  const a2 = options.find((o) => o.id === "unit-a2")!;
  const a3 = options.find((o) => o.id === "unit-a3")!;
  const b2 = options.find((o) => o.id === "unit-b2")!;

  assert.equal(
    libelleProgressif(a2),
    "Chambre 02 — Immeuble Résidence A — Grand Standing",
  );
  assert.equal(
    libelleProgressif(a3),
    "Appartement 1er étage — Immeuble Résidence A — Grand Standing",
  );
  // Immeuble sans quartier : contexte d'immeuble seul, rien d'inventé.
  assert.equal(libelleProgressif(b2), "Chambre 02 — Immeuble Résidence B");
});

test("progressif : bien indépendant = nom + son propre quartier", () => {
  const options = buildBienOptions(catalog2);
  const libre = options.find((o) => o.id === "prp-libre")!;

  assert.equal(libre.categorie, "bien");
  assert.equal(libre.immeubleId, undefined);
  assert.equal(libelleProgressif(libre), "Boutique indépendante — Mbour 1");

  // Sélection possible en catégorie « Bien indépendant ».
  const independants = optionsPourCategorie(options, "bien");
  assert.deepEqual(independants.map((o) => o.id), ["prp-libre"]);
});

test("progressif : bien rattaché à un immeuble bien séparé", () => {
  const options = buildBienOptions(catalog2);

  assert.deepEqual(
    optionsPourCategorie(options, "bien-rattache").map((o) => o.id),
    ["prp-att"],
  );
  assert.ok(
    !optionsPourCategorie(options, "bien").some((o) => o.id === "prp-att"),
    "un bien rattaché n'est jamais proposé comme indépendant",
  );
  const att = options.find((o) => o.id === "prp-att")!;
  assert.equal(libelleProgressif(att), "Garage — Immeuble Résidence B");
});

test("progressif : ids et propriétaire conservés à chaque niveau", () => {
  const options = buildBienOptions(catalog2);

  for (const option of options) {
    assert.ok(option.id, "identifiant stable obligatoire");
    assert.notEqual(option.id, option.nom, "jamais le nom comme identifiant");
    assert.ok(
      option.proprietaireId,
      `propriétaire manquant pour ${option.id}`,
    );
  }

  // Résolution propriétaire du logement choisi dans l'immeuble B.
  const resolu = resolverBien(catalog2, "unit-b2");
  assert.ok(resolu);
  assert.equal(resolu!.bienId, "unit-b2");
  assert.equal(resolu!.bienNom, "Chambre 02");
  assert.equal(resolu!.proprietaireId, "prop-2");
});

test("progressif : aucun quartier absent dans les libellés", () => {
  const options = buildBienOptions(catalog2);

  for (const option of options) {
    const libelle = libelleProgressif(option);
    assert.ok(!libelle.endsWith("—"), `libellé se terminant par « — » : ${libelle}`);
    assert.ok(
      !libelle.includes("— —"),
      `libellé avec séparateur vide : ${libelle}`,
    );
    assert.ok(!/\s{2,}/.test(libelle), `libellé avec espaces vides : ${libelle}`);
  }
});

test("progressif : catalogue vide → aucune catégorie, aucun crash", () => {
  assert.deepEqual(listerCategories([]), []);
  assert.deepEqual(optionsPourCategorie([], "immeuble"), []);
  assert.deepEqual(immeublesDeOptions([]), []);
  assert.deepEqual(logementsDeImmeuble([], "bld-x"), []);
  assert.equal(libelleProgressif(undefined as unknown as never), "");
});
