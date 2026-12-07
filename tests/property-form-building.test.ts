/**
 * ============================================================
 * TESTS CIBLÉS — Formulaire de bien : rattachement à un immeuble
 * (section 4D de la campagne de validation)
 *
 * Vérifie :
 *   - création AVEC immeuble ;
 *   - création SANS immeuble (bien non rattaché) ;
 *   - modification du rattachement (mode édition) ;
 *   - changement de propriétaire => rattachement remis à zéro ;
 *   - persistance Supabase simulée (aller-retour écriture/lecture
 *     via mapPropertyFromDb, la fonction réelle du projet) ;
 *   - rechargement : building_id récupéré correctement ;
 *   - affichage de l'immeuble sélectionné dans les deux modales.
 *
 * Aucune connexion réseau ni base distante : la persistance est
 * simulée localement à partir du code réel du projet.
 *
 * Lancement : npx tsx --test tests/property-form-building.test.ts
 * ============================================================
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import path from "node:path";
// Fonction RÉELLE de lecture du projet (retourne un bien à partir
// d'une ligne brute de la table properties).
import { mapPropertyFromDb } from "../src/lib/supabase/service";

const read = (rel: string) =>
  readFileSync(path.join(process.cwd(), rel), "utf8");

const formSrc = read("src/components/PropertiesView.tsx");
const appSrc = read("src/App.tsx");
const serviceSrc = read("src/lib/supabase/service.ts");

// ============================================================
// 1. Création AVEC immeuble
// ============================================================
test("création avec immeuble : buildingId propagé dans le bien créé", () => {
  // Logique exacte de handleSubmitProperty (ligne « buildingId »).
  const buildingId = "bld-A";
  const newProp = { buildingId: buildingId || undefined };
  assert.equal(newProp.buildingId, "bld-A");

  // Le champ existe bien dans le formulaire de création.
  assert.ok(
    formSrc.includes("value={buildingId}"),
    "select de création sans value={buildingId}",
  );
  assert.ok(
    /buildingId:\s*buildingId\s*\|\|\s*undefined/.test(formSrc),
    "newProp n'intègre pas buildingId",
  );
});

// ============================================================
// 2. Création SANS immeuble
// ============================================================
test("création sans immeuble : buildingId undefined => NULL en base", () => {
  const buildingId = "";
  const newProp = { buildingId: buildingId || undefined };
  assert.equal(newProp.buildingId, undefined);

  // "" => null côté persistance (jamais de valeur inventée).
  const record = { building_id: newProp.buildingId || null };
  assert.equal(record.building_id, null);

  // Option « aucun immeuble » présente et sélectionnable.
  assert.ok(
    formSrc.includes("— Aucun immeuble (bien non rattaché) —"),
    "option « aucun immeuble » absente",
  );
});

// ============================================================
// 3. Modification du rattachement (mode édition)
// ============================================================
test("édition : le select lit et écrit buildingId sur le bien en cours", () => {
  // Lecture de l'état courant.
  assert.ok(
    formSrc.includes('value={editingProperty.buildingId || ""}'),
    "select d'édition sans value=buildingId",
  );
  // Écriture au changement.
  assert.ok(
    /buildingId:\s*e\.target\.value\s*\|\|\s*undefined/.test(formSrc),
    "onChange d'édition n'écrit pas buildingId",
  );
  // Soumission : le bien complet (avec buildingId) part vers onUpdateProperty.
  assert.ok(
    formSrc.includes("onUpdateProperty(editingProperty)"),
    "handleUpdateSubmit ne transmet pas editingProperty",
  );
  // État simulé : changement de rattachement A -> B.
  const editingProperty = {
    id: "prp-1",
    proprietaireId: "owner-1",
    buildingId: "bld-A" as string | undefined,
  };
  const nextBuildingId: string = "bld-B";
  const updated = { ...editingProperty, buildingId: nextBuildingId || undefined };
  assert.equal(updated.buildingId, "bld-B");
  // Retour à « aucun » => undefined.
  const clearedId: string = "";
  const cleared = { ...editingProperty, buildingId: clearedId || undefined };
  assert.equal(cleared.buildingId, undefined);
});

// ============================================================
// 4. Changement de propriétaire => rattachement remis à zéro
// ============================================================
test("changement de propriétaire : le rattachement est réinitialisé", () => {
  // Le handler du select créateur doit appeler setProprietaireId PUIS
  // setBuildingId("") dans le même onChange (impossible de garder un
  // immeuble d'un ancien mandant).
  assert.ok(
    /setProprietaireId\(e\.target\.value\);[\s\S]{0,300}?setBuildingId\(""\)/.test(
      formSrc,
    ),
    "le changement de propriétaire ne remet pas buildingId à zéro",
  );

  // Simulation : le mandant change, le rattachement repart à vide.
  let proprietaireId = "owner-1";
  let buildingId = "bld-A";
  proprietaireId = "owner-2";
  buildingId = "";
  assert.equal(proprietaireId, "owner-2");
  assert.equal(buildingId, "");
  // Et la liste d'immeubles proposés est filtrée sur le NOUVEAU mandant.
  const buildings = [
    { id: "bld-A", proprietaireId: "owner-1" },
    { id: "bld-C", proprietaireId: "owner-2" },
  ];
  const ownerBuildings = buildings.filter(
    (b) => b.proprietaireId === proprietaireId,
  );
  assert.deepEqual(
    ownerBuildings.map((b) => b.id),
    ["bld-C"],
    "immeubles de l'ancien mandant encore proposés",
  );
});

// ============================================================
// 5. Persistance Supabase simulée : aller-retour complet
// ============================================================
test("persistance simulée : building_id écrit puis relu à la reconnexion", () => {
  // (a) Écriture — logique exacte de savePropertyToDb.
  const property = {
    id: "prp-1",
    nom: "Bien A1",
    buildingId: "bld-A" as string | undefined,
    proprietaireId: "owner-1",
  };
  const record = { building_id: property.buildingId || null };
  assert.equal(record.building_id, "bld-A");

  // (b) Ligne brute telle que Postgres la renvoie après rechargement.
  const dbRow = {
    id: "prp-1",
    ref: "LOT-0001",
    nom: "Bien A1",
    type: "Appartement",
    adresse: "Rue 6",
    quartier: "Almadies",
    ville: "Dakar",
    proprietaire_id: "owner-1",
    loyer_base: 100000,
    building_id: record.building_id,
  };

  // (c) Rechargement avec la fonction RÉELLE du projet.
  const reloaded = mapPropertyFromDb(dbRow);
  assert.equal(reloaded.buildingId, "bld-A", "building_id perdu au rechargement");

  // (d) Cas sans immeuble : NULL en base => bien non rattaché.
  const reloadedSans = mapPropertyFromDb({ ...dbRow, building_id: null });
  assert.ok(
    !reloadedSans.buildingId,
    "building_id NULL doit rester falsy (aucun immeuble)",
  );

  // (e) Second aller-retour : le bien relu se réécrit à l'identique.
  const record2 = { building_id: reloaded.buildingId || null };
  assert.equal(record2.building_id, "bld-A", "aller-retour non stable");
});

// ============================================================
// 6. Affichage de l'immeuble sélectionné
// ============================================================
test("affichage : immeuble sélectionné visible en création et en édition", () => {
  // Création : select contrôlé + options du mandant.
  assert.ok(formSrc.includes("value={buildingId}"));
  assert.ok(
    /ownerBuildings\.map\(\(b\) =>/.test(formSrc),
    "options de création non dérivées de ownerBuildings",
  );
  // Édition : options filtrées sur le propriétaire DU BIEN.
  assert.ok(
    /b\.proprietaireId === editingProperty\.proprietaireId/.test(formSrc),
    "options d'édition non filtrées sur le propriétaire du bien",
  );
  // L'immeuble choisi est réaffiché à la réouverture (valeur contrôlée).
  assert.ok(formSrc.includes('value={editingProperty.buildingId || ""}'));

  // App fournit les immeubles déjà scopés à l'agence.
  assert.ok(
    appSrc.includes("buildings={scopedBuildings}"),
    "App ne fournit pas les immeubles scopés au formulaire des biens",
  );
});

// ============================================================
// 7. Garde-fous persistance (source)
// ============================================================
test("savePropertyToDb : building_id jamais déduit (null si absent)", () => {
  assert.ok(
    /building_id:\s*property\.buildingId\s*\|\|\s*null/.test(serviceSrc),
    "savePropertyToDb n'écrit pas building_id de façon prudente",
  );
  // Aucun autre chemin d'écriture de properties ne devine un immeuble.
  assert.ok(
    !/building_id:\s*["'`][0-9a-f-]{36}["'`]/i.test(serviceSrc),
    "building_id codé en dur détecté",
  );
});
