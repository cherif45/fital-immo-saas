/**
 * ============================================================
 * TESTS — ARRIÉRÉS AJOUTÉS MANUELLEMENT AU BULLETIN
 * ------------------------------------------------------------
 * Nouvelle règle métier : AUCUN locataire en arriéré n'est ajouté
 * automatiquement au bulletin de versement. Le bulletin n'affiche
 * que les lignes composées par un clic explicite dans le sélecteur
 * « + Ajouter des locataires en arriéré ».
 *
 * Scénarios couverts (mission) :
 *   A. rendu normal → aucune ligne d'arriéré automatique ;
 *   B. ajout manuel → les lignes choisies apparaissent ;
 *   C. isolation stricte par bien / propriétaire ;
 *   D. changement de bien → recalcul complet (filtrage) ;
 *   E. anti-doublon par identifiant unique ;
 *   F. retrait avant validation (sans écriture) ;
 *   G. calculs inchangés (règlement / arriérés / net) ;
 *   H. état vide explicite du sélecteur.
 *
 * Rendus réels via `react-dom/server` (même technique que
 * `tests/daily-amounts-consistency.test.ts`) : le composant
 * `OwnerBulletinModal` est exécuté tel quel, avec les données de
 * test partagées `tests/print/harness-data.ts`.
 *
 * Aucune écriture Supabase, aucun appel réseau, aucune donnée
 * réelle : `supabase` n'est jamais instancié (pas d'agencyId).
 *
 * Lancement : npx tsx --test tests/owner-bulletin-arrieres-manuels.test.ts
 * ============================================================
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OwnerBulletinModal } from "../src/components/OwnerBulletinModal";
import { OwnerBulletinArrieresPicker } from "../src/components/OwnerBulletinArrieresPicker";
import type { BulletinVersement, Payment } from "../src/types";
import {
  construireCandidatsArrieres,
  filtrerArrieresParBien,
  ajouterArrieresManuelles,
  retirerArriereManuelle,
  idsArrieresAjoutes,
  type ArriereAjoutee,
  type SourceArriere,
} from "../src/lib/bulletinArrieresManuels";
import type { BuildingScope } from "../src/lib/bulletinScope";
import {
  ARREARAGE,
  arrieresPayments,
  cautionPayment,
  currentUser,
  deductions,
  invoiceB2,
  maintenanceB2,
  owner,
  buildings,
  period,
  properties,
  settings,
  tenants,
  units,
  payments,
} from "./print/harness-data";

// ============================================================
// OUTILS
// ============================================================
const ALL_PAYMENTS: Payment[] = [
  ...payments,
  ...arrieresPayments,
  cautionPayment,
];

/** Scope d'un immeuble précis (relations unités / biens / immeubles). */
function scopeDe(selectedBuildingId?: string): BuildingScope {
  return {
    selectedBuildingId: selectedBuildingId ?? "",
    units,
    properties,
    buildings,
  };
}

/**
 * Candidats exactement comme OwnerBulletinModal les construit
 * (mêmes arguments : biens = unités + biens + immeubles du
 * propriétaire, ref / nom de bien / observations via les fonctions
 * existantes).
 */
function candidats(selectedBuildingId?: string): ArriereAjoutee[] {
  return construireCandidatsArrieres({
    paiements: ALL_PAYMENTS as unknown as SourceArriere[],
    periodeBulletin: period,
    proprietaireId: owner.id,
    biens: [
      ...units.map((u) => u.id),
      ...properties.map((p) => p.id),
      ...buildings.map((b) => b.id),
    ],
    scope: scopeDe(selectedBuildingId),
    trouverRef: (locataireId) =>
      tenants.find((t) => t.id === locataireId)?.ref,
    trouverBienNom: (bienId) =>
      units.find((u) => u.id === bienId)?.nom ||
      properties.find((p) => p.id === bienId)?.nom ||
      buildings.find((b) => b.id === bienId)?.nom,
    observations: () => "Arriéré antérieur",
  });
}

