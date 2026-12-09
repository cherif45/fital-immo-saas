/**
 * ============================================================
 * RÈGLE CANONIQUE DES MONTANTS JOURNALIERS — FITAL-IMMO
 * ============================================================
 *
 * Historiquement deux écrans du même jour ne donnaient jamais le
 * même montant :
 *  - le « Calendrier d'activité » du tableau de bord appelait la
 *    fonction SQL `get_daily_activity` (somme de `montant_paye`
 *    pour `statut = 'Payé'` uniquement, sans filtre de
 *    vérification) ;
 *  - le rapport « Opérations Caisse du jour »
 *    (DailyCashReportModal) calculait côté client avec ses
 *    propres règles.
 *
 * Ce module est la SOURCE UNIQUE de la règle. Il est pur (aucun
 * accès réseau, aucune base, aucune donnée de production) afin
 * d'être testable avec des données synthétiques.
 *
 * RÈGLE RETENUE (la même partout) :
 *
 * 1. JOUR        : date locale calendrier du paiement
 *                  (`datePaiement`, repli `dateHeurePaiement`) ou
 *                  de l'opération de caisse (`dateOperation`,
 *                  repli `dateHeure`). Une écriture UTC du soir
 *                  reste sur son jour local.
 *
 * 2. ENCAISSEMENT D'UN JOUR = paiements encaissés + entrées de
 *    caisse non liées à un paiement :
 *      a. paiement `statut ∈ {Payé, Partiel}` (normalisé :
 *         casse/accents/espaces ignorés) ET
 *         `verificationStatut ∉ {en_attente, rejete, annule}`
 *         (un paiement annulé n'est plus un encaissement, cf.
 *         migration `20261110_cancel_payment_with_history`) ;
 *      b. montant = `montantPaye` si > 0, sinon `montantTotal`
 *         si `statut = Payé` (repli déjà appliqué par
 *         DailyCashReportModal et PaymentMethodReportsView) ;
 *      c. mouvement de caisse de type ENTREE/ENCAISSEMENT non
 *         annulé ET non lié à un paiement (`paiementId` absent),
 *         montant > 0. Les mouvements liés sont le reflet
 *         interne du paiement : les compter en plus
 *         reviendrait à compter deux fois la même somme.
 *
 * 3. DÉCAISSEMENT D'UN JOUR = mouvement de caisse SORTIE/
 *    DECAISSEMENT non annulé, non lié à un paiement, montant > 0.
 *
 * 4. SOLDE = encaissements − décaissements du jour.
 *
 * 5. Dédoublonnage par identifiant : un même enregistrement ne
 *    compte qu'une fois.
 *
 * Conséquence : la case « jour » du calendrier et les totaux
 * « Total Encaissement / Total Décaissement / Solde Caisse » du
 * rapport du jour sont strictement égaux pour les mêmes données.
 */
import type { Payment, CashMovement } from '../../types';
import { getCalendarDate, getLocalDateString } from '../utils';

// ------------------------------------------------------------
// Ligne de résultat (format conservé pour le composant calendrier)
// ------------------------------------------------------------
export interface DailyActivityRow {
  /** `YYYY-MM-DD 00:00:00` (date locale du jour) */
  jour: string;
  encaissements: number;
  nb_paiements: number;
  decaissements: number;
  nb_decaissements: number;
  solde: number;
  nb_alertes: number;
}

// ------------------------------------------------------------
// Normalisation des libellés (accents, casse, espaces)
// ------------------------------------------------------------
export function normalizeStatusLabel(value?: string | null): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// ------------------------------------------------------------
// 1. Jour calendrier (locale) d'une écriture
// ------------------------------------------------------------
export function getPaymentCalendarDay(payment: Payment): string {
  return getCalendarDate(payment.datePaiement || payment.dateHeurePaiement);
}

export function getCashMovementDay(movement: CashMovement): string {
  return getCalendarDate(movement.dateOperation || movement.dateHeure || movement.createdAt);
}

