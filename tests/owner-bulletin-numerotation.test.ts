/**
 * ============================================================
 * TESTS — NUMÉROTATION DES LOCATAIRES DU BULLETIN (colonne « N° »)
 * ------------------------------------------------------------
 * Mission « numérotation des locataires » : la colonne « N° »
 * numérote 1, 2, 3, 4… les lignes de locataires du bulletin, sur
 * l'ensemble des tableaux, sans doublon ni numéro manquant.
 *
 * Scénarios couverts :
 *   A. numérotation séquentielle 1, 2, 3, 4 sur les loyers ;
 *   B. même locataire dans deux tableaux (loyer + arriéré) →
 *      UN SEUL numéro, jamais compté deux fois ;
 *   C. locataire d'arriéré absent des loyers → numéro suivant,
 *      suite toujours contiguë ;
 *   D. référence manquante (« — ») → identification par le nom ;
 *   E. retrait d'une ligne → renumérotation automatique, sans trou ;
 *   F. aucun numéro attribué à une ligne sans identité (ni ref ni
 *      nom) → la suite reste cohérente ;
 *   G. deux homonymes à références distinctes → deux numéros ;
 *   H. liste vide → aucun numéro.
 *
 * Logique pure : `src/lib/bulletinNumerotation.ts` (aucune
 * écriture, aucune donnée locataire modifiée).
 *
 * Lancement : npx tsx --test tests/owner-bulletin-numerotation.test.ts
 * ============================================================
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { numeroterLocataires } from "../src/lib/bulletinNumerotation";

test("A — numérotation séquentielle 1, 2, 3, 4 sur les loyers", () => {
  const nums = numeroterLocataires([
    { ref: "LOC-0042", nom: "Aïssatou Ndiaye" },
    { ref: "LOC-0043", nom: "Ibrahima Sarr" },
    { ref: "LOC-0044", nom: "Fatou Diop" },
    { ref: "LOC-0045", nom: "Ousmane Fall" },
  ]);
  assert.deepEqual(nums, [1, 2, 3, 4]);
});

test("B — même locataire dans loyers ET arriérés → un seul numéro", () => {
  const nums = numeroterLocataires([
    // Tableau 2 : loyers.
    { ref: "LOC-0042", nom: "Aïssatou Ndiaye" },
    { ref: "LOC-0043", nom: "Ibrahima Sarr" },
    { ref: "LOC-0044", nom: "Fatou Diop" },
    // Tableau 3 : arriérés ajoutés manuellement (mêmes locataires).
    { ref: "LOC-0042", nom: "Aïssatou Ndiaye" },
    { ref: "LOC-0043", nom: "Ibrahima Sarr" },
  ]);
  // Même locataire → même numéro (1 et 2 repris, pas 5 et 6).
  assert.deepEqual(nums, [1, 2, 3, 1, 2]);
  // Aucun doublon entre locataires DISTINCTS.
  const distincts = new Set(nums);
  assert.equal(distincts.size, 3, "3 locataires distincts → 3 numéros");
  // Suite contiguë 1..3 sans trou.
  assert.deepEqual([...distincts].sort((a, b) => a - b), [1, 2, 3]);
});

test("C — arriéré d'un locataire absent des loyers → numéro suivant", () => {
  const nums = numeroterLocataires([
    { ref: "LOC-0042", nom: "Aïssatou Ndiaye" },
    { ref: "LOC-0043", nom: "Ibrahima Sarr" },
    // Locataire d'arriéré qui n'a pas de ligne de loyer.
    { ref: "LOC-0099", nom: "Ancien Locataire" },
    // Puis un locataire déjà numéroté en arriéré.
    { ref: "LOC-0042", nom: "Aïssatou Ndiaye" },
  ]);
  assert.deepEqual(nums, [1, 2, 3, 1]);
  assert.deepEqual([...new Set(nums)].sort((a, b) => a - b), [1, 2, 3]);
});

test("D — référence manquante (« — ») → identification par le nom", () => {
  const nums = numeroterLocataires([
    // Loyer : locataire identifié par sa référence.
    { ref: "LOC-0042", nom: "Aïssatou Ndiaye" },
    // Arriéré : même locataire mais référence non résolue.
    { ref: "—", nom: "Aïssatou Ndiaye" },
    // Autre locataire sans référence : nouveau numéro.
    { ref: "", nom: "Ibrahima Sarr" },
    // Retour du premier, toujours sans référence.
    { ref: undefined, nom: "Aïssatou Ndiaye" },
    // Ligne SANS référence numérotée, puis la même personne
    // avec sa référence (résolue plus tard) : un seul numéro.
    { ref: "—", nom: "Khadija Ndiaye-Cissokho Bâ" },
    { ref: "LOC-0046-EXT", nom: "Khadija Ndiaye-Cissokho Bâ" },
  ]);
  assert.deepEqual(nums, [1, 1, 2, 1, 3, 3]);
});

test("E — retrait d'une ligne → renumérotation automatique, sans trou", () => {
  const lignes = [
    { ref: "LOC-0042", nom: "Aïssatou Ndiaye" },
    { ref: "LOC-0043", nom: "Ibrahima Sarr" },
    { ref: "LOC-0044", nom: "Fatou Diop" },
    { ref: "LOC-0045", nom: "Ousmane Fall" },
  ];
  // Retrait du 2ᵉ locataire (comme le retrait d'une ligne du
  // bulletin) : tout est recalculé automatiquement.
  const sansDeuxieme = numeroterLocataires([
    lignes[0],
    lignes[2],
    lignes[3],
  ]);
  assert.deepEqual(sansDeuxieme, [1, 2, 3]);
  // Retrait de la PREMIÈRE ligne : décalage complet.
  assert.deepEqual(numeroterLocataires(lignes.slice(1)), [1, 2, 3]);
  // Retrait de toutes les lignes d'arriérés : rien ne change
  // côté loyers.
  assert.deepEqual(numeroterLocataires(lignes), [1, 2, 3, 4]);
});

test("F — ligne sans identité : pas de crash, suite toujours cohérente", () => {
  const nums = numeroterLocataires([
    { ref: "LOC-0042", nom: "Aïssatou Ndiaye" },
    { ref: "—", nom: "" },
    { ref: undefined, nom: undefined },
    { ref: "LOC-0043", nom: "Ibrahima Sarr" },
  ]);
  // Les deux lignes sans identité reçoivent leur propre numéro
  // (aucune information pour les relier à un locataire existant).
  assert.deepEqual(nums, [1, 2, 3, 4]);
  assert.deepEqual([...new Set(nums)].sort((a, b) => a - b), [1, 2, 3, 4]);
});

test("G — deux homonymes à références distinctes → deux numéros", () => {
  const nums = numeroterLocataires([
    { ref: "LOC-0001", nom: "Mamadou Diallo" },
    { ref: "LOC-0002", nom: "Mamadou Diallo" },
    // Même homonyme reconnu par sa référence → même numéro.
    { ref: "LOC-0002", nom: "Mamadou Diallo" },
  ]);
  assert.deepEqual(nums, [1, 2, 2]);
});

test("H — liste vide → aucun numéro", () => {
  assert.deepEqual(numeroterLocataires([]), []);
});
