/**
 * ============================================================
 * CHARGES PROPRIÉTAIRE DU BULLETIN (Anomalie 2)
 * ------------------------------------------------------------
 * Le bulletin n'affichait aucune charge propriétaire alors que la
 * collection `owner_charges` existe (vue « Charges propriétaire » et
 * factures de travaux créées par `handleAddInvoice`).
 *
 * Règles :
 *   - filtrage strict par propriétaire ET par période du bulletin ;
 *   - seules les charges `Validé` sont prises en compte ;
 *   - la collection `owner_charges` est chargée depuis Supabase avec
 *     un filtre `agency_id` + `proprietaire_id` (cf.
 *     `getOwnerCharges`), puis mappée `proprietaire_id →
 *     proprietaireId` par `mapOwnerChargeFromDb` ;
 *   - une charge issue d'une facture de travaux (dont la référence est
 *     portée par `referenceDocument`) ne doit JAMAIS être comptée une
 *     seconde fois à travers la ligne de facture du même bulletin.
 *
 * Testé dans `tests/owner-bulletin-charges.test.ts`.
 * ============================================================
 */
import type { OwnerCharge } from "../types";
import { isSamePeriodValue } from "./period";

export interface PerimetreCharges {
  /** Propriétaire du bulletin. */
  proprietaireId: string;
  /** Période du bulletin (ex. « novembre 2026 »). */
  periodeBulletin: string;
}

/**
 * Charges propriétaire à afficher dans le bulletin : strictement du
 * propriétaire, strictement de la période du bulletin, et uniquement
 * les charges validées.
 */
export function selectChargesBulletin(
  charges: OwnerCharge[] | undefined | null,
  perimetre: PerimetreCharges,
): OwnerCharge[] {
  if (!Array.isArray(charges)) return [];
  return charges.filter(
    (charge) =>
      !!charge &&
      charge.proprietaireId === perimetre.proprietaireId &&
      charge.statut === "Validé" &&
      isSamePeriodValue(charge.periode, perimetre.periodeBulletin),
  );
}

/**
 * Références de documents (ref de facture notamment) déjà
 * comptabilisées par une charge propriétaire : la ligne de facture
 * correspondante ne doit pas être ajoutée une seconde fois.
 */
export function referencesChargesCouvertes(
  charges: OwnerCharge[] | undefined | null,
): Set<string> {
  const refs = new Set<string>();
  (Array.isArray(charges) ? charges : []).forEach((charge) => {
    const ref = (charge?.referenceDocument || "").trim();
    if (ref) refs.add(ref);
  });
  return refs;
}
