/**
 * ============================================================
 * RÈGLES D'OCCUPATION / STATUT DES LOCATAIRES (partagées)
 * ------------------------------------------------------------
 * Règle EXISTANTE du bulletin de versement, extraite du composant
 * `OwnerBulletinModal` (tableau des loyers) pour être réutilisée à
 * l'IDENTIQUE par le sélecteur d'arriérés — aucune règle n'est
 * inventée, aucune n'est dupliquée :
 *
 *   1. un locataire « parti / résilié / archive / archivé » SANS
 *      date de sortie n'est plus considéré comme occupant ;
 *   2. un locataire dont la date de sortie est antérieure au mois
 *      de la période étudiée n'occupe plus rien pour cette période.
 *
 * La date d'entrée n'est pas un critère d'exclusion (un locataire
 * « nouveau » appartient au mois de son arrivée), conformément au
 * comportement d'origine.
 *
 * Testé par `tests/owner-bulletin-arrieres-manuels.test.ts`
 * (isolation / occupation du sélecteur) et, pour le tableau des
 * loyers, par les tests d'impression.
 * ============================================================
 */
import { periodToInputValue } from "./period";

/** Statuts d'un locataire n'étant plus en fonction. */
const STATUTS_SORTIS = ["parti", "résilié", "archive", "archivé"];

/**
 * Index de mois (AAAA × 12 + MM − 1) d'une date « AAAA-MM-JJ ».
 * `null` lorsque la date est absente ou illisible.
 */
function indexMoisDate(date?: string): number | null {
  if (!date) return null;
  const iso = date.match(/^(\d{4})-(\d{1,2})/);
  if (iso) return Number(iso[1]) * 12 + Number(iso[2]) - 1;
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime())
    ? null
    : parsed.getFullYear() * 12 + parsed.getMonth();
}

/**
 * Vrai si `locataire` occupe encore un bien pour la période donnée.
 *
 * Comportement strictement identique à la règle utilisée pour le
 * tableau des loyers du bulletin (y compris le traitement d'une
 * période illisible : aucune exclusion par date).
 */
export function isTenantOccupePourPeriode(
  locataire: { statut?: string; dateSortie?: string },
  periode: string,
): boolean {
  const [annee, mois] = (periodToInputValue(periode) || "")
    .split("-")
    .map(Number);
  const indexPeriode = annee * 12 + mois - 1;

  const statut = String(locataire.statut || "").toLocaleLowerCase("fr-FR");
  if (!locataire.dateSortie && STATUTS_SORTIS.includes(statut)) return false;

  const indexSortie = indexMoisDate(locataire.dateSortie);
  return indexSortie === null || indexSortie >= indexPeriode;
}
