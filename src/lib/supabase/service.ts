import { createClient } from "@supabase/supabase-js";
import {
  supabase,
  isSupabaseConfigured,
  supabaseUrl,
  supabaseAnonKey,
} from "./client";
import { UserRole } from "../../types";
import {
  computeDailyActivity,
  type DailyActivityRow,
} from "../calculations/dailyAmounts";
import { fetchAllRowsStable } from "../pagination";
import {
  Property,
  Owner,
  Tenant,
  LeaseContract,
  Payment,
  TenantReminder,
  Inspection,
  MaintenanceTicket,
  OwnerDisbursement,
  Invoice,
  CashVoucher,
  NotificationItem,
  AuditLog,
  AgencySettings,
  UserAccount,
  PaymentMethodConfig,
  CashMovement,
  CashClosing,
  Agency,
  Building,
  Unit,
  OwnerDeduction,
  BulletinVersement,
  ArchiveRecord,
  ActivityLog,
  Penalty,
  OwnerCharge,
  TenantCharge,
  TenantChargeCategory,
  PublicAgencyLoginBranding,
} from "../../types";
import { createDocumentNumber } from "../documentNumber";
import { getLocalDateString } from "../utils";

export interface AppStateData {
  agency: Agency | null;
  properties: Property[];
  buildings: Building[];
  units: Unit[];
  owners: Owner[];
  tenants: Tenant[];
  contracts: LeaseContract[];
  payments: Payment[];
  reminders: TenantReminder[];
  inspections: Inspection[];
  maintenance: MaintenanceTicket[];
  disbursements: OwnerDisbursement[];
  invoices: Invoice[];
  cashVouchers: CashVoucher[];
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
  settings: AgencySettings;
  users: UserAccount[];
  paymentMethods: PaymentMethodConfig[];
  cashMovements: CashMovement[];
  cashClosings: CashClosing[];
  ownerDeductions?: OwnerDeduction[];
  bulletinVersements?: BulletinVersement[];
  archives?: ArchiveRecord[];
  activityLogs?: ActivityLog[];
  penalties?: Penalty[];
  ownerCharges?: OwnerCharge[];
  tenantCharges?: TenantCharge[];
}

export type AgencyArchiveData = Pick<
  AppStateData,
  | "tenants"
  | "owners"
  | "properties"
  | "buildings"
  | "units"
  | "contracts"
  | "payments"
  | "disbursements"
  | "inspections"
  | "maintenance"
  | "invoices"
  | "bulletinVersements"
  | "ownerCharges"
  | "ownerDeductions"
  | "archives"
  | "activityLogs"
  | "penalties"
  | "reminders"
  | "cashMovements"
  | "cashClosings"
  | "cashVouchers"
>;

export const defaultSettings: AgencySettings = {
  nomAgence: "FITAL-IMMO",
  slogan: "Gestion Immobili??re, Syndic & Recouvrement",
  telephone: "+221 33 820 00 00",
  email: "contact@fital-immo.sn",
  adresse: "Avenue Cheikh Anta Diop, Dakar",
  ville: "Dakar",
  pays: "S?n?gal",
  ninea: "008920194 2V8",
  devise: "FCFA",
  tauxGeranceDefaut: 10,
  penaliteDefaut: 10,
  tvaTaux: 18,
  prefixFacture: "FAC-2026-",
  prefixQuittance: "QUI-2026-",
  prefixPaiement: "PAY-2026-",
  prefixContrat: "BAIL-2026-",
  prefixBonCaisse: "BCA-2026-",
  waveNumero: "+221 76 328 58 29",
  orangeMoneyCode: "784912",
  whatsappBusiness: "+221 77 845 20 10",
  standardTelephone: "+221 33 820 40 50",
};

export async function fetchPublicAgencyLoginBranding(
  slug: string,
): Promise<PublicAgencyLoginBranding | null> {
  if (!supabase) throw new Error("Supabase non configuré.");

  const { data, error } = await supabase.rpc("get_public_agency_login", {
    p_slug: slug,
  });
  if (error) {
    throw new Error(
      `Impossible de charger l'identité de l'agence : ${error.message}`,
    );
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (row == null) return null;
  if (typeof row !== "object") {
    throw new Error("Réponse invalide lors du chargement de l'agence.");
  }

  const record = row as Record<string, unknown>;
  if (
    typeof record.agency_id !== "string" ||
    typeof record.agency_name !== "string"
  ) {
    throw new Error("Réponse incomplète lors du chargement de l'agence.");
  }

  return {
    id: record.agency_id,
    name: record.agency_name,
    slogan: typeof record.slogan === "string" ? record.slogan : "",
    logoUrl: typeof record.logo_url === "string" ? record.logo_url : null,
    primaryColor:
      typeof record.primary_color === "string"
        ? record.primary_color
        : "#C9A96E",
    backgroundColor:
      typeof record.login_background_color === "string"
        ? record.login_background_color
        : "#0A111D",
    cardColor:
      typeof record.login_card_color === "string"
        ? record.login_card_color
        : "#162133",
    surfaceColor:
      typeof record.login_surface_color === "string"
        ? record.login_surface_color
        : "#0A111D",
    textColor:
      typeof record.login_text_color === "string"
        ? record.login_text_color
        : "#F0EDE8",
    mutedColor:
      typeof record.login_muted_color === "string"
        ? record.login_muted_color
        : "#A8B4C4",
  };
}

export const defaultPaymentMethods: PaymentMethodConfig[] = [
  {
    id: "pm-especes",
    code: "ESPECES",
    libelle: "Esp?ces (Caisse Agence)",
    description: "R??glement au comptoir.",
    actif: true,
    parDefaut: true,
    estParDefaut: true,
    fraisPourcentage: 0,
    delaiValidationHeures: 0,
    instructions: "Pr?sentez-vous aux guichets.",
  },
  {
    id: "pm-wave",
    code: "WAVE",
    libelle: "Wave Mobile Money",
    description: "Paiement par QR Code.",
    actif: true,
    parDefaut: false,
    estParDefaut: false,
    fraisPourcentage: 0,
    delaiValidationHeures: 0,
    numeroCompteOuTelephone: "+221 76 328 58 29",
    instructions: "Scannez le QR Code Wave.",
  },
  {
    id: "pm-orange-money",
    code: "ORANGE_MONEY",
    libelle: "Orange Money (OM)",
    description: "Paiement via USSD #144#.",
    actif: true,
    parDefaut: false,
    estParDefaut: false,
    fraisPourcentage: 0,
    delaiValidationHeures: 1,
    numeroCompteOuTelephone: "784912",
    instructions: "Composez le code marchand.",
  },
  {
    id: "pm-virement",
    code: "VIREMENT",
    libelle: "Virement Bancaire",
    description: "Virement interbancaire.",
    actif: true,
    parDefaut: false,
    estParDefaut: false,
    fraisPourcentage: 0,
    delaiValidationHeures: 24,
    banqueNom: "CBAO Attijariwafa Bank",
    instructions: "Effectuez votre virement.",
  },
  {
    id: "pm-cheque",
    code: "CHEQUE",
    libelle: "Ch??que Certifi?",
    description: "D?p?t de ch??que.",
    actif: true,
    parDefaut: false,
    estParDefaut: false,
    fraisPourcentage: 0,
    delaiValidationHeures: 48,
    instructions: "Ch??que certifi?.",
  },
];

export const emptySettings: AgencySettings = {
  nomAgence: "",
  slogan: "",
  telephone: "",
  email: "",
  adresse: "",
  ville: "",
  pays: "S?n?gal",
  ninea: "",
  devise: "FCFA",
  tauxGeranceDefaut: 10,
  penaliteDefaut: 10,
  tvaTaux: 18,
  prefixFacture: "FAC-",
  prefixQuittance: "QUI-",
  prefixPaiement: "PAY-",
  prefixContrat: "BAIL-",
  prefixBonCaisse: "BCA-",
  waveNumero: "",
  orangeMoneyCode: "",
  whatsappBusiness: "",
  standardTelephone: "",
};

/**
 * Recupere l agency_id de l utilisateur actuellement connecte.
 * Lit directement depuis localStorage pour etre accessible avant React.
 */
function getCurrentAgencyIdFromStorage(): string | null {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    // Essayer plusieurs cles possibles
    const candidates = ["fital_immo_current_user", "fital_immo_user"];
    for (const k of candidates) {
      const raw = localStorage.getItem(k);
      if (raw) {
        try {
          const user = JSON.parse(raw);
          if (user?.agencyId) return user.agencyId;
        } catch {}
      }
    }
  } catch {}
  return null;
}

/**
 * Verifie si une collection appartient bien a l agence courante.
 * Si non, retourne null (les donnees seront ignorees).
 */
function filterByAgency<T>(key: string, data: T): T {
  // Liste des collections METIER qui doivent etre isolees par agence
  const ISOLATED_KEYS = [
    "properties",
    "buildings",
    "units",
    "owners",
    "tenants",
    "contracts",
    "payments",
    "reminders",
    "inspections",
    "maintenance",
    "disbursements",
    "invoices",
    "cash_vouchers",
    "notifications",
    "audit_logs",
    "settings",
    "payment_methods",
    "cash_movements",
    "cash_closings",
    "owner_deductions",
    "bulletin_versements",
    "archives",
    "activity_logs",
    "penalties",
    "owner_charges",
    "tenant_charges",
  ];

  if (!ISOLATED_KEYS.includes(key)) {
    return data; // Pas une collection metier, retour direct
  }

  const expectedAgencyId = getCurrentAgencyIdFromStorage();

  // Si pas d agence connectee -> on ne peut pas verifier, on retourne fallback
  if (!expectedAgencyId) {
    return data;
  }

  // Filtrer les elements d une autre agence
  if (Array.isArray(data)) {
    const filtered = data.filter((item: any) => {
      const itemAgencyId = item?.agencyId || item?.agency_id;
      // Si pas d agencyId dans l item -> on garde (compatibilite)
      if (!itemAgencyId) return true;
      // Sinon on ne garde que les items de l agence courante
      return itemAgencyId === expectedAgencyId;
    });

    if (filtered.length !== data.length) {
      console.warn(
        `[SECURITY] Collection '${key}' : ` +
          `${data.length - filtered.length} elements d autres agences ignores ` +
          `(attendu: ${expectedAgencyId.substring(0, 8)}...)`,
      );
    }
    return filtered as T;
  }

  // Pour les objets (settings), verifier l agency_id
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const obj: any = data;
    const itemAgencyId = obj.agencyId || obj.agency_id || obj.id;
    // Si l objet est une agence ET qu il n appartient pas a la bonne -> rejeter
    if (itemAgencyId && itemAgencyId !== expectedAgencyId && key === "agency") {
      console.warn(`[SECURITY] Agency mismatch pour '${key}'`);
      return null as any;
    }
  }

  return data;
}

