/**
 * ============================================================
 * ARRIÉRÉS AJOUTÉS MANUELLEMENT AU BULLETIN (sélection multiple)
 * ------------------------------------------------------------
 * Nouvelle règle métier : AUCUN locataire en arriéré n'est ajouté
 * automatiquement au bulletin. Ce module ne fait que COMPOSER la
 * liste du bulletin à partir des candidats calculés par
 * `selectionnerArrieres` (inchangé, toujours testé par
 * `tests/owner-bulletin-arrieres.test.ts`) :
 *
 *   - isolation stricte par immeuble (`isInBuildingScope`) ;
 *   - isolation par propriétaire (identité du propriétaire) ;
 *   - anti-doublon par identifiant unique (id du paiement) ;
 *   - retrait d'une ligne sans aucune écriture en base.
 *
 * MISE À JOUR (mission « tous les locataires dans le sélecteur ») :
 * la fenêtre de sélection propose MAINTENANT TOUS les locataires
 * admissibles du bien / immeuble sélectionné, et non plus seule-
 * ment ceux qui ont un arriéré. Les lignes d'arriéré existantes
 * sont conservées à l'identique (mêmes identifiants, mêmes montants
 * réels) ; les locataires sans arriéré sont proposés en complément
 * avec un montant RÉEL de 0 — aucun montant n'est inventé.
 *
 * AUCUNE formule de calcul : les montants (`arrieres`, `net`,
 * `reglement`) sont recopiés tels quels depuis les candidats produits
 * par les fonctions métier existantes. Aucun paiement, quittance ou
 * solde n'est créé, modifié ni supprimé — seules les lignes de
 * COMPOSITION du bulletin changent (clé `arrieresAjoutes` de
 * `detailsBulletin`, même mécanisme que `encaissementsManuels`).
 *
 * Testé par `tests/owner-bulletin-arrieres-manuels.test.ts`.
 * ============================================================
 */
import {
  isInBuildingScope,
  type BuildingScope,
} from "./bulletinScope";
import {
  selectionnerArrieres,
  type PaiementArriere,
} from "./bulletinArrieres";
import { isTenantOccupePourPeriode } from "./tenantPeriode";

/** Sous-ensemble de `Payment` consommé par le sélecteur. */
export interface SourceArriere extends PaiementArriere {
  locataireId?: string;
  locataireNom?: string;
  bienNom?: string;
}

/** Sous-ensemble de `Tenant` consommé par le sélecteur. */
export interface SourceLocataire {
  id: string;
  ref?: string;
  prenom?: string;
  nom?: string;
  /** Bien (unité / bien) rattaché au locataire. */
  bienId?: string;
  /** Nom du bien, pour l'identification dans le sélecteur. */
  bienNom?: string;
  /** Propriétaire rattaché au locataire (filtrage strict). */
  proprietaireId?: string;
  statut?: string;
  dateEntree?: string;
  dateSortie?: string;
}

/**
 * Ligne d'arriérés ajoutée MANUELLEMENT au bulletin.
 * `id` = identifiant unique du paiement d'origine (clé anti-doublon).
 */
export interface ArriereAjoutee {
  id: string;
  locataire: string;
  ref: string;
  reglement: number;
  arrieres: number;
  net: number;
  observations: string;
  /** Bien (unité / bien / immeuble) rattaché au paiement d'origine. */
  bienId?: string;
  /** Logement ou bien, pour l'identification dans le sélecteur. */
  bienNom?: string;
  /** Immeuble sélectionné dans le bulletin au moment de l'ajout. */
  immeubleId?: string;
  proprietaireId: string;
  periode: string;
  ajouteLe?: string;
}