/** Rendu HTML réel du bulletin (aucun effet React au rendu statique). */
function renderBulletin(options: {
  bulletins?: BulletinVersement[];
} = {}): string {
  return renderToStaticMarkup(
    h(OwnerBulletinModal, {
      owner,
      properties,
      buildings,
      units,
      tenants,
      payments: ALL_PAYMENTS,
      invoices: [invoiceB2],
      maintenance: [maintenanceB2],
      deductions,
      selectedPeriod: period,
      currentUser,
      settings,
      bulletins: options.bulletins ?? [],
      onClose: () => {},
    }),
  );
}

/** Bulletin de test portant des arriérés ajoutés manuellement. */
function bulletinAvecArrieres(lignes: ArriereAjoutee[]): BulletinVersement {
  return {
    id: "bvt-test",
    reference: "BV-TEST",
    proprietaireId: owner.id,
    proprietaireNom: `${owner.prenom} ${owner.nom}`,
    periode: period,
    tauxCommission: 10,
    totalLoyersBruts: 0,
    totalCommission: 0,
    totalTvaCommission: 0,
    totalDecaissements: 0,
    totalEncaissements: 0,
    netAReverser: 0,
    statut: "Brouillon",
    detailsBulletin: { arrieresAjoutes: lignes },
    createdById: currentUser.id,
    createdByNom: `${currentUser.prenom} ${currentUser.nom}`,
    createdByRole: currentUser.role,
  } as unknown as BulletinVersement;
}

/** Nombre d'occurrences d'un attribut data-testid dans le HTML. */
function countTestid(html: string, testid: string): number {
  return html.split(`data-testid="${testid}"`).length - 1;
}

