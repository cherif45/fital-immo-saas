/**
 * ============================================================
 * TESTS CIBLÉS — Anomalie 3 : paiements antérieurs DÉJÀ RÉGLÉS
 * affichés comme arriérés du bulletin suivant.
 *
 * `src/lib/bulletinArrieres.ts` est exactement le helper que
 * OwnerBulletinModal utilise pour construire le tableau « Arriérés ».
 *
 * Règles vérifiées :
 *   1. octobre payé intégralement  → EXCLU des arriérés de novembre ;
 *   2. octobre partiellement payé  → seul le SOLDE RESTANT ;
 *   3. octobre impayé              → le montant réellement dû ;
 *   4. novembre payé (période du bulletin) → loyers courants, pas arriérés ;
 *   5. décembre payé d'avance      → EXCLU (période future).
 *
 * Lancement : npx tsx --test tests/owner-bulletin-arrieres.test.ts
 * ============================================================
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  selectionnerArrieres,
  soldeImpaye,
} from "../src/lib/bulletinArrieres";
import type {
  LigneArriere,
  PaiementArriere,
} from "../src/lib/bulletinArrieres";

// ----------------------------------------------------------------
// Jeu de données : UN propriétaire, UN bien, période = novembre 2026.
// ----------------------------------------------------------------
const PROPRIETAIRE = "prop-1";
const AUTRE_PROPRIETAIRE = "prop-2";
const BIEN = "unit-1";
const PERIODE_BULLETIN = "novembre 2026";

interface PaiementTest extends PaiementArriere {
  locataireNom: string;
  bienId: string;
  proprietaireId: string;
}

const paiements: PaiementTest[] = [
  // 1. Octobre ENTIÈREMENT réglé → ne doit jamais réapparaître.
  {
    id: "pay-oct-payé",
    periode: "octobre 2026",
    proprietaireId: PROPRIETAIRE,
    bienId: BIEN,
    locataireNom: "Aïssatou Ndiaye",
    statut: "Payé",
    montantTotal: 100000,
    montantPaye: 100000,
    montantRestant: 0,
  },
  // 2. Octobre PARTIELLEMENT réglé → seul le solde restant (60 000).
  {
    id: "pay-oct-partiel",
    periode: "octobre 2026",
    proprietaireId: PROPRIETAIRE,
    bienId: BIEN,
    locataireNom: "Moussa Diallo",
    statut: "Partiel",
    montantTotal: 100000,
    montantPaye: 40000,
    montantRestant: 60000,
  },
  // 3. Octobre TOTALEMENT impayé → le montant réellement dû.
  {
    id: "pay-oct-impayé",
    periode: "octobre 2026",
    proprietaireId: PROPRIETAIRE,
    bienId: BIEN,
    locataireNom: "Fatou Sow",
    statut: "Impayé",
    montantTotal: 100000,
    montantPaye: 0,
    montantRestant: 100000,
  },
  // 4. Novembre (PÉRIODE DU BULLETIN) payé → loyers courants, jamais
  //    dans les arriérés.
  {
    id: "pay-nov-payé",
    periode: "novembre 2026",
    proprietaireId: PROPRIETAIRE,
    bienId: BIEN,
    locataireNom: "Aïssatou Ndiaye",
    statut: "Payé",
    montantTotal: 100000,
    montantPaye: 100000,
    montantRestant: 0,
  },
  // 5. Décembre payé D'AVANCE → période future, jamais un arriéré.
  {
    id: "pay-déc-avance",
    periode: "décembre 2026",
    proprietaireId: PROPRIETAIRE,
    bienId: BIEN,
    locataireNom: "Aïssatou Ndiaye",
    statut: "Payé",
    montantTotal: 100000,
    montantPaye: 100000,
    montantRestant: 0,
  },
  // 4 bis. Novembre (PÉRIODE DU BULLETIN) encore impayé → il reste
  //    dans la rubrique des loyers courants, jamais dans les arriérés.
  {
    id: "pay-nov-impayé",
    periode: "novembre 2026",
    proprietaireId: PROPRIETAIRE,
    bienId: BIEN,
    locataireNom: "Moussa Diallo",
    statut: "Impayé",
    montantTotal: 100000,
    montantPaye: 0,
    montantRestant: 100000,
  },
];

function select(options?: {
  periodeBulletin?: string;
  proprietaireId?: string;
  biens?: Array<string | undefined | null>;
}): Array<LigneArriere<PaiementTest>> {
  return selectionnerArrieres(paiements, {
    periodeBulletin: options?.periodeBulletin ?? PERIODE_BULLETIN,
    proprietaireId: options?.proprietaireId ?? PROPRIETAIRE,
    biens: options?.biens ?? [BIEN],
  });
}

const parId = (lignes: Array<LigneArriere<PaiementTest>>) =>
  new Map(lignes.map((l) => [l.paiement.id, l]));

// ============================================================
// 1. Octobre payé intégralement → EXCLU
// ============================================================
test("octobre payé intégralement : exclu des arriérés de novembre", () => {
  const lignes = select();
  const ids = lignes.map((l) => l.paiement.id);

  assert.equal(ids.includes("pay-oct-payé"), false);
  assert.equal(soldeImpaye(paiements[0]), 0);
});

// ============================================================
// 2. Octobre partiellement payé → seul le solde restant
// ============================================================
test("octobre partiellement payé : seul le solde restant apparaît", () => {
  const lignes = parId(select());
  const ligne = lignes.get("pay-oct-partiel");

  assert.ok(ligne, "la ligne partielle doit être présente");
  // Le montant PAYÉ (40 000) ne doit jamais être présenté comme dû.
  assert.equal(ligne!.montantDu, 60000);
  assert.notEqual(ligne!.montantDu, 40000);
});

// ============================================================
// 3. Octobre impayé → montant réellement dû
// ============================================================
test("octobre impayé : le montant réellement dû est affiché", () => {
  const lignes = parId(select());
  const ligne = lignes.get("pay-oct-impayé");

  assert.ok(ligne, "la ligne impayée doit être présente");
  assert.equal(ligne!.montantDu, 100000);
});

// ============================================================
// 4. Novembre payé (période du bulletin) → loyers courants
// ============================================================
test("novembre payé : affiché dans les loyers courants, pas dans les arriérés", () => {
  const ids = select().map((l) => l.paiement.id);

  assert.equal(ids.includes("pay-nov-payé"), false);
  // Même règle si le paiement de la période est encore impayé :
  // il appartient à la rubrique des loyers courants, jamais aux
  // arriérés (ce sera le loyer courant du bulletin).
  assert.equal(ids.includes("pay-nov-impayé"), false);
});

// ============================================================
// 5. Décembre payé d'avance → EXCLU (période future)
// ============================================================
test("décembre payé d'avance : exclu des arriérés de novembre", () => {
  const ids = select().map((l) => l.paiement.id);

  assert.equal(ids.includes("pay-déc-avance"), false);
});

// ============================================================
// Garde-fous complémentaires
// ============================================================
test("résultat exact : seules les 2 lignes réellement dues", () => {
  const lignes = select();
  assert.deepEqual(
    lignes.map((l) => [l.paiement.id, l.montantDu]).sort(),
    [
      ["pay-oct-impayé", 100000],
      ["pay-oct-partiel", 60000],
    ].sort(),
  );
  // Le total affiché en pied du tableau « Arriérés ».
  assert.equal(
    lignes.reduce((sum, l) => sum + l.montantDu, 0),
    160000,
  );
});

test("filtrage strict par propriétaire : les biens des autres exclus", () => {
  const autreProprietaire: PaiementTest[] = [
    {
      ...paiements[0],
      id: "pay-autre-proprio",
      proprietaireId: AUTRE_PROPRIETAIRE,
      statut: "Impayé",
      montantPaye: 0,
      montantRestant: 90000,
    },
  ];

  const lignes = selectionnerArrieres([...paiements, ...autreProprietaire], {
    periodeBulletin: PERIODE_BULLETIN,
    proprietaireId: PROPRIETAIRE,
    biens: [BIEN],
  });

  assert.equal(
    lignes.some((l) => l.paiement.id === "pay-autre-proprio"),
    false,
  );
  assert.equal(lignes.length, 2);
});

test("paiement sur un bien qui n'appartient pas au propriétaire : exclu", () => {
  const lignes = selectionnerArrieres(paiements, {
    periodeBulletin: PERIODE_BULLETIN,
    proprietaireId: PROPRIETAIRE,
    biens: ["autre-bien"],
  });
  assert.equal(lignes.length, 0);
});

test("ancien paiement sans montantRestant : le solde reste calculable", () => {
  // Données historiques où `montantRestant` n'était pas renseigné.
  const ancien: PaiementArriere = {
    id: "pay-ancien",
    periode: "septembre 2026",
    proprietaireId: PROPRIETAIRE,
    bienId: BIEN,
    statut: "Partiel",
    montantTotal: 75000,
    montantPaye: 25000,
  };

  assert.equal(soldeImpaye(ancien), 50000);

  const lignes = selectionnerArrieres([ancien], {
    periodeBulletin: PERIODE_BULLETIN,
    proprietaireId: PROPRIETAIRE,
    biens: [BIEN],
  });
  assert.equal(lignes.length, 1);
  assert.equal(lignes[0].montantDu, 50000);
});

test("aucun paiement inventé : les périodes illisibles sont exclues", () => {
  const sansPeriode: PaiementArriere = {
    id: "pay-sans-periode",
    periode: "",
    proprietaireId: PROPRIETAIRE,
    bienId: BIEN,
    statut: "Impayé",
    montantTotal: 50000,
    montantPaye: 0,
    montantRestant: 50000,
  };

  const lignes = selectionnerArrieres([sansPeriode], {
    periodeBulletin: PERIODE_BULLETIN,
    proprietaireId: PROPRIETAIRE,
    biens: [BIEN],
  });
  assert.equal(lignes.length, 0);
});
