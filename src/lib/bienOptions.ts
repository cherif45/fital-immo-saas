/**
 * ============================================================
 * OPTIONS DE BIEN — SÉLECTEURS FACTURES / TRAVAUX (Anomalie 4)
 * ------------------------------------------------------------
 * `App.tsx` transmet déjà `buildings`, `units` et `properties` à
 * `InvoicesView`, mais ce composant n'utilisait que `properties` :
 * les immeubles et les logements étaient donc invisibles dans les
 * deux listes de sélection, et seul le premier bien était proposée.
 *
 * Ce helper construit une liste complète et cohérente :
 *   - Immeubles  (Building.id)
 *   - Logements  (Unit.id)
 *   - Biens indépendants / rattachés (Property.id)
 *
 * Règles impératives :
 *   - l'identifiant d'une option est TOUJOURS l'id stable de
 *     l'objet (jamais le nom) ;
 *   - le propriétaire et le locataire sont retrouvés par ces ids ;
 *   - `bienId`, `bienNom` et `proprietaireId` enregistrés sur la
 *     facture permettent au bulletin de rattacher le décaissement
 *     au bon immeuble (règle d'imputation de `bulletinScope`).
 *
 * Testé dans `tests/invoices-bien-options.test.ts`.
 * ============================================================
 */
import type { Building, Property, Tenant, Unit } from "../types";

export type BienCategorie = "immeuble" | "unite" | "bien";

export interface BienOption {
  /** Identifiant STABLE : Building.id / Unit.id / Property.id. */
  id: string;
  /** Libellé affiché dans le sélecteur. */
  nom: string;
  /** Sous-titre (immeuble, quartier, référence…). */
  detail?: string;
  categorie: BienCategorie;
  /** Regroupement affiché en `<optgroup>`. */
  groupe: string;
  /** Propriétaire rattaché, si l'objet en porte un. */
  proprietaireId?: string;
  /** Immeuble parent (Unit.buildingId / Property.buildingId). */
  immeubleId?: string;
  /** Nom de l'immeuble parent, s'il est connu. */
  immeubleNom?: string;
  /**
   * Quartier / adresse / ville — valeurs RÉELLES du modèle,
   * jamais inventées (absent = champ non renseigné).
   */
  quartier?: string;
  /** Type de l'objet (Unit.type / Property.type / Building.type). */
  type?: string;
}

export interface BienCatalogue {
  buildings: Building[];
  units: Unit[];
  properties: Property[];
  tenants?: Tenant[];
}

const GROUP_IMMEUBLE = "Immeubles";
const GROUP_UNITE = "Logements";
const GROUP_BIEN_INDEPENDANT = "Biens indépendants";
const GROUP_BIEN_RATTACHE = "Biens rattachés à un immeuble";

/**
 * Première localisation réellement renseignée parmi les champs du
 * modèle. Retourne `undefined` si aucun n'est rempli : on ne
 * fabrique jamais un quartier ou une adresse.
 */
function localisation(
  ...candidats: Array<string | undefined | null>
): string | undefined {
  for (const valeur of candidats) {
    const nettoye = (valeur || "").trim();
    if (nettoye) return nettoye;
  }
  return undefined;
}

/**
 * Construit la liste complète des biens sélectionnables, en
 * identifiant clairement immeubles, logements et biens, avec le
 * contexte (immeuble parent + quartier) nécessaire à un sélecteur
 * progressif lisible.
 */
export function buildBienOptions(catalogue: BienCatalogue): BienOption[] {
  const buildings = catalogue.buildings || [];
  const units = catalogue.units || [];
  const properties = catalogue.properties || [];

  const batimentParId = new Map<string, Building>(
    buildings.map((b) => [b.id, b]),
  );

  const immeubles: BienOption[] = buildings.map((b) => {
    const quartier = localisation(b.quartier, b.adresse, b.ville);
    return {
      id: b.id,
      nom: b.nom,
      detail: quartier || b.ref || undefined,
      categorie: "immeuble",
      groupe: GROUP_IMMEUBLE,
      proprietaireId: b.proprietaireId,
      quartier,
      type: b.type,
    };
  });

  const logements: BienOption[] = units.map((u) => {
    const batiment = batimentParId.get(u.buildingId);
    const quartier = batiment
      ? localisation(batiment.quartier, batiment.adresse, batiment.ville)
      : undefined;
    const immeubleNom = batiment?.nom || u.buildingNom || undefined;
    const contexte = [
      immeubleNom ? prefixeImmeuble(immeubleNom) : undefined,
      quartier,
    ]
      .filter(Boolean)
      .join(" — ");
    return {
      id: u.id,
      nom: u.nom,
      detail: contexte || u.type || undefined,
      categorie: "unite",
      groupe: GROUP_UNITE,
      proprietaireId: u.proprietaireId || batiment?.proprietaireId,
      immeubleId: u.buildingId || undefined,
      immeubleNom,
      quartier,
      type: u.type,
    };
  });

  const biens: BienOption[] = properties.map((p) => {
    const batiment = p.buildingId
      ? batimentParId.get(p.buildingId)
      : undefined;
    const quartier = localisation(p.quartier, p.adresse, p.ville);
    const contexte = [
      batiment ? prefixeImmeuble(batiment.nom) : undefined,
      batiment
        ? localisation(batiment.quartier, batiment.adresse, batiment.ville)
        : undefined,
    ]
      .filter(Boolean)
      .join(" — ");
    return {
      id: p.id,
      nom: p.nom,
      detail: contexte ? `${quartier ? `${quartier} — ` : ""}${contexte}` : quartier || p.ref || undefined,
      categorie: "bien",
      groupe: p.buildingId ? GROUP_BIEN_RATTACHE : GROUP_BIEN_INDEPENDANT,
      proprietaireId: p.proprietaireId,
      immeubleId: p.buildingId || undefined,
      immeubleNom: batiment?.nom,
      quartier,
      type: p.type,
    };
  });

  return [...immeubles, ...logements, ...biens];
}