/** Texte d'un élément data-testid (contenu brut, espaces réduits). */
function testidText(html: string, testid: string): string {
  const re = new RegExp(
    `data-testid="${testid}"[^>]*>([\\s\\S]*?)(?=<\\/|data-testid=")`,
  );
  const m = html.match(re);
  return (m ? m[1] : "")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/** Montant numérique d'une cellule (tous séparateurs supprimés). */
function digits(texte: string): string {
  return texte.replace(/[^\d]/g, "");
}

/** Le HTML contient-il ce montant au format FR exact du composant ? */
function contientMontant(html: string, montant: number): boolean {
  return html.includes(montant.toLocaleString("fr-FR"));
}

// ============================================================
// SCÉNARIO A — NORMAL : AUCUN AJOUT AUTOMATIQUE
// ============================================================
test("A — le bulletin normal ne contient AUCUNE ligne d'arriéré automatique", () => {
  const html = renderBulletin();

  // Le tableau « Arriérés » n'est même pas rendu (aucune ligne).
  assert.equal(
    countTestid(html, "arriere-ligne-bulletin"),
    0,
    "aucune ligne d'arriéré ne doit être ajoutée automatiquement",
  );
  assert.equal(
    countTestid(html, "arriere-retirer"),
    0,
    "aucune ligne = aucun bouton de retrait",
  );

  // Les arriérés RÉELS sont bien dans les données transmises
  // (scénario de contrôle : ils existent mais ne sont pas rendus).
  assert.equal(arrieresPayments.length, 5);
  assert.deepEqual(ARREARAGE.tous, [100000, 125000, 90000]);

  // Le bouton d'ajout manuel est présent, et l'indication explicite
  // d'« aucun ajout automatique » avec le nombre de candidats.
  assert.equal(countTestid(html, "open-arrieres-picker"), 1);
  const hint = testidText(html, "arrieres-hint");
  assert.match(
    hint,
    /3 locataire\(s\) en arriéré disponible\(s\) pour ce bien/,
    `hint = « ${hint} »`,
  );
  assert.match(hint, /aucun ajout automatique/);
  assert.ok(
    !hint.includes("actuellement ajoutée"),
    "aucune ligne d'arriéré ajoutée au départ",
  );

  // La fenêtre de sélection n'est PAS ouverte au départ.
  assert.equal(countTestid(html, "arrieres-picker-overlay"), 0);
});

// ============================================================
// SCÉNARIO B — AJOUT MANUEL
// ============================================================
test("B — ajout manuel : les lignes choisies apparaissent dans le bulletin", () => {
  const tous = candidats();
  assert.equal(tous.length, 3, "3 arriérés éligibles en vue d'ensemble");

  // L'utilisateur choisit les 2 premiers (bld-1) dans le sélecteur.
  const selection = tous.filter((c) => c.id === "pay-ar-1" || c.id === "pay-ar-2");
  const ajoutees = ajouterArrieresManuelles({
    existantes: [],
    selection,
    scope: scopeDe(),
    proprietaireId: owner.id,
  });
  assert.equal(ajoutees.length, 2);

  const html = renderBulletin({ bulletins: [bulletinAvecArrieres(ajoutees)] });

  assert.equal(
    countTestid(html, "arriere-ligne-bulletin"),
    2,
    "les 2 lignes ajoutées manuellement sont rendues",
  );
  assert.equal(countTestid(html, "arriere-retirer"), 2);
  assert.match(html, /A\u00efssatou Ndiaye/);
  assert.match(html, /Ibrahima Sarr/);

  // Montants exacts (fonctions existantes, aucun calcul re-créé).
  const totalDu = ajoutees.reduce((s, a) => s + a.arrieres, 0);
  assert.equal(totalDu, 225000, "100 000 + 125 000");

  // L'indication met à jour le compteur de lignes ajoutées.
  const hint = testidText(html, "arrieres-hint");
  assert.match(hint, /2 ligne\(s\) d'arriéré actuellement ajoutée\(s\)/);
});

// ============================================================
// SCÉNARIO C — ISOLATION PAR BIEN / PROPRIÉTAIRE
// ============================================================
test("C — isolation : chaque immeuble ne propose que SES arriérés", () => {
  // Vue d'ensemble (aucun immeuble sélectionné) : les 3 éligibles.
  const vueEnsemble = candidats().map((c) => c.id).sort();
  assert.deepEqual(vueEnsemble, ["pay-ar-1", "pay-ar-2", "pay-ar-3"]);

  // bld-1 → uniquement unit-1 + unit-2 (jamais unit-3 de bld-2).
  const bld1 = candidats("bld-1").map((c) => c.id).sort();
  assert.deepEqual(bld1, ["pay-ar-1", "pay-ar-2"]);

  // bld-2 → uniquement unit-3 (jamais les lignes de bld-1).
  const bld2 = candidats("bld-2").map((c) => c.id);
  assert.deepEqual(bld2, ["pay-ar-3"]);

  // bld-3 → aucun arriéré (état vide explicite, scénario H).
  assert.deepEqual(candidats("bld-3"), []);

  // AUTRE PROPRIÉTAIRE : pay-ar-4 (own-2, sur unit-1) n'apparaît
  // JAMAIS, quelle que soit la sélection.
  for (const scope of ["", "bld-1", "bld-2", "bld-3"]) {
    const ids = candidats(scope).map((c) => c.id);
    assert.ok(
      !ids.includes("pay-ar-4"),
      `pay-ar-4 (autre propriétaire) ne doit pas être proposé (scope « ${scope} »)`,
    );
    assert.ok(
      !ids.includes("pay-ar-5"),
      `pay-ar-5 (intégralement réglé) ne doit pas être proposé (scope « ${scope} »)`,
    );
  }

  // Les lignes ajoutées portent bien le propriétaire + l'immeuble.
  for (const ligne of candidats("bld-1")) {
    assert.equal(ligne.proprietaireId, owner.id);
    assert.equal(ligne.immeubleId, "bld-1");
    assert.equal(ligne.periode, period);
  }
});

// ============================================================
// SCÉNARIO D — CHANGEMENT DE BIEN
// ============================================================
test("D — changement de bien : recalcul complet, aucune ligne conservée hors périmètre", () => {
  // L'utilisateur a ajouté les 3 arriérés en vue d'ensemble.
  const toutes = ajouterArrieresManuelles({
    existantes: [],
    selection: candidats(),
    scope: scopeDe(),
    proprietaireId: owner.id,
  });
  assert.equal(toutes.length, 3);

  // Sélection sur bld-2 : seules les lignes de bld-2 restent.
  const versBld2 = filtrerArrieresParBien(toutes, scopeDe("bld-2"));
  assert.deepEqual(
    versBld2.map((l) => l.id),
    ["pay-ar-3"],
    "recalcul complet : bld-1 est réellement retiré, pas masqué",
  );

  // Sélection sur bld-3 (aucun arriéré) : tout est retiré.
  const versBld3 = filtrerArrieresParBien(toutes, scopeDe("bld-3"));
  assert.deepEqual(versBld3, []);

  // Retour en vue d'ensemble : repartir des 3 (jamais d'accumulation).
  const versEnsemble = filtrerArrieresParBien(toutes, scopeDe());
  assert.equal(versEnsemble.length, 3);

  // Les tableaux d'entrée ne sont JAMAIS mutés.
  assert.equal(toutes.length, 3, "le tableau d'entrée reste intact");
});

// ============================================================
// SCÉNARIO E — ANTI-DOUBLON
// ============================================================
test("E — anti-doublon : un identifiant n'est ajouté qu'une seule fois", () => {
  const candidat1 = candidats("bld-1")[0];
  const existantes = ajouterArrieresManuelles({
    existantes: [],
    selection: [candidat1],
    scope: scopeDe("bld-1"),
    proprietaireId: owner.id,
  });
  assert.equal(existantes.length, 1);
  assert.ok(idsArrieresAjoutes(existantes).has(candidat1.id));

  // Ré-ajout du même identifiant → aucune nouvelle ligne.
  const apresReajout = ajouterArrieresManuelles({
    existantes,
    selection: [candidat1],
    scope: scopeDe("bld-1"),
    proprietaireId: owner.id,
  });
  assert.equal(apresReajout.length, 1, "pas de doublon à l'ajout");

  // Le même identifiant listé DEUX FOIS dans la sélection → une fois.
  const apresDouble = ajouterArrieresManuelles({
    existantes,
    selection: [candidat1, candidat1],
    scope: scopeDe("bld-1"),
    proprietaireId: owner.id,
  });
  assert.equal(apresDouble.length, 1);

  // Un ajout croisé (ligne d'un AUTRE immeuble) est refusé.
  const candidatBld2 = candidats("bld-2")[0];
  const apresCroise = ajouterArrieresManuelles({
    existantes,
    selection: [candidatBld2],
    scope: scopeDe("bld-1"),
    proprietaireId: owner.id,
  });
  assert.deepEqual(
    apresCroise.map((l) => l.id),
    [candidat1.id],
    "une ligne hors périmètre n'est jamais ajoutée",
  );

  // Rendu : une seule ligne malgré la tentative de doublon.
  const html = renderBulletin({
    bulletins: [bulletinAvecArrieres(apresDouble)],
  });
  assert.equal(countTestid(html, "arriere-ligne-bulletin"), 1);
});

// ============================================================
// SCÉNARIO F — RETRAIT AVANT VALIDATION
// ============================================================
test("F — retrait : la ligne quitte le bulletin, aucune autre n'est touchée", () => {
  const toutes = ajouterArrieresManuelles({
    existantes: [],
    selection: candidats("bld-1"),
    scope: scopeDe("bld-1"),
    proprietaireId: owner.id,
  });
  assert.equal(toutes.length, 2);

  const sansPremiere = retirerArriereManuelle(toutes, toutes[0].id);
  assert.deepEqual(
    sansPremiere.map((l) => l.id),
    [toutes[1].id],
    "seule la ligne demandée est retirée",
  );

  // Aucune mutation du tableau d'origine (retrait = composition).
  assert.equal(toutes.length, 2, "le tableau d'entrée reste intact");

  // Retrait d'un identifiant inexistant → aucune perte.
  assert.equal(retirerArriereManuelle(toutes, "id-inconnu").length, 2);

  // Rendu après retrait : plus que 1 ligne.
  const html = renderBulletin({
    bulletins: [bulletinAvecArrieres(sansPremiere)],
  });
  assert.equal(countTestid(html, "arriere-ligne-bulletin"), 1);
});

// ============================================================
// SCÉNARIO G — CALCULS INCHANGÉS
// ============================================================
test("G — calculs : montants exacts des fonctions existantes, aucun re-crédit", () => {
  const tous = candidats();

  // Soldes réellement dus (soldeImpaye via selectionnerArrieres).
  const parId = new Map(tous.map((c) => [c.id, c]));
  assert.equal(parId.get("pay-ar-1")?.arrieres, ARREARAGE.bld1[0]);
  assert.equal(parId.get("pay-ar-2")?.arrieres, ARREARAGE.bld1[1]);
  assert.equal(parId.get("pay-ar-3")?.arrieres, ARREARAGE.bld2[0]);

  // Règle Anomalie 3 : JAMAIS de re-crédit d'un règlement antérieur.
  for (const c of tous) {
    assert.equal(c.reglement, 0, `${c.id} : règlement = 0`);
    assert.equal(c.net, 0, `${c.id} : net = 0`);
  }

  // Somme des arriérés de la vue d'ensemble.
  const totalDu = tous.reduce((s, c) => s + c.arrieres, 0);
  assert.equal(totalDu, ARREARAGE.tous.reduce((s, n) => s + n, 0));
  assert.equal(totalDu, 315000);

  // netAReverser = totalNet + totalArrieresNet − décaissements +
  // encaissements (formule du composant, inchangée) : totalArrieresNet
  // vaut la somme des `net` = 0 tant qu'aucun net personnalisé n'est
  // saisi — les arriérés ajoutés ne modifient donc PAS le net à
  // reverser par eux-mêmes, conformément au modèle.
  const totalArrieresNet = tous.reduce((s, c) => s + c.net, 0);
  assert.equal(totalArrieresNet, 0);

  // Montants affichés : le montant dû est rendu au format FR.
  const html = renderBulletin({
    bulletins: [bulletinAvecArrieres(tous)],
  });
  assert.ok(contientMontant(html, 100000), "solde 100 000 affiché");
  assert.ok(contientMontant(html, 125000), "solde 125 000 affiché");
  assert.ok(contientMontant(html, 90000), "solde 90 000 affiché");
});

// ============================================================
// SCÉNARIO H — ÉTAT VIDE EXPLICITE
// ============================================================
test("H — état vide : message explicite quand aucun arriéré n'est disponible", () => {
  // 1. Candidats : bld-3 n'a aucun arriéré.
  assert.deepEqual(candidats("bld-3"), []);

  // 2. Sélecteur fermé → rien n'est rendu.
  const ferme = renderToStaticMarkup(
    h(OwnerBulletinArrieresPicker, {
      open: false,
      immeubleLabel: "Résidence des Palmiers",
      candidats: [],
      ajoutes: new Set<string>(),
      selection: new Set<string>(),
      onToggle: () => {},
      onAdd: () => {},
      onClose: () => {},
    }),
  );
  assert.equal(ferme, "");

  // 3. Sélecteur ouvert sans candidat → état vide explicite.
  const ouvert = renderToStaticMarkup(
    h(OwnerBulletinArrieresPicker, {
      open: true,
      immeubleLabel: "Résidence des Palmiers (IMP-0003)",
      candidats: [],
      ajoutes: new Set<string>(),
      selection: new Set<string>(),
      onToggle: () => {},
      onAdd: () => {},
      onClose: () => {},
    }),
  );
  assert.match(ouvert, /data-testid="arriere-empty"/);
  assert.match(
    ouvert,
    /Aucun locataire en arriéré disponible pour ce bien\./,
  );
  assert.match(ouvert, /Résidence des Palmiers/, "contexte du bien affiché");
  assert.equal(countTestid(ouvert, "arriere-option"), 0);

  // Le bouton de validation est désactivé sans sélection.
  assert.match(ouvert, /data-testid="arrieres-confirm"[^>]*disabled/);

  // 4. Le bulletin de bld-3 (via le hint) annonce aussi l'absence
  //    d'arriéré disponible : testé dans le rendu interactif
  //    (scénario H de `tests/print/bulletin-a4.spec.ts`).
});

// ============================================================
// GARDE-FOUS SOURCE (régression automatisme)
// ============================================================
test("guard — le composant n'utilise plus l'ancien ajout automatique", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const here = path.dirname(fileURLToPath(import.meta.url));
  const source = fs.readFileSync(
    path.join(here, "..", "src", "components", "OwnerBulletinModal.tsx"),
    "utf8",
  );

  // L'ancienne composition automatique (`arrieresData`) n'existe plus.
  assert.ok(
    !source.includes("arrieresData"),
    "plus aucune référence à l'ancienne composition automatique",
  );
  // Le helper d'ajout manuel est bien utilisé.
  assert.ok(source.includes("ajouterArrieresManuelles"));
  assert.ok(source.includes("OwnerBulletinArrieresPicker"));
  // La persistance conserve la composition courante.
  assert.ok(source.includes("arrieresAjoutes"));
});