/**
 * Candidats de la fenêtre de sélection = TOUS les locataires
 * admissibles du propriétaire, strictement rattachés au bien /
 * immeuble sélectionné (le filtre « possède un arriéré » ne
 * conditionne PLUS l'affichage).
 *
 * Deux familles de lignes, combinées :
 *
 *   1. LIGNES D'ARRIÉRÉ (inchangées) : `selectionnerArrieres` —
 *      propriétaire, périodes strictement antérieures, biens du
 *      propriétaire, solde réellement impayé — puis
 *      `isInBuildingScope` (règles 1 à 7 documentées dans
 *      `bulletinScope.ts`). Montants RÉELS recalculés par les
 *      fonctions métier existantes, identifiants = id du paiement
 *      (anti-doublon et persistance inchangés).
 *
 *   2. LIGNES LOCATAIRE SANS ARRIÉRÉ (nouveau) : tout locataire du
 *      propriétaire rattaché au périmètre et encore occupant pour
 *      la période, qui n'est pas déjà proposé par une ligne
 *      d'arriéré. Montant affiché = 0 (aucun arriéré n'est inventé),
 *      `reglement` = 0 et `net` = 0 (aucun re-crédit).
 *
 * Le périmètre n'est JAMAIS remplacé par une récupération générale
 * des locataires : propriétaire (identité + bien du propriétaire),
 * immeuble (`isInBuildingScope`) et occupation/statut
 * (`isTenantOccupePourPeriode`, règle existante) restent exigés.
 */
export function construireCandidatsArrieres(args: {
  paiements: SourceArriere[];
  /** Tous les locataires connus (le sélecteur n'est plus limité aux arriérés). */
  locataires?: SourceLocataire[];
  periodeBulletin: string;
  proprietaireId: string;
  biens: Array<string | undefined | null>;
  scope: BuildingScope;
  /** Référence du locataire (données existantes). */
  trouverRef?: (locataireId?: string) => string | undefined;
  /** Nom du logement / bien (données existantes). */
  trouverBienNom?: (bienId?: string) => string | undefined;
  /** Observation d'origine (fonction existante du composant). */
  observations?: (periode: string) => string;
}): ArriereAjoutee[] {
  const lignesArrieres = selectionnerArrieres(args.paiements, {
    periodeBulletin: args.periodeBulletin,
    proprietaireId: args.proprietaireId,
    biens: args.biens,
  }).filter(({ paiement }) => isInBuildingScope(paiement.bienId, args.scope));

  // Locataires DÉJÀ proposés via une ligne d'arriéré : jamais deux
  // fois le même locataire dans la fenêtre.
  const locatairesDejaProposes = new Set(
    lignesArrieres
      .map(({ paiement }) => paiement.locataireId)
      .filter((id): id is string => Boolean(id)),
  );

  // Biens du propriétaire (périmètre propriétaire, identique à celui
  // transmis pour les paiements).
  const biensProprietaire = new Set(
    args.biens.filter((id): id is string => Boolean(id)),
  );

  const candidatsArrieres: ArriereAjoutee[] = lignesArrieres.map(
    ({ paiement, montantDu }) => ({
      id: paiement.id,
      locataire: paiement.locataireNom || "—",
      ref: args.trouverRef?.(paiement.locataireId) || "—",
      // Reproduction stricte du modèle du bulletin (Anomalie 3) :
      // un règlement antérieur n'est JAMAIS recrédité ici.
      reglement: 0,
      arrieres: montantDu,
      net: 0,
      observations: args.observations?.(paiement.periode) || "",
      bienId: paiement.bienId,
      bienNom: args.trouverBienNom?.(paiement.bienId) || "—",
      immeubleId: (args.scope.selectedBuildingId || "").trim() || undefined,
      proprietaireId: args.proprietaireId,
      periode: args.periodeBulletin,
    }),
  );

  const candidatsSansArriere: ArriereAjoutee[] = (args.locataires || [])
    .filter((l) => Boolean(l && typeof l.id === "string" && l.id !== ""))
    // Isolation par propriétaire : identité du propriétaire, puis
    // rattachement du locataire à un bien DE CE propriétaire.
    .filter(
      (l) =>
        l.proprietaireId === undefined ||
        l.proprietaireId === args.proprietaireId,
    )
    .filter(
      (l) =>
        typeof l.bienId === "string" &&
        l.bienId !== "" &&
        biensProprietaire.has(l.bienId),
    )
    // Isolation par immeuble sélectionné (règles 1 à 7 de
    // `bulletinScope`, jamais contournées).
    .filter((l) => isInBuildingScope(l.bienId, args.scope))
    // Règles existantes de dates d'occupation et de statut.
    .filter((l) => isTenantOccupePourPeriode(l, args.periodeBulletin))
    // Jamais deux fois le même locataire (une ligne d'arriéré le
    // porte déjà, montant réel compris).
    .filter((l) => !locatairesDejaProposes.has(l.id))
    .map((l) => ({
      id: l.id,
      locataire:
        [l.prenom, l.nom].filter(Boolean).join(" ").trim() || "—",
      ref: l.ref || "—",
      // AUCUN montant inventé : sans arriéré, le solde réel est 0
      // (les arriérés éventuels sont déjà portés par les lignes
      // d'arriéré ci-dessus, aux identifiants d'origine).
      reglement: 0,
      arrieres: 0,
      net: 0,
      observations: "Aucun arriéré antérieur",
      bienId: l.bienId,
      bienNom: args.trouverBienNom?.(l.bienId) || l.bienNom || "—",
      immeubleId: (args.scope.selectedBuildingId || "").trim() || undefined,
      proprietaireId: args.proprietaireId,
      periode: args.periodeBulletin,
    }));

  // Les lignes d'arriéré existantes conservent leur ordre d'origine,
  // suivies des locataires sans arriéré (ordre des données).
  return [...candidatsArrieres, ...candidatsSansArriere];
}