// ------------------------------------------------------------
// 2. Statut « encaissé » et montant encaissé
// ------------------------------------------------------------
export function isCollectedPayment(payment: Payment): boolean {
  const statut = normalizeStatusLabel(payment.statut);
  if (statut !== 'paye' && statut !== 'partiel') return false;

  const verification = normalizeStatusLabel(payment.verificationStatut);
  if (
    verification === 'en_attente' ||
    verification === 'rejete' ||
    verification === 'annule' ||
    verification === 'echoue'
  ) {
    return false;
  }
  return true;
}

/**
 * Montant réellement encaissé pour un paiement.
 * Repli identique à celui historiquement utilisé par le rapport
 * de caisse du jour : sans `montantPaye`, un paiement « Payé »
 * compte pour son `montantTotal`.
 */
export function getReceivedAmount(payment: Payment): number {
  const paye = Number(payment.montantPaye);
  if (Number.isFinite(paye) && paye > 0) return paye;

  if (normalizeStatusLabel(payment.statut) === 'paye') {
    const total = Number(payment.montantTotal);
    if (Number.isFinite(total) && total > 0) return total;
  }
  return 0;
}

// ------------------------------------------------------------
// 3. Mouvements de caisse
// ------------------------------------------------------------
/** Annulation d'un mouvement de caisse (`statut` = annulé/annule/cancel…). */
export function isCancelledMovement(movement: CashMovement): boolean {
  const statut = normalizeStatusLabel(movement.statut);
  return (
    statut === 'annule' ||
    statut === 'annulee' ||
    statut === 'cancel' ||
    statut === 'cancelled' ||
    statut === 'canceled'
  );
}

/**
 * Références de paiement (id, ref, quittance) d'une liste de
 * paiements : sert à reconnaître un mouvement de caisse en
 * miroir d'un paiement même quand `paiementId` est absent
 * (écritures anciennes).
 */
export function buildPaymentReferenceSet(payments: Payment[]): Set<string> {
  const refs = new Set<string>();
  for (const payment of payments) {
    for (const value of [payment.id, payment.ref, payment.quittanceNumero]) {
      if (value) refs.add(value);
    }
  }
  return refs;
}

/**
 * Mouvement en miroir d'un paiement : le paiement fait déjà foi.
 * Reconnaissance par `paiementId`, ou par la référence de
 * justificatif si un ensemble de références de paiement est fourni.
 */
export function isPaymentLinkedMovement(
  movement: CashMovement,
  paymentReferences?: Set<string>,
): boolean {
  if (movement.paiementId) return true;
  if (!paymentReferences || !movement.justificatifRef) return false;
  return paymentReferences.has(movement.justificatifRef);
}

export function isCashInMovement(movement: CashMovement): boolean {
  const type = normalizeStatusLabel(movement.type);
  return type === 'entree' || type === 'encaissement';
}

export function isCashOutMovement(movement: CashMovement): boolean {
  const type = normalizeStatusLabel(movement.type);
  return type === 'sortie' || type === 'decaissement';
}

/** Comptabilisable dans les totaux du jour (montant strictement positif). */
export function isCountableCashMovement(movement: CashMovement): boolean {
  const montant = Number(movement.montant);
  return Number.isFinite(montant) && montant > 0;
}

/** Mouvement d'entrée de caisse compté comme encaissement du jour. */
export function isCountableCashIn(
  movement: CashMovement,
  paymentReferences?: Set<string>,
): boolean {
  return (
    isCountableCashMovement(movement) &&
    isCashInMovement(movement) &&
    !isPaymentLinkedMovement(movement, paymentReferences) &&
    !isCancelledMovement(movement)
  );
}

/** Mouvement de sortie de caisse compté comme décaissement du jour. */
export function isCountableCashOut(
  movement: CashMovement,
  paymentReferences?: Set<string>,
): boolean {
  return (
    isCountableCashMovement(movement) &&
    isCashOutMovement(movement) &&
    !isPaymentLinkedMovement(movement, paymentReferences) &&
    !isCancelledMovement(movement)
  );
}

// ------------------------------------------------------------
// 4. Filtres « jour » (dédoublonnés par identifiant, non mutables)
// ------------------------------------------------------------
export function filterPaymentsOfDay(
  payments: Payment[],
  day: string
): Payment[] {
  if (!day) return [];
  const seen = new Set<string>();
  const result: Payment[] = [];
  for (const payment of payments) {
    if (getPaymentCalendarDay(payment) !== day) continue;
    const key = payment.id || payment.ref;
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    result.push(payment);
  }
  return result;
}

