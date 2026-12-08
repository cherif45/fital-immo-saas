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
 * Construit la liste complète des biens sélectionnables, en
 * identifiant clairement immeubles, logements et biens.
 */
export function buildBienOptions(catalogue: BienCatalogue): BienOption[] {
  const buildings = catalogue.buildings || [];
  const units = catalogue.units || [];
  const properties = catalogue.properties || [];

  const immeubles: BienOption[] = buildings.map((b) => ({
    id: b.id,
    nom: b.nom,
    detail: b.ref || b.adresse || undefined,
    categorie: "immeuble",
    groupe: GROUP_IMMEUBLE,
    proprietaireId: b.proprietaireId,
  }));

  const logements: BienOption[] = units.map((u) => ({
    id: u.id,
    nom: u.nom,
    detail: u.buildingNom || u.type || undefined,
    categorie: "unite",
    groupe: GROUP_UNITE,
    proprietaireId: u.proprietaireId,
  }));

  const biens: BienOption[] = properties.map((p) => ({
    id: p.id,
    nom: p.nom,
    detail: p.quartier || p.ref || undefined,
    categorie: "bien",
    groupe: p.buildingId ? GROUP_BIEN_RATTACHE : GROUP_BIEN_INDEPENDANT,
    proprietaireId: p.proprietaireId,
  }));

  return [...immeubles, ...logements, ...biens];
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
