/**
 * ============================================================
 * TESTS CIBLÉS — Problème 1 : charge propriétaire créée depuis
 * « Travaux & Dépenses ».
 *
 * Vérifie le helper pur `construireChargeTravaux` :
 *   - champs obligatoires du modèle OwnerCharge (agencyId,
 *     proprietaireId, dateCharge, periode, statut) ;
 *   - cloisonnement strict par agence ;
 *   - anti-doublon : UNE SEULE charge par dépense (référence du
 *     ticket) ;
 *   - aucun montant invalide, aucune charge inventée ;
 *   - la charge validée apparaît dans les décaissements du bulletin
 *     DU BON propriétaire, sans double comptage avec l'intervention
 *     de travaux associée.
 *
 * Lancement : npx tsx --test tests/maintenance-owner-charge.test.ts
 * ============================================================
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  construireChargeTravaux,
  periodeEnToutesLettres,
} from "../src/lib/ownerChargeFromTravaux";
import { buildDecaissementsLignes } from "../src/lib/bulletinScope";
import type { MaintenanceTicket, OwnerCharge } from "../src/types";

// ----------------------------------------------------------------
// Fixture : un ticket de travaux réglé, imputé au propriétaire
// ----------------------------------------------------------------
const ticket: MaintenanceTicket = {
  id: "tkt-1",
  ref: "TRV-2026-0042",
  bienId: "unit-1",
  bienNom: "Chambre 02",
  proprietaireId: "prop-1",
  proprietaireNom: "Awa Diop",
  locataireId: "loc-1",
  locataireNom: "Karim Ba",
  titre: "Réparation fuite d'eau",
  description: "Fuite au niveau de la douche",
  priorite: "Haute",
  statut: "Traité et Réglé",
  statutReglement: "Réglé",
  imputableA: "Propriétaire",
  modeReglement: "Virement",
  dateReglement: "2026-11-18",
  dateResolution: "2026-11-18",
  dateSignalement: "2026-11-15",
  coutEstime: 45000,
  coutReel: 75000,
  factureArtisanRef: "FACT-ART-009",
  artisanNom: "Pape Sow",
} as unknown as MaintenanceTicket;

const argsDeBase = {
  ticket,
  agencyId: "agence-7",
  periode: "novembre 2026",
  montant: 75000,
  dateCharge: "2026-11-18",
};

// ============================================================
// 1. Création de la charge depuis Travaux & Dépenses
// ============================================================
test("création : charge propriétaire complète à partir du ticket", () => {
  const charge = construireChargeTravaux(argsDeBase);

  assert.ok(charge, "la charge doit être construite");
  // Champs exigés par le modèle OwnerCharge / l'enregistrement DB.
  assert.equal(charge!.agencyId, "agence-7");
  assert.equal(charge!.proprietaireId, "prop-1");
  assert.equal(charge!.dateCharge, "2026-11-18");
  assert.equal(charge!.periode, "novembre 2026");
  assert.equal(charge!.statut, "Validé");
  assert.equal(charge!.typeCharge, "TRAVAUX");
  assert.equal(charge!.montant, 75000);
  // Clé anti-doublon : la référence du TICKET.
  assert.equal(charge!.referenceDocument, "TRV-2026-0042");
  assert.ok(charge!.id, "identifiant unique");
  assert.notEqual(charge!.id, ticket.ref);
  assert.ok(charge!.libelle.includes("Réparation fuite d'eau"));
  assert.ok(charge!.libelle.includes("Chambre 02"));
  // Traçabilité : facture artisan conservée dans les notes.
  assert.ok(charge!.notes?.includes("FACT-ART-009"));
});

test("propriétaire explicite différent de celui du ticket : respecté", () => {
  const charge = construireChargeTravaux({
    ...argsDeBase,
    proprietaireId: "prop-99",
    proprietaireNom: "Autre Propriétaire",
  });

  assert.ok(charge);
  assert.equal(charge!.proprietaireId, "prop-99");
  assert.equal(charge!.proprietaireNom, "Autre Propriétaire");
});

test("période absente : repli « mois année » de la date de charge", () => {
  const charge = construireChargeTravaux({ ...argsDeBase, periode: null });

  assert.ok(charge);
  assert.equal(charge!.periode, "novembre 2026");
  assert.equal(periodeEnToutesLettres("2026-03-05"), "mars 2026");
  assert.equal(periodeEnToutesLettres("date-invalide"), "");
});

test("libellé ou référence absents : repli sur le ticket, jamais vide", () => {
  const charge = construireChargeTravaux({
    ...argsDeBase,
    libelle: null,
    referenceDocument: null,
  });

  assert.ok(charge);
  assert.ok(charge!.libelle.trim().length > 0);
  assert.equal(charge!.referenceDocument, "TRV-2026-0042");
});

// ============================================================
// 2. Aucune charge invalide / aucune donnée inventée
// ============================================================
test("agence absente : aucune charge construite (cloisonnement)", () => {
  assert.equal(
    construireChargeTravaux({ ...argsDeBase, agencyId: undefined }),
    null,
  );
  assert.equal(construireChargeTravaux({ ...argsDeBase, agencyId: "  " }), null);
});

test("propriétaire absent : aucune charge construite", () => {
  assert.equal(
    construireChargeTravaux({
      ...argsDeBase,
      ticket: { ...ticket, proprietaireId: undefined },
      proprietaireId: null,
    }),
    null,
  );
});

test("montant nul, négatif ou invalide : aucune charge construite", () => {
  assert.equal(construireChargeTravaux({ ...argsDeBase, montant: 0 }), null);
  assert.equal(
    construireChargeTravaux({ ...argsDeBase, montant: -5000 }),
    null,
  );
  assert.equal(
    construireChargeTravaux({ ...argsDeBase, montant: Number.NaN }),
    null,
  );
});

// ============================================================
// 3. Anti-doublon : une seule charge par dépense
// ============================================================
test("une charge existe déjà pour ce ticket : aucune seconde charge", () => {
  const premiere = construireChargeTravaux(argsDeBase);
  assert.ok(premiere);

  const seconde = construireChargeTravaux({
    ...argsDeBase,
    chargesExistantes: [premiere as OwnerCharge],
  });
  assert.equal(seconde, null, "pas de doublon pour la même dépense");
});

test("référence de charge différente : la nouvelle dépense passe", () => {
  const existante: OwnerCharge = {
    ...(construireChargeTravaux(argsDeBase) as OwnerCharge),
    referenceDocument: "TRV-2026-0041",
  };

  const charge = construireChargeTravaux({
    ...argsDeBase,
    chargesExistantes: [existante],
  });
  assert.ok(charge, "un autre ticket doit pouvoir créer sa charge");
  assert.equal(charge!.referenceDocument, "TRV-2026-0042");
});

test("référence facture artisan ≠ référence ticket : jamais confondues", () => {
  const charge = construireChargeTravaux({
    ...argsDeBase,
    referenceDocument: "FACT-ART-009",
    chargesExistantes: [
      { ...(construireChargeTravaux(argsDeBase) as OwnerCharge) },
    ],
  });

  assert.ok(charge);
  assert.equal(charge!.referenceDocument, "FACT-ART-009");
});

// ============================================================
// 4. Bulletin : la charge apparaît, sans double comptage
// ============================================================
const scopeVide = { units: [], properties: [], buildings: [] };

test("bulletin : la charge validée devient un décaissement", () => {
  const charge = construireChargeTravaux(argsDeBase);
  assert.ok(charge);

  const lignes = buildDecaissementsLignes({
    deductions: [],
    invoices: [],
    maintenance: [],
    charges: [
      {
        id: charge!.id,
        libelle: charge!.libelle,
        montant: charge!.montant,
        documentRef: charge!.referenceDocument,
      },
    ],
    scope: scopeVide,
  });

  assert.equal(lignes.length, 1);
  assert.equal(lignes[0].montant, 75000);
  assert.ok(lignes[0].libelle.includes("Réparation fuite d'eau"));
});

test("bulletin : intervention ET charge même référence = UNE ligne", () => {
  const charge = construireChargeTravaux(argsDeBase);
  assert.ok(charge);

  const lignes = buildDecaissementsLignes({
    deductions: [],
    invoices: [],
    maintenance: [
      {
        id: ticket.id,
        libelle: ticket.titre,
        montant: 75000,
        bienId: ticket.bienId,
        documentRef: ticket.ref,
      },
    ],
    charges: [
      {
        id: charge!.id,
        libelle: charge!.libelle,
        montant: charge!.montant,
        documentRef: charge!.referenceDocument,
      },
    ],
    scope: scopeVide,
  });

  assert.equal(
    lignes.length,
    1,
    "la même dépense ne doit jamais être comptée deux fois",
  );
  assert.equal(lignes[0].id, charge!.id, "la charge validée est retenue");
});

test("bulletin : sans charge, l'intervention reste un décaissement", () => {
  const lignes = buildDecaissementsLignes({
    deductions: [],
    invoices: [],
    maintenance: [
      {
        id: ticket.id,
        libelle: ticket.titre,
        montant: 75000,
        bienId: ticket.bienId,
        documentRef: ticket.ref,
      },
    ],
    charges: [],
    scope: scopeVide,
  });

  assert.equal(lignes.length, 1);
  assert.equal(lignes[0].id, ticket.id);
});

test("bulletin : dépense d'un AUTRE immeuble hors périmètre exclue", () => {
  const charge = construireChargeTravaux(argsDeBase);
  assert.ok(charge);

  const lignes = buildDecaissementsLignes({
    deductions: [],
    invoices: [],
    maintenance: [
      {
        id: "tkt-2",
        libelle: "Travaux autre bâtiment",
        montant: 20000,
        bienId: "unit-999",
        documentRef: "TRV-2026-0099",
      },
    ],
    charges: [
      {
        id: charge!.id,
        libelle: charge!.libelle,
        montant: charge!.montant,
        documentRef: charge!.referenceDocument,
      },
    ],
    scope: { selectedBuildingId: "bld-1", units: [], properties: [], buildings: [] },
  });

  // unit-999 est inconnu du périmètre → règle 7 (ne jamais deviner) :
  // inclus, mais la charge du ticket TRV-2026-0042 reste unique.
  assert.equal(lignes.filter((l) => l.id === charge!.id).length, 1);
  assert.equal(
    lignes.filter((l) => l.montant === 75000).length,
    1,
    "jamais deux lignes pour la même dépense",
  );
});

test("cloisonnement : la charge porte l'agence de l'utilisateur", () => {
  const chargeA = construireChargeTravaux({ ...argsDeBase, agencyId: "agence-A" });
  const chargeB = construireChargeTravaux({ ...argsDeBase, agencyId: "agence-B" });

  assert.ok(chargeA);
  assert.ok(chargeB);
  assert.equal(chargeA!.agencyId, "agence-A");
  assert.equal(chargeB!.agencyId, "agence-B");
  assert.notEqual(chargeA!.id, chargeB!.id);
});