/** Identifiants déjà présents dans le bulletin (anti-doublon). */
export function idsArrieresAjoutes(lignes: ArriereAjoutee[]): Set<string> {
  return new Set(lignes.map((ligne) => ligne.id));
}

/**
 * Isolation par immeuble : ne garde que les lignes appartenant au
 * périmètre de l'immeuble sélectionné (scénario D — changement de bien).
 */
export function filtrerArrieresParBien(
  lignes: ArriereAjoutee[],
  scope: BuildingScope,
): ArriereAjoutee[] {
  return lignes.filter((ligne) => isInBuildingScope(ligne.bienId, scope));
}

/**
 * Ajout multiple : seules les lignes COCHÉES sont ajoutées, chacune
 * une seule fois (anti-doublon par identifiant unique), strictement
 * dans le périmètre et le propriétaire du bulletin.
 *
 * Jamais de mutation des tableaux d'entrée (les lignes déjà
 * présentes sont conservées à l'identique, dans le même ordre).
 */
export function ajouterArrieresManuelles(args: {
  existantes: ArriereAjoutee[];
  selection: ArriereAjoutee[];
  scope: BuildingScope;
  proprietaireId: string;
}): ArriereAjoutee[] {
  const vus = idsArrieresAjoutes(args.existantes);
  const suite: ArriereAjoutee[] = [...args.existantes];
  for (const ligne of args.selection) {
    if (!ligne || typeof ligne.id !== "string" || !ligne.id) continue;
    if (vus.has(ligne.id)) continue; // déjà dans le bulletin
    if (ligne.proprietaireId !== args.proprietaireId) continue; // autre propriétaire
    if (!isInBuildingScope(ligne.bienId, args.scope)) continue; // autre immeuble
    vus.add(ligne.id);
    suite.push(ligne);
  }
  return suite;
}

/**
 * Retrait d'une ligne ajoutée : modifie uniquement la composition du
 * bulletin. Aucune suppression en base, aucun paiement touché.
 */
export function retirerArriereManuelle(
  lignes: ArriereAjoutee[],
  id: string,
): ArriereAjoutee[] {
  return lignes.filter((ligne) => ligne.id !== id);
}