export function filterCashMovementsOfDay(
  movements: CashMovement[],
  day: string
): CashMovement[] {
  if (!day) return [];
  const seen = new Set<string>();
  const result: CashMovement[] = [];
  for (const movement of movements) {
    if (getCashMovementDay(movement) !== day) continue;
    const key = movement.id || movement.reference || movement.ref;
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    result.push(movement);
  }
  return result;
}

// ------------------------------------------------------------
// 5. Calcul d'une activité quotidienne (calendrier du mois)
// ------------------------------------------------------------
export interface DailyActivityInput {
  payments: Payment[];
  cashMovements: CashMovement[];
  year: number;
  month: number; // 1..12
  /**
   * Références de paiement (id / ref / quittance) servant à
   * reconnaître les mouvements de caisse en miroir d'un
   * paiement. Par défaut : construit à partir de `payments`.
   */
  paymentReferences?: Set<string>;
}

/** Nombre de jours d'un mois (mois 1..12). */
function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** `YYYY-MM-DD` pour un jour donné d'un mois. */
export function dayKey(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Jour au format affiché par le calendrier : `YYYY-MM-DD 00:00:00`. */
export function jourLabel(year: number, month: number, day: number): string {
  return `${dayKey(year, month, day)} 00:00:00`;
}

/**
 * Construit une ligne `DailyActivityRow` pour CHAQUE jour du mois,
 * à partir de données de paiements et de mouvements de caisse
 * déjà chargées. Aucune donnée n'est modifiée.
 */
export function computeDailyActivity({
  payments,
  cashMovements,
  year,
  month,
  paymentReferences,
}: DailyActivityInput): DailyActivityRow[] {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return [];
  }

  const references = paymentReferences ?? buildPaymentReferenceSet(payments);

  const nbDays = daysInMonth(year, month);
  const rows = new Map<string, DailyActivityRow>();
  for (let d = 1; d <= nbDays; d++) {
    const key = dayKey(year, month, d);
    rows.set(key, {
      jour: jourLabel(year, month, d),
      encaissements: 0,
      nb_paiements: 0,
      decaissements: 0,
      nb_decaissements: 0,
      solde: 0,
      nb_alertes: 0,
    });
  }

  const seenPayments = new Set<string>();
  const todayStr = getLocalDateString();
  for (const payment of payments) {
    const key = payment.id || payment.ref;
    if (key) {
      if (seenPayments.has(key)) continue;
      seenPayments.add(key);
    }

    const day = getPaymentCalendarDay(payment);
    const row = rows.get(day);
    if (!row) continue; // hors mois affiché

    if (isCollectedPayment(payment)) {
      const amount = getReceivedAmount(payment);
      if (amount > 0) {
        row.encaissements += amount;
        row.nb_paiements += 1;
      }
    }

    // Alerte d'impayé : échéance dépassée et solde restant.
    const echeance = getCalendarDate(payment.dateEcheance);
    const reste = Number(payment.montantRestant) || 0;
    const retard =
      normalizeStatusLabel(payment.statut) === 'en attente' || reste > 0;
    if (echeance && retard && echeance < todayStr) {
      row.nb_alertes += 1;
    }
  }

  const seenMovements = new Set<string>();
  for (const movement of cashMovements) {
    const key = movement.id || movement.reference || movement.ref;
    if (key) {
      if (seenMovements.has(key)) continue;
      seenMovements.add(key);
    }

    const day = getCashMovementDay(movement);
    const row = rows.get(day);
    if (!row) continue; // hors mois affiché

    if (isCountableCashIn(movement, references)) {
      row.encaissements += Number(movement.montant) || 0;
    } else if (isCountableCashOut(movement, references)) {
      row.decaissements += Number(movement.montant) || 0;
      row.nb_decaissements += 1;
    }
  }

  const result: DailyActivityRow[] = [];
  for (let d = 1; d <= nbDays; d++) {
    const row = rows.get(dayKey(year, month, d))!;
    row.solde = row.encaissements - row.decaissements;
    result.push(row);
  }
  return result;
}
