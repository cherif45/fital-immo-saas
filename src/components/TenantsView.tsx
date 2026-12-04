import React, { useState, useMemo } from "react";
import {
  Users,
  Plus,
  Search,
  Filter,
  Phone,
  Mail,
  Building,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Send,
  Eye,
  FileText,
  Briefcase,
  UserCheck,
  CreditCard,
  ShieldCheck,
  Printer,
  Download,
  PhoneCall,
  MessageSquare,
  Smartphone,
  LogOut,
  X,
  Edit2,
  Zap,
} from "lucide-react";
import {
  Tenant,
  Property,
  ActiveTab,
  Inspection,
  UserAccount,
  Payment,
  Owner,
  AgencySettings,
  TenantCharge,
  LeaseContract,
} from "../types";
import {
  formatCurrency,
  formatNumber,
  formatDate,
  exportToCSV,
} from "../lib/utils";
import { lazy, Suspense } from "react";
import { createDocumentNumber } from "../lib/documentNumber";
import { normalizePaymentPeriod } from "../lib/payments/period";
import { createPendingMobilePayment } from "../lib/payments/createPendingMobilePayment";

// Lazy import pour reduire le bundle de cette vue
const MobileMoneyPaymentModal = lazy(() =>
  import("./MobileMoneyPaymentModal").then((m) => ({
    default: m.MobileMoneyPaymentModal,
  })),
);
import {
  triggerPhoneCall,
  triggerSMS,
  triggerWhatsApp,
} from "../lib/comms/commsHelper";
// import statique retire - deja en lazy dans lazyImports

interface TenantsViewProps {
  tenants: Tenant[];
  properties: Property[];
  units?: any[];
  payments?: Payment[];
  owners?: Owner[];
  tenantCharges?: TenantCharge[];
  selectedPeriod: string;
  settings?: AgencySettings;
  currentUser?: UserAccount;
  onOpenQuickReminder: (tenant: Tenant) => void;
  onOpenNewPayment: (tenant?: Tenant) => void;
  onAddTenant: (tenant: Tenant) => Promise<boolean>;
  onUpdateTenant?: (tenant: Tenant) => boolean | void | Promise<boolean | void>;
  onOpenTenantCharges?: (tenant?: Tenant) => void;
  onOpenEntryReceipt?: (tenant: Tenant) => void;
  onOpenMobileMoney?: (tenant: Tenant) => void;
  onAddPayment?: (payment: Payment) => boolean | Promise<boolean>;
  onInitiateExit?: (tenant: Tenant) => void;
  buildings?: any[];
  /** Contrats visibles pour le rôle courant (scopedContracts).
   *  Sert de repli pour résoudre le bien / l'immeuble d'un locataire
   *  dont `bienId` est absent ou invalide. */
  contracts?: LeaseContract[];
}

// Helper : libellé du type de pièce
const getPieceLabel = (typePiece?: string): string => {
  switch (typePiece) {
    case "PASSEPORT":
      return "Passeport";
    case "CARTE_CONSULAIRE":
      return "Carte Consulaire";
    case "AUTRE":
      return "Pièce";
    default:
      return "CNI";
  }
};

