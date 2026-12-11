/**
 * ============================================================
 * DONNÉES DE TEST DU HARNAIS D'IMPRESSION
 * ------------------------------------------------------------
 * Extraites de `render-harness.tsx` pour être partagées par :
 *   - `render-harness.tsx`  → pages HTML statiques (médias print) ;
 *   - `client-entry.tsx`    → bundle interactif (sélecteur d'arriérés).
 *
 * AUCUNE donnée n'est écrite en base : ce sont des objets de test
 * fabriqués localement, sans appel Supabase.
 *
 * Enrichissements liés à la mission « bulletin de versement » :
 *   - arriérés réels : 2 sur l'immeuble bld-1, 1 sur bld-2, aucun
 *     sur le 3ᵉ immeuble bld-3 (état vide), 1 appartenant à un
 *     AUTRE propriétaire (isolation propriétaire) et 1 intégralement
 *     réglé (jamais proposé) ;
 *   - 3ᵉ immeuble bld-3 avec une adresse TRÈS longue ;
 *   - locataire au nom long (tnt-5) ;
 *   - loyer unit-2 porté à 9 999 999 FCFA (gros montant) ;
 *   - périodes d'arriérés = 2 mois avant la période du bulletin.
 * ============================================================
 */
import type {
  AgencySettings,
  Building,
  CashMovement,
  Invoice,
  MaintenanceTicket,
  Owner,
  OwnerDeduction,
  Payment,
  Property,
  Tenant,
  Unit,
  UserAccount,
} from "../../src/types";