export function loadLocalCollection<T>(key: string, fallback: T): T {
  if (typeof window === "undefined" || !window.localStorage) return fallback;
  try {
    const raw = localStorage.getItem(`fital_immo_${key}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(fallback)) {
        if (Array.isArray(parsed) && parsed.length > 0) {
          // VERIFICATION SECURITE : filtrer par agence
          const filtered = filterByAgency(key, parsed);
          if (Array.isArray(filtered) && filtered.length > 0) {
            return filtered as unknown as T;
          }
          return fallback;
        }
      } else if (parsed && typeof parsed === "object") {
        return { ...fallback, ...parsed } as T;
      }
    }
  } catch (e) {
    console.warn(`[Supabase Service] Impossible de lire ${key}:`, e);
  }
  return fallback;
}

export function persistCollection<T>(key: string, data: T): void {
  if (typeof window === "undefined" || !window.localStorage) return;

  // ?? Ne PAS persister les tables volumineuses (d?passe le quota localStorage)
  const BLOCKED_KEYS = [
    "payments",
    "cash_movements",
    "owner_charges",
    "invoices",
    "penalties",
    "tenants",
  ];
  if (BLOCKED_KEYS.includes(key)) {
    return;
  }

  try {
    localStorage.setItem(`fital_immo_${key}`, JSON.stringify(data));
  } catch (err) {
    if (err instanceof Error && err.name === "QuotaExceededError") {
      // Nettoyer le cache pour lib?rer de l'espace
      try {
        Object.keys(localStorage)
          .filter(
            (k) => k.startsWith("fital_immo_") && !k.includes("current_user"),
          )
          .forEach((k) => localStorage.removeItem(k));
      } catch {}
    }
    console.warn(`[Supabase Service] Impossible de persister ${key}`);
  }
}

// ============================================================
// HELPER : PAGINATION AUTOMATIQUE
// Contourne la limite Supabase de 1000 lignes par requ??te
// ============================================================
async function fetchPage(
  table: string,
  agencyId: string,
  page: number = 0,
  pageSize: number = 50,
  extraFilter?: (q: any) => any,
): Promise<{ data: any[]; count: number }> {
  const from = page * pageSize;
  const to = from + pageSize - 1;
  let q = supabase!
    .from(table)
    .select("*")
    .eq("agency_id", agencyId)
    .range(from, to);
  if (extraFilter) q = extraFilter(q);
  const { data, error } = await q;
  if (error) {
    console.warn(`fetchPage ${table}:`, error);
    return { data: [], count: 0 };
  }
  return { data: data || [], count: data?.length || 0 };
}
// ============================================================
// HELPER : R?CUP?RATION COMPL?TE D'UNE TABLE (pagination auto)
// R?cup?re TOUTES les lignes sans ?tre bloqu? ? 1000
// ============================================================
async function fetchAllRows(
  table: string,
  agencyId: string,
  extraFilter?: (q: any) => any,
  pageSize: number = 1000,
): Promise<{ data: any[]; error: any }> {
  const allRows: any[] = [];
  let page = 0;

  while (true) {
    const from = page * pageSize;
    const to = from + pageSize - 1;

    let q = supabase!
      .from(table)
      .select("*")
      .eq("agency_id", agencyId)
      .range(from, to);

    if (extraFilter) q = extraFilter(q);

    const { data, error } = await q;

    if (error) {
      console.warn(`fetchAllRows ${table} page ${page}:`, error);
      return { data: allRows, error };
    }
    if (!data || data.length === 0) break;

    allRows.push(...data);

    // Si on a re?u moins que pageSize, c'est la derni?re page
    if (data.length < pageSize) break;

    page++;

    // Garde-fou : max 100 pages (100 000 lignes)
    if (page > 100) {
      console.warn(`fetchAllRows ${table}: limite 100 pages atteinte`);
      break;
    }
  }

  console.log(
    `? fetchAllRows ${table}: ${allRows.length} lignes charg?es (${page + 1} pages)`,
  );
  return { data: allRows, error: null };
}
// ============================================================
// MAPPERS
// ============================================================
export function mapBuildingFromDb(r: any): Building {
  return {
    id: r.id,
    agencyId: r.agency_id || r.agencyId,
    proprietaireId: r.proprietaire_id || r.proprietaireId || "",
    proprietaireNom: r.proprietaire_nom || r.proprietaireNom,
    nom: r.nom || "Immeuble",
    adresse: r.adresse || "",
    quartier: r.quartier || "",
    ville: r.ville || "Dakar",
    type: r.type || "Immeuble",
    nombreEtages: Number(r.nombre_etages ?? r.nombreEtages ?? 0),
    description: r.description || "",
    dateCreation: r.date_creation || r.dateCreation,
    statut: r.statut || "Actif",
    nbUnites: Number(r.nb_unites ?? 0),
    nbUnitesOccupees: Number(r.nb_unites_occupees ?? 0),
    nbUnitesVacantes: Number(r.nb_unites_vacantes ?? 0),
    loyerTotalMensuel: Number(r.loyer_total_mensuel ?? 0),
    tauxCommission: Number(r.taux_commission ?? 10),
  };
}

export function mapUnitFromDb(r: any): Unit {
  return {
    id: r.id,
    agencyId: r.agency_id || r.agencyId,
    buildingId: r.building_id || r.buildingId || "",
    buildingNom: r.building_nom || r.buildingNom,
    proprietaireId: r.proprietaire_id || r.proprietaireId || "",
    proprietaireNom: r.proprietaire_nom || r.proprietaireNom,
    nom: r.nom || "Espace",
    type: r.type || "Appartement",
    etage: r.etage || "",
    superficie: Number(r.superficie ?? 0),
    nombrePieces: Number(r.nombre_pieces ?? r.nombrePieces ?? 1),
    loyerBase: Number(r.loyer_base ?? r.loyerBase ?? 0),
    charges: Number(r.charges ?? 0),
    statut: r.statut || "Vacant",
    locataireActuelId: r.locataire_actuel_id || r.locataireActuelId,
    locataireActuelNom: r.locataire_actuel_nom || r.locataireActuelNom,
    description: r.description || "",
    equipements: r.equipements || [],
    dateCreation: r.created_at || r.dateCreation,
  };
}

export function mapPropertyFromDb(r: any): Property & { buildingId?: string } {
  return {
    id: r.id,
    ref: r.ref || `BIEN-${r.id.slice(0, 6)}`,
    nom: r.nom || "Bien Immobilier",
    type: r.type || "Appartement",
    adresse: r.adresse || "",
    buildingId: r.building_id || r.buildingId || "",
    quartier: r.quartier || "Dakar",
    ville: r.ville || "Dakar",
    proprietaireId: r.proprietaire_id || r.proprietaireId || "",
    proprietaireNom: r.proprietaire_nom || r.proprietaireNom || "Propri?taire",
    tauxCommission: Number(r.taux_commission ?? r.tauxCommission ?? 10),
    loyerBase: Number(r.loyer_base ?? r.loyerBase ?? 0),
    charges: Number(r.charges ?? 0),
    tvaApplicable: Boolean(r.tva_applicable ?? r.tvaApplicable ?? false),
    statut: r.statut || "Vacant",
    superficie: Number(r.superficie ?? 0),
    nombrePieces: Number(r.nombre_pieces ?? r.nombrePieces ?? 3),
    pieces: Number(r.pieces ?? r.nombre_pieces ?? 3),
    avatar:
      r.avatar ||
      "https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=400&q=80",
    equipements: r.equipements || [
      "Climatisation",
      "Compteur Eau & ??lectricit?",
      "S?curit? 24/7",
    ],
    description: r.description || "",
    dateCreation:
      r.created_at || r.dateCreation || new Date().toISOString().split("T")[0],
    locataireActuelNom: r.locataire_actuel_nom || r.locataireActuelNom,
    locataireActuelId: r.locataire_actuel_id || r.locataireActuelId,
  };
}

export function mapOwnerFromDb(r: any): Owner {
  return {
    id: r.id,
    ref: r.ref || `PRO-${r.id.slice(0, 6)}`,
    nom: r.nom || "",
    prenom: r.prenom || "",
    adresse: r.adresse || "",
    telephone: r.telephone || "",
    email: r.email || "",
    banque: r.banque || "CBAO Attijariwafa",
    compteBancaire: r.compte_bancaire || r.compteBancaire || "",
    ninea: r.ninea || "",
    tauxCommission: Number(r.taux_commission ?? r.tauxCommission ?? 10),
    statut: r.statut || "Actif",
    mandatGerance:
      r.mandat_gerance || r.mandatGerance || `MANDAT-${r.id.slice(0, 6)}`,
    observations: r.observations || "",
    totalBiens: Number(r.total_biens ?? r.totalBiens ?? 0),
    totalLoyersMensuels: Number(
      r.total_loyers_mensuels ?? r.totalLoyersMensuels ?? 0,
    ),
    typePiece: r.type_piece || r.typePiece || "CNI",
    cni: r.cni || "",
  };
}

export function mapTenantFromDb(r: any): Tenant {
  return {
    id: r.id,
    ref: String(r.ref ?? ""),
    nom: r.nom || "",
    prenom: r.prenom || "",
    telephone: r.telephone || "",
    email: r.email || "",
    cni: r.cni || "",
    typePiece: r.type_piece || r.typePiece || "CNI",
    dateDelivrancePiece:
      r.date_delivrance_piece || r.dateDelivrancePiece || undefined,
    fonction: r.fonction || r.profession || "",
    profession: r.fonction || r.profession || "",
    employeur: r.employeur || "",
    revenuMensuel: Number(r.revenu_mensuel ?? r.revenuMensuel ?? 0),
    statut: r.statut || "? jour",
    scoreSolvabilite: Number(r.score_solvabilite ?? r.scoreSolvabilite ?? 85),
    bienId: r.bien_id || r.bienId || "",
    bienNom: r.bien_nom || r.bienNom || "",
    proprietaireId: r.proprietaire_id || r.proprietaireId || "",
    dateEntree:
      r.date_entree || r.dateEntree || new Date().toISOString().split("T")[0],
    dateSortie: r.date_sortie || r.dateSortie,
    loyerMensuel: Number(r.loyer_mensuel ?? r.loyerMensuel ?? 0),
    arrieresCumules: Number(r.arrieres_cumules ?? r.arrieresCumules ?? 0),
    joursRetard: Number(r.jours_retard ?? r.joursRetard ?? 0),
    observations: r.observations || "",
  };
}

export function mapContractFromDb(r: any): LeaseContract {
  return {
    id: r.id,
    ref: r.ref || `BAIL-${r.id.slice(0, 6)}`,
    typeContrat: r.type_contrat || r.typeContrat || "Habitation",
    locataireId: r.locataire_id || r.locataireId || "",
    locataireNom: r.locataire_nom || r.locataireNom || "",
    bienId: r.bien_id || r.bienId || "",
    bienNom: r.bien_nom || r.bienNom || "",
    proprietaireId: r.proprietaire_id || r.proprietaireId || "",
    proprietaireNom: r.proprietaire_nom || r.proprietaireNom || "",
    loyerBase: Number(r.loyer_base ?? r.loyerBase ?? 0),
    avanceLoyer: Number(r.avance_loyer ?? r.avanceLoyer ?? 0),
    // Montants d'entrée : lus depuis les colonnes si elles existent,
    // sinon 0. Aucun montant n'est inventé pour les anciens contrats.
    acompteCaution: Number(r.acompte_caution ?? r.acompteCaution ?? 0),
    montantCommission: Number(
      r.montant_commission ?? r.montantCommission ?? 0,
    ),
    chargesDiverses: Number(r.charges_diverses ?? r.chargesDiverses ?? 0),
    charges: Number(r.charges ?? 0),
    tva: Number(r.tva ?? 0),
    tom: Number(r.tom ?? 0),
    tlv: Number(r.tlv ?? 0),
    cautionLoyer: Number(r.caution_loyer ?? r.cautionLoyer ?? 0),
    cautionEau: Number(r.caution_eau ?? r.cautionEau ?? 0),
    cautionElectricite: Number(
      r.caution_electricite ?? r.cautionElectricite ?? 0,
    ),
    cautionMontant: Number(
      r.montant_caution ?? r.caution_montant ?? r.cautionMontant ?? 0,
    ),
    // Montant de caution saisi à l'entrée : `montant_caution` si la colonne
    // existe, sinon `caution_loyer` (le wizard y enregistre le montant de
    // caution réellement convenu).
    montantCaution: Number(
      r.montant_caution ??
        r.montantCaution ??
        r.caution_loyer ??
        r.cautionLoyer ??
        0,
    ),
    cautionMois: Number(r.caution_mois ?? r.cautionMois ?? 2),
    fraisAdhesion: Number(r.frais_adhesion ?? r.fraisAdhesion ?? 0),
    dateDebut: r.date_debut || r.dateDebut || "",
    dateFin: r.date_fin || r.dateFin || "",
    typeReglement: r.type_reglement || r.typeReglement || "Mensuel",
    jourEcheance: Number(r.jour_echeance ?? r.jourEcheance ?? 5),
    statut: r.statut || "En cours",
    createdById: r.created_by_id || r.createdById,
    createdByNom: r.created_by_nom || r.createdByNom,
    createdByRole: r.created_by_role || r.createdByRole,
  };
}

export function mapPaymentFromDb(r: any): Payment {
  const statut = r.statut || "Payé";
  const montantPaye = Number(r.montant_paye ?? r.montantPaye ?? 0);
  const montantTotal = Number(r.montant_total ?? r.montantTotal ?? 0);
  const modePaiement = r.mode_paiement || r.modePaiement || "Espèces";
  const storedMethodCode = r.moyen_paiement_code || r.moyenPaiementCode;
  const normalizedMode = String(modePaiement).toLocaleLowerCase("fr-FR");
  const transactionReference = String(
    r.reference_transaction ||
      r.referenceTransaction ||
      r.transaction_reference ||
      r.transactionReference ||
      r.numero_transaction ||
      r.numeroTransaction ||
      "",
  ).toUpperCase();
  const moyenPaiementCode =
    storedMethodCode ||
    (normalizedMode.includes("orange")
      ? "ORANGE_MONEY"
      : normalizedMode.includes("wave")
        ? "WAVE"
        : normalizedMode.includes("mobile")
          ? transactionReference.includes("ORANGE") ||
            transactionReference.includes("OM")
            ? "ORANGE_MONEY"
            : "WAVE"
          : normalizedMode.includes("virement")
            ? "VIREMENT"
            : normalizedMode.includes("chèque") ||
                normalizedMode.includes("cheque")
              ? "CHEQUE"
              : "ESPECES");
  const rawMontantVersement = r.montant_versement ?? r.montantVersement;
  return {
    id: r.id,
    ref: r.ref || `PAY-${r.id.slice(0, 6)}`,
    quittanceNumero:
      r.quittance_numero || r.quittanceNumero || `QUI-${r.id.slice(0, 6)}`,
    locataireId: r.locataire_id || r.locataireId || "",
    locataireNom: r.locataire_nom || r.locataireNom || "",
    bienId: r.bien_id || r.bienId || "",
    bienNom: r.bien_nom || r.bienNom || "",
    proprietaireId: r.proprietaire_id || r.proprietaireId || "",
    proprietaireNom: r.proprietaire_nom || r.proprietaireNom || "",
    periode: r.periode || "Ce mois",
    loyerBase: Number(r.loyer_base ?? r.loyerBase ?? 0),
    charges: Number(r.charges ?? 0),
    chargesEau: Number(r.charges_eau ?? r.chargesEau ?? 0),
    chargesElectricite: Number(
      r.charges_electricite ?? r.chargesElectricite ?? 0,
    ),
    chargesNettoyage: Number(r.charges_nettoyage ?? r.chargesNettoyage ?? 0),
    tva: Number(r.tva ?? 0),
    tom: Number(r.tom ?? 0),
    penalites: Number(r.penalites ?? 0),
    montantTotal,
    montantPaye:
      montantPaye === 0 && statut === "Payé" ? montantTotal : montantPaye,
    montantVersement:
      rawMontantVersement == null ? undefined : Number(rawMontantVersement),
    montantRestant: Number(r.montant_restant ?? r.montantRestant ?? 0),
    statut,
    modePaiement,
    moyenPaiementCode,
    verificationStatut:
      r.verification_statut || r.verificationStatut || "valide",
    annuleParId: r.annule_par_id || r.annuleParId,
    annuleParNom: r.annule_par_nom || r.annuleParNom,
    dateAnnulation: r.date_annulation || r.dateAnnulation,
    motifAnnulation: r.motif_annulation || r.motifAnnulation,
    referenceTransaction:
      r.reference_transaction || r.referenceTransaction || "",
    justificatifUrl: r.proof_url || r.justificatifUrl || "",
    datePaiement:
      r.date_paiement ||
      r.datePaiement ||
      new Date().toISOString().split("T")[0],
    dateEcheance: r.date_echeance || r.dateEcheance || "",
    recuPar: r.recu_par || r.recuPar || "Service G?rance",
    observation: r.observation || "",
    auteurId: r.caissier_id || r.auteurId,
    auteurNom: r.caissier_nom || r.auteurNom,
    dateHeurePaiement: r.created_at || r.dateHeurePaiement,
    typeRecu: r.type_recu || r.typeRecu || "QUITTANCE",
    referencePaiementInitial:
      r.reference_paiement_initial || r.referencePaiementInitial,
    montantInitialDu: Number(r.montant_initial_du ?? r.montantInitialDu ?? 0),
    createdById: r.created_by_id || r.createdById,
    createdByNom: r.created_by_nom || r.createdByNom,
    createdByRole: r.created_by_role || r.createdByRole,
    parentPaymentId: r.parent_payment_id || r.parentPaymentId,
    detailTotalDu: r.detail_total_du || r.detailTotalDu,
    periodeNormalisee: r.periode_normalisee || r.periodeNormalisee,
  };
}

/**
 * Charge TOUS les paiements réellement enregistrés en base pour un locataire.
 * Sert au contrôle anti-doublon : on ne peut pas se fier uniquement à la liste
 * locale (500 derniers paiements) ni à la pagination affichée, sinon un
 * acompte déjà encaissé peut passer inaperçu — ou, à l'inverse, un solde
 * légitime apparaît comme un doublon.
 */
export async function fetchPaymentsForTenant(
  agencyId: string,
  tenantId: string,
  limit = 200,
): Promise<Payment[]> {
  if (!isSupabaseConfigured || !supabase || !agencyId || !tenantId) return [];
  try {
    const { data, error } = await supabase
      .from("payments")
      .select("*")
      .eq("agency_id", agencyId)
      .eq("locataire_id", tenantId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data || []).map(mapPaymentFromDb);
  } catch (err) {
    console.warn("Chargement des paiements du locataire impossible:", err);
    return [];
  }
}

export function mapPenaltyFromDb(r: any): Penalty {
  return {
    id: r.id,
    agencyId: r.agency_id || r.agencyId,
    paymentId: r.payment_id || r.paymentId,
    locataireId: r.locataire_id || r.locataireId,
    locataireNom: r.locataire_nom || r.locataireNom,
    bienId: r.bien_id || r.bienId,
    bienNom: r.bien_nom || r.bienNom,
    periode: r.periode,
    joursRetard: Number(r.jours_retard ?? r.joursRetard ?? 0),
    tauxPenalite: Number(r.taux_penalite ?? r.tauxPenalite ?? 10),
    montantBase: Number(r.montant_base ?? r.montantBase ?? 0),
    montantPenalite: Number(r.montant_penalite ?? r.montantPenalite ?? 0),
    statut: r.statut || "En attente",
    dateCalcul:
      r.date_calcul || r.dateCalcul || new Date().toISOString().split("T")[0],
    dateApplication: r.date_application || r.dateApplication,
    notes: r.notes || "",
    createdAt: r.created_at || r.createdAt,
    updatedAt: r.updated_at || r.updatedAt,
  };
}

export function mapOwnerChargeFromDb(r: any): OwnerCharge {
  return {
    id: r.id,
    agencyId: r.agency_id || r.agencyId,
    proprietaireId: r.proprietaire_id || r.proprietaireId,
    proprietaireNom: r.proprietaire_nom || r.proprietaireNom,
    bulletinId: r.bulletin_id || r.bulletinId,
    periode: r.periode,
    typeCharge: r.type_charge || r.typeCharge || "AUTRE",
    libelle: r.libelle || "",
    montant: Number(r.montant ?? 0),
    referenceDocument: r.reference_document || r.referenceDocument,
    dateCharge:
      r.date_charge || r.dateCharge || new Date().toISOString().split("T")[0],
    statut: r.statut || "Validé",
    notes: r.notes || "",
    createdAt: r.created_at || r.createdAt,
    updatedAt: r.updated_at || r.updatedAt,
  };
}

export function mapOwnerDeductionFromDb(r: any): OwnerDeduction {
  return {
    id: r.id,
    agencyId: r.agency_id || r.agencyId,
    proprietaireId: r.proprietaire_id || r.proprietaireId,
    bulletinRef: r.bulletin_ref || r.bulletinRef,
    periode: r.periode || "Ce mois",
    typeDeduction: r.type_deduction || r.typeDeduction || "AUTRE",
    libelle: r.libelle || "",
    montant: Number(r.montant ?? 0),
    referenceDocument: r.reference_document || r.referenceDocument,
    dateDeduction:
      r.date_deduction ||
      r.dateDeduction ||
      new Date().toISOString().split("T")[0],
    notes: r.notes || "",
    createdAt: r.created_at || r.createdAt,
    updatedAt: r.updated_at || r.updatedAt,
  };
}

export function mapBulletinVersementFromDb(r: any): BulletinVersement {
  return {
    id: r.id,
    agencyId: r.agency_id || r.agencyId,
    reference: r.reference || `BV-${r.id.slice(0, 6)}`,
    proprietaireId: r.proprietaire_id || r.proprietaireId,
    proprietaireNom: r.proprietaire_nom || r.proprietaireNom,
    periode: r.periode,
    tauxCommission: Number(r.taux_commission ?? r.tauxCommission ?? 10),
    totalLoyersBruts: Number(r.total_loyers_bruts ?? r.totalLoyersBruts ?? 0),
    totalCommission: Number(r.total_commission ?? r.totalCommission ?? 0),
    totalTvaCommission: Number(
      r.total_tva_commission ?? r.totalTvaCommission ?? 0,
    ),
    totalDecaissements: Number(
      r.total_decaissements ?? r.totalDecaissements ?? 0,
    ),
    totalEncaissements: Number(
      r.total_encaissements ?? r.totalEncaissements ?? 0,
    ),
    netAReverser: Number(r.net_a_reverser ?? r.netAReverser ?? 0),
    detailsBulletin: r.details_bulletin || r.detailsBulletin || {},
    statut: r.statut || "Brouillon",
    dateValidation: r.date_validation || r.dateValidation,
    datePaiement: r.date_paiement || r.datePaiement,
    modeReglement: r.mode_reglement || r.modeReglement,
    referenceVirement: r.reference_virement || r.referenceVirement,
    notes: r.notes || "",
    createdAt: r.created_at || r.createdAt,
    updatedAt: r.updated_at || r.updatedAt,
    createdById: r.created_by_id || r.createdById,
    createdByNom: r.created_by_nom || r.createdByNom,
    createdByRole: r.created_by_role || r.createdByRole,
  };
}

export function mapArchiveFromDb(r: any): ArchiveRecord {
  return {
    id: r.id,
    agencyId: r.agency_id || r.agencyId,
    entityType: r.entity_type || r.entityType,
    entityId: r.entity_id || r.entityId,
    entityRef: r.entity_ref || r.entityRef,
    entityNom: r.entity_nom || r.entityNom,
    data: r.data || {},
    archivedAt: r.archived_at || r.archivedAt,
    archivedBy: r.archived_by || r.archivedBy,
    reason: r.reason,
  };
}

export function mapActivityLogFromDb(r: any): ActivityLog {
  return {
    id: r.id,
    agencyId: r.agency_id || r.agencyId,
    userId: r.user_id || r.userId,
    userNom: r.user_nom || r.userNom,
    activityType: r.activity_type || r.activityType,
    entityType: r.entity_type || r.entityType,
    entityId: r.entity_id || r.entityId,
    entityRef: r.entity_ref || r.entityRef,
    title: r.title,
    description: r.description,
    montant: Number(r.montant ?? 0),
    activityDate: r.activity_date || r.activityDate,
    activityHour: r.activity_hour || r.activityHour,
    metadata: r.metadata || {},
    createdAt: r.created_at || r.createdAt,
  };
}

export function mapCashMovementFromDb(r: any): CashMovement {
  return {
    id: r.id,
    reference: r.reference || r.id,
    type: r.type,
    montant: Number(r.montant || 0),
    categorie: r.categorie,
    description: r.description || "",
    libelle: r.description || r.libelle || "",
    moyenPaiementCode:
      r.moyen_paiement_code || r.moyenPaiementCode || "ESPECES",
    auteurNom: r.user_nom || r.auteurNom || "Caissier",
    auteurId: r.user_id || r.auteurId,
    userNom: r.user_nom || r.userNom,
    userId: r.user_id || r.userId,
    beneficiaire: r.beneficiaire || "",
    justificatifRef: r.justificatif_ref || r.justificatifRef || "",
    dateOperation: r.date_operation || r.created_at || r.dateOperation,
    dateHeure: r.date_operation || r.created_at || r.dateHeure,
    paiementId: r.paiement_id || r.paiementId,
    statut: r.statut || "Validé",
    createdAt: r.created_at || r.createdAt,
    createdById: r.created_by_id || r.createdById,
    createdByNom: r.created_by_nom || r.createdByNom,
    createdByRole: r.created_by_role || r.createdByRole,
  };
}

export function mapCashClosingFromDb(r: any): CashClosing {
  return {
    id: r.id,
    reference: r.reference || r.id,
    dateCloture:
      r.date_cloture || r.dateCloture || new Date().toISOString().split("T")[0],
    caissierId: r.caissier_id || r.caissierId || "",
    caissierNom: r.caissier_nom || r.caissierNom || "",
    soldeInitial: Number(r.solde_initial ?? r.soldeInitial ?? 0),
    totalEntreesEspeces: Number(
      r.total_entrees_especes ?? r.totalEntreesEspeces ?? 0,
    ),
    totalSortiesEspeces: Number(
      r.total_sorties_especes ?? r.totalSortiesEspeces ?? 0,
    ),
    soldeTheorique: Number(r.solde_theorique ?? r.soldeTheorique ?? 0),
    soldeReel: Number(r.solde_reel ?? r.soldeReel ?? 0),
    ecart: Number(r.ecart ?? 0),
    detailsComptage: r.details_comptage || r.detailsComptage || {},
    observations: r.observations || "",
    statut: r.statut || "Valid? par Responsable",
  };
}

export function mapInspectionFromDb(r: any): Inspection {
  return {
    id: r.id,
    ref: r.ref || `EDL-${r.id.slice(0, 6)}`,
    bienId: r.bien_id || r.bienId || "",
    bienNom: r.bien_nom || r.bienNom || "Bien",
    locataireId: r.locataire_id || r.locataireId || "",
    locataireNom: r.locataire_nom || r.locataireNom || "",
    type: r.type || "Entr?e",
    date: r.date || r.date_inspection || new Date().toISOString().split("T")[0],
    agentNom: r.agent_nom || r.agentNom || "Agent de g?rance",
    inspecteurNom: r.inspecteur_nom || r.inspecteurNom || "Agent de g?rance",
    etatGeneral: r.etat_general || r.etatGeneral || "Bon ?tat",
    remarques: r.remarques || r.observations || "",
    statut: r.statut || "Valid?",
    signe: Boolean(r.signe ?? true),
    createdById: r.created_by_id || r.createdById,
    createdByNom: r.created_by_nom || r.createdByNom,
    createdByRole: r.created_by_role || r.createdByRole,
  };
}

export function mapMaintenanceFromDb(r: any): MaintenanceTicket {
  return {
    id: r.id,
    ref: r.ref || `TRV-${r.id.slice(0, 6)}`,
    bienId: r.bien_id || r.bienId || "",
    bienNom: r.bien_nom || r.bienNom || "Bien",
    proprietaireId: r.proprietaire_id || r.proprietaireId,
    proprietaireNom: r.proprietaire_nom || r.proprietaireNom,
    locataireId: r.locataire_id || r.locataireId,
    locataireNom: r.locataire_nom || r.locataireNom || "",
    titre: r.titre || "Signalement incident",
    description: r.description || "",
    priorite: r.priorite || "Moyenne",
    statut: r.statut || "Signal?",
    statutReglement: r.statut_reglement || r.statutReglement || "Non r?gl?",
    modeReglement: r.mode_reglement || r.modeReglement,
    dateReglement: r.date_reglement || r.dateReglement,
    factureArtisanRef: r.facture_artisan_ref || r.factureArtisanRef,
    regleParCaisse: Boolean(r.regle_par_caisse ?? r.regleParCaisse ?? false),
    caisseMouvementId: r.caisse_mouvement_id || r.caisseMouvementId,
    observationsReglement: r.observations_reglement || r.observationsReglement,
    imputableA: r.imputable_a || r.imputableA || "Propri?taire",
    coutEstime: Number(r.cout_estime ?? r.coutEstime ?? 0),
    coutReel: Number(r.cout_reel ?? r.coutReel ?? 0),
    dateSignalement:
      r.date_signalement ||
      r.dateSignalement ||
      new Date().toISOString().split("T")[0],
    dateIntervention: r.date_intervention || r.dateIntervention,
    dateResolution: r.date_resolution || r.dateResolution,
    prestataire: r.prestataire || "",
    artisanNom: r.artisan_nom || r.artisanNom,
    createdById: r.created_by_id || r.createdById,
    createdByNom: r.created_by_nom || r.createdByNom,
    createdByRole: r.created_by_role || r.createdByRole,
  };
}

export function mapDisbursementFromDb(r: any): OwnerDisbursement {
  return {
    id: r.id,
    ref: r.ref || `REV-${r.id.slice(0, 6)}`,
    proprietaireId: r.proprietaire_id || "",
    proprietaireNom: r.proprietaire_nom || "Propri?taire",
    periode: r.periode || "Ce mois",
    loyersBruts: Number(r.loyers_bruts_recouvres || 0),
    montantBrut: Number(r.loyers_bruts_recouvres || 0),
    tauxCommission: Number(r.taux_commission || 10),
    commissionAgence: Number(r.montant_commission || 0),
    tvaCommission: Number(r.tva_commission || 0),
    retenueTVA: Number(r.tva_commission || 0),
    depensesDeduites: Number(r.charges_deduites || 0),
    chargesDeduites: Number(r.charges_deduites || 0),
    montantNetPaye: Number(r.net_a_reverser || 0),
    montantNet: Number(r.net_a_reverser || 0),
    statut: r.statut || "Effectu?",
    modeReglement: r.mode_reglement || "Virement",
    modeReversement: r.mode_reglement || "Virement",
    dateReglement: r.date_versement || "",
    dateReversement: r.date_versement || "",
    referenceVirement: "",
    createdById: r.created_by_id || r.createdById,
    createdByNom: r.created_by_nom || r.createdByNom,
    createdByRole: r.created_by_role || r.createdByRole,
  };
}

export function mapInvoiceFromDb(r: any): Invoice {
  const tot = Number(r.montant_total ?? r.total ?? 0);
  return {
    id: r.id,
    ref: r.ref || r.numero || `FAC-${r.id.slice(0, 6)}`,
    numero: r.numero || `FAC-${r.id.slice(0, 6)}`,
    type: r.type || "Frais de dossier",
    proprietaireId: r.proprietaire_id || r.proprietaireId || "",
    proprietaireNom: r.proprietaire_nom || r.proprietaireNom || "",
    locataireId: r.locataire_id || r.locataireId || "",
    locataireNom: r.locataire_nom || r.locataireNom || "",
    bienId: r.bien_id || r.bienId || "",
    bienNom: r.bien_nom || r.bienNom || "",
    natureTravaux: r.nature_travaux || r.natureTravaux || undefined,
    materiels: r.materiels || [],
    mainOeuvre: Number(r.main_oeuvre ?? r.mainOeuvre ?? 0),
    prestataireNom: r.prestataire_nom || r.prestataireNom || undefined,
    prestataireContact:
      r.prestataire_contact || r.prestataireContact || undefined,
    decaisserSurProprietaire: Boolean(
      r.decaisser_sur_proprietaire ?? r.decaisserSurProprietaire ?? false,
    ),
    statutDecaissement:
      r.statut_decaissement || r.statutDecaissement || undefined,
    periode: r.periode || "Ce mois",
    dateFacture:
      r.date_facture || r.dateFacture || new Date().toISOString().split("T")[0],
    dateEmission:
      r.date_emission ||
      r.dateEmission ||
      new Date().toISOString().split("T")[0],
    dateEcheance:
      r.date_echeance ||
      r.dateEcheance ||
      new Date().toISOString().split("T")[0],
    sousTotal: Number(r.sous_total ?? r.sousTotal ?? tot),
    taxes: Number(r.taxes ?? 0),
    total: tot,
    montantTotal: tot,
    statut: r.statut || "?mise",
    lignes: r.lignes || [],
    createdById: r.created_by_id || r.createdById,
    createdByNom: r.created_by_nom || r.createdByNom,
    createdByRole: r.created_by_role || r.createdByRole,
    createdAt: r.created_at || r.createdAt,
  };
}

export function mapReminderFromDb(r: any): TenantReminder {
  return {
    id: r.id,
    locataireId: r.locataire_id || r.locataireId || "",
    locataireNom: r.locataire_nom || r.locataireNom || "",
    telephone: r.telephone || "",
    email: r.email || "",
    bienNom: r.bien_nom || r.bienNom || "Bien lou?",
    montantDu: Number(r.montant_du ?? r.montantDu ?? 0),
    penalites: Number(r.penalites ?? 0),
    joursRetard: Number(r.jours_retard ?? r.joursRetard ?? 0),
    niveau: r.niveau || "Niveau 1: Courtois (J+3)",
    canal: r.canal || "SMS",
    typeRelance: r.type_relance || r.typeRelance || "Courtoise",
    message: r.message || "",
    statut: r.statut || "Envoy?",
    dateCreation:
      r.created_at || r.dateCreation || new Date().toISOString().split("T")[0],
    dateEnvoi: r.date_envoi || r.dateEnvoi,
  };
}

// ============================================================
// CHARGEMENT DE L'APPLICATION
// ============================================================
export async function loadFullApplicationData(
  agencyId?: string,
): Promise<AppStateData> {
  const localAgency = loadLocalCollection<Agency | null>("agency", null);
  const localProperties = loadLocalCollection<Property[]>("properties", []);
  const localBuildings = loadLocalCollection<Building[]>("buildings", []);
  const localUnits = loadLocalCollection<Unit[]>("units", []);
  const localOwners = loadLocalCollection<Owner[]>("owners", []);
  const localTenants = loadLocalCollection<Tenant[]>("tenants", []);
  const localContracts = loadLocalCollection<LeaseContract[]>("contracts", []);
  const localPayments = loadLocalCollection<Payment[]>("payments", []);
  const localReminders = loadLocalCollection<TenantReminder[]>("reminders", []);
  const localInspections = loadLocalCollection<Inspection[]>("inspections", []);
  const localMaintenance = loadLocalCollection<MaintenanceTicket[]>(
    "maintenance",
    [],
  );
  const localDisbursements = loadLocalCollection<OwnerDisbursement[]>(
    "disbursements",
    [],
  );
  const localInvoices = loadLocalCollection<Invoice[]>("invoices", []);
  const localCashVouchers = loadLocalCollection<CashVoucher[]>(
    "cash_vouchers",
    [],
  );
  const localNotifications = loadLocalCollection<NotificationItem[]>(
    "notifications",
    [],
  );
  const localAuditLogs = loadLocalCollection<AuditLog[]>("audit_logs", []);
  const localSettings = loadLocalCollection<AgencySettings>(
    "settings",
    emptySettings,
  );
  const localUsers = loadLocalCollection<UserAccount[]>("users", []);
  const localPaymentMethods = loadLocalCollection<PaymentMethodConfig[]>(
    "payment_methods",
    [],
  );
  const localCashMovements = loadLocalCollection<CashMovement[]>(
    "cash_movements",
    [],
  );
  const localCashClosings = loadLocalCollection<CashClosing[]>(
    "cash_closings",
    [],
  );
  const localOwnerDeductions = loadLocalCollection<OwnerDeduction[]>(
    "owner_deductions",
    [],
  );
  const localBulletinVersements = loadLocalCollection<BulletinVersement[]>(
    "bulletin_versements",
    [],
  );
  const localArchives = loadLocalCollection<ArchiveRecord[]>("archives", []);
  const localPenalties = loadLocalCollection<Penalty[]>("penalties", []);
  const localOwnerCharges = loadLocalCollection<OwnerCharge[]>(
    "owner_charges",
    [],
  );
  const localTenantCharges = loadLocalCollection<TenantCharge[]>(
    "tenant_charges",
    [],
  );

  const state: AppStateData = {
    agency: localAgency,
    properties: localProperties,
    buildings: localBuildings,
    units: localUnits,
    owners: localOwners,
    tenants: localTenants,
    contracts: localContracts,
    payments: localPayments,
    reminders: localReminders,
    inspections: localInspections,
    maintenance: localMaintenance,
    disbursements: localDisbursements,
    invoices: localInvoices,
    cashVouchers: localCashVouchers,
    notifications: localNotifications,
    auditLogs: localAuditLogs,
    settings: localSettings,
    users: localUsers,
    paymentMethods: localPaymentMethods,
    cashMovements: localCashMovements,
    cashClosings: localCashClosings,
    ownerDeductions: localOwnerDeductions,
    bulletinVersements: localBulletinVersements,
    archives: localArchives,
    activityLogs: [],
    penalties: localPenalties,
    ownerCharges: localOwnerCharges,
    tenantCharges: localTenantCharges,
  };

  if (!isSupabaseConfigured || !supabase) return state;

  if (!agencyId) {
    console.warn(
      "?? loadFullApplicationData : agencyId manquant ? aucune donn?e distante charg?e.",
    );
    return state;
  }

  try {
    const agencyFilter = (query: any) => query.eq("agency_id", agencyId);

    const [
      agencyRes,
      propsRes,
      ownersRes,
      tenantsRes,
      contractsRes,
      paymentsRes,
      cashMovRes,
      cashCloseRes,
      maintRes,
      inspRes,
      disbRes,
      invRes,
      remindRes,
      auditRes,
      notifRes,
      pmRes,
      settingsRes,
      usersRes,
      buildingsRes,
      unitsRes,
      deductionsRes,
      bulletinsRes,
      archivesRes,
      activitiesRes,
      penaltiesRes,
      ownerChargesRes,
    ] = await Promise.allSettled([
      supabase.from("agencies").select("*").eq("id", agencyId).maybeSingle(),
      agencyFilter(
        supabase.from("properties").select("*").is("deleted_at", null),
      ),
      agencyFilter(supabase.from("owners").select("*").is("deleted_at", null)),
      // ----- PAGINATION AUTOMATIQUE POUR LES GROSSES TABLES -----
      fetchAllRows("tenants", agencyId, (q) =>
        q.is("deleted_at", null).order("created_at", { ascending: false }),
      ),
      agencyFilter(supabase.from("contracts").select("*")),
      // ?? FIX Bug 4: charger les paiements (derniers 500) au lieu de [] — dashboard + suivi recouvrement en ont besoin
      agencyFilter(
        supabase
          .from("payments")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(500),
      ),
      Promise.resolve({ data: [], error: null }), // cash_movements : charge lazy
      agencyFilter(
        supabase
          .from("cash_closings")
          .select("*")
          .order("created_at", { ascending: false }),
      ),
      agencyFilter(
        supabase
          .from("maintenance_tickets")
          .select("*")
          .order("created_at", { ascending: false }),
      ),
      agencyFilter(
        supabase
          .from("property_inspections")
          .select("*")
          .order("created_at", { ascending: false }),
      ),
      agencyFilter(
        supabase
          .from("disbursements")
          .select("*")
          .order("created_at", { ascending: false }),
      ),
      agencyFilter(
        supabase
          .from("invoices")
          .select("*")
          .order("created_at", { ascending: false }),
      ),
      agencyFilter(
        supabase
          .from("tenant_reminders")
          .select("*")
          .order("date_creation", { ascending: false }),
      ),
      fetchAllRows("audit_logs", agencyId, (q) =>
        q.order("created_at", { ascending: false }),
      ),
      fetchAllRows("notifications", agencyId, (q) =>
        q.order("created_at", { ascending: false }),
      ),
      agencyFilter(supabase.from("payment_methods_config").select("*")),
      supabase
        .from("agency_settings")
        .select(
          "id, agency_id, nom_agence, slogan, telephone, email, adresse, ville, pays, ninea, devise, taux_gerance_defaut, penalite_defaut, tva_taux, prefix_facture, prefix_quittance, prefix_paiement, prefix_contrat, prefix_bon_caisse, updated_at, wave_numero, orange_money_code, whatsapp_business, standard_telephone, logo_url, primary_color, website, wave_enabled, orange_money_enabled, paydunya_mode, paydunya_enabled, payments_enabled, payments_provider, gerant_nom, gerant_titre, gerant_signature_url, slogan_1, slogan_2, cachet_url, entete_url, pied_page_url, rc_numero, ninea_numero, boite_postale, site_web, wave_configured, orange_money_configured, paydunya_configured, login_background_color, login_card_color, login_surface_color, login_text_color, login_muted_color",
        )
        .eq("agency_id", agencyId)
        .maybeSingle(),
      agencyFilter(supabase.from("profiles").select("*")),
      fetchAllRows("buildings", agencyId, (q) =>
        q.order("created_at", { ascending: false }),
      ),
      fetchAllRows("units", agencyId, (q) =>
        q.order("created_at", { ascending: false }),
      ),
      agencyFilter(
        supabase
          .from("owner_deductions")
          .select("*")
          .order("created_at", { ascending: false }),
      ),
      agencyFilter(
        supabase
          .from("bulletin_versements")
          .select("*")
          .order("created_at", { ascending: false }),
      ),
      Promise.resolve({ data: [], error: null }), // archives : charge lazy
      Promise.resolve({ data: [], error: null }), // activity_logs : charge lazy
      Promise.resolve({ data: [], error: null }), // penalties : charge lazy
      Promise.resolve({ data: [], error: null }), // owner_charges : charge lazy
    ]);

    // CONTRÔLE DES ERREURS DE SYNCHRONISATION
    const syncResults: Record<string, PromiseSettledResult<any>> = {
      agency: agencyRes,
      properties: propsRes,
      owners: ownersRes,
      tenants: tenantsRes,
      contracts: contractsRes,
      payments: paymentsRes,
      cashMovements: cashMovRes,
      cashClosings: cashCloseRes,
      maintenance: maintRes,
      inspections: inspRes,
      disbursements: disbRes,
      invoices: invRes,
      reminders: remindRes,
      auditLogs: auditRes,
      notifications: notifRes,
      paymentMethods: pmRes,
      settings: settingsRes,
      users: usersRes,
      buildings: buildingsRes,
      units: unitsRes,
      ownerDeductions: deductionsRes,
      bulletinVersements: bulletinsRes,
      archives: archivesRes,
      activityLogs: activitiesRes,
      penalties: penaltiesRes,
      ownerCharges: ownerChargesRes,
    };

    for (const [name, result] of Object.entries(syncResults)) {
      if (result.status === "rejected") {
        console.error(
          `[FITAL-IMMO] Échec de chargement : ${name}`,
          result.reason,
        );
      } else if (result.value?.error) {
        console.error(
          `[FITAL-IMMO] Erreur Supabase : ${name}`,
          result.value.error,
        );
      }
    }
    if (agencyRes.status === "fulfilled" && agencyRes.value.data) {
      state.agency = agencyRes.value.data as unknown as Agency;
      persistCollection("agency", state.agency);
    }
    // CHARGER OWNERS EN PREMIER pour lookup proprietaire_nom sur properties/buildings/units
    if (
      ownersRes.status === "fulfilled" &&
      ownersRes.value.data &&
      Array.isArray(ownersRes.value.data) &&
      !ownersRes.value.error
    ) {
      state.owners = ownersRes.value.data.map(mapOwnerFromDb);
      persistCollection("owners", state.owners);
    }
    if (
      propsRes.status === "fulfilled" &&
      propsRes.value.data &&
      Array.isArray(propsRes.value.data) &&
      !propsRes.value.error
    ) {
      state.properties = propsRes.value.data.map((r: any) => {
        const mapped = mapPropertyFromDb(r);
        // ?? FIX Bug 2: fallback proprietaireNom via lookup owners si colonne denormalisée est vide
        if (
          !mapped.proprietaireNom ||
          mapped.proprietaireNom === "Propriétaire" ||
          mapped.proprietaireNom === "Propri?taire"
        ) {
          const owner = state.owners.find(
            (o) => o.id === mapped.proprietaireId,
          );
          if (owner) mapped.proprietaireNom = `${owner.prenom} ${owner.nom}`;
        }
        return mapped;
      });
      persistCollection("properties", state.properties);
    }
    if (
      tenantsRes.status === "fulfilled" &&
      tenantsRes.value.data &&
      Array.isArray(tenantsRes.value.data) &&
      !tenantsRes.value.error
    ) {
      state.tenants = tenantsRes.value.data.map(mapTenantFromDb);
      persistCollection("tenants", state.tenants);
    }
    if (
      contractsRes.status === "fulfilled" &&
      contractsRes.value.data &&
      Array.isArray(contractsRes.value.data) &&
      !contractsRes.value.error
    ) {
      state.contracts = contractsRes.value.data.map(mapContractFromDb);
      persistCollection("contracts", state.contracts);
      // FITAL_TENANT_CONTRACT_FALLBACK
      state.tenants = state.tenants.map((tenant) => {
        if (tenant.bienId) return tenant;

        const tenantContracts = state.contracts.filter(
          (contract: any) =>
            String(contract.locataireId || "") === String(tenant.id),
        );

        const activeContract =
          tenantContracts.find((contract: any) =>
            ["en cours", "actif"].includes(
              String(contract.statut || "").toLowerCase(),
            ),
          ) || tenantContracts[0];

        if (!activeContract?.bienId) return tenant;

        return {
          ...tenant,
          bienId: activeContract.bienId,
          bienNom: tenant.bienNom || activeContract.bienNom || "",
        };
      });
      persistCollection("tenants", state.tenants);
    }
    if (
      paymentsRes.status === "fulfilled" &&
      paymentsRes.value.data &&
      Array.isArray(paymentsRes.value.data) &&
      !paymentsRes.value.error
    ) {
      state.payments = paymentsRes.value.data.map(mapPaymentFromDb);
      persistCollection("payments", state.payments);
    }
    if (
      cashMovRes.status === "fulfilled" &&
      cashMovRes.value.data &&
      cashMovRes.value.data.length > 0
    ) {
      state.cashMovements = cashMovRes.value.data.map(mapCashMovementFromDb);
      persistCollection("cash_movements", state.cashMovements);
    }
    if (
      cashCloseRes.status === "fulfilled" &&
      cashCloseRes.value.data &&
      Array.isArray(cashCloseRes.value.data) &&
      !cashCloseRes.value.error
    ) {
      state.cashClosings = cashCloseRes.value.data.map(mapCashClosingFromDb);
      persistCollection("cash_closings", state.cashClosings);
    }
    if (
      maintRes.status === "fulfilled" &&
      maintRes.value.data &&
      Array.isArray(maintRes.value.data) &&
      !maintRes.value.error
    ) {
      state.maintenance = maintRes.value.data.map(mapMaintenanceFromDb);
      persistCollection("maintenance", state.maintenance);
    }
    if (
      inspRes.status === "fulfilled" &&
      inspRes.value.data &&
      Array.isArray(inspRes.value.data) &&
      !inspRes.value.error
    ) {
      state.inspections = inspRes.value.data.map(mapInspectionFromDb);
      persistCollection("inspections", state.inspections);
    }
    if (
      disbRes.status === "fulfilled" &&
      disbRes.value.data &&
      Array.isArray(disbRes.value.data) &&
      !disbRes.value.error
    ) {
      state.disbursements = disbRes.value.data.map((d: any) => {
        const mapped = mapDisbursementFromDb(d);
        if (
          !mapped.proprietaireNom ||
          mapped.proprietaireNom === "Propri?taire"
        ) {
          const owner = state.owners.find(
            (o) => o.id === mapped.proprietaireId,
          );
          if (owner) mapped.proprietaireNom = `${owner.prenom} ${owner.nom}`;
        }
        return mapped;
      });
      persistCollection("disbursements", state.disbursements);
    }
    if (invRes.status === "fulfilled") {
      if (invRes.value.error) {
        console.error(
          "Erreur lors du chargement des factures depuis Supabase:",
          invRes.value.error,
        );
      } else if (invRes.value.data) {
        state.invoices = invRes.value.data.map(mapInvoiceFromDb);
        persistCollection("invoices", state.invoices);
      }
    } else {
      console.error(
        "Impossible de charger les factures depuis Supabase:",
        invRes.reason,
      );
    }
    if (
      remindRes.status === "fulfilled" &&
      remindRes.value.data &&
      Array.isArray(remindRes.value.data) &&
      !remindRes.value.error
    ) {
      state.reminders = remindRes.value.data.map(mapReminderFromDb);
      persistCollection("reminders", state.reminders);
    }
    if (
      auditRes.status === "fulfilled" &&
      auditRes.value.data &&
      Array.isArray(auditRes.value.data) &&
      !auditRes.value.error
    ) {
      state.auditLogs = auditRes.value.data as unknown as AuditLog[];
      persistCollection("audit_logs", state.auditLogs);
    }
    if (
      notifRes.status === "fulfilled" &&
      notifRes.value.data &&
      Array.isArray(notifRes.value.data) &&
      !notifRes.value.error
    ) {
      state.notifications = notifRes.value
        .data as unknown as NotificationItem[];
      persistCollection("notifications", state.notifications);
    }
    if (
      pmRes.status === "fulfilled" &&
      pmRes.value.data &&
      Array.isArray(pmRes.value.data) &&
      !pmRes.value.error
    ) {
      state.paymentMethods = pmRes.value
        .data as unknown as PaymentMethodConfig[];
      persistCollection("payment_methods", state.paymentMethods);
    }
    if (
      buildingsRes.status === "fulfilled" &&
      buildingsRes.value.data &&
      Array.isArray(buildingsRes.value.data) &&
      !buildingsRes.value.error
    ) {
      state.buildings = buildingsRes.value.data.map((r: any) => {
        const mapped = mapBuildingFromDb(r);
        if (
          !mapped.proprietaireNom ||
          mapped.proprietaireNom === "Propriétaire" ||
          mapped.proprietaireNom === "Propri?taire"
        ) {
          const owner = state.owners.find(
            (o) => o.id === mapped.proprietaireId,
          );
          if (owner) mapped.proprietaireNom = `${owner.prenom} ${owner.nom}`;
        }
        return mapped;
      });
      persistCollection("buildings", state.buildings);
    }
    if (
      unitsRes.status === "fulfilled" &&
      unitsRes.value.data &&
      Array.isArray(unitsRes.value.data) &&
      !unitsRes.value.error
    ) {
      state.units = unitsRes.value.data.map((r: any) => {
        const mapped = mapUnitFromDb(r);
        if (
          !mapped.proprietaireNom ||
          mapped.proprietaireNom === "Propriétaire" ||
          mapped.proprietaireNom === "Propri?taire"
        ) {
          // Fallback 1: lookup direct via proprietaireId
          let owner = state.owners.find((o) => o.id === mapped.proprietaireId);
          // Fallback 2: si l'unit est rattachée à un building, récupérer le propriétaire du building
          if (!owner && mapped.buildingId) {
            const b = state.buildings.find((bb) => bb.id === mapped.buildingId);
            if (b) {
              mapped.proprietaireId = b.proprietaireId;
              owner = state.owners.find((o) => o.id === b.proprietaireId);
            }
          }
          if (owner) mapped.proprietaireNom = `${owner.prenom} ${owner.nom}`;
        }
        return mapped;
      });
      persistCollection("units", state.units);
    }
    if (
      deductionsRes.status === "fulfilled" &&
      deductionsRes.value.data &&
      Array.isArray(deductionsRes.value.data) &&
      !deductionsRes.value.error
    ) {
      state.ownerDeductions = deductionsRes.value.data.map(
        mapOwnerDeductionFromDb,
      );
      persistCollection("owner_deductions", state.ownerDeductions);
    }
    if (
      bulletinsRes.status === "fulfilled" &&
      bulletinsRes.value.data &&
      Array.isArray(bulletinsRes.value.data) &&
      !bulletinsRes.value.error
    ) {
      state.bulletinVersements = bulletinsRes.value.data.map(
        mapBulletinVersementFromDb,
      );
      persistCollection("bulletin_versements", state.bulletinVersements);
    }
    if (
      archivesRes.status === "fulfilled" &&
      archivesRes.value.data &&
      archivesRes.value.data.length > 0
    ) {
      state.archives = archivesRes.value.data.map(mapArchiveFromDb);
      persistCollection("archives", state.archives);
    }
    if (
      activitiesRes.status === "fulfilled" &&
      activitiesRes.value.data &&
      activitiesRes.value.data.length > 0
    ) {
      state.activityLogs = activitiesRes.value.data.map(mapActivityLogFromDb);
    }
    if (
      penaltiesRes.status === "fulfilled" &&
      penaltiesRes.value.data &&
      penaltiesRes.value.data.length > 0
    ) {
      state.penalties = penaltiesRes.value.data.map(mapPenaltyFromDb);
      persistCollection("penalties", state.penalties);
    }
    if (
      ownerChargesRes.status === "fulfilled" &&
      ownerChargesRes.value.data &&
      ownerChargesRes.value.data.length > 0
    ) {
      state.ownerCharges = ownerChargesRes.value.data.map(mapOwnerChargeFromDb);
      persistCollection("owner_charges", state.ownerCharges);
    }

    try {
      const { data: tcData, error: tcError } = await agencyFilter(
        supabase
          .from("tenant_charges")
          .select("*")
          .order("date_operation", { ascending: false }),
      );
      if (tcError) {
        console.error(
          "Impossible de charger les charges locataires. Vérifiez que la migration tenant_identity_and_charges est appliquée :",
          tcError,
        );
      } else if (tcData && Array.isArray(tcData)) {
        state.tenantCharges = tcData.map(mapTenantChargeFromDb);
        persistCollection("tenant_charges", state.tenantCharges);
      }
    } catch (tcError) {
      console.error("Erreur de chargement des charges locataires:", tcError);
    }

    if (settingsRes.status === "fulfilled" && settingsRes.value.data) {
      const dbSettings = settingsRes.value.data;
      state.settings = {
        nomAgence: dbSettings.nom_agence || "",
        slogan: dbSettings.slogan || "",
        telephone: dbSettings.telephone || "",
        email: dbSettings.email || "",
        adresse: dbSettings.adresse || "",
        ville: dbSettings.ville || "",
        pays: dbSettings.pays || "S?n?gal",
        ninea: dbSettings.ninea || "",
        devise: dbSettings.devise || "FCFA",
        tauxGeranceDefaut: Number(dbSettings.taux_gerance_defaut ?? 10),
        penaliteDefaut: Number(dbSettings.penalite_defaut ?? 10),
        tvaTaux: Number(dbSettings.tva_taux ?? 18),
        prefixFacture: dbSettings.prefix_facture || "FAC-",
        prefixQuittance: dbSettings.prefix_quittance || "QUI-",
        prefixPaiement: dbSettings.prefix_paiement || "PAY-",
        prefixContrat: dbSettings.prefix_contrat || "BAIL-",
        prefixBonCaisse: dbSettings.prefix_bon_caisse || "BCA-",
        waveNumero: dbSettings.wave_numero || "",
        orangeMoneyCode: dbSettings.orange_money_code || "",
        whatsappBusiness: dbSettings.whatsapp_business || "",
        standardTelephone: dbSettings.standard_telephone || "",
        logoUrl: dbSettings.logo_url || "",
        siteWeb: dbSettings.site_web || "",
        waveEnabled: dbSettings.wave_enabled || false,
        orangeMoneyEnabled: dbSettings.orange_money_enabled || false,
        paydunyaMode: dbSettings.paydunya_mode || "test",
        paydunyaEnabled: dbSettings.paydunya_enabled || false,
        paymentsEnabled: dbSettings.payments_enabled || false,
        paymentsProvider: dbSettings.payments_provider || "NONE",
      };
      persistCollection("settings", state.settings);
    }

    if (
      usersRes.status === "fulfilled" &&
      usersRes.value.data &&
      Array.isArray(usersRes.value.data) &&
      !usersRes.value.error
    ) {
      state.users = usersRes.value.data.map((p: any) => ({
        id: p.id,
        agencyId: p.agency_id,
        email: p.email,
        nom: p.nom,
        prenom: p.prenom,
        telephone: p.telephone,
        role: p.role,
        statut: p.statut,
        permissions: p.permissions || [],
        avatar: p.avatar_url,
        proprietaireId: p.proprietaire_id,
        locataireId: p.locataire_id,
        derniereConnexion: p.derniere_connexion,
        organisation: state.agency?.name || "",
        createdAt: p.created_at,
        updatedAt: p.updated_at,
      }));
      persistCollection("users", state.users);
    }
  } catch (err) {
    console.error("Erreur synchronisation Supabase:", err);
  }

  return state;
}

// -----------------------------------------------------------
// SUITE DU FICHIER (identique ?? ton original)
// -----------------------------------------------------------

export async function fetchUserProfile(
  userId: string,
): Promise<UserAccount | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    if (error || !profile) {
      console.warn("Profil non trouv?:", error);
      return null;
    }
    let agencyData = null;
    if (profile.agency_id) {
      const { data: agency } = await supabase
        .from("agencies")
        .select("name, slug, logo_url")
        .eq("id", profile.agency_id)
        .maybeSingle();
      agencyData = agency;
    }
    return {
      id: profile.id,
      agencyId: profile.agency_id,
      email: profile.email,
      nom: profile.nom,
      prenom: profile.prenom,
      telephone: profile.telephone,
      role: profile.role,
      statut: profile.statut,
      permissions: profile.permissions || [],
      avatar: profile.avatar_url,
      proprietaireId: profile.proprietaire_id,
      locataireId: profile.locataire_id,
      derniereConnexion: profile.derniere_connexion,
      organisation: agencyData?.name || "",
      createdAt: profile.created_at,
      updatedAt: profile.updated_at,
    };
  } catch (e) {
    console.error("Erreur fetchUserProfile:", e);
    return null;
  }
}

export async function logSystemAudit(
  log: Partial<AuditLog>,
  agencyId?: string,
): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !agencyId) {
    throw new Error(
      "Supabase ou agence non configuré pour le journal d'activité.",
    );
  }

  const userNom = log.userNom || log.utilisateur || "Syst?me";
  const module = log.module || log.entite || "SYST?ME";
  const entityType = log.entityType || log.entite || "GENERAL";
  const entityRef = log.entityRef || log.entiteId || "N/A";
  const details = log.details || "";
  const action = log.action || "ACTION";

  const { error } = await supabase.from("audit_logs").insert([
    {
      agency_id: agencyId,
      user_nom: userNom,
      action,
      module,
      entity_type: entityType,
      entity_ref: entityRef,
      details,
    },
  ]);
  if (error) {
    throw new Error(`Impossible d'enregistrer l'audit : ${error.message}`);
  }
}

async function recordExists(
  table: string,
  id: string,
  agencyId: string,
): Promise<boolean> {
  const { data } = await supabase!
    .from(table)
    .select("id")
    .eq("id", id)
    .eq("agency_id", agencyId)
    .maybeSingle();
  return !!data;
}

// -----------------------------------------------------------
// CRUD : BUILDINGS
// -----------------------------------------------------------
export async function saveBuildingToDb(
  building: Partial<Building>,
  agencyId: string,
): Promise<{ success: boolean; data?: Building; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: building as Building };
  try {
    const record = {
      agency_id: agencyId,
      ref: building.ref || `IMM-${Date.now()}`, // ? AJOUT (obligatoire)
      proprietaire_id: building.proprietaireId,
      proprietaire_nom: building.proprietaireNom || null,
      nom: building.nom,
      adresse: building.adresse || "",
      quartier: building.quartier || "",
      ville: building.ville || "Dakar",
      type: building.type || "Immeuble",
      nombre_etages: building.nombreEtages || 0,
      description: building.description || "",
      statut: building.statut || "Vacant",
      taux_commission: building.tauxCommission ?? 10,
      updated_at: new Date().toISOString(),
    };
    const exists = building.id
      ? await recordExists("buildings", building.id, agencyId)
      : false;
    if (exists) {
      const { data, error } = await supabase
        .from("buildings")
        .update(record)
        .eq("id", building.id)
        .eq("agency_id", agencyId)
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapBuildingFromDb(data) };
    } else {
      const { data, error } = await supabase
        .from("buildings")
        .insert([record])
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapBuildingFromDb(data) };
    }
  } catch (err: any) {
    console.error("Erreur immeuble:", err);
    return { success: false, error: err.message || "Impossible." };
  }
}

export async function deleteBuildingFromDb(
  buildingId: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { success: true };
  try {
    // 1. Supprimer d'abord toutes les unités liées à cet immeuble
    const { error: unitsError } = await supabase
      .from("units")
      .delete()
      .eq("building_id", buildingId);

    if (unitsError) throw unitsError;

    // 2. Ensuite supprimer l'immeuble
    const { error: buildingError } = await supabase
      .from("buildings")
      .delete()
      .eq("id", buildingId);

    if (buildingError) throw buildingError;

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// CRUD : UNITS
// -----------------------------------------------------------
export async function saveUnitToDb(
  unit: Partial<Unit>,
  agencyId: string,
): Promise<{ success: boolean; data?: Unit; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      error: "Supabase n'est pas configuré; l'unité n'a pas été sauvegardée.",
    };
  }
  try {
    const record: any = {
      agency_id: agencyId,
      building_id: unit.buildingId || null,
      proprietaire_id: unit.proprietaireId || null,
      proprietaire_nom: unit.proprietaireNom || null,
      nom: unit.nom || "Espace",
      type: unit.type || "Appartement",
      etage: unit.etage || "",
      superficie: unit.superficie || 0,
      nombre_pieces: unit.nombrePieces || 1,
      loyer_base: unit.loyerBase || 0,
      charges: unit.charges || 0,
      statut: unit.statut || "Vacant",
      locataire_actuel_id: unit.locataireActuelId || null,
      description: unit.description || "",
      equipements: unit.equipements || [],
      updated_at: new Date().toISOString(),
    };
    if (unit.id) record.id = unit.id;
    const query = unit.id
      ? supabase
          .from("units")
          .update(record)
          .eq("id", unit.id)
          .eq("agency_id", agencyId)
      : supabase.from("units").insert(record);
    const { data, error } = await query.select().maybeSingle();
    if (error) throw error;
    if (!data) {
      throw new Error(
        unit.id
          ? "L'unité n'existe pas dans cette agence ou la mise à jour n'est pas autorisée."
          : "Supabase n'a retourné aucune unité créée.",
      );
    }
    return { success: true, data: mapUnitFromDb(data) };
  } catch (err: any) {
    console.error("Erreur saveUnitToDb:", err);
    return { success: false, error: err.message || "Impossible." };
  }
}

export async function saveUnitAndSyncLeaseAmountsToDb(
  unit: Unit,
  agencyId: string,
): Promise<{
  success: boolean;
  data?: { unit: Unit; tenant?: Tenant; contracts: LeaseContract[] };
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      error:
        "Supabase n'est pas configuré; les modifications n'ont pas été sauvegardées.",
    };
  }
  if (!unit.id) {
    return { success: false, error: "Identifiant d'unité manquant." };
  }

  let tenantRecord: any;
  let unitRecord: any;
  let contractRecord: any;
  let currentTenantId: string | null = null;
  let tenantWriteAttempted = false;
  let contractWriteAttempted = false;
  let unitWriteAttempted = false;
  let contractWriteTimestamp: string | undefined;

  try {
    const { data: currentUnit, error: unitReadError } = await supabase
      .from("units")
      .select("*")
      .eq("id", unit.id)
      .eq("agency_id", agencyId)
      .maybeSingle();
    if (unitReadError) throw unitReadError;
    if (!currentUnit) {
      throw new Error(
        "L'unité n'existe pas dans cette agence ou n'est pas accessible.",
      );
    }
    unitRecord = currentUnit;
    currentTenantId = currentUnit.locataire_actuel_id || null;
    if (currentTenantId !== (unit.locataireActuelId || null)) {
      throw new Error(
        "Synchronisation annulée : l'affectation du locataire de l'unité a changé. Rechargez les données avant de réessayer.",
      );
    }

    if (unit.statut === "Occupé") {
      if (!currentTenantId) {
        throw new Error(
          "L'unité est marquée comme occupée, mais aucun locataire actuel n'est associé.",
        );
      }

      const { data, error } = await supabase
        .from("tenants")
        .select("*")
        .eq("id", currentTenantId)
        .eq("agency_id", agencyId)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw error;
      if (!data || data.date_sortie) {
        throw new Error(
          "Le locataire actuel est introuvable, archivé ou n'occupe plus de logement.",
        );
      }
      tenantRecord = data;

      const { data: matchingContracts, error: contractsReadError } =
        await supabase
          .from("contracts")
          .select("*")
          .eq("bien_id", unit.id)
          .eq("locataire_id", currentTenantId)
          .eq("agency_id", agencyId)
          .limit(2);
      if (contractsReadError) throw contractsReadError;
      if (!matchingContracts?.length) {
        throw new Error(
          "Synchronisation annulée sans aucune écriture : aucun contrat ne correspond exactement à cette unité, ce locataire et cette agence.",
        );
      }
      if (matchingContracts.length !== 1) {
        throw new Error(
          "Synchronisation annulée sans aucune écriture : plusieurs contrats correspondent à cette unité, ce locataire et cette agence; aucun contrat ne sera modifié.",
        );
      }

      contractRecord = matchingContracts[0];
      if (!["En cours", "À renouveler"].includes(contractRecord.statut)) {
        throw new Error(
          `Synchronisation annulée sans aucune écriture : le contrat correspondant ${contractRecord.ref || contractRecord.id} n'est pas actif (statut : ${contractRecord.statut || "inconnu"}).`,
        );
      }
    }

    let updatedContract: LeaseContract | undefined;
    if (contractRecord) {
      contractWriteTimestamp = new Date().toISOString();
      contractWriteAttempted = true;
      const { data, error } = await supabase
        .from("contracts")
        .update({
          loyer_base: unit.loyerBase,
          updated_at: contractWriteTimestamp,
        })
        .eq("id", contractRecord.id)
        .eq("bien_id", unit.id)
        .eq("locataire_id", currentTenantId)
        .eq("agency_id", agencyId)
        .in("statut", ["En cours", "À renouveler"])
        .select()
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        throw new Error(
          "Le loyer de base du contrat n'a pas été enregistré (contrat inaccessible ou relation modifiée).",
        );
      }
      updatedContract = mapContractFromDb(data);
    }

    let updatedTenant: Tenant | undefined;
    if (tenantRecord) {
      tenantWriteAttempted = true;
      const { data, error } = await supabase
        .from("tenants")
        .update({
          loyer_mensuel: unit.loyerBase,
          updated_at: new Date().toISOString(),
        })
        .eq("id", tenantRecord.id)
        .eq("agency_id", agencyId)
        .is("deleted_at", null)
        .is("date_sortie", null)
        .select()
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        throw new Error(
          "Le loyer du locataire n'a pas été enregistré (ligne inaccessible ou affectation modifiée).",
        );
      }
      updatedTenant = mapTenantFromDb(data);
    }

    unitWriteAttempted = true;
    const unitResult = await saveUnitToDb(unit, agencyId);
    if (!unitResult.success || !unitResult.data) {
      throw new Error(
        unitResult.error || "Supabase n'a pas retourné l'unité enregistrée.",
      );
    }

    return {
      success: true,
      data: {
        unit: unitResult.data,
        tenant: updatedTenant,
        contracts: updatedContract ? [updatedContract] : [],
      },
    };
  } catch (err: any) {
    const rollbackErrors: string[] = [];
    if (unitWriteAttempted && unitRecord) {
      try {
        const { data: current, error: readError } = await supabase
          .from("units")
          .select("*")
          .eq("agency_id", agencyId)
          .eq("id", unit.id)
          .maybeSingle();
        if (readError) throw readError;
        if (!current) throw new Error("l'unité est introuvable");

        const intendedUnitValues: Record<string, any> = {
          building_id: unit.buildingId || null,
          proprietaire_id: unit.proprietaireId || null,
          proprietaire_nom: unit.proprietaireNom || null,
          nom: unit.nom || "Espace",
          type: unit.type || "Appartement",
          etage: unit.etage || "",
          superficie: unit.superficie || 0,
          nombre_pieces: unit.nombrePieces || 1,
          loyer_base: unit.loyerBase || 0,
          charges: unit.charges || 0,
          statut: unit.statut || "Vacant",
          locataire_actuel_id: unit.locataireActuelId || null,
          description: unit.description || "",
          equipements: unit.equipements || [],
        };
        const numericColumns = new Set([
          "superficie",
          "nombre_pieces",
          "loyer_base",
          "charges",
        ]);
        const matchesValues = (
          record: Record<string, any>,
          expected: Record<string, any>,
        ) =>
          Object.entries(expected).every(([key, value]) => {
            if (numericColumns.has(key)) {
              return Number(record[key] ?? 0) === Number(value ?? 0);
            }
            if (Array.isArray(value)) {
              return (
                JSON.stringify(record[key] || []) === JSON.stringify(value)
              );
            }
            return (record[key] ?? null) === (value ?? null);
          });

        if (matchesValues(current, unitRecord)) {
          // Aucune modification de l'unité n'a été appliquée.
        } else if (!matchesValues(current, intendedUnitValues)) {
          throw new Error(
            "l'unité a changé depuis la tentative de sauvegarde; restauration annulée pour ne pas écraser une modification concurrente",
          );
        } else {
          let restoreQuery = supabase
            .from("units")
            .update({
              building_id: unitRecord.building_id,
              proprietaire_id: unitRecord.proprietaire_id,
              proprietaire_nom: unitRecord.proprietaire_nom,
              nom: unitRecord.nom,
              type: unitRecord.type,
              etage: unitRecord.etage,
              superficie: unitRecord.superficie,
              nombre_pieces: unitRecord.nombre_pieces,
              loyer_base: unitRecord.loyer_base,
              charges: unitRecord.charges,
              statut: unitRecord.statut,
              locataire_actuel_id: unitRecord.locataire_actuel_id,
              description: unitRecord.description,
              equipements: unitRecord.equipements,
              updated_at: unitRecord.updated_at,
            })
            .eq("agency_id", agencyId)
            .eq("id", unit.id);
          restoreQuery =
            current.updated_at == null
              ? restoreQuery.is("updated_at", null)
              : restoreQuery.eq("updated_at", current.updated_at);
          const { data, error } = await restoreQuery.select().maybeSingle();
          if (error) throw error;
          if (!data || !matchesValues(data, unitRecord)) {
            throw new Error(
              "les valeurs restaurées ne correspondent pas à l'état initial",
            );
          }
        }
      } catch (rollbackError: any) {
        rollbackErrors.push(
          `restauration de l'unité: ${rollbackError.message || "erreur inconnue"}`,
        );
      }
    }
    if (tenantWriteAttempted && tenantRecord) {
      try {
        const { data: current, error: readError } = await supabase
          .from("tenants")
          .select("loyer_mensuel, updated_at")
          .eq("id", tenantRecord.id)
          .eq("agency_id", agencyId)
          .maybeSingle();
        if (readError) throw readError;
        if (!current) throw new Error("le locataire est introuvable");

        const currentRent = Number(current.loyer_mensuel);
        const originalRent = Number(tenantRecord.loyer_mensuel);
        const currentUpdatedAt = current.updated_at ?? null;
        const originalUpdatedAt = tenantRecord.updated_at ?? null;
        if (
          currentRent === originalRent &&
          currentUpdatedAt === originalUpdatedAt
        ) {
          // La requête de sauvegarde n'a pas modifié le locataire.
        } else if (currentRent === Number(unit.loyerBase)) {
          let restoreQuery = supabase
            .from("tenants")
            .update({
              loyer_mensuel: tenantRecord.loyer_mensuel,
              updated_at: tenantRecord.updated_at,
            })
            .eq("id", tenantRecord.id)
            .eq("agency_id", agencyId);
          restoreQuery =
            currentUpdatedAt == null
              ? restoreQuery.is("updated_at", null)
              : restoreQuery.eq("updated_at", currentUpdatedAt);
          const { data, error } = await restoreQuery.select().maybeSingle();
          if (error) throw error;
          if (
            !data ||
            Number(data.loyer_mensuel) !== originalRent ||
            (data.updated_at ?? null) !== originalUpdatedAt
          ) {
            throw new Error(
              "le loyer initial du locataire n'a pas été restauré",
            );
          }
        } else {
          throw new Error(
            "les données du locataire ont changé depuis la tentative de sauvegarde; restauration annulée pour ne pas écraser une modification concurrente",
          );
        }
      } catch (rollbackError: any) {
        rollbackErrors.push(
          `restauration du locataire: ${rollbackError.message || "erreur inconnue"}`,
        );
      }
    }
    if (contractWriteAttempted && contractRecord) {
      try {
        const { data: current, error: readError } = await supabase
          .from("contracts")
          .select("loyer_base, updated_at")
          .eq("id", contractRecord.id)
          .eq("bien_id", unit.id)
          .eq("locataire_id", currentTenantId)
          .eq("agency_id", agencyId)
          .maybeSingle();
        if (readError) throw readError;
        if (!current) throw new Error("le contrat correspondant est introuvable");

        const currentRent = Number(current.loyer_base);
        const originalRent = Number(contractRecord.loyer_base);
        const currentUpdatedAt = current.updated_at ?? null;
        const originalUpdatedAt = contractRecord.updated_at ?? null;
        if (
          currentRent === originalRent &&
          currentUpdatedAt === originalUpdatedAt
        ) {
          // La requête de sauvegarde n'a pas modifié le contrat.
        } else if (
          currentRent === Number(unit.loyerBase) &&
          Number.isFinite(Date.parse(currentUpdatedAt || "")) &&
          Number.isFinite(Date.parse(contractWriteTimestamp || "")) &&
          Date.parse(currentUpdatedAt || "") ===
            Date.parse(contractWriteTimestamp || "")
        ) {
          let restoreQuery = supabase
            .from("contracts")
            .update({
              loyer_base: contractRecord.loyer_base,
              updated_at: contractRecord.updated_at,
            })
            .eq("id", contractRecord.id)
            .eq("bien_id", unit.id)
            .eq("locataire_id", currentTenantId)
            .eq("agency_id", agencyId);
          restoreQuery =
            currentUpdatedAt == null
              ? restoreQuery.is("updated_at", null)
              : restoreQuery.eq("updated_at", currentUpdatedAt);
          const { data, error } = await restoreQuery.select().maybeSingle();
          if (error) throw error;
          if (
            !data ||
            Number(data.loyer_base) !== originalRent ||
            (data.updated_at ?? null) !== originalUpdatedAt
          ) {
            throw new Error(
              "le loyer de base initial du contrat n'a pas été restauré",
            );
          }
        } else {
          throw new Error(
            "le contrat a changé depuis la tentative de sauvegarde; restauration annulée pour ne pas écraser une modification concurrente",
          );
        }
      } catch (rollbackError: any) {
        rollbackErrors.push(
          `restauration du contrat ${contractRecord.ref || contractRecord.id}: ${rollbackError.message || "erreur inconnue"}`,
        );
      }
    }

    const message = err instanceof Error ? err.message : "erreur inconnue";
    return {
      success: false,
      error: rollbackErrors.length
        ? `${message} La restauration automatique a également échoué : ${rollbackErrors.join("; ")}.`
        : message,
    };
  }
}