/** « Immeuble » devant un nom d'immeuble (sans le doubler). */
function prefixeImmeuble(nom: string): string {
  const nettoye = (nom || "").trim();
  if (!nettoye) return "";
  return /^immeuble\b/i.test(nettoye) ? nettoye : `Immeuble ${nettoye}`;
}

/**
 * Regroupe les options par libellé d'optgroup, en conservant l'ordre
 * d'apparition (Immeubles → Logements → Biens).
 */
export function grouperBienOptions(
  options: BienOption[],
): Array<{ groupe: string; options: BienOption[] }> {
  const groupes: Array<{ groupe: string; options: BienOption[] }> = [];
  const index = new Map<string, number>();
  options.forEach((option) => {
    const i = index.get(option.groupe);
    if (i === undefined) {
      index.set(option.groupe, groupes.length);
      groupes.push({ groupe: option.groupe, options: [option] });
    } else {
      groupes[i].options.push(option);
    }
  });
  return groupes;
}

/** Option correspondant à un identifiant stable (jamais le nom). */
export function trouverBienOption(
  options: BienOption[],
  bienId?: string | null,
): BienOption | undefined {
  if (!bienId) return undefined;
  return options.find((option) => option.id === bienId);
}

export interface ResolutionBien {
  bienId: string;
  bienNom: string;
  proprietaireId?: string;
  /** Locataire occupant éventuel du bien. */
  locataireId?: string;
  locataireNom?: string;
  categorie: BienCategorie;
}

const nomComplet = (t?: { prenom?: string; nom?: string }) =>
  t ? `${t.prenom || ""} ${t.nom || ""}`.trim() : undefined;

/**
 * Retrouve propriétaire et locataire d'un bien à partir de son
 * identifiant stable.
 */
export function resolverBien(
  catalogue: BienCatalogue,
  bienId?: string | null,
): ResolutionBien | null {
  if (!bienId) return null;
  const tenants = catalogue.tenants || [];

  const building = (catalogue.buildings || []).find((b) => b.id === bienId);
  if (building) {
    // Immeuble : locataire = premier occupant d'une de ses unités.
    const unitIds = new Set(
      (catalogue.units || [])
        .filter((u) => u.buildingId === building.id)
        .map((u) => u.id),
    );
    const tenant = tenants.find((t) => unitIds.has(t.bienId));
    return {
      bienId: building.id,
      bienNom: building.nom,
      proprietaireId: building.proprietaireId,
      locataireId: tenant?.id,
      locataireNom: nomComplet(tenant),
      categorie: "immeuble",
    };
  }

  const unit = (catalogue.units || []).find((u) => u.id === bienId);
  if (unit) {
    const tenant =
      tenants.find((t) => t.bienId === unit.id) ||
      tenants.find((t) => t.id === unit.locataireActuelId);
    return {
      bienId: unit.id,
      bienNom: unit.nom,
      proprietaireId:
        unit.proprietaireId ||
        (catalogue.buildings || []).find((b) => b.id === unit.buildingId)
          ?.proprietaireId,
      locataireId: tenant?.id || unit.locataireActuelId,
      locataireNom: nomComplet(tenant) || unit.locataireActuelNom,
      categorie: "unite",
    };
  }

  const property = (catalogue.properties || []).find((p) => p.id === bienId);
  if (property) {
    const tenant =
      tenants.find((t) => t.bienId === property.id) ||
      tenants.find((t) => t.id === property.locataireActuelId);
    return {
      bienId: property.id,
      bienNom: property.nom,
      proprietaireId: property.proprietaireId,
      locataireId: tenant?.id || property.locataireActuelId,
      locataireNom: nomComplet(tenant) || property.locataireActuelNom,
      categorie: "bien",
    };
  }

  return null;
}

