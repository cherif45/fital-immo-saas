/**
 * ============================================================
 * CHARGE PROPRIÉTAIRE DEPUIS « TRAVAUX & DÉPENSES »
 * ------------------------------------------------------------
 * La page « Travaux & Dépenses » clôture les interventions via
 * `handleConfirmResolution` (MaintenanceView). Lorsque les frais
 * sont imputés au PROPRIÉTAIRE, la dépense doit devenir une
 * charge propriétaire (`owner_charges`) pour apparaître dans les
 * décaissements du bulletin de versement — exactement comme le fait
 * déjà `handleAddInvoice` pour une facture de type « Travaux ».
 *
 * Ce helper pur construit (ou refuse) la charge à enregistrer :
 *   - `agencyId`    : cloisonnement strict par agence ;
 *   - `proprietaireId` : propriétaire du bien rattaché au ticket ;
 *   - `dateCharge`  : date du règlement (ISO AAAA-MM-JJ) ;
 *   - `periode`     : période du bulletin (« novembre 2026 ») ;
 *   - `statut`      : « Validé » (seules les charges validées sont
 *                     lues par le bulletin) ;
 *   - `referenceDocument` : RÉFÉRENCE DU TICKET (`TRV-…`). C'est la
 *                     clé d'anti-duplication : elle permet au
 *                     bulletin de ne PAS compter deux fois la même
 *                     dépense (ligne maintenance + charge) et
 *                     d'interdire deux charges pour un même ticket.
 *
 * Aucune donnée n'est inventée, aucun paiement modifié.
 *
 * Testé dans `tests/maintenance-owner-charge.test.ts`.
 * ============================================================
 */
import type { MaintenanceTicket, OwnerCharge } from "../types";

export interface ConstructionChargeTravaux {
  /** Ticket en cours de règlement. */
  ticket: MaintenanceTicket;
  /** Agence de l'utilisateur connecte (requis : cloisonnement). */
  agencyId?: string | null;
  /** Periode courante du bulletin (defaut si absente). */
  periode?: string | null;
  /** Montant reel regle a l'artisan. */
  montant: number;
  /** Proprietaire selectionne (repli sur le proprietaire du ticket). */
  proprietaireId?: string | null;
  proprietaireNom?: string | null;
  /** Date du reglement (AAAA-MM-JJ). */
  dateCharge?: string | null;
  /** Libelle saisi par l'utilisateur (repli sur un libelle auto). */
  libelle?: string | null;
  /** Reference saisie par l'utilisateur (repli sur la ref du ticket). */
  referenceDocument?: string | null;
  /**
   * Charges deja enregistrees : sert a interdire un second enregistrement
   * pour la meme depense.
   */
  chargesExistantes?: OwnerCharge[] | null;
}

/** Periode « mois année » en francais, compatible du bulletin. */
export function periodeEnToutesLettres(dateIso?: string | null): string {
  const date = dateIso ? new Date(dateIso) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

/**
 * Construit la charge propriétaire à enregistrer, ou retourne `null`
 * si la création est refusée (aucune donnée n'est alors écrite).
 *
 * Motifs de refus :
 *   - ticket, agence ou propriétaire absent ;
 *   - montant nul ou négatif ;
 *   - une charge couvrant déjà ce ticket existe (anti-doublon).
 */
export function construireChargeTravaux(
  args: ConstructionChargeTravaux,
): OwnerCharge | null {
  const { ticket } = args;
  if (!ticket) return null;

  const agencyId = (args.agencyId || "").trim();
  if (!agencyId) return null;

  const proprietaireId = (
    args.proprietaireId ||
    ticket.proprietaireId ||
    ""
  ).trim();
  if (!proprietaireId) return null;

  const montant = Number(args.montant);
  if (!Number.isFinite(montant) || montant <= 0) return null;

  // Clé d'anti-doublon : la référence du TICKET (pas la facture de
  // l'artisan) pour que le bulletin puisse apparier la dépense.
  const referenceDocument = (
    args.referenceDocument ||
    ticket.ref ||
    ticket.id ||
    ""
  ).trim();
  if (!referenceDocument) return null;

  // Une seule charge par depense : si une charge porte deja cette
  // reference, on n'en cree pas une seconde.
  const dejaCouverte = (args.chargesExistantes || []).some(
    (charge) => (charge.referenceDocument || "").trim() === referenceDocument,
  );
  if (dejaCouverte) return null;

  const dateCharge =
    (args.dateCharge || "").trim() ||
    ticket.dateReglement ||
    new Date().toISOString().split("T")[0];

  const periode =
    (args.periode || "").trim() || periodeEnToutesLettres(dateCharge);

  const libelle =
    (args.libelle || "").trim() ||
    `Travaux ${ticket.titre} - ${ticket.bienNom}`;

  return {
    id: crypto.randomUUID(),
    agencyId,
    proprietaireId,
    proprietaireNom:
      (args.proprietaireNom || ticket.proprietaireNom || "").trim() ||
      undefined,
    periode,
    typeCharge: "TRAVAUX",
    libelle,
    montant,
    referenceDocument,
    dateCharge,
    statut: "Validé",
    notes: `Imputation propriétaire depuis Travaux & Dépenses (ticket ${ticket.ref || ticket.id})${
      ticket.factureArtisanRef ? ` — facture artisan ${ticket.factureArtisanRef}` : ""
    }`,
  };
}