export async function deleteUnitFromDb(
  unitId: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { success: true };
  try {
    const { error } = await supabase.from("units").delete().eq("id", unitId);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// CRUD : PENALTIES
// -----------------------------------------------------------
export async function savePenaltyToDb(
  penalty: Partial<Penalty>,
  agencyId: string,
): Promise<{ success: boolean; data?: Penalty; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: penalty as Penalty };
  try {
    const record = {
      id: penalty.id,
      agency_id: agencyId,
      payment_id: penalty.paymentId || null,
      locataire_id: penalty.locataireId,
      locataire_nom: penalty.locataireNom || null,
      bien_id: penalty.bienId || null,
      bien_nom: penalty.bienNom || null,
      periode: penalty.periode,
      jours_retard: penalty.joursRetard || 0,
      taux_penalite: penalty.tauxPenalite || 10,
      montant_base: penalty.montantBase || 0,
      montant_penalite: penalty.montantPenalite || 0,
      statut: penalty.statut || "En attente",
      date_calcul: penalty.dateCalcul || new Date().toISOString().split("T")[0],
      date_application: penalty.dateApplication || null,
      notes: penalty.notes || "",
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase
      .from("penalties")
      .upsert([record], { onConflict: "id" })
      .select()
      .single();
    if (error) throw error;
    return { success: true, data: mapPenaltyFromDb(data) };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deletePenaltyFromDb(
  penaltyId: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { success: true };
  try {
    const { error } = await supabase
      .from("penalties")
      .delete()
      .eq("id", penaltyId);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// CRUD : OWNER CHARGES
// -----------------------------------------------------------
export async function saveOwnerChargeToDb(
  charge: Partial<OwnerCharge>,
  agencyId: string,
): Promise<{ success: boolean; data?: OwnerCharge; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: charge as OwnerCharge };
  try {
    const record = {
      agency_id: agencyId,
      proprietaire_id: charge.proprietaireId,
      proprietaire_nom: charge.proprietaireNom || null,
      bulletin_id: charge.bulletinId || null,
      periode: charge.periode,
      type_charge: charge.typeCharge || "AUTRE",
      libelle: charge.libelle,
      montant: charge.montant || 0,
      reference_document: charge.referenceDocument || null,
      date_charge: charge.dateCharge || new Date().toISOString().split("T")[0],
      statut: charge.statut || "Valid?",
      notes: charge.notes || "",
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase
      .from("owner_charges")
      .insert([record])
      .select()
      .single();
    if (error) throw error;
    return { success: true, data: mapOwnerChargeFromDb(data) };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deleteOwnerChargeFromDb(
  chargeId: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { success: true };
  try {
    const { error } = await supabase
      .from("owner_charges")
      .delete()
      .eq("id", chargeId);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// CRUD : TENANT CHARGES (Charges Variables Locataires)
// -----------------------------------------------------------
export function mapTenantChargeFromDb(r: any): TenantCharge {
  return {
    id: r.id,
    agencyId: r.agency_id || r.agencyId,
    locataireId: r.locataire_id || r.locataireId,
    locataireNom: r.locataire_nom || r.locataireNom,
    bienId: r.bien_id || r.bienId || "",
    bienNom: r.bien_nom || r.bienNom,
    categorie: (r.categorie as TenantChargeCategory) || "Eau",
    montant: Number(r.montant ?? 0),
    dateOperation:
      r.date_operation ||
      r.dateOperation ||
      new Date().toISOString().split("T")[0],
    periode: r.periode || "",
    description: r.description || "",
    statut: r.statut || "En attente",
    paymentId: r.payment_id || r.paymentId,
    createdAt: r.created_at || r.createdAt,
    updatedAt: r.updated_at || r.updatedAt,
  };
}

export async function saveTenantChargeToDb(
  charge: Partial<TenantCharge>,
  agencyId: string,
): Promise<{ success: boolean; data?: TenantCharge; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: charge as TenantCharge };
  try {
    const record = {
      agency_id: agencyId,
      locataire_id: charge.locataireId,
      bien_id: charge.bienId || null,
      categorie: charge.categorie || "Eau",
      montant: Number(charge.montant || 0),
      date_operation:
        charge.dateOperation || new Date().toISOString().split("T")[0],
      periode: charge.periode || "",
      description: charge.description || "",
      statut: charge.statut || "En attente",
      payment_id: charge.paymentId || null,
      updated_at: new Date().toISOString(),
    };

    const exists = charge.id
      ? await recordExists("tenant_charges", charge.id, agencyId)
      : false;

    if (exists && charge.id) {
      const { data, error } = await supabase
        .from("tenant_charges")
        .update(record)
        .eq("id", charge.id)
        .eq("agency_id", agencyId)
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapTenantChargeFromDb(data) };
    } else {
      const { data, error } = await supabase
        .from("tenant_charges")
        .insert([record])
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapTenantChargeFromDb(data) };
    }
  } catch (err: any) {
    console.error("saveTenantChargeToDb error:", err);
    return { success: false, error: err.message };
  }
}

export async function deleteTenantChargeFromDb(
  chargeId: string,
  agencyId: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { success: true };
  try {
    const { error } = await supabase
      .from("tenant_charges")
      .delete()
      .eq("id", chargeId)
      .eq("agency_id", agencyId);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    console.error("deleteTenantChargeFromDb error:", err);
    return { success: false, error: err.message };
  }
}

export async function fetchTenantCharges(
  agencyId: string,
): Promise<TenantCharge[]> {
  if (!isSupabaseConfigured || !supabase || !agencyId) {
    return loadLocalCollection<TenantCharge[]>("tenant_charges", []);
  }
  try {
    const { data, error } = await supabase
      .from("tenant_charges")
      .select("*")
      .eq("agency_id", agencyId)
      .order("date_operation", { ascending: false });
    if (error) {
      console.warn("fetchTenantCharges error:", error);
      return loadLocalCollection<TenantCharge[]>("tenant_charges", []);
    }
    const mapped = (data || []).map(mapTenantChargeFromDb);
    persistCollection("tenant_charges", mapped);
    return mapped;
  } catch (err) {
    console.warn("fetchTenantCharges exception:", err);
    return loadLocalCollection<TenantCharge[]>("tenant_charges", []);
  }
}

// -----------------------------------------------------------
// CRUD : OWNER DEDUCTIONS
// -----------------------------------------------------------
export async function saveOwnerDeductionToDb(
  deduction: Partial<OwnerDeduction>,
  agencyId: string,
): Promise<{ success: boolean; data?: OwnerDeduction; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: deduction as OwnerDeduction };
  try {
    const record = {
      agency_id: agencyId,
      proprietaire_id: deduction.proprietaireId,
      bulletin_ref: deduction.bulletinRef || null,
      periode: deduction.periode,
      type_deduction: deduction.typeDeduction || "AUTRE",
      libelle: deduction.libelle,
      montant: deduction.montant || 0,
      reference_document: deduction.referenceDocument || null,
      date_deduction:
        deduction.dateDeduction || new Date().toISOString().split("T")[0],
      notes: deduction.notes || "",
      updated_at: new Date().toISOString(),
    };
    const exists = deduction.id
      ? await recordExists("owner_deductions", deduction.id, agencyId)
      : false;
    if (exists) {
      const { data, error } = await supabase
        .from("owner_deductions")
        .update(record)
        .eq("id", deduction.id)
        .eq("agency_id", agencyId)
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapOwnerDeductionFromDb(data) };
    } else {
      const { data, error } = await supabase
        .from("owner_deductions")
        .insert([record])
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapOwnerDeductionFromDb(data) };
    }
  } catch (err: any) {
    return { success: false, error: err.message || "Impossible." };
  }
}

export async function deleteOwnerDeductionFromDb(
  deductionId: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { success: true };
  try {
    const { error } = await supabase
      .from("owner_deductions")
      .delete()
      .eq("id", deductionId);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// CRUD : BULLETIN VERSEMENTS
// -----------------------------------------------------------
export async function saveBulletinVersementToDb(
  bulletin: Partial<BulletinVersement>,
  agencyId: string,
): Promise<{ success: boolean; data?: BulletinVersement; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: bulletin as BulletinVersement };
  try {
    const record = {
      agency_id: agencyId,
      reference: bulletin.reference,
      proprietaire_id: bulletin.proprietaireId,
      proprietaire_nom: bulletin.proprietaireNom || null,
      periode: bulletin.periode,
      taux_commission: bulletin.tauxCommission || 10,
      total_loyers_bruts: bulletin.totalLoyersBruts || 0,
      total_commission: bulletin.totalCommission || 0,
      total_tva_commission: bulletin.totalTvaCommission || 0,
      total_decaissements: bulletin.totalDecaissements || 0,
      total_encaissements: bulletin.totalEncaissements || 0,
      net_a_reverser: bulletin.netAReverser || 0,
      details_bulletin: bulletin.detailsBulletin || {},
      statut: bulletin.statut || "Brouillon",
      date_validation: bulletin.dateValidation || null,
      date_paiement: bulletin.datePaiement || null,
      mode_reglement: bulletin.modeReglement || null,
      reference_virement: bulletin.referenceVirement || null,
      notes: bulletin.notes || "",
      created_by_id: bulletin.createdById || null,
      created_by_nom: bulletin.createdByNom || null,
      created_by_role: bulletin.createdByRole || null,
      updated_at: new Date().toISOString(),
    };
    const exists = bulletin.id
      ? await recordExists("bulletin_versements", bulletin.id, agencyId)
      : false;
    if (exists) {
      const { data, error } = await supabase
        .from("bulletin_versements")
        .update(record)
        .eq("id", bulletin.id)
        .eq("agency_id", agencyId)
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapBulletinVersementFromDb(data) };
    } else {
      const { data, error } = await supabase
        .from("bulletin_versements")
        .insert([record])
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapBulletinVersementFromDb(data) };
    }
  } catch (err: any) {
    return { success: false, error: err.message || "Impossible." };
  }
}

// -----------------------------------------------------------
// CRUD : ARCHIVES
// -----------------------------------------------------------
export async function saveArchiveToDb(
  archive: Partial<ArchiveRecord>,
  agencyId: string,
): Promise<{ success: boolean; data?: ArchiveRecord; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: archive as ArchiveRecord };
  try {
    const record = {
      agency_id: agencyId,
      entity_type: archive.entityType,
      entity_id: archive.entityId,
      entity_ref: archive.entityRef || null,
      entity_nom: archive.entityNom || null,
      data: archive.data || {},
      archived_by: archive.archivedBy || null,
      reason: archive.reason || null,
    };
    const { data, error } = await supabase
      .from("archives")
      .insert([record])
      .select()
      .single();
    if (error) throw error;
    return { success: true, data: mapArchiveFromDb(data) };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function fetchArchivesFromDb(
  agencyId: string,
  entityType?: string,
): Promise<ArchiveRecord[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  try {
    let query = supabase.from("archives").select("*").eq("agency_id", agencyId);
    if (entityType) query = query.eq("entity_type", entityType);
    const { data, error } = await query
      .order("archived_at", { ascending: false })
      .limit(500);
    if (error) throw error;
    return (data || []).map(mapArchiveFromDb);
  } catch (err: any) {
    return [];
  }
}

// -----------------------------------------------------------
// CRUD : ACTIVITY LOGS
// -----------------------------------------------------------
export async function saveActivityLogToDb(
  activity: Partial<ActivityLog>,
  agencyId: string,
): Promise<{ success: boolean; data?: ActivityLog; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return {
      success: false,
      error:
        "Supabase n'est pas configuré : l'activité n'a pas été enregistrée.",
    };
  try {
    const record = {
      agency_id: agencyId,
      user_id: activity.userId || null,
      user_nom: activity.userNom || null,
      activity_type: activity.activityType,
      entity_type: activity.entityType || null,
      entity_id: activity.entityId || null,
      entity_ref: activity.entityRef || null,
      title: activity.title,
      description: activity.description || null,
      montant: activity.montant || null,
      activity_date:
        activity.activityDate || new Date().toISOString().split("T")[0],
      activity_hour:
        activity.activityHour ||
        new Date().toLocaleTimeString("fr-FR", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      metadata: activity.metadata || {},
    };
    const { data, error } = await supabase
      .from("activity_logs")
      .insert([record])
      .select()
      .single();
    if (error) throw error;
    return { success: true, data: mapActivityLogFromDb(data) };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function fetchActivitiesByDate(
  agencyId: string,
  date: string,
): Promise<ActivityLog[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  try {
    const { data, error } = await supabase
      .from("activity_logs")
      .select("*")
      .eq("agency_id", agencyId)
      .eq("activity_date", date)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data || []).map(mapActivityLogFromDb);
  } catch (err: any) {
    return [];
  }
}

async function migrateLocalActivityLogsToDb(agencyId: string): Promise<void> {
  if (typeof window === "undefined") return;
  const cacheKey = "fital_immo_activity_logs";
  const raw = window.localStorage.getItem(cacheKey);
  if (!raw) return;

  const cached: unknown = JSON.parse(raw);
  if (!Array.isArray(cached)) {
    throw new Error("Le cache local du journal d'activité est invalide.");
  }

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const agencyLogs = cached.filter(
    (entry): entry is Record<string, unknown> =>
      typeof entry === "object" &&
      entry !== null &&
      (entry.agencyId === agencyId || entry.agency_id === agencyId) &&
      typeof entry.id === "string" &&
      uuidPattern.test(entry.id) &&
      typeof entry.title === "string" &&
      typeof (entry.activityType ?? entry.activity_type) === "string",
  );
  if (agencyLogs.length === 0) return;

  const rows = agencyLogs.map((entry) => {
    const createdAt =
      (typeof entry.createdAt === "string" && entry.createdAt) ||
      (typeof entry.created_at === "string" && entry.created_at) ||
      new Date().toISOString();
    const activityDate =
      (typeof entry.activityDate === "string" && entry.activityDate) ||
      (typeof entry.activity_date === "string" && entry.activity_date) ||
      createdAt.slice(0, 10);

    return {
      id: entry.id,
      agency_id: agencyId,
      user_id: entry.userId ?? entry.user_id ?? null,
      user_nom: entry.userNom ?? entry.user_nom ?? null,
      activity_type: entry.activityType ?? entry.activity_type,
      entity_type: entry.entityType ?? entry.entity_type ?? null,
      entity_id: entry.entityId ?? entry.entity_id ?? null,
      entity_ref: entry.entityRef ?? entry.entity_ref ?? null,
      title: entry.title,
      description: entry.description ?? null,
      montant: entry.montant ?? null,
      activity_date: activityDate,
      activity_hour:
        entry.activityHour ?? entry.activity_hour ?? createdAt.slice(11, 19),
      metadata: entry.metadata ?? {},
      created_at: createdAt,
    };
  });
  const { error } = await supabase!
    .from("activity_logs")
    .upsert(rows, { onConflict: "id", ignoreDuplicates: true });
  if (error) {
    throw new Error(
      `Impossible de transférer les anciennes activités vers Supabase : ${error.message}`,
    );
  }

  const migratedIds = new Set(agencyLogs.map((entry) => entry.id));
  const remaining = cached.filter(
    (entry) =>
      typeof entry !== "object" ||
      entry === null ||
      !migratedIds.has((entry as Record<string, unknown>).id as string),
  );
  if (remaining.length > 0) {
    window.localStorage.setItem(cacheKey, JSON.stringify(remaining));
  } else {
    window.localStorage.removeItem(cacheKey);
  }
}

export async function fetchAgencyActivityLogs(
  agencyId: string,
): Promise<ActivityLog[]> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      "Supabase n'est pas configuré : le journal d'activité distant est indisponible.",
    );
  }
  await migrateLocalActivityLogsToDb(agencyId);
  // Charge uniquement les 30 derniers jours d'activité (évite timeout sur 58 000+ lignes)
  const dateLimite = new Date();
  dateLimite.setDate(dateLimite.getDate() - 30);
  const dateLimiteStr = dateLimite.toISOString();

  const [activitiesResult, auditResult] = await Promise.all([
    supabase!
      .from("activity_logs")
      .select("*")
      .eq("agency_id", agencyId)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase!
      .from("audit_logs")
      .select("*")
      .eq("agency_id", agencyId)
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);
  if (activitiesResult.error || auditResult.error) {
    throw new Error(
      [
        activitiesResult.error
          ? `activity_logs : ${activitiesResult.error.message}`
          : null,
        auditResult.error ? `audit_logs : ${auditResult.error.message}` : null,
      ]
        .filter(Boolean)
        .join(" — "),
    );
  }
  const activities = activitiesResult.data.map(mapActivityLogFromDb);
  const auditActivities: ActivityLog[] = auditResult.data.map((row) => {
    const createdAt = row.created_at || new Date().toISOString();
    const auditDate = new Date(createdAt);
    const isValidDate = !Number.isNaN(auditDate.getTime());
    return {
      id: `audit-${row.id}`,
      agencyId: row.agency_id || agencyId,
      userId: row.user_id,
      userNom: row.user_nom || row.utilisateur,
      activityType: "OTHER",
      entityType: row.entity_type || row.module,
      entityId: row.entity_id || row.entite_id,
      entityRef: row.entity_ref || row.entite_id,
      title: row.action || "Action",
      description: row.details || "",
      activityDate: isValidDate
        ? getLocalDateString(auditDate)
        : createdAt.slice(0, 10),
      activityHour: isValidDate
        ? auditDate.toLocaleTimeString("fr-FR", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })
        : createdAt.slice(11, 19),
      createdAt,
    };
  });
  const byId = new Map(
    [...activities, ...auditActivities].map((activity) => [
      activity.id,
      activity,
    ]),
  );
  const sorted = [...byId.values()].sort((a, b) =>
    (b.createdAt || "").localeCompare(a.createdAt || ""),
  );
  const unique: ActivityLog[] = [];
  const recentByKey = new Map<string, number[]>();
  for (const activity of sorted) {
    const createdAt = new Date(activity.createdAt).getTime();
    const key = JSON.stringify([
      activity.title,
      activity.userNom,
      activity.entityRef,
      activity.description,
    ]);
    const recent = recentByKey.get(key) || [];
    const duplicates =
      Number.isFinite(createdAt) &&
      recent.some((timestamp) => Math.abs(createdAt - timestamp) <= 5000);
    if (!duplicates) unique.push(activity);
    if (Number.isFinite(createdAt)) {
      recentByKey.set(
        key,
        duplicates
          ? recent
          : [
              ...recent.filter((timestamp) => timestamp - createdAt <= 5000),
              createdAt,
            ],
      );
    }
  }
  return unique;
}

export async function fetchAgencyArchiveData(
  agencyId: string,
): Promise<AgencyArchiveData> {
  const fetchMapped = async <T>(
    table: string,
    mapper: (row: any) => T,
    orderBy = "created_at",
    limit?: number,
  ): Promise<T[]> => {
    // Si une limite est spécifiée, on utilise une requête directe rapide
    if (limit) {
      const { data, error } = await supabase!
        .from(table)
        .select("*")
        .eq("agency_id", agencyId)
        .order(orderBy, { ascending: false })
        .limit(limit);
      if (error) {
        throw new Error(
          `Impossible de charger ${table} pour les archives : ${error.message}`,
        );
      }
      return (data || []).map(mapper);
    }
    // Sinon, on charge tout (pour les petites tables)
    const result = await fetchAllRows(table, agencyId, (query) =>
      query.order(orderBy, { ascending: false }),
    );
    if (result.error) {
      throw new Error(
        `Impossible de charger ${table} pour les archives : ${result.error.message}`,
      );
    }
    return result.data.map(mapper);
  };

  const [
    tenants,
    owners,
    properties,
    buildings,
    units,
    contracts,
    payments,
    disbursements,
    inspections,
    maintenance,
    invoices,
    bulletinVersements,
    ownerCharges,
    ownerDeductions,
    archives,
    activityLogs,
    reminders,
    cashClosings,
    cashVoucherRows,
  ] = await Promise.all([
    fetchMapped("tenants", mapTenantFromDb),
    fetchMapped("owners", mapOwnerFromDb),
    fetchMapped("properties", mapPropertyFromDb),
    fetchMapped("buildings", mapBuildingFromDb),
    fetchMapped("units", mapUnitFromDb),
    fetchMapped("contracts", mapContractFromDb),
    fetchMapped("payments", mapPaymentFromDb),
    fetchMapped("disbursements", mapDisbursementFromDb),
    fetchMapped("property_inspections", mapInspectionFromDb),
    fetchMapped("maintenance_tickets", mapMaintenanceFromDb),
    fetchMapped("invoices", mapInvoiceFromDb),
    fetchMapped("bulletin_versements", mapBulletinVersementFromDb),
    fetchMapped("owner_charges", mapOwnerChargeFromDb),
    fetchMapped("owner_deductions", mapOwnerDeductionFromDb),
    fetchMapped("archives", mapArchiveFromDb, "archived_at"),
    fetchAgencyActivityLogs(agencyId),
    fetchMapped("tenant_reminders", mapReminderFromDb, "date_creation"),
    fetchMapped("cash_closings", mapCashClosingFromDb),
    fetchMapped(
      "cash_vouchers",
      (row): CashVoucher => ({
        id: row.id,
        ref: row.numero || row.id,
        numero: row.numero,
        proprietaireId: row.proprietaire_id || "",
        proprietaireNom: row.proprietaire_nom || "",
        loyersBruts: Number(row.loyers_encaisses ?? 0),
        loyersEncaisses: Number(row.loyers_encaisses ?? 0),
        commission: Number(row.commissions ?? 0),
        commissions: Number(row.commissions ?? 0),
        travaux: Number(row.travaux ?? 0),
        montantNet: Number(row.montant_net ?? 0),
        periode: row.periode || "",
        dateEmission: row.date_emission || row.created_at || "",
        statut: row.statut || "",
        modeReglement: row.mode_reversement || "",
      }),
    ),
  ]);

  // Chargement séquentiel des grosses tables (évite le timeout du Promise.all)
  const penaltiesResult = await fetchAllRows("penalties", agencyId, (q) =>
    q.order("created_at", { ascending: false }),
  );
  const penalties = penaltiesResult.data.map(mapPenaltyFromDb);

  const cashMovementsResult = await fetchAllRows(
    "cash_movements",
    agencyId,
    (q) => q.order("created_at", { ascending: false }),
  );
  const cashMovements = cashMovementsResult.data.map(mapCashMovementFromDb);

  return {
    tenants,
    owners,
    properties,
    buildings,
    units,
    contracts,
    payments,
    disbursements,
    inspections,
    maintenance,
    invoices,
    bulletinVersements,
    ownerCharges,
    ownerDeductions,
    archives,
    activityLogs,
    penalties,
    reminders,
    cashMovements,
    cashClosings,
    cashVouchers: cashVoucherRows,
  };
}

export async function fetchActivitiesByEntity(
  agencyId: string,
  entityId: string,
): Promise<ActivityLog[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  try {
    const { data, error } = await supabase
      .from("activity_logs")
      .select("*")
      .eq("agency_id", agencyId)
      .eq("entity_id", entityId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data || []).map(mapActivityLogFromDb);
  } catch (err: any) {
    return [];
  }
}

// -----------------------------------------------------------
// CRUD : PROPERTIES
// -----------------------------------------------------------
export async function savePropertyToDb(
  property: Partial<Property>,
  agencyId: string,
): Promise<{ success: boolean; data?: Property; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: property as Property };
  try {
    const record: any = {
      agency_id: agencyId,
      ref: property.ref || `BIEN-${Date.now()}`,
      nom: property.nom,
      type: property.type,
      adresse: property.adresse,
      quartier: property.quartier || "Dakar",
      ville: property.ville || "Dakar",
      proprietaire_id: property.proprietaireId,
      // Rattachement optionnel du bien à un immeuble (migration
      // 20261206_01). NULL = non démontré : jamais déduit, jamais
      // écrasé par une valeur devinée.
      building_id: property.buildingId || null,
      loyer_base: property.loyerBase,
      charges: property.charges || 0,
      tva_applicable: property.tvaApplicable || false,
      statut: property.statut || "Vacant",
      superficie: property.superficie || 0,
      nombre_pieces: property.nombrePieces || 3,
      description: property.description || "",
      locataire_actuel_id: property.locataireActuelId || null,
      updated_at: new Date().toISOString(),
    };
    if (property.id) record.id = property.id;
    const { data, error } = await supabase
      .from("properties")
      .upsert(record, { onConflict: "id" })
      .select()
      .single();
    if (error) throw error;
    return { success: true, data: mapPropertyFromDb(data) };
  } catch (err: any) {
    console.error("Erreur savePropertyToDb:", err);
    return { success: false, error: err.message || "Impossible." };
  }
}

// -----------------------------------------------------------
// CRUD : OWNERS
// -----------------------------------------------------------
export async function saveOwnerToDb(
  owner: Partial<Owner>,
  agencyId: string,
): Promise<{ success: boolean; data?: Owner; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: owner as Owner };
  try {
    const record = {
      agency_id: agencyId,
      ref: owner.ref || `PRO-${Date.now()}`,
      nom: owner.nom,
      prenom: owner.prenom,
      telephone: owner.telephone,
      email: owner.email || `owner-${Date.now()}@fital-immo.com`,
      adresse: owner.adresse || "Dakar, S?n?gal",
      banque: owner.banque || "CBAO Attijariwafa",
      compte_bancaire: owner.compteBancaire || "",
      mandat_gerance: owner.mandatGerance || `MANDAT-${Date.now()}`,
      taux_commission: owner.tauxCommission ?? 10,
      statut: owner.statut || "Actif",
      observations: owner.observations || "",
      type_piece: owner.typePiece || "CNI",
      cni: owner.cni || "",
    };
    const exists = owner.id
      ? await recordExists("owners", owner.id, agencyId)
      : false;
    if (exists) {
      const { data, error } = await supabase
        .from("owners")
        .update(record)
        .eq("id", owner.id)
        .eq("agency_id", agencyId)
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: data as unknown as Owner };
    } else {
      const { data, error } = await supabase
        .from("owners")
        .insert([record])
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: data as unknown as Owner };
    }
  } catch (err: any) {
    return { success: false, error: err.message || "Impossible." };
  }
}