// ============================================================
// SÉLECTEUR PROGRESSIF (Problème 2 — Factures & Adhésions)
// ------------------------------------------------------------
// Parcours attendu :
//   1. catégorie  : Immeuble / Logement / Bien indépendant / Bien
//                   rattaché ;
//   2. immeuble   : nom + quartier ou adresse réels ;
//   3. logements  : UNIQUEMENT ceux de l'immeuble choisi, chacun
//                   identifié par son nom/type ET son immeuble ;
//   4. bien libre : nom + quartier/adresse.
// Les deux chambres homonymes de deux immeubles distincts restent
// donc différenciées par le contexte d'immeuble du libellé.
// ============================================================

export type CategorieSelector =
  | "immeuble"
  | "unite"
  | "bien"
  | "bien-rattache";

export interface CategorieOption {
  id: CategorieSelector;
  label: string;
  aide: string;
}

/** Catégories réellement présentes dans les données de l'agence. */
export function listerCategories(options: BienOption[]): CategorieOption[] {
  const dispo = new Set(options.map((o) => o.categorie));
  const rattaches = options.some(
    (o) => o.categorie === "bien" && !!o.immeubleId,
  );
  const independants = options.some(
    (o) => o.categorie === "bien" && !o.immeubleId,
  );

  const toutes: Array<CategorieOption & { present: boolean }> = [
    {
      id: "immeuble",
      label: "Immeuble",
      aide: "Sélectionner un immeuble, puis l'un de ses logements",
      present: dispo.has("immeuble"),
    },
    {
      id: "unite",
      label: "Logement",
      aide: "Chambre, appartement ou magasin louable",
      present: dispo.has("unite"),
    },
    {
      id: "bien",
      label: "Bien indépendant",
      aide: "Bien non rattaché à un immeuble",
      present: independants,
    },
    {
      id: "bien-rattache",
      label: "Bien rattaché à un immeuble",
      aide: "Bien rattaché à un immeuble existant",
      present: rattaches,
    },
  ];

  return toutes
    .filter((c) => c.present)
    .map(({ id, label, aide }) => ({ id, label, aide }));
}

/** Options d'une catégorie (identifiants stables uniquement). */
export function optionsPourCategorie(
  options: BienOption[],
  categorie?: CategorieSelector | null,
): BienOption[] {
  if (!categorie) return [];
  switch (categorie) {
    case "immeuble":
      return options.filter((o) => o.categorie === "immeuble");
    case "unite":
      return options.filter((o) => o.categorie === "unite");
    case "bien":
      return options.filter((o) => o.categorie === "bien" && !o.immeubleId);
    case "bien-rattache":
      return options.filter((o) => o.categorie === "bien" && !!o.immeubleId);
    default:
      return [];
  }
}

/** Immeubles proposés au 1ᵉʳ niveau. */
export function immeublesDeOptions(options: BienOption[]): BienOption[] {
  return options.filter((o) => o.categorie === "immeuble");
}

/**
 * Logements d'un immeuble — après le choix de l'immeuble, seuls ses
 * logements sont proposés. Retourne `[]` tant qu'aucun immeuble
 * n'est choisi.
 */
export function logementsDeImmeuble(
  options: BienOption[],
  immeubleId?: string | null,
): BienOption[] {
  const id = (immeubleId || "").trim();
  if (!id) return [];
  return options.filter(
    (o) => o.categorie === "unite" && o.immeubleId === id,
  );
}

/**
 * Libellé progressif complet, contextualisé :
 *   - Immeuble  → « Immeuble Résidence A — Grand Standing »
 *   - Logement  → « Chambre 02 — Immeuble Résidence A — Grand Standing »
 *   - Indépend. → « Boutique — Mbour 1 »
 * Seules des valeurs réelles du modèle sont utilisées.
 */
export function libelleProgressif(option: BienOption): string {
  if (!option) return "";
  const contexte = [
    option.immeubleNom ? prefixeImmeuble(option.immeubleNom) : undefined,
    option.quartier,
  ]
    .filter(Boolean)
    .join(" — ");

  if (option.categorie === "immeuble") {
    return [prefixeImmeuble(option.nom), option.quartier]
      .filter(Boolean)
      .join(" — ");
  }

  return [option.nom, contexte].filter(Boolean).join(" — ");
}

/**
 * Première catégorie disponible (sert à initialiser le sélecteur
 * progressif sans casser la sélection existante).
 */
export function premiereCategorie(
  options: BienOption[],
): CategorieSelector | null {
  const categories = listerCategories(options);
  return categories.length > 0 ? categories[0].id : null;
}
