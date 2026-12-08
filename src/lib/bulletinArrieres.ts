/**
 * ============================================================
 * ARRIÉRÉS DU BULLETIN PROPRIÉTAIRE (Anomalie 3)
 * ------------------------------------------------------------
 * Règle métier impérative :
 *   - Un loyer d'une période antérieure ENTIÈREMENT réglé n'apparaît
 *     JAMAIS dans les arriérés de la période suivante ;
 *   - un loyer partiellement réglé n'y apparaît que pour le SOLDE
 *     RESTANT DÛ (jamais le montant déjà payé) ;
 *   - un loyer totalement impayé y apparaît pour le montant réellement
 *     dû, d'après les données du modèle (`montantTotal`,
 *     `montantPaye`, `montantRestant`) ;
 *   - les périodes futures ne sont jamais des arriérés ;
 *   - la période du bulletin appartient à la rubrique des loyers
 *     courants, pas à celle des arriérés ;
 *   - aucun paiement n'est inventé, modifié ni supprimé.
 *
 * Le calcul est volontairement séparé du composant pour être testé
 * directement (`tests/owner-bulletin-arrieres.test.ts`).
 * ============================================================
 */
import { isPeriodBefore } from "./period";

/** Sous-ensemble de `Payment` nécessaire au calcul des arriérés. */
export interface PaiementArriere {
  id: string;
  periode: string;
  /** Propriétaire rattaché au paiement (filtrage strict). */
  proprietaireId?: string;
  /** Bien (unité ou propriété) rattaché au paiement. */
  bienId?: string;
  statut?: string;
  montantTotal?: number;
  montantPaye?: number;
  montantRestant?: number;
}

const nombre = (valeur: unknown): number => {
  const n = Number(valeur);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Solde réellement impayé d'un paiement (0 = tout est réglé).
 *
 * Priorité à `montantRestant` lorsqu'il est renseigné ; on retient
 * néanmoins le solde déductible de `montantTotal - montantPaye` afin
 * de ne JAMAIS masquer un impayé réel (données anciennes où
 * `montantRestant` n'était pas calculé).
 */
export function soldeImpaye(paiement: PaiementArriere): number {
  const total = nombre(paiement.montantTotal);
  const paye = nombre(paiement.montantPaye);
  const restant = nombre(paiement.montantRestant);
  const deduit = total > 0 ? Math.max(0, total - paye) : 0;
  const du = Math.max(restant, deduit);
  return du > 0 ? Math.round(du) : 0;
}

export interface SelectionArrieres {
  /** Période du bulletin (ex. « novembre 2026 »). */
  periodeBulletin: string;
  /** Propriétaire du bulletin. */
  proprietaireId: string;
  /** Identifiants des biens (unités / biens) du propriétaire. */
  biens: Array<string | undefined | null>;
}

export interface LigneArriere<T extends PaiementArriere> {
  paiement: T;
  /** Montant réellement dû (toujours > 0). */
  montantDu: number;
}

/**
 * Sélectionne les paiements antérieurs présentant encore un solde
 * impayé — et seulement ceux-là.
 */
export function selectionnerArrieres<T extends PaiementArriere>(
  paiements: T[],
  options: SelectionArrieres,
): Array<LigneArriere<T>> {
  const biens = new Set(
    (options.biens || []).filter((id): id is string => Boolean(id)),
  );

  return paiements
    .filter((p) => p.proprietaireId === options.proprietaireId)
    // Périodes STRICTEMENT antérieures : la période du bulletin part
    // dans les loyers courants et les périodes futures (avances) ne
    // sont jamais des arriérés. `isPeriodBefore` rend aussi false
    // pour une période illisible (prudence : ne jamais présenter une
    // avance comme un arriéré).
    .filter((p) => isPeriodBefore(p.periode, options.periodeBulletin))
    // Le paiement doit porter sur un bien du propriétaire.
    .filter((p) => biens.has(p.bienId))
    .map((p) => ({ paiement: p, montantDu: soldeImpaye(p) }))
    // Uniquement les soldes réellement impayés : un paiement
    // intégralement réglé est exclu, quoi que dise son statut.
    .filter((ligne) => ligne.montantDu > 0);
}