// -----------------------------------------------------------
// CRUD : TENANTS
// -----------------------------------------------------------

// -----------------------------------------------------------
// RÉFÉRENCE LOCATAIRE — EXACTEMENT 4 CHIFFRES
// -----------------------------------------------------------
// Format obligatoire : "0001" … "9999" (zéros initiaux conservés,
// aucun préfixe "LOC-"). Les anciennes références ont déjà été
// normalisées et ne doivent surtout pas être réécrites.
//
// Le service attribue la prochaine valeur à partir des références de
// l'agence. L'unicité est en plus garantie par
// la contrainte déjà présente en base
//   CONSTRAINT uq_tenant_ref_agency UNIQUE (agency_id, ref)
// ce qui rend la création sûre même si plusieurs utilisateurs créent
// un locataire simultanément (voir la boucle de reprise de
// `saveTenantToDb`).
const TENANT_REF_PATTERN = /^\d{4}$/;
const TENANT_REF_MAX_ATTEMPTS = 5;

export function getNextTenantRef(
  existingReferences: readonly unknown[],
): string {
  const lastRef = existingReferences
    .map((ref) => String(ref ?? ""))
    .filter((ref) => TENANT_REF_PATTERN.test(ref))
    .reduce((highest, ref) => Math.max(highest, Number(ref)), 0);

  if (lastRef >= 9999) {
    throw new Error(
      "Toutes les références locataires (0000 à 9999) sont déjà attribuées.",
    );
  }

  return String(lastRef + 1).padStart(4, "0");
}