export const TenantsView: React.FC<TenantsViewProps> = ({
  tenants,
  properties,
  units = [],
  payments = [],
  owners = [],
  tenantCharges = [],
  selectedPeriod,
  settings,
  currentUser,
  onOpenQuickReminder,
  onOpenNewPayment,
  onAddTenant,
  onUpdateTenant,
  onOpenTenantCharges,
  onOpenEntryReceipt,
  onOpenMobileMoney,
  onAddPayment,
  onInitiateExit,
  buildings = [],
  contracts = [],
}) => {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedTenantForDetails, setSelectedTenantForDetails] =
    useState<Tenant | null>(null);
  const [selectedTenantForPayment, setSelectedTenantForPayment] =
    useState<Tenant | null>(null);
  const [isAddTenantModalOpen, setIsAddTenantModalOpen] =
    useState<boolean>(false);
  const [tenantForExit, setTenantForExit] = useState<Tenant | null>(null);
  const [exitDate, setExitDate] = useState(
    new Date().toISOString().split("T")[0],
  );
  const [exitObservations, setExitObservations] = useState("");
  const [retenueCaution, setRetenueCaution] = useState(0);

  // Form State
  const [nom, setNom] = useState("");
  const [prenom, setPrenom] = useState("");
  const [cni, setCni] = useState("");
  const [typePiece, setTypePiece] = useState<string>("CNI"); // 🆕
  const [dateDelivrancePiece, setDateDelivrancePiece] = useState("");
  const [telephone, setTelephone] = useState("+221 77 ");
  const [email, setEmail] = useState("");
  const [profession, setProfession] = useState("");
  const [employeur, setEmployeur] = useState("");
  const [revenuMensuel, setRevenuMensuel] = useState<number>(1000000);
  const [bienId, setBienId] = useState<string>("");
  const [loyerMensuel, setLoyerMensuel] = useState<number>(0);
  const [conjointNom, setConjointNom] = useState("");
  const [conjointTelephone, setConjointTelephone] = useState("");
  const [isSavingNewTenant, setIsSavingNewTenant] = useState(false);

  // État de modification des informations d'identité et de contact
  const [isEditingTenantInfo, setIsEditingTenantInfo] = useState(false);
  const [editNom, setEditNom] = useState("");
  const [editPrenom, setEditPrenom] = useState("");
  const [editTelephone, setEditTelephone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editTypePiece, setEditTypePiece] = useState<string>("CNI");
  const [editCni, setEditCni] = useState<string>("");
  const [editDateDelivrancePiece, setEditDateDelivrancePiece] = useState<string>("");
  const [isSavingTenantInfo, setIsSavingTenantInfo] = useState(false);
  const [tenantInfoError, setTenantInfoError] = useState("");
  const [tenantInfoSuccess, setTenantInfoSuccess] = useState("");

  // ============================================================
  // 🔒 MATRICE DE PERMISSIONS
  // ============================================================
  const role = currentUser?.role || "ADMIN";
  const isOwner = role === "PROPRIETAIRE";
  const isTenant = role === "LOCATAIRE";
  const canManageTenants =
    role === "ADMIN" || role === "SUPER_ADMIN" || role === "GESTIONNAIRE";
  const canEncaisser =
    role === "ADMIN" ||
    role === "SUPER_ADMIN" ||
    role === "GESTIONNAIRE" ||
    role === "CAISSIER";
  const canContactTenant = !isOwner && !isTenant;

  // ============================================================
  // 🔧 HELPERS : Statut réel du locataire
  // ============================================================
  const isTenantSorted = (t: Tenant): boolean => {
    return !!(t.dateSortie && t.dateSortie.trim());
  };

  const getRealStatus = (
    t: Tenant,
  ): { label: string; bg: string; text: string; border: string } => {
    if (isTenantSorted(t)) {
      return {
        label: "SORTI",
        bg: "bg-slate-500/20",
        text: "text-slate-300",
        border: "border-slate-500/30",
      };
    }
    if (t.statut === "Impayé") {
      return {
        label: `IMPAYÉ${t.joursRetard > 0 ? ` (J+${t.joursRetard})` : ""}`,
        bg: "bg-rose-500/20",
        text: "text-rose-300",
        border: "border-rose-500/30",
      };
    }
    if (t.statut === "Retard") {
      return {
        label: `RETARD${t.joursRetard > 0 ? ` (J+${t.joursRetard})` : ""}`,
        bg: "bg-amber-500/20",
        text: "text-amber-300",
        border: "border-amber-500/30",
      };
    }
    return {
      label: "À JOUR",
      bg: "bg-emerald-500/20",
      text: "text-emerald-300",
      border: "border-emerald-500/30",
    };
  };

  const getSolvabilite = (t: Tenant): number => {
    return t.solvabiliteScore || t.scoreSolvabilite || 85;
  };

  // ============================================================
  // HELPER : Le loyer du mois en cours est-il payé ?
  // ============================================================
  const getPaidThisMonth = (
    t: Tenant,
  ): {
    status: "paid" | "partial" | "unpaid" | "none";
    paymentRef: string;
    amount: number;
    remaining: number;
    percent: number;
  } => {
    const now = new Date();
    const monthKey = normalizePaymentPeriod(
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
    );

    const normalizeText = (value: unknown) =>
      String(value ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();

    const currentMonthRows = payments.filter((p: any) =>
      p.locataireId === t.id &&
      normalizePaymentPeriod(p.periodeNormalisee || p.periode) === monthKey
    );

    const validPayments = currentMonthRows.filter((p: any) => {
      const status = normalizeText(p.statut);
      const verification = normalizeText(p.verificationStatut);

      return (
        status !== "en attente" &&
        verification !== "en attente" &&
        verification !== "rejete"
      );
    });

    if (validPayments.length === 0) {
      return {
        status: "none",
        paymentRef: "",
        amount: 0,
        remaining: 0,
        percent: 0,
      };
    }

    const total = Math.max(
      Number(t.loyerMensuel) || 0,
      ...validPayments.map((p: any) => Number(p.montantTotal) || 0),
    );

    const paid = validPayments.reduce(
      (sum: number, p: any) =>
        sum + Math.max(0, Number(p.montantPaye) || 0),
      0,
    );

    const remaining = Math.max(0, total - paid);
    const percent = total > 0
      ? Math.min(100, Math.round((paid / total) * 100))
      : 0;

    const latestPayment = [...validPayments].sort(
      (a: any, b: any) =>
        String(b.datePaiement || "").localeCompare(
          String(a.datePaiement || ""),
        ),
    )[0];

    const paymentRef = latestPayment?.quittanceNumero || "";

    if (total > 0 && remaining === 0) {
      return {
        status: "paid",
        paymentRef,
        amount: paid,
        remaining: 0,
        percent: 100,
      };
    }

    if (paid > 0) {
      return {
        status: "partial",
        paymentRef,
        amount: paid,
        remaining,
        percent,
      };
    }

    return {
      status: "unpaid",
      paymentRef,
      amount: 0,
      remaining: total,
      percent: 0,
    };
  };

  // Helper : profession + employeur propre
  const getProfessionEmployeur = (t: Tenant): string => {
    if (t.profession && t.employeur) return `${t.profession} (${t.employeur})`;
    if (t.profession) return t.profession;
    if (t.employeur) return t.employeur;
    return "—";
  };

  // Filtres (memoises pour eviter les recalculs a chaque frappe)
  const { activeTenants, sortedTenants, filteredTenants } =
    React.useMemo(() => {
      const actives = tenants.filter((t) => !isTenantSorted(t));
      const sortis = tenants.filter((t) => isTenantSorted(t));

      const filtered = tenants.filter((t) => {
        if (statusFilter === "actifs" && isTenantSorted(t)) return false;
        if (statusFilter === "sortis" && !isTenantSorted(t)) return false;
        if (
          statusFilter === "a_jour" &&
          (isTenantSorted(t) || t.statut !== "À jour")
        )
          return false;
        if (
          statusFilter === "retard" &&
          (isTenantSorted(t) || t.statut !== "Retard")
        )
          return false;
        if (
          statusFilter === "impaye" &&
          (isTenantSorted(t) || t.statut !== "Impayé")
        )
          return false;

        if (search) {
          const q = search.toLowerCase();
          return (
            t.nom.toLowerCase().includes(q) ||
            t.prenom.toLowerCase().includes(q) ||
            t.telephone.includes(q) ||
            t.bienNom.toLowerCase().includes(q) ||
            (t.cni || "").toLowerCase().includes(q) ||
            (t.ref || "").toLowerCase().includes(q)
          );
        }
        return true;
      });

      return {
        activeTenants: actives,
        sortedTenants: sortis,
        filteredTenants: filtered,
      };
    }, [tenants, statusFilter, search]);

  // ============================================================
  // BIENS VACANTS
  // ============================================================
  const vacantProperties = properties.filter((p) => p.statut === "Vacant");
  const vacantUnits = (units as any[]).filter(
    (u: any) => u.statut === "Vacant",
  );
  const allVacantOptions = [...vacantProperties, ...vacantUnits];

  // ============================================================
  // HANDLER : Créer un locataire
  // ============================================================
  const handleSubmitTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageTenants) {
      alert("Action non autorisée.");
      return;
    }

    if (!bienId) {
      alert("Veuillez sélectionner un bien à louer.");
      return;
    }

    const prop = properties.find((p) => p.id === bienId);
    const unit = !prop
      ? (units as any[]).find((u: any) => u.id === bienId)
      : null;

    if (!prop && !unit) {
      alert("Impossible : ce bien n'existe pas dans la base.");
      return;
    }

    const bienNomResolu = prop?.nom || unit?.nom || "Bien non assigné";
    const bienProprioId = prop?.proprietaireId || unit?.proprietaireId || null;
    const statutActuel = prop?.statut || unit?.statut || "Vacant";

    if (!bienProprioId) {
      alert("Impossible : ce bien n'a pas de propriétaire associé.");
      return;
    }

    const bienDejaOccupe = tenants.some(
      (t) =>
        t.bienId === bienId && (!t.dateSortie || t.dateSortie.trim() === ""),
    );

    if (bienDejaOccupe) {
      alert(
        "Ce bien est déjà occupé par un locataire actif.\n\n" +
          "Veuillez d'abord enregistrer sa sortie.",
      );
      return;
    }

    if (statutActuel !== "Vacant") {
      alert(
        `Ce bien est actuellement "${statutActuel}".\n\n` +
          `Impossible d'y ajouter un locataire. Libérez-le d'abord.`,
      );
      return;
    }

    const newTenant: Tenant = {
      id: crypto.randomUUID(),
      nom: nom.toUpperCase(),
      prenom,
      cni,
      typePiece, // 🆕
      dateDelivrancePiece: dateDelivrancePiece || undefined,
      telephone,
      email: email || `${prenom.toLowerCase()}.${nom.toLowerCase()}@gmail.com`,
      profession,
      employeur,
      revenuMensuel: Number(revenuMensuel),
      bienId,
      bienNom: bienNomResolu,
      proprietaireId: bienProprioId,
      dateEntree: new Date().toISOString().split("T")[0],
      loyerMensuel: Number(loyerMensuel),
      statut: "À jour",
      joursRetard: 0,
      arrieresCumules: 0,
      conjointNom,
      conjointTelephone,
      solvabiliteScore: 92,
    };

    setIsSavingNewTenant(true);
    try {
      if (!(await onAddTenant(newTenant))) return;

      setIsAddTenantModalOpen(false);
      setNom("");
      setPrenom("");
      setCni("");
      setTypePiece("CNI");
      setDateDelivrancePiece("");
      setTelephone("+221 77 ");
      setEmail("");
      setProfession("");
      setEmployeur("");
      setRevenuMensuel(1000000);
      setBienId("");
      setLoyerMensuel(0);
      setConjointNom("");
      setConjointTelephone("");
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : "Impossible d'enregistrer le locataire.",
      );
    } finally {
      setIsSavingNewTenant(false);
    }
  };

  const handleConfirmExit = () => {
    if (!tenantForExit) return;
    if (!canManageTenants) {
      alert("Action non autorisée.");
      return;
    }

    if (onInitiateExit) {
      onInitiateExit(tenantForExit);
      setTenantForExit(null);
      return;
    }

    alert(
      `Sortie du locataire ${tenantForExit.prenom} ${tenantForExit.nom} au ${exitDate}.`,
    );
    setTenantForExit(null);
  };

  const handleExportCSV = () => {
    const headers = [
      "Nom",
      "Prénom",
      "Type Pièce",
      "N° Pièce",
      "Téléphone",
      "Email",
      "Bien",
      "Loyer Mensuel",
      "Statut",
      "Arriérés",
      "Employeur",
    ];
    const rows = filteredTenants.map((t) => [
      t.nom,
      t.prenom,
      getPieceLabel(t.typePiece),
      t.cni,
      t.telephone,
      t.email,
      t.bienNom,
      t.loyerMensuel,
      t.statut,
      t.arrieresCumules,
      t.employeur,
    ]);
    exportToCSV("Repertoire_Locataires_FITAL_IMMO", rows, headers);
  };

  // ============================================================
  // RÉSOLUTION DU BIEN / DE L'IMMEUBLE
  // (colonnes « Bien Loué » et « Immeuble » du répertoire)
  //
  // Ordre de résolution — AUCUNE valeur n'est inventée :
  //   1. le bien déjà porté par la fiche locataire (bienNom)
  //   2. l'unité ou le bien réellement lié par `tenant.bienId`
  //   3. l'unité occupée par ce locataire (`locataireActuelId`)
  //   4. le CONTRAT du locataire (repli lorsque `bienId` est absent
  //      ou ne pointe vers aucune unité/bien connu) → son `bienId`,
  //      puis le nom enregistré sur le contrat
  //   5. « Non renseigné » uniquement si aucune source fiable
  // ============================================================
  const resolveTenantHousing = (t: Tenant) => {
    const unitByBienId = (units as any[]).find(
      (u: any) => String(u.id) === String(t.bienId),
    );
    const propertyByBienId = (properties as any[]).find(
      (p: any) => String(p.id) === String(t.bienId),
    );
    const unitByOccupancy = (units as any[]).find(
      (u: any) => String(u.locataireActuelId || "") === String(t.id),
    );

    // Repli : le contrat du locataire porte lui-même un `bienId`.
    const contract = (contracts as LeaseContract[]).find(
      (c) => String(c.locataireId) === String(t.id),
    );
    const contractProperty = contract
      ? (properties as any[]).find(
          (p: any) => String(p.id) === String(contract.bienId),
        )
      : undefined;
    const contractUnit = contract
      ? (units as any[]).find(
          (u: any) => String(u.id) === String(contract.bienId),
        )
      : undefined;

    const unit = unitByBienId || unitByOccupancy || contractUnit;
    const property = propertyByBienId || contractProperty;

    const bienNom =
      (t.bienNom && t.bienNom.trim()) ||
      property?.nom ||
      unit?.nom ||
      contract?.bienNom ||
      "";

    const buildingId =
      unit?.buildingId ||
      unit?.building_id ||
      property?.buildingId ||
      property?.building_id ||
      "";

    const building = buildingId
      ? (buildings as any[]).find(
          (b: any) => String(b.id) === String(buildingId),
        )
      : undefined;

    const immeubleNom =
      unit?.buildingNom ||
      unit?.building?.nom ||
      property?.buildingNom ||
      property?.building?.nom ||
      building?.nom ||
      "";

    return {
      bienNom: bienNom || "Non renseigné",
      immeubleNom: immeubleNom || "Non renseigné",
    };
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl bg-[#162133] border border-[#C9A96E]/20">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#C9A96E]/15 text-[#C9A96E] flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-white">
              Répertoire & Fiches Locataires
            </div>
            <div className="text-xs text-[#A8B4C4]">
              {activeTenants.length} actifs · {sortedTenants.length} sortis ·{" "}
              {
                tenants.filter(
                  (t) => !isTenantSorted(t) && t.statut === "À jour",
                ).length
              }{" "}
              à jour ·{" "}
              {
                tenants.filter(
                  (t) => !isTenantSorted(t) && t.statut !== "À jour",
                ).length
              }{" "}
              en retard
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCSV}
            className="px-3 py-2 rounded-xl bg-[#1E2E45] hover:bg-[#2A3F5C] border border-[#C9A96E]/30 text-xs font-semibold text-[#E8D5B0] transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
          {onOpenTenantCharges && canManageTenants && (
            <button
              type="button"
              onClick={() => onOpenTenantCharges()}
              className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold text-xs shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
              title="Gérer les charges variables des locataires (Eau, Électricité, Nettoyage)"
            >
              <Zap className="w-4 h-4 text-amber-400" />
              <span>Charges Variables</span>
            </button>
          )}
          {canManageTenants && (
            <button
              onClick={() => setIsAddTenantModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#C9A96E] to-[#A07840] text-[#0F1B2D] font-bold text-xs shadow-md hover:scale-105 transition-all flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nouveau Locataire</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-2xl bg-[#162133] border border-[#C9A96E]/15 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 bg-[#1E2E45] p-1 rounded-xl border border-[#C9A96E]/15 text-xs flex-wrap">
          <button
            onClick={() => setStatusFilter("all")}
            className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer ${
              statusFilter === "all"
                ? "bg-[#C9A96E] text-[#0F1B2D] font-bold shadow-sm"
                : "text-[#A8B4C4] hover:text-white"
            }`}
          >
            Tous ({tenants.length})
          </button>
          <button
            onClick={() => setStatusFilter("actifs")}
            className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer ${
              statusFilter === "actifs"
                ? "bg-emerald-500 text-white font-bold shadow-sm"
                : "text-emerald-400 hover:text-white"
            }`}
          >
            Actifs ({activeTenants.length})
          </button>
          <button
            onClick={() => setStatusFilter("sortis")}
            className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer ${
              statusFilter === "sortis"
                ? "bg-slate-500 text-white font-bold shadow-sm"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Sortis ({sortedTenants.length})
          </button>
          <button
            onClick={() => setStatusFilter("retard")}
            className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer ${
              statusFilter === "retard"
                ? "bg-amber-500 text-white font-bold shadow-sm"
                : "text-amber-400 hover:text-white"
            }`}
          >
            En Retard (
            {
              tenants.filter((t) => !isTenantSorted(t) && t.statut === "Retard")
                .length
            }
            )
          </button>
          <button
            onClick={() => setStatusFilter("impaye")}
            className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer ${
              statusFilter === "impaye"
                ? "bg-rose-500 text-white font-bold shadow-sm"
                : "text-rose-400 hover:text-white"
            }`}
          >
            Impayés (
            {
              tenants.filter((t) => !isTenantSorted(t) && t.statut === "Impayé")
                .length
            }
            )
          </button>
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-[#6B7C94] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Rechercher nom, CNI, téléphone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E]/20 text-xs text-white focus:outline-none focus:border-[#C9A96E]"
          />
        </div>
      </div>

      {/* Tenants Table */}
      <div className="rounded-2xl bg-[#162133] border border-[#C9A96E]/20 shadow-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="tenants-table w-full text-left text-xs border-collapse min-w-[1000px]">
            <thead>
              <tr className="bg-[#1E2E45]/80 text-[#A8B4C4] font-semibold uppercase tracking-wider text-[10px] border-b border-[#C9A96E]/20">
                <th className="py-3 px-4 border-r border-[#C9A96E]/10">Locataire</th>
                <th className="py-3 px-3 border-r border-[#C9A96E]/10">Bien Loué</th>
                <th className="py-3 px-3 border-r border-[#C9A96E]/10">Immeuble</th>
                <th className="py-3 px-3 border-r border-[#C9A96E]/10">Contact & Pièce</th>
                <th className="py-3 px-3 text-right border-r border-[#C9A96E]/10">Loyer Mensuel</th>
                <th className="py-3 px-3 text-center border-r border-[#C9A96E]/10">Solvabilité</th>
                <th className="py-3 px-3 text-center border-r border-[#C9A96E]/10">Statut</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#C9A96E]/10">
              {filteredTenants.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#6B7C94]">
                    <UserCheck className="w-8 h-8 mx-auto text-[#6B7C94]/50 mb-2" />
                    <p className="text-xs font-semibold text-white">
                      Aucun locataire trouvé
                    </p>
                    <p className="text-[11px] text-[#6B7C94] mt-1">
                      Modifiez vos filtres ou créez un nouveau locataire.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredTenants.map((t) => {
                  const sorted = isTenantSorted(t);
                  const realStatus = getRealStatus(t);
                  const solvabilite = getSolvabilite(t);
                  const professionEmployeur = getProfessionEmployeur(t);

                  return (
                    <tr
                      key={t.id}
                      className={`hover:bg-[#1E2E45]/40 transition-colors ${sorted ? "opacity-70" : ""}`}
                    >
                      <td className="py-3 px-4 border-r border-[#C9A96E]/10">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs flex-shrink-0 ${realStatus.bg} ${realStatus.text} ${realStatus.border} border`}
                          >
                            {(t.prenom || "?")[0]}
                            {(t.nom || "?")[0]}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-white">
                              {t.prenom} {t.nom}
                            </div>
                            <div className="text-[10px] text-[#C9A96E] font-mono font-bold">
                              Réf : {t.ref || "—"}
                            </div>
                            <div className="text-[10px] text-[#A8B4C4] truncate max-w-[160px]">
                              {professionEmployeur}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 border-r border-[#C9A96E]/10">
  <div className="font-medium text-white max-w-[180px] truncate">
    {resolveTenantHousing(t).bienNom}
  </div>
  <div className="text-[10px] text-[#6B7C94]">
    Entr?e : {formatDate(t.dateEntree)}
    {sorted && t.dateSortie && ` ? Sortie : ${formatDate(t.dateSortie)}`}
  </div>
</td>


                      <td className="py-3 px-3 border-r border-[#C9A96E]/10">
  <div className="font-medium text-white max-w-[160px] truncate">
    {resolveTenantHousing(t).immeubleNom}
  </div>
</td>
                      <td className="py-3 px-3 font-mono border-r border-[#C9A96E]/10">
                        <div className="flex items-center gap-2">
                          <span className="text-white text-xs font-semibold whitespace-nowrap">
                            {t.telephone || "—"}
                          </span>
                          {canContactTenant && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => triggerPhoneCall(t.telephone)}
                                className="p-1 rounded bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 transition-all cursor-pointer"
                                title="Appeler"
                              >
                                <PhoneCall className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  triggerWhatsApp(
                                    t.telephone,
                                    `Bonjour ${t.prenom} ${t.nom}, l'agence FITAL-IMMO vous contacte.`,
                                  )
                                }
                                className="p-1 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 transition-all cursor-pointer"
                                title="WhatsApp"
                              >
                                <Send className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  triggerSMS(
                                    t.telephone,
                                    `Bonjour ${t.prenom} ${t.nom}, message de FITAL-IMMO.`,
                                  )
                                }
                                className="p-1 rounded bg-purple-500/10 hover:bg-purple-500/20 text-purple-400 transition-all cursor-pointer"
                                title="SMS"
                              >
                                <MessageSquare className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="text-[10px] text-[#6B7C94]">
                          {getPieceLabel(t.typePiece)}: {t.cni || "—"}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono font-bold text-white border-r border-[#C9A96E]/10">
                        {formatNumber(t.loyerMensuel)}{" "}
                        <span className="text-[10px] text-[#C9A96E]">FCFA</span>
                      </td>

                      <td className="py-3 px-3 text-center border-r border-[#C9A96E]/10">
                        <span
                          className={`text-xs font-mono font-bold ${solvabilite >= 80 ? "text-emerald-400" : solvabilite >= 60 ? "text-amber-400" : "text-rose-400"}`}
                        >
                          {solvabilite}%
                        </span>
                      </td>

                      <td className="py-3 px-3 text-center border-r border-[#C9A96E]/10">
                        <div className="flex flex-col items-center gap-1">
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border ${realStatus.bg} ${realStatus.text} ${realStatus.border}`}
                          >
                            {realStatus.label}
                          </span>
                          {!sorted &&
                            (() => {
                              const info = getPaidThisMonth(t);
                              if (info.status === "paid") {
                                return (
                                  <span
                                    className="text-[9px] px-2 py-0.5 rounded-full font-bold bg-emerald-500/30 text-emerald-300 border border-emerald-500/40"
                                    title={`Quittance : ${info.paymentRef}`}
                                  >
                                    ✓ PAYÉ CE MOIS
                                  </span>
                                );
                              }
                              if (info.status === "partial") {
                                return (
                                  <span
                                    className="text-[9px] px-2 py-0.5 rounded-full font-bold bg-amber-500/30 text-amber-300 border border-amber-500/40"
                                    title={`Reste : ${info.remaining.toLocaleString("fr-FR")} FCFA`}
                                  >
                                    ⚠ ACOMPTE — RESTE{" "}
                                    {info.remaining.toLocaleString("fr-FR")} F
                                  </span>
                                );
                              }
                              if (t.statut !== "À jour") {
                                return (
                                  <span className="text-[9px] px-2 py-0.5 rounded-full font-bold bg-rose-500/30 text-rose-300 border border-rose-500/40">
                                    ⚠ DOIT PAYER
                                  </span>
                                );
                              }
                              return null;
                            })()}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          <button
                            onClick={() => setSelectedTenantForDetails(t)}
                            className="p-1.5 rounded-lg bg-[#1E2E45] hover:bg-[#2A3F5C] text-[#C9A96E] border border-[#C9A96E]/20 transition-all cursor-pointer"
                            title="Voir Fiche"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {onOpenTenantCharges && (
                            <button
                              onClick={() => onOpenTenantCharges(t)}
                              className="p-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 transition-all cursor-pointer"
                              title="Charges variables (Eau, Électricité, Nettoyage)"
                            >
                              <Zap className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {!sorted && (
                            <>
                              {!isOwner && (
                                <button
                                  onClick={() => {
                                    if (onOpenMobileMoney) {
                                      onOpenMobileMoney(t);
                                    } else {
                                      setSelectedTenantForPayment(t);
                                    }
                                  }}
                                  className="px-2 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer"
                                >
                                  <Smartphone className="w-3 h-3 text-blue-400" />
                                  <span>Wave / OM</span>
                                </button>
                              )}

                              {canContactTenant && (
                                <button
                                  onClick={() => triggerPhoneCall(t.telephone)}
                                  className="p-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 border border-sky-500/30 transition-all cursor-pointer"
                                  title="Appeler"
                                >
                                  <PhoneCall className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {canContactTenant && (
                                <button
                                  onClick={() => {
                                    const defaultMsg = `Bonjour ${t.prenom}, concernant votre location pour ${t.bienNom || "le logement"} : `;
                                    triggerWhatsApp(t.telephone, defaultMsg);
                                  }}
                                  className="p-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 transition-all cursor-pointer"
                                  title="WhatsApp"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {canManageTenants && (
                                <button
                                  onClick={() => setTenantForExit(t)}
                                  className="px-2 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/30 text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer"
                                  title="Sortie"
                                >
                                  <LogOut className="w-3 h-3 text-rose-400" />
                                  <span>Sortie</span>
                                </button>
                              )}

                              {canEncaisser && t.statut !== "À jour" && (
                                <button
                                  onClick={() => onOpenQuickReminder(t)}
                                  className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white font-semibold text-[11px] shadow-sm flex items-center gap-1 transition-all cursor-pointer"
                                >
                                  <Send className="w-3 h-3" /> Relance
                                </button>
                              )}

                              {canEncaisser && t.statut === "À jour" && (
                                <button
                                  onClick={() => onOpenNewPayment(t)}
                                  className="px-2 py-1 rounded-lg bg-[#1E2E45] hover:bg-[#2A3F5C] text-[#C9A96E] text-[11px] font-medium transition-all cursor-pointer"
                                >
                                  Encaisser
                                </button>
                              )}
                            </>
                          )}

                          {sorted && (
                            <span className="text-[10px] text-slate-500 italic px-2">
                              Locataire sorti — historique
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL : Confirmation de Sortie Locataire */}
      {canManageTenants && tenantForExit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm">
          <div className="bg-[#162133] border border-rose-500/40 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-rose-500/30 flex items-center justify-between bg-[#1E2E45]/80">
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <LogOut className="w-5 h-5 text-rose-400" />
                <span>Confirmer la Sortie</span>
              </div>
              <button
                onClick={() => setTenantForExit(null)}
                className="text-[#A8B4C4] hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-[#0A111D] border border-rose-500/20">
                <div className="font-bold text-white text-sm">
                  {tenantForExit.prenom} {tenantForExit.nom}
                </div>
                <div className="text-[#A8B4C4] mt-0.5">
                  Bien : {tenantForExit.bienNom}
                </div>
                <div className="text-[#A8B4C4]">
                  Loyer : {formatNumber(tenantForExit.loyerMensuel)} FCFA
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#A8B4C4] uppercase mb-1">
                  Date de sortie
                </label>
                <input
                  type="date"
                  value={exitDate}
                  onChange={(e) => setExitDate(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E]/20 text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#A8B4C4] uppercase mb-1">
                  Retenue sur caution (FCFA)
                </label>
                <input
                  type="number"
                  value={retenueCaution}
                  onChange={(e) => setRetenueCaution(Number(e.target.value))}
                  min={0}
                  className="w-full p-2.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E]/20 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#A8B4C4] uppercase mb-1">
                  Observations
                </label>
                <textarea
                  value={exitObservations}
                  onChange={(e) => setExitObservations(e.target.value)}
                  rows={2}
                  className="w-full p-2.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E]/20 text-white"
                  placeholder="Dégradations, état général..."
                />
              </div>

              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px]">
                ⚠️ Cette action va :
                <ul className="list-disc ml-4 mt-1 space-y-0.5">
                  <li>Créer un état des lieux de sortie</li>
                  <li>Marquer le bien comme "Vacant"</li>
                  <li>Archiver le locataire</li>
                </ul>
              </div>
            </div>

            <div className="p-4 border-t border-rose-500/20 flex items-center justify-end gap-2 bg-[#1E2E45]/40">
              <button
                onClick={() => setTenantForExit(null)}
                className="px-4 py-2 rounded-xl bg-[#0A111D] text-[#A8B4C4] hover:text-white text-xs font-semibold cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={handleConfirmExit}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-rose-500 to-rose-600 text-white font-bold text-xs shadow-lg hover:scale-105 transition-all flex items-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Confirmer la Sortie</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Fiche de Renseignements */}
      {selectedTenantForDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-[#162133] border border-[#C9A96E]/30 rounded-3xl w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col">
            <div className="p-4 border-b border-[#C9A96E]/20 flex items-center justify-between bg-[#1E2E45]/80 no-print">
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <FileText className="w-5 h-5 text-[#C9A96E]" />
                <span>Fiche de Renseignements Locataire</span>
              </div>
              <div className="flex items-center gap-2">
                {onOpenTenantCharges && (
                  <button
                    type="button"
                    onClick={() => {
                      const t = selectedTenantForDetails;
                      setSelectedTenantForDetails(null);
                      onOpenTenantCharges(t);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    title="Gérer les charges du locataire (Eau, Électricité, Nettoyage)"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Charges</span>
                  </button>
                )}
                {onOpenEntryReceipt && (
                  <button
                    type="button"
                    onClick={() => {
                      const t = selectedTenantForDetails;
                      setSelectedTenantForDetails(null);
                      if (t) onOpenEntryReceipt(t);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    title="Consulter et imprimer le reçu d'entrée du locataire"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Reçu d'entrée</span>
                  </button>
                )}
                <button
                  onClick={() => window.print()}
                  className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#C9A96E] to-[#A07840] text-[#0F1B2D] font-bold text-xs shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Imprimer
                </button>
                <button
                  onClick={() => setSelectedTenantForDetails(null)}
                  className="p-1 rounded-lg text-[#A8B4C4] hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="p-8 bg-white text-neutral-900 rounded-b-3xl font-sans text-xs print-container">
              <div className="text-center border-b-2 border-neutral-900 pb-3 mb-4">
                <h2 className="text-xl font-black uppercase tracking-wider text-neutral-900">
                  FICHE DE RENSEIGNEMENTS DU LOCATAIRE
                </h2>
                <div className="text-[10px] text-neutral-600 font-semibold uppercase">
                  FITAL-IMMO · DOSSIER DE LOCATION
                </div>
              </div>

              <div className="space-y-4">
                <div className="border border-neutral-300 rounded-xl p-4 bg-neutral-50">
                  <div className="font-bold text-neutral-900 uppercase text-[11px] mb-2 border-b border-neutral-200 pb-1">
                    1. ÉTAT CIVIL & IDENTIFICATION
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-neutral-500">Nom & Prénom : </span>
                      <strong className="text-neutral-900">
                        {selectedTenantForDetails.prenom}{" "}
                        {selectedTenantForDetails.nom}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500">
                        {getPieceLabel(selectedTenantForDetails.typePiece)}{" "}
                        :{" "}
                      </span>
                      <strong className="font-mono text-neutral-900">
                        {selectedTenantForDetails.cni || "—"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500">
                        Date de délivrance :{" "}
                      </span>
                      <strong className="text-neutral-900">
                        {selectedTenantForDetails.dateDelivrancePiece
                          ? formatDate(selectedTenantForDetails.dateDelivrancePiece)
                          : "Non renseignée"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500">Téléphone : </span>
                      <strong className="text-neutral-900">
                        {selectedTenantForDetails.telephone || "—"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500">Email : </span>
                      <strong className="text-neutral-900">
                        {selectedTenantForDetails.email || "—"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500">Profession : </span>
                      <strong className="text-neutral-900">
                        {selectedTenantForDetails.profession || "—"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500">Employeur : </span>
                      <strong className="text-neutral-900">
                        {selectedTenantForDetails.employeur || "—"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500">
                        Salaire Mensuel :{" "}
                      </span>
                      <strong className="font-mono text-neutral-900">
                        {formatCurrency(
                          selectedTenantForDetails.revenuMensuel || 0,
                        )}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500">Solvabilité : </span>
                      <strong className="text-emerald-700 font-bold">
                        {getSolvabilite(selectedTenantForDetails)}/100
                      </strong>
                    </div>

                    {canManageTenants && (
                      <div className="col-span-2 pt-3 border-t border-neutral-200 no-print">
                        {isEditingTenantInfo ? (
                          <div className="p-4 bg-neutral-100 rounded-xl border border-neutral-300 space-y-3">
                            <div className="font-bold text-neutral-800 text-sm flex items-center justify-between">
                              <span>Modifier les informations du locataire</span>
                              <button
                                type="button"
                                disabled={isSavingTenantInfo}
                                onClick={() => {
                                  setTenantInfoError("");
                                  setIsEditingTenantInfo(false);
                                }}
                                className="text-xs text-neutral-500 hover:text-neutral-900 disabled:opacity-50"
                              >
                                Annuler
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[10px] text-neutral-600 font-bold mb-1">
                                  Prénom
                                </label>
                                <input
                                  type="text"
                                  value={editPrenom}
                                  onChange={(e) => setEditPrenom(e.target.value)}
                                  required
                                  className="w-full p-2 rounded-lg border border-neutral-300 bg-white text-neutral-900 text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-neutral-600 font-bold mb-1">
                                  Nom
                                </label>
                                <input
                                  type="text"
                                  value={editNom}
                                  onChange={(e) => setEditNom(e.target.value)}
                                  required
                                  className="w-full p-2 rounded-lg border border-neutral-300 bg-white text-neutral-900 text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-neutral-600 font-bold mb-1">
                                  Téléphone
                                </label>
                                <input
                                  type="tel"
                                  value={editTelephone}
                                  onChange={(e) => setEditTelephone(e.target.value)}
                                  className="w-full p-2 rounded-lg border border-neutral-300 bg-white text-neutral-900 text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-neutral-600 font-bold mb-1">
                                  Adresse e-mail
                                </label>
                                <input
                                  type="email"
                                  value={editEmail}
                                  onChange={(e) => setEditEmail(e.target.value)}
                                  className="w-full p-2 rounded-lg border border-neutral-300 bg-white text-neutral-900 text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-neutral-600 font-bold mb-1">
                                  Type de pièce d'identité
                                </label>
                                <select
                                  value={editTypePiece}
                                  onChange={(e) => setEditTypePiece(e.target.value)}
                                  className="w-full p-2 rounded-lg border border-neutral-300 bg-white text-neutral-900 text-xs"
                                >
                                  <option value="CNI">CNI</option>
                                  <option value="PASSEPORT">Passeport</option>
                                  <option value="CARTE_CONSULAIRE">Carte Consulaire</option>
                                  <option value="AUTRE">Autre</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-[10px] text-neutral-600 font-bold mb-1">
                                  Numéro de pièce d'identité
                                </label>
                                <input
                                  type="text"
                                  value={editCni}
                                  onChange={(e) => setEditCni(e.target.value)}
                                  className="w-full p-2 rounded-lg border border-neutral-300 bg-white text-neutral-900 text-xs"
                                />
                              </div>
                            </div>
                            <div className="rounded-lg border border-[#C9A96E]/60 bg-white p-3">
                              <label
                                htmlFor="tenant-identity-issue-date"
                                className="block text-xs text-neutral-800 font-bold mb-1.5"
                              >
                                Date de délivrance de la pièce d'identité
                                <span className="ml-1 font-normal text-neutral-500">
                                  (facultative)
                                </span>
                              </label>
                              <input
                                id="tenant-identity-issue-date"
                                name="dateDelivrancePiece"
                                type="date"
                                value={editDateDelivrancePiece}
                                onChange={(e) =>
                                  setEditDateDelivrancePiece(e.target.value)
                                }
                                className="block w-full min-h-10 p-2 rounded-lg border border-neutral-300 bg-white text-neutral-900 text-sm"
                              />
                            </div>
                            {tenantInfoError && (
                              <p role="alert" className="text-xs font-semibold text-red-700">
                                {tenantInfoError}
                              </p>
                            )}
                            <div className="flex justify-end gap-2 pt-1">
                              <button
                                type="button"
                                disabled={isSavingTenantInfo}
                                onClick={() => {
                                  setTenantInfoError("");
                                  setIsEditingTenantInfo(false);
                                }}
                                className="px-3 py-2 rounded-lg bg-neutral-200 text-neutral-700 text-xs hover:bg-neutral-300 disabled:opacity-50"
                              >
                                Annuler
                              </button>
                              <button
                                type="button"
                                disabled={isSavingTenantInfo || !editNom.trim() || !editPrenom.trim()}
                                onClick={async () => {
                                  if (!selectedTenantForDetails || !onUpdateTenant) {
                                    setTenantInfoError("La modification n'est pas disponible pour ce compte.");
                                    return;
                                  }
                                  setIsSavingTenantInfo(true);
                                  setTenantInfoError("");
                                  try {
                                    const updatedTenant: Tenant = {
                                      ...selectedTenantForDetails,
                                      nom: editNom.trim(),
                                      prenom: editPrenom.trim(),
                                      telephone: editTelephone.trim(),
                                      email: editEmail.trim(),
                                      typePiece: editTypePiece,
                                      cni: editCni.trim(),
                                      dateDelivrancePiece: editDateDelivrancePiece || undefined,
                                    };
                                    const saved = await onUpdateTenant(updatedTenant);
                                    if (saved === false) {
                                      setTenantInfoError("Les informations n'ont pas pu être enregistrées. Vérifiez vos permissions et réessayez.");
                                      return;
                                    }
                                    setSelectedTenantForDetails(updatedTenant);
                                    setIsEditingTenantInfo(false);
                                    setTenantInfoSuccess("Les informations du locataire ont été enregistrées.");
                                  } catch (error) {
                                    setTenantInfoError(
                                      error instanceof Error
                                        ? error.message
                                        : "Une erreur est survenue pendant l'enregistrement.",
                                    );
                                  } finally {
                                    setIsSavingTenantInfo(false);
                                  }
                                }}
                                className="px-4 py-2 rounded-lg bg-[#C9A96E] hover:bg-[#B38A50] text-[#0F1B2D] font-bold text-xs disabled:opacity-50"
                              >
                                {isSavingTenantInfo ? "Enregistrement..." : "Enregistrer les informations"}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setEditNom(selectedTenantForDetails.nom || "");
                                setEditPrenom(selectedTenantForDetails.prenom || "");
                                setEditTelephone(selectedTenantForDetails.telephone || "");
                                setEditEmail(selectedTenantForDetails.email || "");
                                setEditTypePiece(selectedTenantForDetails.typePiece || "CNI");
                                setEditCni(selectedTenantForDetails.cni || "");
                                setEditDateDelivrancePiece(selectedTenantForDetails.dateDelivrancePiece || "");
                                setTenantInfoError("");
                                setTenantInfoSuccess("");
                                setIsEditingTenantInfo(true);
                              }}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#C9A96E] hover:bg-[#B38A50] text-[#0F1B2D] font-bold text-xs shadow-sm cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              <span>Modifier les informations</span>
                            </button>
                            {tenantInfoSuccess && (
                              <p role="status" className="text-xs font-semibold text-emerald-700">
                                {tenantInfoSuccess}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="border border-neutral-300 rounded-xl p-4 bg-neutral-50">
                  <div className="font-bold text-neutral-900 uppercase text-[11px] mb-2 border-b border-neutral-200 pb-1">
                    2. CONJOINT(E)
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-neutral-500">Nom : </span>
                      <strong className="text-neutral-900">
                        {selectedTenantForDetails.conjointNom ||
                          "Non renseigné"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500">Téléphone : </span>
                      <strong className="text-neutral-900">
                        {selectedTenantForDetails.conjointTelephone ||
                          "Non renseigné"}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="border border-neutral-300 rounded-xl p-4 bg-neutral-50">
                  <div className="font-bold text-neutral-900 uppercase text-[11px] mb-2 border-b border-neutral-200 pb-1">
                    3. LOGEMENT
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-neutral-500">Bien : </span>
                      <strong className="text-neutral-900">
                        {selectedTenantForDetails.bienNom ||
                          properties.find(
                            (p) => p.id === selectedTenantForDetails.bienId,
                          )?.nom ||
                          (units as any[]).find(
                            (u: any) =>
                              u.id === selectedTenantForDetails.bienId,
                          )?.nom ||
                          "Bien non référencé"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500">Loyer : </span>
                      <strong className="text-neutral-900 font-mono">
                        {formatCurrency(selectedTenantForDetails.loyerMensuel)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500">Date d'entrée : </span>
                      <strong className="text-neutral-900">
                        {formatDate(selectedTenantForDetails.dateEntree)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-neutral-500">Statut : </span>
                      <strong
                        className={
                          selectedTenantForDetails.statut === "À jour"
                            ? "text-emerald-700"
                            : "text-rose-700"
                        }
                      >
                        {selectedTenantForDetails.statut}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-8 pt-6 mt-6 border-t border-neutral-300">
                <div>
                  <div className="font-bold text-neutral-700">
                    Signature Locataire :
                  </div>
                  <div className="h-14 border border-dashed border-neutral-400 rounded-lg mt-1 p-1">
                    <span className="text-[10px] text-neutral-400 italic">
                      Lu et approuvé
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-neutral-700">
                    Visa Gérance :
                  </div>
                  <div className="h-14 border border-dashed border-neutral-400 rounded-lg mt-1 p-1 flex items-center justify-center">
                    <span className="text-[10px] font-bold text-amber-800 uppercase">
                      ★ DOSSIER VALIDÉ ★
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Ajouter un Nouveau Locataire */}
      {canManageTenants && isAddTenantModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-[#162133] border border-[#C9A96E]/30 rounded-3xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="p-5 border-b border-[#C9A96E]/20 flex items-center justify-between bg-[#1E2E45]/80 sticky top-0 z-10">
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <Users className="w-5 h-5 text-[#C9A96E]" />
                <span>Nouveau Locataire</span>
              </div>
              <button
                onClick={() => setIsAddTenantModalOpen(false)}
                className="text-[#A8B4C4] hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={handleSubmitTenant}
              className="p-6 space-y-4 text-xs"
            >
              {/* Ligne 1 : Prénom + Nom */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#A8B4C4] uppercase mb-1">
                    Prénom
                  </label>
                  <input
                    type="text"
                    value={prenom}
                    onChange={(e) => setPrenom(e.target.value)}
                    required
                    className="w-full p-2.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E]/20 text-white"
                    placeholder="Amadou"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#A8B4C4] uppercase mb-1">
                    Nom
                  </label>
                  <input
                    type="text"
                    value={nom}
                    onChange={(e) => setNom(e.target.value)}
                    required
                    className="w-full p-2.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E]/20 text-white"
                    placeholder="FALL"
                  />
                </div>
              </div>

              {/* Ligne 2 : Type pièce + N° pièce */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#A8B4C4] uppercase mb-1">
                    Type de pièce
                  </label>
                  <select
                    value={typePiece}
                    onChange={(e) => setTypePiece(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E]/20 text-white"
                  >
                    <option value="CNI">CNI</option>
                    <option value="PASSEPORT">Passeport</option>
                    <option value="CARTE_CONSULAIRE">Carte Consulaire</option>
                    <option value="AUTRE">Autre</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#A8B4C4] uppercase mb-1">
                    N° de la pièce (facultatif)
                  </label>
                  <input
                    type="text"
                    value={cni}
                    onChange={(e) => setCni(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E]/20 text-white"
                    placeholder={
                      typePiece === "CNI"
                        ? "1 755 1989 00412"
                        : typePiece === "PASSEPORT"
                          ? "SN1234567"
                          : "..."
                    }
                  />
                </div>
              </div>

              {/* Date de délivrance pièce */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#A8B4C4] uppercase mb-1">
                    Date de délivrance (facultative)
                  </label>
                  <input
                    type="date"
                    value={dateDelivrancePiece}
                    onChange={(e) => setDateDelivrancePiece(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E]/20 text-white"
                  />
                </div>
              </div>

              {/* Ligne 3 : Téléphone + Email */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#A8B4C4] uppercase mb-1">
                    Téléphone
                  </label>
                  <input
                    type="text"
                    value={telephone}
                    onChange={(e) => setTelephone(e.target.value)}
                    required
                    className="w-full p-2.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E]/20 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#A8B4C4] uppercase mb-1">
                    Email (optionnel)
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E]/20 text-white"
                    placeholder="nom@email.com"
                  />
                </div>
              </div>

              {/* Ligne 4 : Profession + Employeur */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#A8B4C4] uppercase mb-1">
                    Profession
                  </label>
                  <input
                    type="text"
                    value={profession}
                    onChange={(e) => setProfession(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E]/20 text-white"
                    placeholder="Ingénieur, Médecin..."
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#A8B4C4] uppercase mb-1">
                    Employeur
                  </label>
                  <input
                    type="text"
                    value={employeur}
                    onChange={(e) => setEmployeur(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E]/20 text-white"
                    placeholder="Orange, Total..."
                  />
                </div>
              </div>

              {/* Ligne 5 : Bien + Loyer */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#A8B4C4] uppercase mb-1">
                    Bien à Louer
                  </label>
                  <select
                    value={bienId}
                    onChange={(e) => {
                      const newId = e.target.value;
                      setBienId(newId);
                      const selectedProp = properties.find(
                        (p) => p.id === newId,
                      );
                      if (selectedProp) {
                        setLoyerMensuel(
                          selectedProp.loyerTotal ||
                            selectedProp.loyerBase +
                              (selectedProp.charges || 0),
                        );
                        return;
                      }
                      const selectedUnit = (units as any[]).find(
                        (u: any) => u.id === newId,
                      );
                      if (selectedUnit) {
                        setLoyerMensuel(
                          (selectedUnit.loyerBase || 0) +
                            (selectedUnit.charges || 0),
                        );
                      }
                    }}
                    required
                    className="w-full p-2.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E]/20 text-white"
                  >
                    <option value="">— Choisir un bien —</option>
                    {allVacantOptions.length === 0 ? (
                      <option value="" disabled>
                        Aucun bien vacant disponible
                      </option>
                    ) : (
                      <>
                        {vacantProperties.length > 0 && (
                          <optgroup label="🏠 Biens simples">
                            {vacantProperties.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.nom} (
                                {formatNumber(p.loyerTotal || p.loyerBase)}{" "}
                                FCFA)
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {vacantUnits.length > 0 && (
                          <optgroup label="🏢 Espaces d'immeubles">
                            {vacantUnits.map((u: any) => (
                              <option key={u.id} value={u.id}>
                                {u.nom} (
                                {formatNumber(
                                  (u.loyerBase || 0) + (u.charges || 0),
                                )}{" "}
                                FCFA)
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#C9A96E] uppercase mb-1">
                    Loyer Mensuel (FCFA)
                  </label>
                  <input
                    type="number"
                    value={loyerMensuel || ""}
                    onChange={(e) => setLoyerMensuel(Number(e.target.value))}
                    required
                    min={0}
                    className="w-full p-2.5 rounded-xl bg-[#1E2E45] border border-[#C9A96E] text-white font-mono font-bold"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-[#C9A96E]/15 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsAddTenantModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#1E2E45] text-[#A8B4C4] cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isSavingNewTenant}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#C9A96E] to-[#A07840] text-[#0F1B2D] font-bold shadow-lg hover:scale-105 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isSavingNewTenant
                      ? "Enregistrement..."
                      : "Enregistrer le Locataire"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mobile Money Modal */}
      {selectedTenantForPayment && (
        <Suspense fallback={null}>
          <MobileMoneyPaymentModal
            isOpen={!!selectedTenantForPayment}
            onClose={() => setSelectedTenantForPayment(null)}
            amount={
              selectedTenantForPayment.arrieresCumules ||
              selectedTenantForPayment.loyerMensuel
            }
            tenantName={`${selectedTenantForPayment.prenom} ${selectedTenantForPayment.nom}`}
            tenantPhone={selectedTenantForPayment.telephone}
            propertyNom={selectedTenantForPayment.bienNom}
            period={selectedPeriod}
            reference={createDocumentNumber(settings?.prefixPaiement, "PAY-")}
            settings={settings}
            tenantId={selectedTenantForPayment.id}
            payments={payments}
            waveNumero={settings?.waveNumero}
            orangeMoneyCode={settings?.orangeMoneyCode}
            whatsappBusiness={settings?.whatsappBusiness}
            currentUser={currentUser}
            onConfirmPayment={async (amount, method, transactionRef) => {
              const property = properties.find(
                (item) => item.id === selectedTenantForPayment.bienId,
              );
              const ownerId =
                property?.proprietaireId ||
                selectedTenantForPayment.proprietaireId;
              const owner = owners.find((item) => item.id === ownerId);
              if (!property || !ownerId || !onAddPayment) {
                alert(
                  "Impossible d'enregistrer le paiement : bien, propriétaire ou service de paiement indisponible.",
                );
                return false;
              }

              const payment = createPendingMobilePayment({
                tenant: selectedTenantForPayment,
                property,
                owner,
                amount,
                method,
                transactionId: transactionRef,
                period: selectedPeriod,
                settings,
                currentUser,
              });
              const saved = await onAddPayment(payment);
              if (saved) setSelectedTenantForPayment(null);
              return saved;
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
