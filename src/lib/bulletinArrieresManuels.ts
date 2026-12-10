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

/** Sous-ensemble de `Payment` consommé par le sélecteur. */
export interface SourceArriere extends PaiementArriere {
  locataireId?: string;
  locataireNom?: string;
  bienNom?: string;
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
 * Candidats = paiements antérieures réellement impayés du propriétaire,
 * strictement rattachés à l'immeuble sélectionné.
 *
 * Le filtrage combine :
 *   1. `selectionnerArrieres` — propriétaire, périodes strictement
 *      antérieures, biens du propriétaire, solde réellement impayé ;
 *   2. `isInBuildingScope` — relations immeuble / logement / bien de
 *      l'immeuble sélectionné (règles 1 à 7 documentées dans
 *      `bulletinScope.ts`, aucune nouvelle règle inventée).
 */
export function construireCandidatsArrieres(args: {
  paiements: SourceArriere[];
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
  return selectionnerArrieres(args.paiements, {
    periodeBulletin: args.periodeBulletin,
    proprietaireId: args.proprietaireId,
    biens: args.biens,
  })
    .filter(({ paiement }) => isInBuildingScope(paiement.bienId, args.scope))
    .map(({ paiement, montantDu }) => ({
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
    }));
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