async function generateNextTenantRef(agencyId: string): Promise<string> {
  // On ne considère QUE les références au format 4 chiffres. Le bornage
  // lexicographique "0000".."9999" exclut d'elles-mêmes les anciennes
  // références longues (ex. "LOC-…" : 'L' > '9'), et comme toutes les
  // chaînes retenues font exactement 4 caractères, le tri décroissant
  // coïncide avec l'ordre numérique.
  const { data, error } = await supabase!
    .from("tenants")
    .select("ref")
    .eq("agency_id", agencyId)
    .filter("ref", "match", "^[0-9]{4}$")
    .order("ref", { ascending: false })
    .limit(1);

  if (error) throw error;

  return getNextTenantRef((data || []).map((row: { ref?: string }) => row.ref));
}

// Violation de contrainte d'unicité PostgreSQL (SQLSTATE 23505).
function isUniqueViolation(error: any): boolean {
  return error?.code === "23505";
}

export async function saveTenantToDb(
  tenant: Partial<Tenant>,
  agencyId: string,
): Promise<{ success: boolean; data?: Tenant; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    const localTenants = loadLocalCollection<Tenant[]>("tenants", []);
    const localTenant = localTenants.find((entry) => entry.id === tenant.id);
    if (localTenant || tenant.ref) {
      return {
        success: true,
        data: {
          ...localTenant,
          ...tenant,
          ref: tenant.ref || localTenant?.ref || "",
        } as Tenant,
      };
    }

    return {
      success: true,
      data: {
        ...tenant,
        id: tenant.id || crypto.randomUUID(),
        ref: getNextTenantRef(localTenants.map((entry) => entry.ref)),
      } as Tenant,
    };
  }
  try {
    const exists = tenant.id
      ? await recordExists("tenants", tenant.id, agencyId)
      : false;

    if (exists && tenant.id) {
      // Pour une modification, on ne remplace pas les données existantes par des valeurs vides
      const updateData: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };
      if (tenant.nom !== undefined) updateData.nom = tenant.nom;
      if (tenant.prenom !== undefined) updateData.prenom = tenant.prenom;
      if (tenant.telephone !== undefined)
        updateData.telephone = tenant.telephone;
      if (tenant.email !== undefined) updateData.email = tenant.email;
      if (tenant.cni !== undefined) updateData.cni = tenant.cni;
      if (tenant.typePiece !== undefined)
        updateData.type_piece = tenant.typePiece;
      if (tenant.dateDelivrancePiece !== undefined)
        updateData.date_delivrance_piece = tenant.dateDelivrancePiece || null;
      if (tenant.fonction !== undefined || tenant.profession !== undefined)
        updateData.fonction = tenant.fonction ?? tenant.profession ?? "";
      if (tenant.employeur !== undefined)
        updateData.employeur = tenant.employeur;
      if (tenant.revenuMensuel !== undefined)
        updateData.revenu_mensuel = tenant.revenuMensuel;
      if (tenant.statut !== undefined) updateData.statut = tenant.statut;
      if (tenant.scoreSolvabilite !== undefined)
        updateData.score_solvabilite = tenant.scoreSolvabilite;
      if (tenant.bienId !== undefined)
        updateData.bien_id = tenant.bienId || null;
      if (tenant.proprietaireId !== undefined)
        updateData.proprietaire_id = tenant.proprietaireId || null;
      if (tenant.dateEntree !== undefined)
        updateData.date_entree = tenant.dateEntree;
      if (tenant.dateSortie !== undefined)
        updateData.date_sortie = tenant.dateSortie || null;
      if (tenant.loyerMensuel !== undefined)
        updateData.loyer_mensuel = tenant.loyerMensuel;
      if (tenant.arrieresCumules !== undefined)
        updateData.arrieres_cumules = tenant.arrieresCumules;
      if (tenant.joursRetard !== undefined)
        updateData.jours_retard = tenant.joursRetard;
      if (tenant.observations !== undefined)
        updateData.observations = tenant.observations;

      const { data, error } = await supabase
        .from("tenants")
        .update(updateData)
        .eq("id", tenant.id)
        .eq("agency_id", agencyId)
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapTenantFromDb(data) };
    } else {
      // CRÉATION : tous les parcours utilisent ce générateur commun.
      // Toute référence fournie par l'appelant est ignorée; l'unicité
      // finale est garantie par la contrainte de l'agence en base.
      let lastUniqueError: any = null;

      for (let attempt = 0; attempt < TENANT_REF_MAX_ATTEMPTS; attempt++) {
        const record = {
          id: tenant.id || crypto.randomUUID(),
          agency_id: agencyId,
          ref: await generateNextTenantRef(agencyId),
          nom: tenant.nom,
          prenom: tenant.prenom,
          telephone: tenant.telephone,
          email: tenant.email,
          cni: tenant.cni || "",
          type_piece: tenant.typePiece || "CNI",
          date_delivrance_piece: tenant.dateDelivrancePiece || null,
          fonction: tenant.fonction || tenant.profession || "",
          employeur: tenant.employeur || "",
          revenu_mensuel: tenant.revenuMensuel || 0,
          statut: tenant.statut || "À jour",
          score_solvabilite: tenant.scoreSolvabilite || 85,
          bien_id: tenant.bienId || null,
          proprietaire_id: tenant.proprietaireId || null,
          date_entree:
            tenant.dateEntree || new Date().toISOString().split("T")[0],
          date_sortie: tenant.dateSortie || null,
          loyer_mensuel: tenant.loyerMensuel || 0,
          arrieres_cumules: tenant.arrieresCumules || 0,
          jours_retard: tenant.joursRetard || 0,
          observations: tenant.observations || "",
        };

        const { data, error } = await supabase
          .from("tenants")
          .insert([record])
          .select()
          .single();

        if (!error) return { success: true, data: mapTenantFromDb(data) };

        // Conflit d'unicité (uq_tenant_ref_agency) : un autre utilisateur
        // a attribué cette référence entre la lecture et l'écriture. On
        // relit la base et on réessaie avec la suivante.
        if (!isUniqueViolation(error)) throw error;
        lastUniqueError = error;
      }

      throw (
        lastUniqueError ||
        new Error("Impossible d'attribuer une référence locataire.")
      );
    }
  } catch (err: any) {
    return { success: false, error: err.message || "Impossible." };
  }
}

