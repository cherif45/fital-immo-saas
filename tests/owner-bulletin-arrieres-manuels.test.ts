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
 *   H. état vide explicite du sélecteur ;
 *   I. TOUS les locataires du bien sont proposés (avec et sans
 *      arriéré, montant réel de 0 pour les seconds) ;
 *   J. périmètre : autres biens et autres propriétaires exclus ;
 *   K. règles d'occupation / de statut conservées ;
 *   L. sélection multiple, confirmation des seuls cochés, aucun
 *      arriéré fictif ;
 *   M. numérotation correcte après ajout puis retrait.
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
  type SourceLocataire,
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
  tenantAutreProprietaire,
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
 * Locataires transmis au sélecteur : ceux du harnais + le
 * locataire d'un AUTRE propriétaire (jamais proposé — scénario J).
 */
const locatairesTest: SourceLocataire[] = [
  ...tenants,
  tenantAutreProprietaire,
];

/**
 * Candidats exactement comme OwnerBulletinModal les construit
 * (mêmes arguments : biens = unités + biens + immeubles du
 * propriétaire, ref / nom de bien / observations via les fonctions
 * existantes).
 */
function candidatsAvec(
  locataires: SourceLocataire[],
  selectedBuildingId?: string,
  paiements: SourceArriere[] = ALL_PAYMENTS as unknown as SourceArriere[],
): ArriereAjoutee[] {
  return construireCandidatsArrieres({
    paiements,
    locataires,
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

/** Candidats du harnais (locataires own-1 + locataire own-2). */
function candidats(selectedBuildingId?: string): ArriereAjoutee[] {
  return candidatsAvec(locatairesTest, selectedBuildingId);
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
  // d'« aucun ajout automatique » avec le nombre de candidats :
  // TOUS les locataires du propriétaire sont proposés (5), et non
  // plus seulement les 3 qui ont un arriéré.
  assert.equal(countTestid(html, "open-arrieres-picker"), 1);
  const hint = testidText(html, "arrieres-hint");
  assert.match(
    hint,
    /5 locataire\(s\) disponible\(s\) pour ce bien/,
    `hint = « ${hint} »`,
  );
  assert.match(hint, /aucun ajout automatique/);
  assert.ok(
    !hint.includes("en arriéré disponible"),
    "le compteur ne doit plus limiter la liste aux arriérés",
  );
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
  // 5 locataires du propriétaire : 3 avec arriéré + 2 sans arriéré.
  assert.equal(tous.length, 5, "5 locataires éligibles en vue d'ensemble");
  assert.deepEqual(
    tous.filter((c) => c.arrieres > 0).map((c) => c.id),
    ["pay-ar-1", "pay-ar-2", "pay-ar-3"],
    "seuls les arriérés réels portent un montant",
  );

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
test("C — isolation : chaque immeuble ne propose que SES locataires", () => {
  // Vue d'ensemble (aucun immeuble sélectionné) : les 5 locataires
  // admissibles (3 lignes d'arriéré + 2 locataires sans arriéré).
  const vueEnsemble = candidats().map((c) => c.id).sort();
  assert.deepEqual(vueEnsemble, [
    "pay-ar-1",
    "pay-ar-2",
    "pay-ar-3",
    "tnt-4",
    "tnt-5",
  ]);

  // bld-1 → uniquement unit-1 + unit-2 (jamais unit-3 de bld-2) :
  // ses 2 locataires ont un arriéré, donc 2 lignes d'arriéré.
  const bld1 = candidats("bld-1").map((c) => c.id).sort();
  assert.deepEqual(bld1, ["pay-ar-1", "pay-ar-2"]);

  // bld-2 → uniquement unit-3 + unit-4 : Fatou Diop (arriéré) puis
  // Ousmane Fall (SANS arriéré, montant 0).
  const bld2 = candidats("bld-2").map((c) => c.id);
  assert.deepEqual(bld2, ["pay-ar-3", "tnt-4"]);
  assert.equal(
    candidats("bld-2").find((c) => c.id === "tnt-4")?.arrieres,
    0,
    "un locataire sans arriéré est proposé pour 0, jamais majoré",
  );

  // bld-3 → son unique locataire, sans arriéré (montant 0).
  const bld3 = candidats("bld-3");
  assert.deepEqual(bld3.map((c) => c.id), ["tnt-5"]);
  assert.equal(bld3[0].arrieres, 0);

  // AUTRE PROPRIÉTAIRE : pay-ar-4 (own-2, sur unit-1) et son
  // locataire tnt-x n'apparaissent JAMAIS, quelle que soit la
  // sélection. Un locataire sans arriéré d'un AUTRE propriétaire
  // non plus (c'est le filtre « possède un arriéré » qui, avant la
  // mission, masquait ce cas).
  for (const scope of ["", "bld-1", "bld-2", "bld-3"]) {
    const ids = candidats(scope).map((c) => c.id);
    assert.ok(
      !ids.includes("pay-ar-4"),
      `pay-ar-4 (autre propriétaire) ne doit pas être proposé (scope « ${scope} »)`,
    );
    assert.ok(
      !ids.includes("tnt-x"),
      `tnt-x (autre propriétaire) ne doit pas être proposé (scope « ${scope} »)`,
    );
    assert.ok(
      !ids.includes("pay-ar-5"),
      `pay-ar-5 (intégralement réglé) ne doit pas être proposé en ligne d'arriéré (scope « ${scope} »)`,
    );
  }

  // Les lignes ajoutées portent bien le propriétaire + l'immeuble.
  for (const scope of ["", "bld-1", "bld-2", "bld-3"]) {
    for (const ligne of candidats(scope)) {
      assert.equal(ligne.proprietaireId, owner.id, ligne.id);
      assert.equal(ligne.immeubleId, scope || undefined, ligne.id);
      assert.equal(ligne.periode, period, ligne.id);
    }
  }
});

// ============================================================
// SCÉNARIO D — CHANGEMENT DE BIEN
// ============================================================
test("D — changement de bien : recalcul complet, aucune ligne conservée hors périmètre", () => {
  // L'utilisateur a ajouté les 5 locataires en vue d'ensemble.
  const toutes = ajouterArrieresManuelles({
    existantes: [],
    selection: candidats(),
    scope: scopeDe(),
    proprietaireId: owner.id,
  });
  assert.equal(toutes.length, 5);

  // Sélection sur bld-2 : seules les lignes de bld-2 restent.
  const versBld2 = filtrerArrieresParBien(toutes, scopeDe("bld-2"));
  assert.deepEqual(
    versBld2.map((l) => l.id),
    ["pay-ar-3", "tnt-4"],
    "recalcul complet : bld-1 est réellement retiré, pas masqué",
  );

  // Sélection sur bld-3 (aucun arriéré) : seules les lignes de
  // bld-3 restent — celles de bld-1 et bld-2 sont retirées.
  const versBld3 = filtrerArrieresParBien(toutes, scopeDe("bld-3"));
  assert.deepEqual(
    versBld3.map((l) => l.id),
    ["tnt-5"],
  );

  // Retour en vue d'ensemble : repartir des 5 (jamais d'accumulation).
  const versEnsemble = filtrerArrieresParBien(toutes, scopeDe());
  assert.equal(versEnsemble.length, 5);

  // Les tableaux d'entrée ne sont JAMAIS mutés.
  assert.equal(toutes.length, 5, "le tableau d'entrée reste intact");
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

  // Les locataires SANS arriéré sont proposés pour leur montant
  // réel : 0 (aucun arriéré fictif, aucune majoration).
  const sansArriere = tous.filter((c) => c.arrieres === 0);
  assert.deepEqual(
    sansArriere.map((c) => c.id),
    ["tnt-4", "tnt-5"],
  );
  for (const c of sansArriere) {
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
test("H — état vide : message explicite quand aucun locataire n'est disponible", () => {
  // 1. Un bien SANS locataire admissible reste possible (immeuble
  //    vacant, aucun paiement) : la fenêtre affiche alors l'état
  //    vide explicite.
  assert.deepEqual(candidatsAvec([], "bld-1", []), []);
  assert.deepEqual(candidatsAvec([], "", []), []);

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
    /Aucun locataire disponible pour ce bien\./,
  );
  assert.match(ouvert, /Résidence des Palmiers/, "contexte du bien affiché");
  assert.equal(countTestid(ouvert, "arriere-option"), 0);

  // Le bouton de validation est désactivé sans sélection.
  assert.match(ouvert, /data-testid="arrieres-confirm"[^>]*disabled/);

  // 4. Le hint du bulletin annonce le même état vide (bld-3 du
  //    harnais a un locataire : il est vérifié dans le rendu
  //    interactif de `tests/print/bulletin-a4.spec.ts`).
});

// ============================================================
// OUTILS DE LECTURE DU HTML (numérotation)
// ============================================================
/** Cellules `<td>` d'un fragment de ligne HTML (texte brut). */
function cellulesHtml(fragment: string): string[] {
  return [...fragment.matchAll(/<td[^>]*>([\s\S]*?)(?=<\/td>|<td)/g)].map(
    (m) => m[1].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
  );
}

/** Numéro → nom de chaque ligne du tableau 2 (loyers). */
function numerosLoyers(html: string): Map<string, string> {
  const debut = html.indexOf("Bien Loué");
  assert.ok(debut > 0, "tableau des loyers introuvable");
  const segment = html.slice(debut, html.indexOf("</tbody>", debut));
  const map = new Map<string, string>();
  for (const tr of segment.split("<tr").slice(1)) {
    const cells = cellulesHtml(tr);
    if (cells.length >= 2 && /^\d+$/.test(cells[0])) {
      map.set(cells[1], cells[0]);
    }
  }
  return map;
}

/** Numéro + nom de chaque ligne du tableau 3 (arriérés ajoutés). */
function numerosArrieres(html: string): Array<{ numero: string; nom: string }> {
  return html
    .split('data-testid="arriere-ligne-bulletin"')
    .slice(1)
    .map((fragment) => {
      const cells = cellulesHtml(fragment);
      return { numero: cells[0] || "", nom: cells[1] || "" };
    });
}

// ============================================================
// SCÉNARIO I — TOUS LES LOCATAIRES DU BIEN SONT PROPOSÉS
// ============================================================
test("I — le sélecteur propose TOUS les locataires du bien, avec et sans arriéré", () => {
  // 1. Un locataire AVEC arriéré apparaît, montant réel inchangé.
  const bld1 = candidats("bld-1");
  const aissatou = bld1.find((c) => c.locataire === "Aïssatou Ndiaye");
  assert.ok(aissatou, "locataire avec arriéré présent dans la fenêtre");
  assert.equal(aissatou!.arrieres, ARREARAGE.bld1[0]);

  // 2. Un locataire SANS arriéré apparaît également, pour 0 réel.
  const bld2 = candidats("bld-2");
  const ousmane = bld2.find((c) => c.locataire === "Ousmane Fall");
  assert.ok(ousmane, "locataire sans arriéré présent dans la fenêtre");
  assert.equal(ousmane!.arrieres, 0, "aucun arriéré fictif");
  assert.equal(ousmane!.reglement, 0, "aucun règlement inventé");
  assert.equal(ousmane!.net, 0, "aucun net inventé");
  assert.equal(ousmane!.ref, "LOC-0045", "référence locataire conservée");
  assert.equal(ousmane!.bienId, "unit-4", "rattachement au bien conservé");
  assert.equal(ousmane!.proprietaireId, owner.id);

  // 3. Plusieurs locataires du MÊME bien apparaissent tous.
  assert.deepEqual(
    bld2.map((c) => c.locataire).sort(),
    ["Fatou Diop", "Ousmane Fall"],
    "bld-2 : ses 2 locataires sont proposés",
  );
  assert.equal(bld1.length, 2, "bld-1 : ses 2 locataires sont proposés");

  // 4. Les locataires d'un AUTRE bien n'apparaissent pas.
  const idsBld1 = bld1.map((c) => c.id);
  assert.ok(!idsBld1.includes("pay-ar-3"), "pas de locataire de bld-2");
  assert.ok(!idsBld1.includes("tnt-4"), "pas de locataire de bld-2");
  assert.ok(!idsBld1.includes("tnt-5"), "pas de locataire de bld-3");

  // 5. Les locataires d'un AUTRE propriétaire n'apparaissent pas.
  for (const scope of ["", "bld-1", "bld-2", "bld-3"]) {
    const ids = candidats(scope).map((c) => c.id);
    assert.ok(!ids.includes("tnt-x"), `tnt-x exclu (scope « ${scope} »)`);
    assert.ok(!ids.includes("pay-ar-4"), `pay-ar-4 exclu (scope « ${scope} »)`);
  }

  // Les totaux d'arriérés restent EXACTEMENT ceux calculés par les
  // fonctions métier existantes (aucun montant n'a été ajouté).
  const total = candidats().reduce((s, c) => s + c.arrieres, 0);
  assert.equal(total, ARREARAGE.tous.reduce((s, n) => s + n, 0));
  assert.equal(total, 315000);
});

// ============================================================
// SCÉNARIO J — PÉRIMÈTRE (BIEN ÉTRANGER / AUTRE PROPRIÉTAIRE)
// ============================================================
test("J — périmètre : bien étranger et autre propriétaire jamais proposés", () => {
  const locataireBienEtranger: SourceLocataire = {
    id: "tnt-etranger",
    ref: "LOC-9999",
    prenom: "Hors",
    nom: "Périmètre",
    bienId: "unit-99", // bien qui n'appartient PAS au propriétaire
    bienNom: "Bien d'un tiers",
    proprietaireId: "own-1",
    statut: "Actif",
    dateEntree: "2024-01-01",
  };
  const locataire = [...locatairesTest, locataireBienEtranger];

  // Jamais proposé, en vue d'ensemble comme sur un immeuble.
  for (const scope of ["", "bld-1", "bld-2", "bld-3"]) {
    const ids = candidatsAvec(locataire, scope).map((c) => c.id);
    assert.ok(
      !ids.includes("tnt-etranger"),
      `bien étranger exclu (scope « ${scope} »)`,
    );
    assert.ok(!ids.includes("tnt-x"), `autre propriétaire exclu (scope « ${scope} »)`);
  }

  // Le MÊME locataire, rattaché à un bien du propriétaire, est
  // proposé — mais uniquement dans l'immeuble de ce bien.
  const rattache: SourceLocataire = { ...locataireBienEtranger, bienId: "unit-3" };
  assert.ok(
    candidatsAvec([...locatairesTest, rattache], "bld-2").some(
      (c) => c.id === "tnt-etranger",
    ),
    "locataire du bien rattaché proposé sur bld-2",
  );
  assert.ok(
    !candidatsAvec([...locatairesTest, rattache], "bld-1").some(
      (c) => c.id === "tnt-etranger",
    ),
    "jamais sur un autre immeuble",
  );
});

// ============================================================
// SCÉNARIO K — RÈGLES D'OCCUPATION ET DE STATUT
// ============================================================
test("K — les règles d'occupation et de statut restent respectées", () => {
  const base: SourceLocataire = {
    id: "tnt-k0",
    ref: "LOC-K0",
    prenom: "Contrôle",
    nom: "Occupant",
    bienId: "unit-1",
    proprietaireId: "own-1",
    statut: "Actif",
    dateEntree: "2023-01-01",
  };
  const parti: SourceLocataire = {
    ...base,
    id: "tnt-k1",
    ref: "LOC-K1",
    prenom: "Ancien",
    nom: "Parti",
    statut: "Parti",
  };
  const archive: SourceLocataire = {
    ...base,
    id: "tnt-k2",
    ref: "LOC-K2",
    prenom: "Ancien",
    nom: "Archivé",
    statut: "Archivé",
  };
  const sortieAvantPeriode: SourceLocataire = {
    ...base,
    id: "tnt-k3",
    ref: "LOC-K3",
    prenom: "Ancien",
    nom: "Délogé",
    statut: "Actif",
    dateSortie: "2020-05-01", // bien avant la période du bulletin
  };
  const sortieApresPeriode: SourceLocataire = {
    ...base,
    id: "tnt-k4",
    ref: "LOC-K4",
    prenom: "Futur",
    nom: "Départ",
    statut: "Actif",
    dateSortie: "2099-12-01", // après la période du bulletin
  };
  const locataire = [
    ...locatairesTest,
    base,
    parti,
    archive,
    sortieAvantPeriode,
    sortieApresPeriode,
  ];

  const ids = candidatsAvec(locataire, "bld-1").map((c) => c.id);
  assert.ok(ids.includes(base.id), "locataire en cours proposé");
  assert.ok(ids.includes(sortieApresPeriode.id), "sortie postérieure conservée");
  assert.ok(!ids.includes(parti.id), "locataire parti (sans date de sortie) exclu");
  assert.ok(!ids.includes(archive.id), "locataire archivé (sans date de sortie) exclu");
  assert.ok(
    !ids.includes(sortieAvantPeriode.id),
    "locataire sorti avant la période exclu",
  );

  // Même contrôle en vue d'ensemble.
  const tous = candidatsAvec(locataire, "").map((c) => c.id);
  assert.ok(!tous.includes(parti.id));
  assert.ok(!tous.includes(archive.id));
  assert.ok(!tous.includes(sortieAvantPeriode.id));
  assert.ok(tous.includes(sortieApresPeriode.id));
});

// ============================================================
// SCÉNARIO L — SÉLECTION MULTIPLE / CONFIRMATION / AUCUN MONTANT
// FICTIF
// ============================================================
test("L — seuls les locataires cochés sont ajoutés, sans arriéré fictif", () => {
  const bld2 = candidats("bld-2");
  const fatou = bld2.find((c) => c.id === "pay-ar-3")!;
  const ousmane = bld2.find((c) => c.id === "tnt-4")!;

  // Confirmation avec UN SEUL locataire coché (sur deux affichés).
  const unSeul = ajouterArrieresManuelles({
    existantes: [],
    selection: [ousmane],
    scope: scopeDe("bld-2"),
    proprietaireId: owner.id,
  });
  assert.deepEqual(
    unSeul.map((l) => l.id),
    ["tnt-4"],
    "seul le locataire coché est ajouté",
  );
  assert.equal(unSeul[0].arrieres, 0, "aucun arriéré fictif n'est créé");

  // Sélection multiple : les deux locataires cochés sont ajoutés.
  const lesDeux = ajouterArrieresManuelles({
    existantes: [],
    selection: [ousmane, fatou],
    scope: scopeDe("bld-2"),
    proprietaireId: owner.id,
  });
  assert.deepEqual(lesDeux.map((l) => l.id).sort(), ["pay-ar-3", "tnt-4"]);
  // Le total d'arriérés reste le solde RÉEL (la ligne sans arriéré
  // n'ajoute ni montant ni re-crédit).
  assert.equal(
    lesDeux.reduce((s, l) => s + l.arrieres, 0),
    ARREARAGE.bld2[0],
  );
  assert.equal(lesDeux.reduce((s, l) => s + l.reglement, 0), 0);
  assert.equal(lesDeux.reduce((s, l) => s + l.net, 0), 0);

  // Anti-doublon : ré-ajout de la même sélection → aucune ligne en plus.
  const reajout = ajouterArrieresManuelles({
    existantes: lesDeux,
    selection: [ousmane, fatou],
    scope: scopeDe("bld-2"),
    proprietaireId: owner.id,
  });
  assert.equal(reajout.length, 2, "pas de doublon à l'ajout");

  // Rendu : les 2 lignes sont présentes, la ligne sans arriéré
  // affiche l'observation explicite et 0 comme montant réel.
  const html = renderBulletin({ bulletins: [bulletinAvecArrieres(lesDeux)] });
  assert.equal(countTestid(html, "arriere-ligne-bulletin"), 2);
  const fragment = html
    .split('data-testid="arriere-ligne-bulletin"')
    .slice(1)
    .find((f) => f.includes("Ousmane Fall"));
  assert.ok(fragment, "la ligne du locataire sans arriéré est rendue");
  assert.ok(fragment!.includes("Aucun arriéré antérieur"));
  assert.ok(
    cellulesHtml(fragment!).includes("0"),
    `montant réel 0 affiché (cellules : ${cellulesHtml(fragment!).join(" | ")})`,
  );
});

// ============================================================
// SCÉNARIO M — NUMÉROTATION APRÈS AJOUT / RETRAIT
// ============================================================
test("M — numérotation correcte après ajout puis retrait d'un locataire sans arriéré", () => {
  const ajoutees = [
    candidats("bld-1").find((c) => c.id === "pay-ar-1")!,
    candidats("bld-3").find((c) => c.id === "tnt-5")!,
  ];
  const html = renderBulletin({ bulletins: [bulletinAvecArrieres(ajoutees)] });
  const loyers = numerosLoyers(html);
  const arrieres = numerosArrieres(html);

  assert.equal(arrieres.length, 2, "les 2 lignes ajoutées sont rendues");
  for (const ligne of arrieres) {
    const attendu = loyers.get(ligne.nom);
    assert.ok(attendu, `${ligne.nom} numéroté dans le tableau des loyers`);
    assert.equal(
      ligne.numero,
      attendu,
      `${ligne.nom} : même numéro dans les deux tableaux`,
    );
  }
  // Aucun numéro dupliqué entre locataires distincts.
  const distincts = new Set(arrieres.map((l) => l.numero));
  assert.equal(distincts.size, arrieres.length, "aucun numéro en double");

  // Retrait du locataire SANS arriéré → la ligne disparaît, le
  // locataire restant garde son numéro.
  const sansKhadija = retirerArriereManuelle(ajoutees, "tnt-5");
  const html2 = renderBulletin({ bulletins: [bulletinAvecArrieres(sansKhadija)] });
  const arrieres2 = numerosArrieres(html2);
  assert.equal(arrieres2.length, 1, "le retrait retire bien la ligne");
  assert.equal(arrieres2[0].nom, "Aïssatou Ndiaye");
  assert.equal(
    arrieres2[0].numero,
    loyers.get("Aïssatou Ndiaye"),
    "numéro inchangé après retrait",
  );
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