/** Date du jour (AAAA-MM-JJ) pour le rapport de caisse. */
export function localToday(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Période « mois dernier » : même format que celui passé par App.tsx. */
export function previousMonthPeriod(): string {
  const d = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
  return d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

/** Période « il y a 2 mois » : période des arriérés de test. */
export function twoMonthsAgoPeriod(): string {
  const d = new Date(new Date().getFullYear(), new Date().getMonth() - 2, 1);
  return d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

export const owner = {
  id: "own-1",
  prenom: "Mamadou",
  nom: "Diallo",
  telephone: "+221 77 000 00 00",
  tauxCommission: 10,
} as unknown as Owner;

export const buildings = [
  {
    id: "bld-1",
    ref: "IMP-0001",
    proprietaireId: "own-1",
    nom: "Résidence Ndiaye",
    adresse: "Rue 12 x 45, Plateau, Dakar",
    type: "Immeuble",
    nombreEtages: 3,
    statut: "Actif",
    tauxCommission: 10,
  },
  {
    id: "bld-2",
    ref: "IMP-0002",
    proprietaireId: "own-1",
    nom: "Villa Fass",
    adresse: "Avenue Cheikh Anta Diop, Fass, Dakar",
    type: "Immeuble",
    nombreEtages: 2,
    statut: "Actif",
    tauxCommission: 10,
  },
  {
    // 3ᵉ immeuble SANS aucun arriéré (scénario H — état vide) et
    // adresse volontairement longue (retours à la ligne).
    id: "bld-3",
    ref: "IMP-0003",
    proprietaireId: "own-1",
    nom: "Résidence des Palmiers",
    adresse:
      "Lot 4521, Rue 15 x 78, Quartier des Palmiers, Extension Nord, Dakar — Sénégal (derrière le marché, en face de l'école)",
    type: "Immeuble",
    nombreEtages: 4,
    statut: "Actif",
    tauxCommission: 10,
  },
] as unknown as Building[];

export const units = [
  {
    id: "unit-1",
    buildingId: "bld-1",
    proprietaireId: "own-1",
    nom: "Appartement 1",
    type: "Appartement",
    etage: "RDC",
    loyerBase: 150000,
    charges: 10000,
    statut: "Occupé",
    locataireActuelId: "tnt-1",
  },
  {
    // GROS MONTANT : loyer à 9 999 999 FCFA pour vérifier la
    // lisibilité des montants à l'impression.
    id: "unit-2",
    buildingId: "bld-1",
    proprietaireId: "own-1",
    nom: "Appartement 2",
    type: "Appartement",
    etage: "1er",
    loyerBase: 9999999,
    charges: 8000,
    statut: "Occupé",
    locataireActuelId: "tnt-2",
  },
  {
    id: "unit-3",
    buildingId: "bld-2",
    proprietaireId: "own-1",
    nom: "Studio A",
    type: "Studio",
    etage: "RDC",
    loyerBase: 90000,
    charges: 5000,
    statut: "Occupé",
    locataireActuelId: "tnt-3",
  },
  {
    id: "unit-4",
    buildingId: "bld-2",
    proprietaireId: "own-1",
    nom: "Studio B",
    type: "Studio",
    etage: "1er",
    loyerBase: 85000,
    charges: 5000,
    statut: "Occupé",
    locataireActuelId: "tnt-4",
  },
  {
    id: "unit-5",
    buildingId: "bld-3",
    proprietaireId: "own-1",
    nom: "Appartement 3",
    type: "Appartement",
    etage: "2e",
    loyerBase: 200000,
    charges: 12000,
    statut: "Occupé",
    locataireActuelId: "tnt-5",
  },
] as unknown as Unit[];

export const period = previousMonthPeriod();
export const arrieresPeriod = twoMonthsAgoPeriod();
export const periodValue = (() => {
  const d = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}`;
})();

export const tenants = [
  {
    id: "tnt-1",
    ref: "LOC-0042",
    prenom: "Aïssatou",
    nom: "Ndiaye",
    bienId: "unit-1",
    bienNom: "Appartement 1",
    proprietaireId: "own-1",
    dateEntree: "2023-04-01",
    loyerMensuel: 150000,
    statut: "Actif",
  },
  {
    id: "tnt-2",
    ref: "LOC-0043",
    prenom: "Ibrahima",
    nom: "Sarr",
    bienId: "unit-2",
    bienNom: "Appartement 2",
    proprietaireId: "own-1",
    dateEntree: "2024-01-15",
    loyerMensuel: 125000,
    statut: "Actif",
  },
  {
    id: "tnt-3",
    ref: "LOC-0044",
    prenom: "Fatou",
    nom: "Diop",
    bienId: "unit-3",
    bienNom: "Studio A",
    proprietaireId: "own-1",
    dateEntree: "2024-06-01",
    loyerMensuel: 90000,
    statut: "Actif",
  },
  {
    id: "tnt-4",
    ref: "LOC-0045",
    prenom: "Ousmane",
    nom: "Fall",
    bienId: "unit-4",
    bienNom: "Studio B",
    proprietaireId: "own-1",
    dateEntree: "2025-02-01",
    loyerMensuel: 85000,
    statut: "Actif",
  },
  {
    // NOM LONG (colonnes « Locataire » / « Ref » à l'impression).
    id: "tnt-5",
    ref: "LOC-0046-EXT",
    prenom: "Khadija",
    nom: "Ndiaye-Cissokho Bâ",
    bienId: "unit-5",
    bienNom: "Appartement 3",
    proprietaireId: "own-1",
    dateEntree: "2025-09-01",
    loyerMensuel: 200000,
    statut: "Actif",
  },
] as unknown as Tenant[];

/**
 * Locataire d'un AUTRE propriétaire (own-2) rattaché à un bien du
 * propriétaire affiché (unit-1) : il ne doit JAMAIS figurer dans le
 * sélecteur d'arriérés du bulletin own-1 (isolation propriétaire),
 * y compris depuis la mission « tous les locataires » où le filtre
 * « possède un arriéré » ne masque plus ce cas.
 *
 * Transmis UNIQUEMENT au bundle interactif (`client-entry.tsx`) :
 * le harnais d'impression statique et le rapport de caisse reste
 * inchangés (données de test isolées, aucune écriture Supabase).
 */
export const tenantAutreProprietaire = {
  id: "tnt-x",
  ref: "LOC-0099",
  prenom: "Locataire",
  nom: "Autre Propriétaire",
  bienId: "unit-1",
  bienNom: "Appartement 1",
  proprietaireId: "own-2",
  dateEntree: "2024-03-01",
  loyerMensuel: 150000,
  statut: "Actif",
} as unknown as Tenant;

/** Loyers de la période du bulletin (tous réglés). */
export const payments = ["tnt-1", "tnt-2", "tnt-3", "tnt-4", "tnt-5"].map(
  (id, i) => ({
    id: `pay-${i + 1}`,
    ref: `PAY-${1000 + i}`,
    quittanceNumero: `QUI-${2000 + i}`,
    locataireId: id,
    locataireNom: `${tenants[i].prenom} ${tenants[i].nom}`,
    bienId: units[i].id,
    bienNom: units[i].nom,
    proprietaireId: "own-1",
    periode: period,
    statut: "Payé",
    montantPaye: [150000, 125000, 90000, 85000, 200000][i],
    montantTotal: [150000, 125000, 90000, 85000, 200000][i],
    montantRestant: 0,
    loyerBase: [150000, 125000, 90000, 85000, 200000][i],
    charges: 0,
    tva: 0,
    penalites: 0,
    modePaiement: "Espèces",
    moyenPaiementCode: "ESPECES",
    datePaiement: `${periodValue}-05`,
    observation: "",
  }),
) as unknown as Payment[];

/**
 * ARRIÉRÉS RÉELS (période = 2 mois avant celle du bulletin).
 * Montants fabriqués pour les tests — les calculs viennent des
 * fonctions métier existantes (`selectionnerArrieres` /
 * `soldeImpaye`), aucune formule n'est dupliquée ici.
 *
 *   pay-ar-1 : bld-1, partiellement réglé  → solde 100 000
 *   pay-ar-2 : bld-1, totalement impayé    → solde 125 000
 *   pay-ar-3 : bld-2, totalement impayé    → solde  90 000
 *   pay-ar-4 : AUTRE PROPRIÉTAIRE (own-2)  → jamais proposé
 *   pay-ar-5 : bld-2, intégralement réglé  → jamais proposé
 */
export const arrieresPayments = [
  {
    id: "pay-ar-1",
    ref: "PAY-2001",
    quittanceNumero: "QUI-3001",
    locataireId: "tnt-1",
    locataireNom: "Aïssatou Ndiaye",
    bienId: "unit-1",
    bienNom: "Appartement 1",
    proprietaireId: "own-1",
    periode: arrieresPeriod,
    statut: "Partiel",
    montantTotal: 150000,
    montantPaye: 50000,
    montantRestant: 100000,
    modePaiement: "Espèces",
    moyenPaiementCode: "ESPECES",
    datePaiement: "",
    observation: "",
  },
  {
    id: "pay-ar-2",
    ref: "PAY-2002",
    quittanceNumero: "QUI-3002",
    locataireId: "tnt-2",
    locataireNom: "Ibrahima Sarr",
    bienId: "unit-2",
    bienNom: "Appartement 2",
    proprietaireId: "own-1",
    periode: arrieresPeriod,
    statut: "Impayé",
    montantTotal: 125000,
    montantPaye: 0,
    montantRestant: 125000,
    modePaiement: "—",
    moyenPaiementCode: "ESPECES",
    datePaiement: "",
    observation: "",
  },
  {
    id: "pay-ar-3",
    ref: "PAY-2003",
    quittanceNumero: "QUI-3003",
    locataireId: "tnt-3",
    locataireNom: "Fatou Diop",
    bienId: "unit-3",
    bienNom: "Studio A",
    proprietaireId: "own-1",
    periode: arrieresPeriod,
    statut: "Impayé",
    montantTotal: 90000,
    montantPaye: 0,
    montantRestant: 90000,
    modePaiement: "—",
    moyenPaiementCode: "ESPECES",
    datePaiement: "",
    observation: "",
  },
  {
    // AUTRE PROPRIÉTAIRE sur un bien du propriétaire affiché :
    // jamais proposé dans ce bulletin (isolation par propriétaire).
    id: "pay-ar-4",
    ref: "PAY-2004",
    quittanceNumero: "QUI-3004",
    locataireId: "tnt-x",
    locataireNom: "Locataire Autre Propriétaire",
    bienId: "unit-1",
    bienNom: "Appartement 1",
    proprietaireId: "own-2",
    periode: arrieresPeriod,
    statut: "Impayé",
    montantTotal: 80000,
    montantPaye: 0,
    montantRestant: 80000,
    modePaiement: "—",
    moyenPaiementCode: "ESPECES",
    datePaiement: "",
    observation: "",
  },
  {
    // Entièrement réglé : exclu des candidats par `soldeImpaye`.
    id: "pay-ar-5",
    ref: "PAY-2005",
    quittanceNumero: "QUI-3005",
    locataireId: "tnt-4",
    locataireNom: "Ousmane Fall",
    bienId: "unit-4",
    bienNom: "Studio B",
    proprietaireId: "own-1",
    periode: arrieresPeriod,
    statut: "Payé",
    montantTotal: 85000,
    montantPaye: 85000,
    montantRestant: 0,
    modePaiement: "Espèces",
    moyenPaiementCode: "ESPECES",
    datePaiement: "",
    observation: "",
  },
] as unknown as Payment[];

/**
 * Versement de CAUTION (même période) : exerce la rubrique
 * « Encaissements » du bulletin — une ligne réelle au lieu de
 * l'état vide « Aucun encaissement ».
 */
export const cautionPayment = {
  id: "pay-5",
  ref: "PAY-1004",
  quittanceNumero: "QUI-2004",
  locataireId: "tnt-1",
  locataireNom: "Aïssatou Ndiaye",
  bienId: "unit-1",
  bienNom: "Appartement 1",
  proprietaireId: "own-1",
  periode: period,
  statut: "Payé",
  montantPaye: 50000,
  montantTotal: 50000,
  montantRestant: 0,
  modePaiement: "Espèces",
  moyenPaiementCode: "ESPECES",
  datePaiement: `${periodValue}-05`,
  observation: "Caution versée à l'entrée",
} as unknown as Payment;

/** Décaissement imputable au propriétaire (pas de bienId dans ce modèle). */
export const deductions = [
  {
    id: "ded-1",
    proprietaireId: "own-1",
    periode: period,
    typeDeduction: "AUTRE",
    libelle: "Assurance habitation Résidence Ndiaye",
    montant: 25000,
    dateDeduction: `${periodValue}-03`,
  },
] as unknown as OwnerDeduction[];

/** Facture « Travaux » rattachée au bien du bâtiment bld-2. */
export const invoiceB2 = {
  id: "inv-b2",
  ref: "FAC-2026-0142",
  numero: "FAC-2026-0142",
  type: "Travaux",
  proprietaireId: "own-1",
  proprietaireNom: "Mamadou Diallo",
  bienId: "prp-2",
  bienNom: "Villa Fass",
  natureTravaux: "toiture",
  total: 145000,
  montantTotal: 145000,
  statut: "Émise",
  periode: period,
  dateFacture: `${periodValue}-12`,
  createdAt: `${periodValue}-12T10:15:00.000Z`,
} as unknown as Invoice;

/** Intervention de maintenance rattachée au bien du bâtiment bld-2. */
export const maintenanceB2 = {
  id: "mnt-b2",
  ref: "INT-0091",
  bienId: "prp-2",
  bienNom: "Villa Fass",
  proprietaireId: "own-1",
  proprietaireNom: "Mamadou Diallo",
  titre: "Réfection de la toiture — Studio B",
  description: "Remplacement de la tôle endommagée après les pluies.",
  priorite: "Haute",
  statut: "Traité et Réglé",
  imputableA: "Propriétaire",
  coutReel: 87500,
  dateReglement: `${periodValue}-18`,
} as unknown as MaintenanceTicket;

export const properties = [
  {
    id: "prp-1",
    ref: "BIEN-0001",
    nom: "Résidence Ndiaye",
    type: "Immeuble",
    adresse: "Rue 12 x 45, Plateau, Dakar",
    quartier: "Plateau",
    ville: "Dakar",
    proprietaireId: "own-1",
    loyerBase: 275000,
    charges: 18000,
    statut: "Occupé",
    buildingId: "bld-1",
  },
  {
    id: "prp-2",
    ref: "BIEN-0002",
    nom: "Villa Fass",
    type: "Immeuble",
    adresse: "Avenue Cheikh Anta Diop, Fass, Dakar",
    quartier: "Fass",
    ville: "Dakar",
    proprietaireId: "own-1",
    loyerBase: 175000,
    charges: 10000,
    statut: "Occupé",
    buildingId: "bld-2",
  },
] as unknown as Property[];

export const settings = {
  nomAgence: "FITAL-IMMO",
  slogan1: "GÉRANCE - LOCATION - VENTE",
  gerantNom: "Awa Diop",
  gerantTitre: "Gérant",
  agencyId: "agc-1",
} as unknown as AgencySettings;

// Pas d'agencyId : au rendu statique (react-dom/server) les effets React
// ne s'exécutent pas — avec un agencyId, l'état initial serait « loading »
// et tous les tableaux du bulletin resteraient vides. Sans agencyId le
// composant démarre en mode « local » (vrai chemin de l'application) et
// affiche les props : c'est ce qui permet de vérifier l'impression des
// lignes locataire / encaissement réelles.
export const currentUser = {
  id: "usr-1",
  prenom: "Awa",
  nom: "Diop",
  role: "ADMIN",
} as unknown as UserAccount;

/** Opérations de caisse du jour (rapport de caisse du harnais). */
export function cashMovementsFor(date: string): CashMovement[] {
  return [
    {
      id: "cm-1",
      type: "ENTREE",
      categorie: "AUTRE",
      montant: 12500,
      description: "Vente de matériel de bureau",
      dateOperation: date,
      createdAt: `${date}T11:05:00.000Z`,
    },
    {
      id: "cm-2",
      type: "SORTIE",
      categorie: "DEPENSE_MENAGE",
      montant: 7500,
      description: "Achat fournitures",
      dateOperation: date,
      createdAt: `${date}T14:20:00.000Z`,
    },
  ] as unknown as CashMovement[];
}

/** Montants d'arriérés attendus (contrôles des tests). */
export const ARREARAGE = {
  /** bld-1 : pay-ar-1 (100 000) + pay-ar-2 (125 000). */
  bld1: [100000, 125000],
  /** bld-2 : pay-ar-3 (90 000). */
  bld2: [90000],
  /** Aucun arriéré sur bld-3 (état vide). */
  bld3: [] as number[],
  /** Tous les arriérés éligibles du propriétaire (vue d'ensemble). */
  tous: [100000, 125000, 90000],
} as const;