// -----------------------------------------------------------
// CRUD : CONTRACTS
// -----------------------------------------------------------
export async function saveContractToDb(
  contract: Partial<LeaseContract>,
  agencyId: string,
): Promise<{ success: boolean; data?: LeaseContract; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: contract as LeaseContract };
  try {
    // ============================================================
    // MONTANTS D'ENTRÉE : on enregistre la valeur RÉELLELEMENT
    // présente dans le contrat. On ne remplace JAMAIS un montant
    // d'entrée par le loyer contractuel (bug historique : la caution
    // et l'avance de loyer étaient écrasées par `loyerBase`).
    // Une valeur absente ou nulle reste absente/nulle (0 = valeur
    // par défaut de la colonne), elle n'est jamais devinée.
    // ============================================================
    const amount = (v: unknown): number => {
      const n = Number(v ?? 0);
      return Number.isFinite(n) ? n : 0;
    };

    const loyerContractuel = amount(contract.loyerBase);

    // La caution réellement convenue (le wizard renseigne `cautionLoyer`
    // ET `montantCaution` avec le montant de caution saisi).
    const cautionReelle = amount(
      contract.cautionLoyer ?? contract.montantCaution,
    );
    const montantCautionReel = amount(
      contract.montantCaution ?? contract.cautionLoyer,
    );

    const record = {
      agency_id: agencyId,
      ref: contract.ref || `BAIL-${Date.now()}`,
      type_contrat: contract.typeContrat || "Habitation",
      locataire_id: contract.locataireId,
      bien_id: contract.bienId,
      proprietaire_id: contract.proprietaireId,
      loyer_base: loyerContractuel,
      avance_loyer: amount(contract.avanceLoyer),
      charges: contract.charges || 0,
      caution_loyer: cautionReelle,
      montant_caution: montantCautionReel,
      caution_eau: amount(contract.cautionEau),
      caution_electricite: amount(contract.cautionElectricite),
      frais_adhesion: amount(contract.fraisAdhesion),
      date_debut: contract.dateDebut,
      date_fin: contract.dateFin,
      type_reglement: contract.typeReglement || "Mensuel",
      jour_echeance: contract.jourEcheance ?? 5,
      statut: contract.statut || "En cours",
      created_by_id: contract.createdById || null,
      created_by_nom: contract.createdByNom || null,
      created_by_role: contract.createdByRole || null,
    };
    const exists = contract.id
      ? await recordExists("contracts", contract.id, agencyId)
      : false;
    if (exists) {
      const { data, error } = await supabase
        .from("contracts")
        .update(record)
        .eq("id", contract.id)
        .eq("agency_id", agencyId)
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapContractFromDb(data) };
    } else {
      const { data, error } = await supabase
        .from("contracts")
        .insert([record])
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapContractFromDb(data) };
    }
  } catch (err: any) {
    return { success: false, error: err.message || "Impossible." };
  }
}

// -----------------------------------------------------------
// CRUD : PAYMENTS
// -----------------------------------------------------------
export async function savePaymentToDb(
  payment: Partial<Payment>,
  agencyId: string,
  authorId?: string,
  chargeIds: string[] = [],
): Promise<{ success: boolean; data?: Payment; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: payment as Payment };
  try {
    const paymentId = payment.id || crypto.randomUUID();
    const record = {
      id: paymentId,
      agency_id: agencyId,
      ref: payment.ref || createDocumentNumber(undefined, "PAY-"),
      quittance_numero:
        payment.quittanceNumero || createDocumentNumber(undefined, "QUI-"),
      locataire_id: payment.locataireId || null,
      bien_id: payment.bienId || null,
      locataire_nom: payment.locataireNom || null,
      bien_nom: payment.bienNom || null,
      proprietaire_id: payment.proprietaireId || null,
      periode: payment.periode,
      loyer_base: payment.loyerBase,
      charges: payment.charges || 0,
      charges_eau: payment.chargesEau || 0,
      charges_electricite: payment.chargesElectricite || 0,
      charges_nettoyage: payment.chargesNettoyage || 0,
      tva: payment.tva || 0,
      tom: payment.tom || 0,
      penalites: payment.penalites || 0,
      montant_total: payment.montantTotal,
      montant_paye: payment.montantPaye,
      montant_versement: payment.montantVersement ?? null,
      montant_restant: payment.montantRestant || 0,
      statut: payment.statut || "Payé",
      mode_paiement: payment.modePaiement,
      moyen_paiement_code: payment.moyenPaiementCode || "ESPECES",
      verification_statut: payment.verificationStatut || "valide",
      reference_transaction: payment.referenceTransaction || null,
      proof_url: payment.justificatifUrl || null,
      date_paiement: payment.datePaiement || getLocalDateString(),
      date_echeance: payment.dateEcheance || getLocalDateString(),
      recu_par: payment.recuPar || "Service G?rance",
      caissier_id: authorId || null,
      observation: payment.observation || "",
      created_by_id: payment.createdById || null,
      created_by_nom: payment.createdByNom || null,
      created_by_role: payment.createdByRole || null,
      type_recu: payment.typeRecu || "QUITTANCE",
      reference_paiement_initial: payment.referencePaiementInitial || null,
      montant_initial_du: payment.montantInitialDu || 0,
      parent_payment_id: payment.parentPaymentId || null,
      detail_total_du: payment.detailTotalDu || null,
      periode_normalisee: payment.periodeNormalisee || payment.periode || null,
    };
    if (chargeIds.length > 0) {
      const { data, error } = await supabase.rpc(
        "record_payment_with_tenant_charges",
        {
          p_payment: record,
          p_agency_id: agencyId,
          p_charge_ids: chargeIds,
        },
      );
      if (error) throw error;
      return { success: true, data: mapPaymentFromDb(data) };
    }

    const exists = payment.id
      ? await recordExists("payments", payment.id, agencyId)
      : false;
    if (exists) {
      const { data, error } = await supabase
        .from("payments")
        .update(record)
        .eq("id", payment.id)
        .eq("agency_id", agencyId)
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: data as unknown as Payment };
    } else {
      const { data, error } = await supabase
        .from("payments")
        .insert([record])
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: data as unknown as Payment };
    }
  } catch (err: any) {
    if (err?.code === "23505") {
      const constraint = err?.constraint || "contrainte inconnue";

      const error =
        constraint === "uq_payment_tenant_period_blocking"
          ? "Un autre paiement est réellement en attente de validation pour cette période."
          : `Erreur d'unicité (${constraint}) : ${
              err?.message || "référence ou identifiant déjà utilisé."
            }`;

      console.error("[savePaymentToDb] Erreur 23505 :", {
        constraint: err?.constraint,
        details: err?.details,
        message: err?.message,
      });

      return { success: false, error };
    }
    return { success: false, error: err.message || "Impossible." };
  }
}

export async function validatePendingPaymentInDb(
  paymentId: string,
  agencyId: string,
  validatedBy: string,
): Promise<{ success: boolean; data?: Payment; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { success: true };
  try {
    const { data, error } = await supabase.rpc(
      "validate_pending_payment_with_charges",
      {
        p_payment_id: paymentId,
        p_agency_id: agencyId,
        p_validated_by: validatedBy,
      },
    );
    if (error) throw error;
    return { success: true, data: mapPaymentFromDb(data) };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function rejectPendingPaymentInDb(
  paymentId: string,
  agencyId: string,
  motif?: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { success: true };
  try {
    const { error } = await supabase.rpc(
      "reject_pending_payment_with_charges",
      {
        p_payment_id: paymentId,
        p_agency_id: agencyId,
        p_motif: motif || "Paiement rejeté",
      },
    );
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// CRUD : CASH
// -----------------------------------------------------------
export async function saveCashMovementToDb(
  movement: Partial<CashMovement>,
  agencyId: string,
  authorId?: string,
): Promise<{ success: boolean; data?: CashMovement; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      error:
        "Supabase n'est pas configuré; le mouvement n'a pas été sauvegardé.",
    };
  }
  try {
    const reference =
      movement.reference ||
      movement.ref ||
      (movement.id ? `CSH-${movement.id}` : `CSH-${crypto.randomUUID()}`);
    const record = {
      agency_id: agencyId,
      reference,
      type: movement.type,
      montant: movement.montant,
      description:
        movement.libelle || movement.description || "Mouvement de caisse",
      categorie: movement.categorie || "AUTRE",
      moyen_paiement_code: movement.moyenPaiementCode || "ESPECES",
      user_id: authorId || movement.auteurId || movement.createdById || null,
      user_nom:
        movement.userNom ||
        movement.auteurNom ||
        movement.createdByNom ||
        "Caissier",
      beneficiaire: movement.beneficiaire || null,
      justificatif_ref: movement.justificatifRef || null,
      paiement_id: movement.paiementId || null,
      date_operation:
        movement.dateHeure ||
        movement.dateOperation ||
        new Date().toISOString(),
      statut: movement.statut || "Validé",
    };
    const { data, error } = await supabase
      .from("cash_movements")
      .insert([record])
      .select()
      .single();
    if (error?.code === "23505") {
      const { data: existing, error: lookupError } = await supabase
        .from("cash_movements")
        .select("*")
        .eq("agency_id", agencyId)
        .eq("reference", reference)
        .maybeSingle();
      if (lookupError) throw lookupError;
      const sameOperation =
        existing &&
        existing.type === record.type &&
        Number(existing.montant) === Number(record.montant) &&
        existing.description === record.description &&
        existing.categorie === record.categorie &&
        existing.moyen_paiement_code === record.moyen_paiement_code &&
        existing.user_id === record.user_id &&
        existing.beneficiaire === record.beneficiaire &&
        existing.justificatif_ref === record.justificatif_ref &&
        existing.paiement_id === record.paiement_id &&
        Number.isFinite(new Date(existing.date_operation).getTime()) &&
        new Date(existing.date_operation).getTime() ===
          new Date(record.date_operation).getTime() &&
        existing.statut === record.statut;
      if (!sameOperation) throw error;
      return { success: true, data: mapCashMovementFromDb(existing) };
    }
    if (error) throw error;
    if (!data)
      throw new Error("Supabase n'a retourné aucun mouvement enregistré.");
    return { success: true, data: mapCashMovementFromDb(data) };
  } catch (err: any) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Impossible d'enregistrer le mouvement de caisse.",
    };
  }
}

export async function saveCashClosingToDb(
  closing: Partial<CashClosing>,
  agencyId: string,
  caissierId: string,
  caissierNom: string,
): Promise<{ success: boolean; data?: CashClosing; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: closing as CashClosing };
  try {
    const record = {
      agency_id: agencyId,
      reference: `CLO-${Date.now()}`,
      date_cloture:
        closing.dateCloture || new Date().toISOString().split("T")[0],
      caissier_id: caissierId,
      caissier_nom: caissierNom,
      solde_initial: closing.soldeInitial || 0,
      total_entrees_especes: closing.totalEntreesEspeces || 0,
      total_sorties_especes: closing.totalSortiesEspeces || 0,
      solde_theorique: closing.soldeTheorique || 0,
      solde_reel: closing.soldeReel || 0,
      ecart: closing.ecart || 0,
      details_comptage: closing.detailsComptage || {},
      observations: closing.observations || "",
      statut: closing.statut || "Valid? par Responsable",
    };
    const { data, error } = await supabase
      .from("cash_closings")
      .insert([record])
      .select()
      .single();
    if (error) throw error;
    return { success: true, data: data as unknown as CashClosing };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// CRUD : MAINTENANCE
// -----------------------------------------------------------
export async function saveMaintenanceToDb(
  ticket: Partial<MaintenanceTicket>,
  agencyId: string,
): Promise<{ success: boolean; data?: MaintenanceTicket; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: ticket as MaintenanceTicket };
  try {
    const record: any = {
      agency_id: agencyId,
      bien_id: ticket.bienId,
      bien_nom: ticket.bienNom,
      proprietaire_id: ticket.proprietaireId || null,
      proprietaire_nom: ticket.proprietaireNom || null,
      locataire_id: ticket.locataireId || null,
      locataire_nom: ticket.locataireNom || "",
      titre: ticket.titre || "Signalement incident",
      description: ticket.description || "",
      priorite: ticket.priorite || "Moyenne",
      statut: ticket.statut || "Signal?",
      statut_reglement: ticket.statutReglement || "Non r?gl?",
      mode_reglement: ticket.modeReglement || null,
      date_reglement: ticket.dateReglement || null,
      facture_artisan_ref: ticket.factureArtisanRef || null,
      regle_par_caisse: ticket.regleParCaisse || false,
      caisse_mouvement_id: ticket.caisseMouvementId || null,
      observations_reglement: ticket.observationsReglement || null,
      imputable_a: ticket.imputableA || "Propri?taire",
      cout_estime: ticket.coutEstime || 0,
      cout_reel: ticket.coutReel || 0,
      date_signalement:
        ticket.dateSignalement || new Date().toISOString().split("T")[0],
      date_intervention: ticket.dateIntervention || null,
      date_resolution: ticket.dateResolution || null,
      prestataire: ticket.prestataire || null,
      artisan_nom: ticket.artisanNom || null,
      created_by_id: ticket.createdById || null,
      created_by_nom: ticket.createdByNom || null,
      created_by_role: ticket.createdByRole || null,
      updated_at: new Date().toISOString(),
    };
    if (ticket.ref) record.ref = ticket.ref;
    const exists = ticket.id
      ? await recordExists("maintenance_tickets", ticket.id, agencyId)
      : false;
    if (exists) {
      const { data, error } = await supabase
        .from("maintenance_tickets")
        .update(record)
        .eq("id", ticket.id)
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapMaintenanceFromDb(data) };
    } else {
      if (!record.ref) record.ref = `TRV-${Date.now().toString().slice(-6)}`;
      const { data, error } = await supabase
        .from("maintenance_tickets")
        .insert([record])
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapMaintenanceFromDb(data) };
    }
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// CRUD : INSPECTIONS
// -----------------------------------------------------------
export async function saveInspectionToDb(
  insp: Partial<Inspection>,
  agencyId: string,
): Promise<{ success: boolean; data?: Inspection; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: insp as Inspection };
  try {
    const record = {
      agency_id: agencyId,
      ref: insp.ref || `EDL-${Date.now()}`,
      bien_id: insp.bienId,
      locataire_id: insp.locataireId,
      type: insp.type || "Entr?e",
      date_inspection: insp.date || new Date().toISOString().split("T")[0],
      clefs_remises: 3,
      agent_nom: insp.agentNom || insp.inspecteurNom || "Agent FITAL-IMMO",
      elements: insp.elements || [],
      total_degats: insp.coutDegradations || 0,
      retenue_caution: insp.retenueCaution || 0,
      montant_restitue_caution: insp.montantRestitueCaution || 0,
      statut: insp.statut || "Valid?",
      commentaires_generaux: insp.commentairesGeneraux || insp.remarques || "",
      created_by_id: insp.createdById || null,
      created_by_nom: insp.createdByNom || null,
      created_by_role: insp.createdByRole || null,
    };
    const exists = insp.id
      ? await recordExists("property_inspections", insp.id, agencyId)
      : false;
    if (exists) {
      const { data, error } = await supabase
        .from("property_inspections")
        .update(record)
        .eq("id", insp.id)
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapInspectionFromDb(data) };
    } else {
      const { data, error } = await supabase
        .from("property_inspections")
        .insert([record])
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapInspectionFromDb(data) };
    }
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// CRUD : DISBURSEMENTS
// -----------------------------------------------------------
export async function saveDisbursementToDb(
  disb: Partial<OwnerDisbursement>,
  agencyId: string,
): Promise<{ success: boolean; data?: OwnerDisbursement; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      error: "Supabase n'est pas configuré. Reversement non enregistré.",
    };
  }
  try {
    const record = {
      agency_id: agencyId,
      ref: disb.ref || `REV-${Date.now()}`,
      proprietaire_id: disb.proprietaireId,
      periode: disb.periode || "Ce mois",
      loyers_bruts_recouvres: disb.loyersBruts || disb.montantBrut || 0,
      taux_commission: disb.tauxCommission || 10,
      montant_commission: disb.commissionAgence || 0,
      tva_commission: disb.retenueTVA || disb.tvaCommission || 0,
      charges_deduites: disb.depensesDeduites || 0,
      net_a_reverser: disb.montantNetPaye || disb.montantNet || 0,
      mode_reglement: disb.modeReglement || disb.modeReversement || "Virement",
      date_versement:
        disb.dateReglement ||
        disb.dateReversement ||
        new Date().toISOString().split("T")[0],
      statut: disb.statut || "Effectué",
      created_by_id: disb.createdById || null,
      created_by_nom: disb.createdByNom || null,
      created_by_role: disb.createdByRole || null,
    };
    const exists = disb.id
      ? await recordExists("disbursements", disb.id, agencyId)
      : false;
    if (exists) {
      const { data, error } = await supabase
        .from("disbursements")
        .update(record)
        .eq("id", disb.id)
        .eq("agency_id", agencyId)
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapDisbursementFromDb(data) };
    } else {
      const { data, error } = await supabase
        .from("disbursements")
        .insert([record])
        .select()
        .single();
      if (error) throw error;
      return { success: true, data: mapDisbursementFromDb(data) };
    }
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// CRUD : INVOICES
// -----------------------------------------------------------
export async function saveInvoiceToDb(
  inv: Partial<Invoice>,
  agencyId: string,
): Promise<{ success: boolean; data?: Invoice; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: inv as Invoice };
  try {
    const record = {
      id: inv.id || crypto.randomUUID(),
      agency_id: agencyId,
      ref: inv.ref || inv.numero || `FAC-${Date.now()}`,
      type: inv.type || "Frais de dossier",
      nature_travaux: inv.natureTravaux || null,
      materiels: inv.materiels || [],
      main_oeuvre: inv.mainOeuvre || 0,
      prestataire_nom: inv.prestataireNom || null,
      prestataire_contact: inv.prestataireContact || null,
      decaisser_sur_proprietaire: inv.decaisserSurProprietaire || false,
      statut_decaissement: inv.statutDecaissement || null,
      proprietaire_id: inv.proprietaireId || null,
      proprietaire_nom: inv.proprietaireNom || null,
      locataire_id: inv.locataireId || null,
      locataire_nom: inv.locataireNom || null,
      bien_id: inv.bienId || null,
      bien_nom: inv.bienNom || null,
      date_facture: inv.dateFacture || new Date().toISOString().split("T")[0],
      date_echeance:
        inv.dateEcheance ||
        new Date(Date.now() + 15 * 86400000).toISOString().split("T")[0],
      sous_total: inv.sousTotal || inv.montantTotal || 0,
      taxes: inv.taxes || 0,
      total: inv.total || inv.montantTotal || 0,
      statut: inv.statut || "?mise",
      lignes: inv.lignes || [],
      created_by_id: inv.createdById || null,
      created_by_nom: inv.createdByNom || null,
      created_by_role: inv.createdByRole || null,
    };
    const { data, error } = await supabase
      .from("invoices")
      .upsert(record, { onConflict: "id" })
      .select()
      .single();
    if (error) throw error;
    return { success: true, data: mapInvoiceFromDb(data) };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// CRUD : REMINDERS
// -----------------------------------------------------------
export async function saveReminderToDb(
  rem: Partial<TenantReminder>,
  agencyId: string,
): Promise<{ success: boolean; data?: TenantReminder; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: true, data: rem as TenantReminder };
  try {
    const record = {
      agency_id: agencyId,
      locataire_id: rem.locataireId,
      locataire_nom: rem.locataireNom,
      telephone: rem.telephone,
      montant_du: rem.montantDu,
      jours_retard: rem.joursRetard,
      date_envoi: rem.dateEnvoi,
      canal: rem.canal,
      niveau: rem.niveau || "Niveau 1",
      message: rem.message,
      statut: rem.statut,
    };
    const { data, error } = await supabase
      .from("tenant_reminders")
      .insert([record])
      .select()
      .single();
    if (error) throw error;
    return { success: true, data: mapReminderFromDb(data) };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// CRUD : SETTINGS
// -----------------------------------------------------------
export async function saveSettingsToDb(
  settings: AgencySettings,
  agencyId?: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase || !agencyId) return { success: true };
  try {
    const record = {
      agency_id: agencyId,
      nom_agence: settings.nomAgence,
      slogan: settings.slogan,
      telephone: settings.telephone,
      email: settings.email,
      adresse: settings.adresse,
      ville: settings.ville,
      pays: settings.pays,
      ninea: settings.ninea,
      devise: settings.devise,
      taux_gerance_defaut: settings.tauxGeranceDefaut,
      penalite_defaut: settings.penaliteDefaut,
      tva_taux: settings.tvaTaux,
      prefix_facture: settings.prefixFacture,
      prefix_quittance: settings.prefixQuittance,
      prefix_paiement: settings.prefixPaiement,
      prefix_contrat: settings.prefixContrat,
      prefix_bon_caisse: settings.prefixBonCaisse,
      wave_numero: settings.waveNumero || null,
      orange_money_code: settings.orangeMoneyCode || null,
      whatsapp_business: settings.whatsappBusiness || null,
      standard_telephone: settings.standardTelephone || null,
      logo_url: settings.logoUrl || null,
      primary_color: settings.primaryColor || null,
      website: settings.website || null,
      wave_enabled: settings.waveEnabled || false,
      orange_money_enabled: settings.orangeMoneyEnabled || false,
      paydunya_mode: settings.paydunyaMode || "test",
      paydunya_enabled: settings.paydunyaEnabled || false,
      payments_enabled: settings.paymentsEnabled || false,
      payments_provider: settings.paymentsProvider || "NONE",
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase
      .from("agency_settings")
      .upsert(record, { onConflict: "agency_id" });
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function savePaymentMethodToDb(
  method: PaymentMethodConfig,
  agencyId?: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { success: true };
  try {
    const { error } = await supabase
      .from("payment_methods_config")
      .upsert({ agency_id: agencyId || null, ...method });
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function saveUserToDb(
  user: UserAccount,
  agencyId?: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { success: true };
  if (!user.id || user.id.startsWith("user-") || user.id.startsWith("usr-")) {
    return { success: false, error: "Compte local uniquement." };
  }
  try {
    const { error } = await supabase.from("profiles").upsert({
      id: user.id,
      agency_id: agencyId || user.agencyId || null,
      email: user.email,
      nom: user.nom,
      prenom: user.prenom,
      telephone: user.telephone,
      role: user.role,
      statut: user.statut,
      permissions: user.permissions,
      avatar_url: user.avatar,
      proprietaire_id: user.proprietaireId || null,
      locataire_id: user.locataireId || null,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// STORAGE
// -----------------------------------------------------------
export async function uploadFileToSupabaseStorage(
  bucket:
    | "agency-logos"
    | "property-images"
    | "documents"
    | "payment-proofs"
    | "avatars",
  filePath: string,
  file: File,
): Promise<{ success: boolean; url?: string; error?: string }> {
  if (!isSupabaseConfigured || !supabase)
    return { success: false, error: "Supabase Storage non configur?." };
  try {
    const { data, error } = await supabase.storage
      .from(bucket)
      .upload(filePath, file, { cacheControl: "3600", upsert: true });
    if (error) throw error;
    const { data: publicUrlData } = supabase.storage
      .from(bucket)
      .getPublicUrl(data.path);
    return { success: true, url: publicUrlData.publicUrl };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// AUTH
// -----------------------------------------------------------
export async function changeUserPassword(
  newPassword: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { success: true };
  try {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function signOutSession(): Promise<void> {
  // 1. Deconnexion Supabase
  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.error("Erreur signOut:", err);
    }
  }

  // 2. Purger TOUT le localStorage (isolation des agences)
  try {
    // Supprimer TOUTES les cles fital_immo_*
    Object.keys(localStorage)
      .filter((k) => k.startsWith("fital_immo_"))
      .forEach((k) => localStorage.removeItem(k));

    // Supprimer les cles specifiques
    localStorage.removeItem("fital_immo_session");
    localStorage.removeItem("fital_immo_user");
    localStorage.removeItem("fital_immo_current_user");
    localStorage.removeItem("fital_immo_settings");
    localStorage.removeItem("fital_immo_agency");
  } catch (err) {
    console.warn("Erreur purge localStorage:", err);
  }

  // 3. Purger sessionStorage
  try {
    sessionStorage.clear();
  } catch (err) {
    console.warn("Erreur purge sessionStorage:", err);
  }
}

export async function getAuthSession() {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      console.warn("Erreur getSession:", error);
      return null;
    }
    return data.session;
  } catch (err) {
    console.warn("Erreur session:", err);
    return null;
  }
}

export async function softDeleteRecord(
  table: "properties" | "owners" | "tenants" | "contracts" | "invoices",
  id: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) return { success: true };
  try {
    const { error } = await supabase
      .from(table)
      .update({ statut: "Archivé" })
      .eq("id", id);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// AGENCES
// -----------------------------------------------------------
export async function getOrCreateDefaultAgency(): Promise<Agency | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const { data: existing } = await supabase
      .from("agencies")
      .select("*")
      .eq("slug", "fital-immo")
      .maybeSingle();
    if (existing) {
      persistCollection("agency", existing as unknown as Agency);
      return existing as unknown as Agency;
    }
    const { data: created, error: insertError } = await supabase
      .from("agencies")
      .insert([
        {
          name: defaultSettings.nomAgence,
          slug: "fital-immo",
          email: defaultSettings.email,
          phone: defaultSettings.telephone,
          address: defaultSettings.adresse,
          city: defaultSettings.ville,
          country: defaultSettings.pays,
          ninea: defaultSettings.ninea,
          status: "active",
        },
      ])
      .select()
      .single();
    if (insertError) {
      const { data: retry } = await supabase
        .from("agencies")
        .select("*")
        .limit(1)
        .maybeSingle();
      if (retry) {
        persistCollection("agency", retry as unknown as Agency);
        return retry as unknown as Agency;
      }
      return null;
    }
    persistCollection("agency", created as unknown as Agency);
    return created as unknown as Agency;
  } catch (err) {
    return null;
  }
}

export async function bootstrapAdminProfile(
  authUserId: string,
  email: string,
  overrides?: Partial<
    Pick<UserAccount, "nom" | "prenom" | "telephone" | "role">
  >,
): Promise<UserAccount | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const agency = await getOrCreateDefaultAgency();
  if (!agency) return null;
  const profileRecord = {
    id: authUserId,
    agency_id: agency.id,
    email: email.trim().toLowerCase(),
    nom: overrides?.nom || "ADMINISTRATEUR",
    prenom: overrides?.prenom || "FITAL",
    telephone: overrides?.telephone || defaultSettings.telephone,
    role: (overrides?.role || "ADMIN") as UserRole,
    statut: "actif" as const,
    permissions: ["*"],
  };
  const { error } = await supabase.from("profiles").insert([profileRecord]);
  if (error) {
    console.warn("bootstrapAdminProfile:", error);
    return null;
  }
  return {
    id: authUserId,
    agencyId: agency.id,
    email: profileRecord.email,
    nom: profileRecord.nom,
    prenom: profileRecord.prenom,
    telephone: profileRecord.telephone,
    role: profileRecord.role,
    statut: "actif",
    permissions: ["*"],
    organisation: agency.name,
    createdAt: new Date().toISOString(),
    derniereConnexion: " l'instant",
  };
}

// -----------------------------------------------------------
// CREATE USER
// -----------------------------------------------------------
export interface CreateUserAccountParams {
  email: string;
  password: string;
  nom: string;
  prenom: string;
  telephone: string;
  role: UserRole;
  agencyId: string;
  permissions?: string[];
  proprietaireId?: string;
  locataireId?: string;
  organisation?: string;
  avatar?: string;
}

export async function createUserAccountInSupabase(
  params: CreateUserAccountParams,
): Promise<{ success: boolean; user?: UserAccount; error?: string }> {
  if (!isSupabaseConfigured || !supabase || !supabaseUrl || !supabaseAnonKey) {
    return { success: false, error: "Supabase non configur?." };
  }
  const cleanEmail = params.email.trim().toLowerCase();
  const ephemeralClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  try {
    const { data: signUpData, error: signUpError } =
      await ephemeralClient.auth.signUp({
        email: cleanEmail,
        password: params.password,
        options: {
          data: { nom: params.nom, prenom: params.prenom, role: params.role },
        },
      });
    if (signUpError) {
      if (signUpError.message?.toLowerCase().includes("already registered")) {
        return { success: false, error: "Cet email est d?j?? enregistr?." };
      }
      return { success: false, error: signUpError.message };
    }
    const authUser = signUpData.user;
    if (!authUser?.id)
      return { success: false, error: "Confirmation email requise." };
    const { error: profileError } = await supabase.from("profiles").insert([
      {
        id: authUser.id,
        agency_id: params.agencyId,
        email: cleanEmail,
        nom: params.nom.toUpperCase(),
        prenom: params.prenom,
        telephone: params.telephone,
        role: params.role,
        statut: "actif",
        permissions: params.permissions || [],
        proprietaire_id: params.proprietaireId || null,
        locataire_id: params.locataireId || null,
        avatar_url: params.avatar || null,
      },
    ]);
    if (profileError)
      return {
        success: false,
        error: `Profil refus? : ${profileError.message}.`,
      };
    const userAccount: UserAccount = {
      id: authUser.id,
      agencyId: params.agencyId,
      email: cleanEmail,
      nom: params.nom.toUpperCase(),
      prenom: params.prenom,
      telephone: params.telephone,
      role: params.role,
      statut: "actif",
      permissions: params.permissions || [],
      proprietaireId: params.proprietaireId,
      locataireId: params.locataireId,
      organisation: params.organisation || "",
      avatar: params.avatar,
      createdAt: new Date().toISOString(),
      derniereConnexion: "Jamais connect?",
    };
    return { success: true, user: userAccount };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erreur inconnue." };
  }
}

export async function fetchAgencyUsers(
  agencyId?: string,
): Promise<UserAccount[]> {
  if (!isSupabaseConfigured || !supabase || !agencyId) return [];
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("agency_id", agencyId)
      .order("created_at", { ascending: false });
    if (error || !data) return [];
    return data.map((p: any) => ({
      id: p.id,
      agencyId: p.agency_id,
      email: p.email,
      nom: p.nom,
      prenom: p.prenom,
      telephone: p.telephone,
      role: p.role,
      statut: p.statut,
      permissions: p.permissions || [],
      avatar: p.avatar_url,
      proprietaireId: p.proprietaire_id,
      locataireId: p.locataire_id,
      derniereConnexion: p.derniere_connexion,
      organisation: p.agencies?.name || "",
      createdAt: p.created_at,
      updatedAt: p.updated_at,
      initiales:
        p.initiales ||
        (p.prenom && p.nom
          ? `${p.prenom.trim()[0]}${p.nom.trim()[0]}`.toUpperCase()
          : undefined),
      signatureUrl: p.signature_url,
      fonction: p.fonction,
    }));
  } catch (err) {
    return [];
  }
}

// -----------------------------------------------------------
// RESTAURATION
// -----------------------------------------------------------
export async function restoreAllData(
  backup: any,
): Promise<{ success: boolean; count?: number; error?: string }> {
  if (!supabase) return { success: false, error: "Supabase non configur?." };
  try {
    const agencyId =
      backup?.agencies?.[0]?.id ||
      backup?.users?.[0]?.agencyId ||
      "a592861a-68b0-4469-94ee-751f1f2863b7";
    let totalCount = 0;
    const upsertTable = async (tableName: string, data: any[]) => {
      if (!data || data.length === 0) return;
      const cleaned = data.map((item) => ({
        ...item,
        agency_id: item.agency_id || item.agencyId || agencyId,
        updated_at: new Date().toISOString(),
      }));
      const { error } = await supabase
        .from(tableName)
        .upsert(cleaned, { onConflict: "id" });
      if (error) throw new Error(`${tableName} : ${error.message}`);
      totalCount += cleaned.length;
    };
    if (backup.users) await upsertTable("profiles", backup.users);
    if (backup.owners) await upsertTable("owners", backup.owners);
    if (backup.buildings) await upsertTable("buildings", backup.buildings);
    if (backup.units) await upsertTable("units", backup.units);
    if (backup.properties) await upsertTable("properties", backup.properties);
    if (backup.tenants) await upsertTable("tenants", backup.tenants);
    if (backup.contracts) await upsertTable("contracts", backup.contracts);
    if (backup.payments) await upsertTable("payments", backup.payments);
    if (backup.invoices) await upsertTable("invoices", backup.invoices);
    if (backup.bulletins)
      await upsertTable("bulletin_versements", backup.bulletins);
    if (backup.ownerDeductions)
      await upsertTable("owner_deductions", backup.ownerDeductions);
    if (backup.ownerCharges)
      await upsertTable("owner_charges", backup.ownerCharges);
    if (backup.disbursements)
      await upsertTable("disbursements", backup.disbursements);
    if (backup.cashMovements)
      await upsertTable("cash_movements", backup.cashMovements);
    if (backup.cashClosings)
      await upsertTable("cash_closings", backup.cashClosings);
    if (backup.inspections)
      await upsertTable("property_inspections", backup.inspections);
    if (backup.maintenance)
      await upsertTable("maintenance_tickets", backup.maintenance);
    if (backup.reminders)
      await upsertTable("tenant_reminders", backup.reminders);
    if (backup.penalties) await upsertTable("penalties", backup.penalties);
    if (backup.notifications)
      await upsertTable("notifications", backup.notifications);
    if (backup.archives) await upsertTable("archives", backup.archives);
    if (backup.activityLogs)
      await upsertTable("activity_logs", backup.activityLogs);
    if (backup.auditLogs) await upsertTable("audit_logs", backup.auditLogs);
    if (backup.paymentMethods)
      await upsertTable("payment_methods_config", backup.paymentMethods);
    if (backup.settings) {
      const { error } = await supabase
        .from("agency_settings")
        .upsert(
          { ...backup.settings, agency_id: agencyId },
          { onConflict: "agency_id" },
        );
      if (error) console.warn("settings :", error.message);
      else totalCount += 1;
    }
    return { success: true, count: totalCount };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// -----------------------------------------------------------
// SUPER-ADMIN SAAS
// -----------------------------------------------------------
export async function fetchAllAgencies(): Promise<any[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("agencies")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) {
    console.warn("fetchAllAgencies:", error.message);
    return [];
  }
  return data || [];
}

export async function fetchAllUsers(): Promise<any[]> {
  if (!supabase) return [];
  const { data: profiles, error: pErr } = await supabase
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: false });
  if (pErr || !profiles) {
    console.warn("fetchAllUsers profiles:", pErr?.message);
    return [];
  }
  const { data: agencies } = await supabase
    .from("agencies")
    .select("id, name, slug, status");
  const agencyMap = new Map((agencies || []).map((a: any) => [a.id, a]));
  return profiles.map((p: any) => ({
    ...p,
    agencies: agencyMap.get(p.agency_id) || null,
  }));
}

export async function createAgencyWithAdmin(params: {
  agencyName: string;
  agencySlug: string;
  agencyEmail: string;
  agencyPhone: string;
  agencyCity: string;
  agencyAddress?: string;
  agencyLogoUrl?: string;
  agencyPrimaryColor?: string;
  agencyWebsite?: string;
  agencyNinea?: string;
  agencyRc?: string;
  agencyBankName?: string;
  agencyBankAccount?: string;
  adminEmail: string;
  adminPassword: string;
  adminNom: string;
  adminPrenom: string;
  adminTelephone: string;
  adminRole?: string; // ADMIN (defaut) ou SUPER_ADMIN_SAAS
}): Promise<{ success: boolean; agencyId?: string; error?: string }> {
  let agencyId: string | null = null;
  try {
    const { data: agency, error: agencyError } = await supabase
      .from("agencies")
      .insert({
        name: params.agencyName,
        slug: params.agencySlug,
        email: params.agencyEmail,
        phone: params.agencyPhone,
        city: params.agencyCity,
        address: params.agencyAddress || "",
        logo_url: params.agencyLogoUrl || null,
        primary_color: params.agencyPrimaryColor || "#C9A96E",
        website: params.agencyWebsite || null,
        ninea: params.agencyNinea || null,
        rc: params.agencyRc || null,
        bank_name: params.agencyBankName || null,
        bank_account: params.agencyBankAccount || null,
        plan: "BASIC",
        subscription_start: new Date().toISOString().split("T")[0],
        subscription_end: new Date(Date.now() + 14 * 86400000)
          .toISOString()
          .split("T")[0],
        status: "active",
      })
      .select()
      .single();
    if (agencyError || !agency) {
      return {
        success: false,
        error:
          "Erreur cr?ation agence : " + (agencyError?.message || "inconnue"),
      };
    }
    agencyId = agency.id;
    const ephemeralClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    const { data: authData, error: authError } =
      await ephemeralClient.auth.signUp({
        email: params.adminEmail.trim().toLowerCase(),
        password: params.adminPassword,
        options: {
          data: {
            nom: params.adminNom,
            prenom: params.adminPrenom,
            role: params.adminRole || "ADMIN",
            agency_id: agency.id,
          },
        },
      });
    if (authError) {
      await supabase.from("agencies").delete().eq("id", agency.id);
      return {
        success: false,
        error: "Erreur cr?ation compte : " + authError.message,
      };
    }
    if (!authData?.user?.id) {
      await supabase.from("agencies").delete().eq("id", agency.id);
      return {
        success: false,
        error: 'Compte Auth non cr??. V?rifiez "Enable email signups".',
      };
    }
    const { error: profileError } = await supabase.from("profiles").insert({
      id: authData.user.id,
      agency_id: agency.id,
      email: params.adminEmail.trim().toLowerCase(),
      nom: params.adminNom.toUpperCase(),
      prenom: params.adminPrenom,
      telephone: params.adminTelephone,
      role: params.adminRole || "ADMIN",
      statut: "actif",
      permissions: ["*"],
    });
    if (profileError) {
      await supabase.from("agencies").delete().eq("id", agency.id);
      return {
        success: false,
        error: "Erreur cr?ation profil : " + profileError.message,
      };
    }
    try {
      await supabase.from("payment_methods_config").insert([
        {
          agency_id: agency.id,
          code: "ESPECES",
          libelle: "Esp?ces",
          description: "R?glement au comptoir",
          actif: true,
          frais_pourcentage: 0,
          delai_validation_heures: 0,
        },
        {
          agency_id: agency.id,
          code: "WAVE",
          libelle: "Wave",
          description: "Paiement Wave",
          actif: true,
          frais_pourcentage: 0,
          delai_validation_heures: 0,
        },
        {
          agency_id: agency.id,
          code: "ORANGE_MONEY",
          libelle: "Orange Money",
          description: "Paiement OM",
          actif: true,
          frais_pourcentage: 0,
          delai_validation_heures: 1,
        },
        {
          agency_id: agency.id,
          code: "VIREMENT",
          libelle: "Virement",
          description: "Virement bancaire",
          actif: true,
          frais_pourcentage: 0,
          delai_validation_heures: 24,
        },
        {
          agency_id: agency.id,
          code: "CHEQUE",
          libelle: "Ch?que",
          description: "D?p?t de ch?que",
          actif: true,
          frais_pourcentage: 0,
          delai_validation_heures: 48,
        },
      ]);
    } catch (e) {
      console.warn("Erreur cr?ation payment_methods:", e);
    }
    try {
      const currentYear = new Date().getFullYear();
      await supabase.from("agency_settings").insert({
        agency_id: agency.id,
        nom_agence: params.agencyName,
        telephone: params.agencyPhone,
        email: params.agencyEmail,
        adresse: params.agencyAddress || "",
        ville: params.agencyCity,
        pays: "S?n?gal",
        devise: "FCFA",
        ninea: params.agencyNinea || null,
        taux_gerance_defaut: 10,
        penalite_defaut: 10,
        tva_taux: 18,
        logo_url: params.agencyLogoUrl || null,
        primary_color: params.agencyPrimaryColor || "#C9A96E",
        website: params.agencyWebsite || null,
        prefix_facture: `FAC-${currentYear}-`,
        prefix_quittance: `QUI-${currentYear}-`,
        prefix_paiement: `PAY-${currentYear}-`,
        prefix_contrat: `BAIL-${currentYear}-`,
        prefix_bon_caisse: `BCA-${currentYear}-`,
      });
    } catch (e) {
      console.warn("Erreur cr?ation settings:", e);
    }
    return { success: true, agencyId: agency.id };
  } catch (err: any) {
    if (agencyId) {
      try {
        await supabase.from("agencies").delete().eq("id", agencyId);
      } catch {}
    }
    return { success: false, error: err.message };
  }
}

export async function toggleAgencyStatus(
  agencyId: string,
  newStatus: "active" | "suspended",
): Promise<{ success: boolean; error?: string }> {
  if (!supabase) return { success: false, error: "Supabase non configur?." };
  const { error } = await supabase
    .from("agencies")
    .update({ status: newStatus })
    .eq("id", agencyId);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function fetchGlobalStats(): Promise<{
  totalAgencies: number;
  totalUsers: number;
  totalBuildings: number;
  totalUnits: number;
  totalTenants: number;
  totalProperties: number;
  totalPayments: number;
}> {
  if (!supabase) {
    return {
      totalAgencies: 0,
      totalUsers: 0,
      totalBuildings: 0,
      totalUnits: 0,
      totalTenants: 0,
      totalProperties: 0,
      totalPayments: 0,
    };
  }
  const [agencies, users, buildings, units, tenants, properties, payments] =
    await Promise.all([
      supabase.from("agencies").select("id", { count: "exact", head: true }),
      supabase.from("profiles").select("id", { count: "exact", head: true }),
      supabase.from("buildings").select("id", { count: "exact", head: true }),
      supabase.from("units").select("id", { count: "exact", head: true }),
      supabase.from("tenants").select("id", { count: "exact", head: true }),
      supabase.from("properties").select("id", { count: "exact", head: true }),
      supabase.from("payments").select("id", { count: "exact", head: true }),
    ]);
  return {
    totalAgencies: agencies.count || 0,
    totalUsers: users.count || 0,
    totalBuildings: buildings.count || 0,
    totalUnits: units.count || 0,
    totalTenants: tenants.count || 0,
    totalProperties: properties.count || 0,
    totalPayments: payments.count || 0,
  };
}

// ============================================================
// COMPTEURS R??ELS (requ??tes HEAD ultra-rapides)
// ============================================================
export async function fetchRealCounts(
  agencyId: string,
): Promise<Record<string, number>> {
  if (!isSupabaseConfigured || !supabase || !agencyId) return {};
  const tables = [
    "tenants",
    "payments",
    "cash_movements",
    "invoices",
    "penalties",
    "owner_charges",
    "contracts",
    "properties",
    "owners",
    "buildings",
    "units",
    "bulletin_versements",
    "disbursements",
    "property_inspections",
    "maintenance_tickets",
  ];
  const results = await Promise.allSettled(
    tables.map((t) =>
      supabase!
        .from(t)
        .select("id", { count: "exact", head: true })
        .eq("agency_id", agencyId),
    ),
  );
  const counts: Record<string, number> = {};
  tables.forEach((t, i) => {
    const r = results[i];
    counts[t] = r.status === "fulfilled" && r.value.count ? r.value.count : 0;
  });
  return counts;
}

// ============================================================
// STATS VIA VUE MAT??RIALIS??E (1 requ??te, ultra-rapide)
// ============================================================
export interface AgencyStats {
  agency_id: string;
  agency_name: string;
  tenants_count: number;
  owners_count: number;
  properties_count: number;
  buildings_count: number;
  units_count: number;
  contracts_count: number;
  payments_count: number;
  cash_movements_count: number;
  invoices_count: number;
  penalties_count: number;
  owner_charges_count: number;
  bulletins_count: number;
  disbursements_count: number;
  inspections_count: number;
  maintenance_count: number;
  activities_count: number;
  archives_count: number;
  total_encaissements: number;
  total_entrees: number;
  total_sorties: number;
}

export async function fetchAgencyStats(
  agencyId: string,
): Promise<AgencyStats | null> {
  if (!isSupabaseConfigured || !supabase || !agencyId) return null;
  try {
    const { data, error } = await supabase.rpc("get_agency_stats", {
      p_agency_id: agencyId,
    });
    if (error) {
      console.warn("fetchAgencyStats error:", error);
      return null;
    }
    return data as AgencyStats;
  } catch (err) {
    console.warn("fetchAgencyStats exception:", err);
    return null;
  }
}

// ============================================================
// RPC : Statistiques agr?g?es c?t? serveur (super rapide)
// Remplace le comptage/calcul c?t? client
// ============================================================
export interface AgencyStats {
  total_owners: number;
  total_tenants: number;
  total_properties: number;
  total_units: number;
  total_contracts: number;
  total_payments: number;
  total_invoices: number;
  total_cash_movements: number;
  payments_total: number;
  payments_last_30_days: number;
  cash_in: number;
  cash_out: number;
  cash_balance: number;
}

export async function getAgencyStats(
  agencyId: string,
): Promise<AgencyStats | null> {
  if (!supabase) {
    throw new Error(
      "Supabase n'est pas configuré; impossible de charger les données du bulletin.",
    );
  }
  try {
    const { data, error } = await supabase.rpc("get_agency_stats", {
      p_agency_id: agencyId,
    });
    if (error) {
      console.warn("getAgencyStats:", error);
      return null;
    }
    return data as AgencyStats;
  } catch (e) {
    console.warn("getAgencyStats exception:", e);
    return null;
  }
}

// ============================================================
// RPC : Pagination g?n?rique serveur-side
// ============================================================
export interface PaginatedResult<T> {
  total: number;
  page: number;
  page_size: number;
  data: T[];
  error?: string;
}

export async function paginateTable<T = any>(
  tableName: string,
  agencyId: string,
  page: number = 0,
  pageSize: number = 50,
): Promise<PaginatedResult<T>> {
  if (!supabase) {
    return {
      total: 0,
      page,
      page_size: pageSize,
      data: [],
      error: "Supabase non configuré.",
    };
  }
  try {
    const { data, error } = await supabase.rpc("paginate_table", {
      p_table_name: tableName,
      p_agency_id: agencyId,
      p_page: page,
      p_page_size: pageSize,
    });
    if (error) {
      console.warn("paginateTable:", error);
      return {
        total: 0,
        page,
        page_size: pageSize,
        data: [],
        error: error.message,
      };
    }
    if (!data || !Array.isArray(data.data)) {
      return {
        total: 0,
        page,
        page_size: pageSize,
        data: [],
        error: "Réponse de pagination Supabase invalide.",
      };
    }
    return data as PaginatedResult<T>;
  } catch (e) {
    console.warn("paginateTable exception:", e);
    return {
      total: 0,
      page,
      page_size: pageSize,
      data: [],
      error: e instanceof Error ? e.message : "Erreur inconnue de pagination.",
    };
  }
}

// ============================================================
// RPC : Donn?es compl?tes du bulletin propri?taire
// ============================================================
export interface OwnerBulletinData {
  payments: any[];
  properties: any[];
  buildings: any[];
  units: any[];
  tenants: any[];
}

export async function getOwnerBulletinData(
  agencyId: string,
  ownerId: string,
): Promise<OwnerBulletinData | null> {
  if (!agencyId || !ownerId) {
    throw new Error(
      "Agence ou propriétaire manquant pour charger le bulletin.",
    );
  }
  if (!supabase) return null;

  const { data, error } = await supabase.rpc("get_owner_bulletin_data", {
    p_agency_id: agencyId,
    p_owner_id: ownerId,
  });
  if (error) throw error;

  let payload: any = data;
  if (Array.isArray(payload)) {
    if (payload.length === 0) {
      throw new Error(
        "La requête du bulletin propriétaire a retourné une réponse vide.",
      );
    }
    payload = payload[0];
  }
  if (
    payload &&
    typeof payload === "object" &&
    payload.get_owner_bulletin_data
  ) {
    payload = payload.get_owner_bulletin_data;
  }
  if (typeof payload === "string") payload = JSON.parse(payload);
  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload) ||
    !["payments", "properties", "buildings", "units", "tenants"].every((key) =>
      Array.isArray(payload[key]),
    )
  ) {
    throw new Error("La réponse du bulletin propriétaire est invalide.");
  }

  return {
    payments: payload.payments,
    properties: payload.properties,
    buildings: payload.buildings,
    units: payload.units,
    tenants: payload.tenants,
  };
}

// ============================================================
// Charges propri?taire (collection `owner_charges`)
// ------------------------------------------------------------
// Charge ?t?t? du bulletin propri?taire (Anomalie 2) : lecture
// directe de la collection existante, avec filtrage STRICT par
// agence et par propri?taire. Aucune modification de donn?e.
// ============================================================
export async function getOwnerCharges(
  agencyId: string,
  ownerId: string,
): Promise<OwnerCharge[]> {
  if (!agencyId || !ownerId) return [];
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from("owner_charges")
      .select("*")
      .eq("agency_id", agencyId)
      .eq("proprietaire_id", ownerId)
      .order("date_charge", { ascending: false });
    if (error) throw error;
    return (data || []).map(mapOwnerChargeFromDb);
  } catch (e) {
    console.warn(
      "getOwnerCharges:",
      e instanceof Error ? e.message : e,
    );
    return [];
  }
}

// ============================================================
// ACTIVITE QUOTIDIENNE (calendrier Dashboard + rapport du jour)
// ============================================================
// La ligne retournée est produite par la règle canonique
// partagée (`src/lib/calculations/dailyAmounts.ts`) afin que la
// case « jour » du calendrier soit STRICTEMENT égale aux totaux
// du rapport « Opérations Caisse du jour ».
export type DailyActivity = DailyActivityRow;

/**
 * Périmètre de données d'un mois pour la caisse — LECTURE SEULE.
 *
 * C'est LA fonction unique qui alimente le « Calendrier
 * d'activité » ET le rapport « Opérations Caisse du jour » : les
 * deux écrans lisent donc exactement les mêmes lignes, même au-
 * delà de 500 paiements ou de 500 mouvements.
 *
 * Fiabilité face aux limites PostgREST :
 *  - fenêtres `.range()` parcourues par `fetchAllRowsStable` :
 *    l'offset avance du nombre de lignes RÉELLEMENT reçues → un
 *    plafond serveur (`max-rows`, 1000 par défaut) plus petit que
 *    la page ne crée aucun trou ;
 *  - ordre STABLE : colonne business + `id` (tie-break unique) →
 *    aucune ligne ni en double ni oubliée entre deux pages ;
 *  - dédoublonnage par `id` en défense supplémentaire ;
 *  - `complete: false` si une page échoue ou si l'anomalie est
 *    détectée : l'appelant n'affiche alors AUCUN total tronqué.
 *
 * Aucune écriture : deux `SELECT` uniquement.
 */
export interface DailyScopeData {
  payments: Payment[];
  cashMovements: CashMovement[];
  /** `false` → jeu potentiellement partiel (ne pas afficher de total). */
  complete: boolean;
}

/** Taille de page demandée (≥ toute valeur raisonnable de `max-rows`). */
export const DAILY_SCOPE_PAGE_SIZE = 500;

export async function fetchDailyScope(
  agencyId: string,
  year: number,
  month: number,
): Promise<DailyScopeData> {
  const incomplet: DailyScopeData = {
    payments: [],
    cashMovements: [],
    complete: false,
  };
  if (!supabase || !agencyId) return incomplet;
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return incomplet;
  }
  try {
    const monthStr = String(month).padStart(2, "0");
    const lastDay = new Date(year, month, 0).getDate();
    const firstDayStr = `${year}-${monthStr}-01`;
    const lastDayStr = `${year}-${monthStr}-${String(lastDay).padStart(2, "0")}`;

    // Marge d'un jour de part et d'autre pour les opérations
    // horodatées (les paiements sont datés en jour calendrier).
    const rangeStart = new Date(year, month - 1, 1);
    rangeStart.setDate(rangeStart.getDate() - 1);
    const rangeEnd = new Date(year, month - 1, lastDay + 1);

    const [paymentsResult, movementsResult] = await Promise.all([
      fetchAllRowsStable<any>({
        fetchPage: async (offset, limit) => {
          const { data, error } = await supabase!
            .from("payments")
            .select("*")
            .eq("agency_id", agencyId)
            .is("deleted_at", null)
            .or(
              `date_paiement.gte.${firstDayStr},date_paiement.lte.${lastDayStr},` +
                `date_echeance.gte.${firstDayStr},date_echeance.lte.${lastDayStr}`,
            )
            .order("date_paiement", { ascending: true })
            .order("id", { ascending: true })
            .range(offset, offset + limit - 1);
          if (error) {
            console.warn("fetchDailyScope (payments):", error);
            throw new Error(error.message);
          }
          return data ?? [];
        },
        getId: (row) => row?.id,
        pageSize: DAILY_SCOPE_PAGE_SIZE,
      }),
      fetchAllRowsStable<any>({
        fetchPage: async (offset, limit) => {
          const { data, error } = await supabase!
            .from("cash_movements")
            .select("*")
            .eq("agency_id", agencyId)
            .gte("date_operation", rangeStart.toISOString())
            .lt("date_operation", rangeEnd.toISOString())
            .order("date_operation", { ascending: true })
            .order("id", { ascending: true })
            .range(offset, offset + limit - 1);
          if (error) {
            console.warn("fetchDailyScope (cash_movements):", error);
            throw new Error(error.message);
          }
          return data ?? [];
        },
        getId: (row) => row?.id,
        pageSize: DAILY_SCOPE_PAGE_SIZE,
      }),
    ]);

    return {
      payments: paymentsResult.rows.map(mapPaymentFromDb),
      cashMovements: movementsResult.rows.map(mapCashMovementFromDb),
      complete: paymentsResult.complete && movementsResult.complete,
    };
  } catch (e) {
    console.warn("fetchDailyScope exception:", e);
    return incomplet;
  }
}

/**
 * Activité quotidienne d'un mois pour une agence (calendrier).
 *
 * Lit le périmètre complet via `fetchDailyScope` (la même
 * fonction que le rapport du jour), puis agrège avec la règle
 * canonique partagée.
 *
 * CONTRAT D'ERREUR : si le périmètre est incomplet ou si la
 * lecture échoue, la fonction REJETTE (throw). Elle ne retourne
 * jamais `[]` en cas de panne : `[]` signifie « mois sans
 * activité », ce qui est différent d'une donnée indisponible.
 * L'appelant (DashboardCalendar) affiche alors un état d'erreur
 * explicite au lieu de présenter des totaux à zéro comme
 * définitifs.
 */
export async function getDailyActivity(
  agencyId: string,
  year: number,
  month: number,
): Promise<DailyActivity[]> {
  if (!agencyId) return [];
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return [];
  }
  try {
    const scope = await fetchDailyScope(agencyId, year, month);
    if (!scope.complete) {
      // Périmètre partiel ou lecture en échec : on REFUSE de
      // produire des lignes (jamais de total tronqué présenté
      // comme définitif) et on signale l'état d'erreur à
      // l'appelant, qui l'affiche explicitement.
      console.warn(
        "getDailyActivity : périmètre incomplet (pagination) — agrégation refusée.",
      );
      throw new Error("PÉRIMÈTRE_INCOMPLET");
    }
    return computeDailyActivity({
      payments: scope.payments,
      cashMovements: scope.cashMovements,
      year,
      month,
    });
  } catch (e) {
    console.warn("getDailyActivity exception:", e);
    // Rejet propagé : l'écran distingue « aucun mouvement »
    // (résultat `[]` valide) de « données indisponibles ».
    throw e instanceof Error ? e : new Error(String(e));
  }
}

// ============================================================
// AUTO-LOG WRAPPER ? Log automatique de toutes les actions
// Ajout? le 04/10/2026
// ============================================================

/**
 * Wrapper qui log automatiquement chaque action CRUD
 * Utilisation : logAndRun('OWNER_CREATED', 'Propri?taires', 'Cr?ation', () => saveOwnerToDb(...))
 */
async function logAndRun<
  T extends { success: boolean; data?: any; error?: string },
>(
  action: string,
  module: string,
  description: string,
  agencyId: string,
  fn: () => Promise<T>,
  entityRef?: string,
  montant?: number,
): Promise<T> {
  const result = await fn();

  if (result.success && agencyId) {
    try {
      const {
        data: { user },
      } = await supabase!.auth.getUser();
      const userNom = user?.email || "Syst?me";

      await supabase!.from("activity_logs").insert([
        {
          agency_id: agencyId,
          user_id: user?.id || null,
          user_nom: userNom,
          activity_type: action,
          entity_type: module.toUpperCase(),
          entity_id: result.data?.id || null,
          entity_ref: entityRef || result.data?.ref || null,
          title: `${module} : ${action}`,
          description,
          montant: montant || null,
          activity_date: new Date().toISOString().split("T")[0],
          activity_hour: new Date().toLocaleTimeString("fr-FR", {
            hour: "2-digit",
            minute: "2-digit",
          }),
          metadata: { source: "AUTO_LOG_WRAPPER" },
        },
      ]);

      console.log(`?? Log: ${action} - ${description}`);
    } catch (e) {
      console.warn("AUTO-LOG failed:", e);
    }
  }

  return result;
}

// ============================================================
// WRAPPERS PUBLICS ? ? utiliser dans App.tsx
// ============================================================

export async function saveOwnerToDbWithLog(owner: any, agencyId: string) {
  return logAndRun(
    "OWNER_CREATED",
    "Propri?taires",
    `Nouveau propri?taire : ${owner.prenom || ""} ${owner.nom || ""}`.trim(),
    agencyId,
    () => saveOwnerToDb(owner, agencyId),
    owner.ref,
  );
}

export async function saveTenantToDbWithLog(tenant: any, agencyId: string) {
  return logAndRun(
    "TENANT_CREATED",
    "Locataires",
    `Nouveau locataire : ${tenant.prenom || ""} ${tenant.nom || ""}`.trim(),
    agencyId,
    () => saveTenantToDb(tenant, agencyId),
    tenant.ref,
  );
}

export async function savePropertyToDbWithLog(property: any, agencyId: string) {
  return logAndRun(
    "PROPERTY_CREATED",
    "Biens",
    `Nouveau bien : ${property.nom || ""}`.trim(),
    agencyId,
    () => savePropertyToDb(property, agencyId),
    property.ref,
  );
}

export async function saveContractToDbWithLog(contract: any, agencyId: string) {
  return logAndRun(
    "CONTRACT_CREATED",
    "Contrats",
    `Nouveau contrat : ${contract.ref || ""}`.trim(),
    agencyId,
    () => saveContractToDb(contract, agencyId),
    contract.ref,
  );
}

export async function savePaymentToDbWithLog(
  payment: any,
  agencyId: string,
  authorId?: string,
  chargeIds: string[] = [],
) {
  return logAndRun(
    "PAYMENT_ENCAISSE",
    "Paiements",
    `Encaissement : ${payment.locataireNom || ""} - ${payment.periode || ""} - ${payment.montantPaye || 0} FCFA`.trim(),
    agencyId,
    () => savePaymentToDb(payment, agencyId, authorId, chargeIds),
    payment.ref,
    payment.montantPaye,
  );
}

export async function saveBuildingToDbWithLog(building: any, agencyId: string) {
  return logAndRun(
    "BUILDING_CREATED",
    "Immeubles",
    `Nouvel immeuble : ${building.nom || ""}`.trim(),
    agencyId,
    () => saveBuildingToDb(building, agencyId),
    building.ref,
  );
}

export async function saveUnitToDbWithLog(unit: any, agencyId: string) {
  return logAndRun(
    "UNIT_CREATED",
    "Espaces",
    `Nouvel espace : ${unit.nom || ""}`.trim(),
    agencyId,
    () => saveUnitToDb(unit, agencyId),
    unit.nom,
  );
}

export async function saveCashMovementToDbWithLog(
  movement: any,
  agencyId: string,
  authorId?: string,
) {
  return logAndRun(
    "CASH_MOVEMENT",
    "Caisse",
    `Mouvement : ${movement.libelle || movement.description || ""} - ${movement.montant || 0} FCFA`.trim(),
    agencyId,
    () => saveCashMovementToDb(movement, agencyId, authorId),
    movement.reference,
    movement.montant,
  );
}

// ============================================================
// FIN AUTO-LOG WRAPPER
// ============================================================

// ============================================================
// SUPER ADMIN - Fonctions de gestion des agences et users
// ============================================================

/**
 * Recupere les details complets d'une agence + stats
 */
export async function getAgencyDetails(agencyId: string): Promise<any> {
  if (!supabase) return null;
  try {
    // 1. Recuperer l'agence
    const agencyRes = await supabase
      .from("agencies")
      .select("*")
      .eq("id", agencyId)
      .maybeSingle();

    // 2. Utiliser count: 'exact', head: true pour eviter la limite de 1000
    const [usersCountRes, adminsCountRes, tenantsCountRes, paymentsCountRes] =
      await Promise.all([
        supabase
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("agency_id", agencyId),
        supabase
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("agency_id", agencyId)
          .in("role", ["ADMIN", "SUPER_ADMIN", "SUPER_ADMIN_SAAS"]),
        supabase
          .from("tenants")
          .select("id", { count: "exact", head: true })
          .eq("agency_id", agencyId),
        supabase
          .from("payments")
          .select("id", { count: "exact", head: true })
          .eq("agency_id", agencyId),
      ]);

    // 3. Utiliser RPC pour le total encaisse (evite la limite de 1000)
    let totalPaiements = 0;
    try {
      const rpcRes = await supabase.rpc("get_agency_stats", {
        p_agency_id: agencyId,
      });
      if (rpcRes.data && rpcRes.data.payments_total) {
        totalPaiements = Number(rpcRes.data.payments_total) || 0;
      }
    } catch {
      // Fallback : charger les paiements (limite 5000)
      const paymentsSumRes = await supabase
        .from("payments")
        .select("montant_paye")
        .eq("agency_id", agencyId)
        .limit(5000);
      totalPaiements =
        paymentsSumRes.data?.reduce(
          (sum: number, p: any) => sum + (Number(p.montant_paye) || 0),
          0,
        ) || 0;
    }

    return {
      agency: agencyRes.data,
      stats: {
        users: usersCountRes.count || 0,
        admins: adminsCountRes.count || 0,
        tenants: tenantsCountRes.count || 0,
        payments: paymentsCountRes.count || 0,
        totalPaiements,
      },
    };
  } catch (err) {
    console.error("getAgencyDetails:", err);
    return null;
  }
}

/**
 * Met a jour les informations d'une agence
 */
export async function updateAgency(
  agencyId: string,
  data: {
    name?: string;
    email?: string;
    phone?: string;
    city?: string;
    address?: string;
    country?: string;
    slug?: string;
  },
): Promise<{ success: boolean; error?: string }> {
  if (!supabase) return { success: false, error: "Supabase non configure" };
  try {
    const { error } = await supabase
      .from("agencies")
      .update({ ...data, updated_at: new Date().toISOString() })
      .eq("id", agencyId);

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Reinitialise le mot de passe d'un utilisateur (via API admin)
 */
export async function resetUserPassword(
  userId: string,
): Promise<{ success: boolean; error?: string; email?: string }> {
  try {
    if (!supabase) return { success: false, error: "Supabase non configuré." };
    const { data: sessionData, error: sessionError } =
      await supabase.auth.getSession();
    if (sessionError || !sessionData.session?.access_token) {
      return { success: false, error: "Session expirée. Reconnectez-vous." };
    }
    const res = await fetch("/api/admin/reset-password", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionData.session.access_token}`,
      },
      body: JSON.stringify({ userId }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      return { success: false, error: data.error || "Erreur reset password" };
    }
    return { success: true, email: data.email };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Recupere les details complets d'un utilisateur
 */
export async function getUserDetails(userId: string): Promise<any> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("*, agencies(name, slug)")
      .eq("id", userId)
      .maybeSingle();

    if (error) return null;
    return data;
  } catch (err) {
    console.error("getUserDetails:", err);
    return null;
  }
}

/**
 * Archive une agence (soft delete)
 * L'agence disparait de la liste mais ses donnees restent intactes
 */
export async function archiveAgency(
  agencyId: string,
): Promise<{ success: boolean; error?: string }> {
  if (!supabase) return { success: false, error: "Supabase non configure" };
  try {
    const { error } = await supabase
      .from("agencies")
      .update({
        status: "archived",
        updated_at: new Date().toISOString(),
      })
      .eq("id", agencyId);

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Restaure une agence archivee
 */
export async function restoreAgency(
  agencyId: string,
): Promise<{ success: boolean; error?: string }> {
  if (!supabase) return { success: false, error: "Supabase non configure" };
  try {
    const { error } = await supabase
      .from("agencies")
      .update({
        status: "active",
        updated_at: new Date().toISOString(),
      })
      .eq("id", agencyId);

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
// ============================================================
// CHARGEMENT PROGRESSIF D'UNE TABLE (streaming par lots)
// ============================================================
export async function fetchTableProgressive<T>(
  table: string,
  agencyId: string,
  mapper: (row: any) => T,
  onBatch: (
    rows: T[],
    progress: { loaded: number; total: number | null },
  ) => void,
  orderBy = "created_at",
  batchSize = 1000,
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;

  // 1. Compter d'abord le total (rapide)
  let total: number | null = null;
  try {
    const { count } = await supabase
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("agency_id", agencyId);
    total = count ?? null;
  } catch (e) {
    console.warn(`Count ${table} échoué:`, e);
  }

  // 2. Charger par lots
  let page = 0;
  let loaded = 0;
  const MAX_PAGES = 100; // garde-fou : 100 000 lignes

  while (page < MAX_PAGES) {
    const from = page * batchSize;
    const to = from + batchSize - 1;

    const { data, error } = await supabase
      .from(table)
      .select("*")
      .eq("agency_id", agencyId)
      .order(orderBy, { ascending: false })
      .range(from, to);

    if (error) {
      console.warn(`fetchTableProgressive ${table} page ${page}:`, error);
      break;
    }

    if (!data || data.length === 0) break;

    const mapped = data.map(mapper);
    loaded += mapped.length;
    onBatch(mapped, { loaded, total });

    // Si on a reçu moins que batchSize, c'est la dernière page
    if (data.length < batchSize) break;
    page++;
  }
}


/**
 * Annule logiquement un paiement en conservant son historique.
 */
export async function cancelPaymentInDb(
  paymentId: string,
  agencyId: string,
  reason: string,
): Promise<{ success: boolean; error?: string }> {
  if (!supabase) {
    return { success: false, error: "Supabase non configuré" };
  }

  try {
    const { error } = await supabase.rpc("cancel_payment_with_history", {
      p_payment_id: paymentId,
      p_agency_id: agencyId,
      p_reason: reason.trim(),
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Erreur pendant l'annulation du paiement",
    };
  }
}