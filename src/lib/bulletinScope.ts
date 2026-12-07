/**
 * ============================================================
 * PÉRIMÈTRE « IMMEUBLE » DU BULLETIN DE VERSEMENT (Problème 3)
 * ------------------------------------------------------------
 * Un décaissement rattaché à un bien (facture de travaux,
 * intervention de maintenance) ne doit apparaître que dans le
 * bulletin de l'immeuble auquel ce bien appartient — jamais dans
 * ceux des autres immeubles du même propriétaire.
 *
 * Règle d'imputation, volontairement prudente (on ne masque JAMAIS
 * une opération qu'on ne sait pas attribuer) :
 *   1. aucun immeuble sélectionné                → inclure (vue d'ensemble) ;
 *   2. opération sans bienId                     → inclure (niveau propriétaire) ;
 *   3. bienId = immeuble sélectionné             → inclure (lien direct) ;
 *   4. bienId = identifiant d'une unité           → inclure si
 *      unit.buildingId === immeuble sélectionné ;
 *   5. bienId = identifiant d'un bien portant un buildingId → inclure si
 *      buildingId === immeuble sélectionné ;
 *   6. bienId = identifiant d'un immeuble CONNU   → inclure seulement si
 *      c'est l'immeuble sélectionné (un décaissement d'un immeuble n'est
 *      jamais affiché sur un autre) ;
 *   7. bienId sans buildingId, ou inconnu         → inclure (non résolu :
 *      ne jamais deviner, ne jamais rattaché arbitrairement à l'immeuble
 *      affiché, et ne jamais rattacher une ancienne opération à un bien).
 *
 * Aucun appariement par nom (bienNom) : seul un identifiant explicite
 * sert de preuve d'appartenance.
 *
 * Les déductions propriétaire (OwnerDeduction n'a pas de bienId dans le
 * modèle) restent au niveau propriétaire : elles sont toujours incluses.
 * ============================================================
 */

export interface BuildingScope {
  /** Immeuble sélectionné dans le bulletin ("" = tous les immeubles). */
  selectedBuildingId?: string;
  /** Unités connues : Unit.id → Unit.buildingId. */
  units?: Array<{ id: string; buildingId?: string } | null>;
  /** Biens connus : Property.id → Property.buildingId éventuel. */
  properties?: Array<{ id: string; buildingId?: string } | null>;
  /** Immeubles connus (sert à reconnaître un bienId = immeuble). */
  buildings?: Array<{ id: string } | null>;
}

/**
 * Vrai si l'opération rattachée à `bienId` appartient au périmètre de
 * l'immeuble sélectionné (voir la règle ci-dessus).
 */
export function isInBuildingScope(
  bienId: string | undefined | null,
  scope: BuildingScope,
): boolean {
  const selected = (scope.selectedBuildingId || "").trim();
  // 1. Aucune sélection : la vue d'ensemble affiche tout.
  if (!selected) return true;

  const id = (bienId || "").trim();
  // 2. Pas de bien rattaché : opération de niveau propriétaire.
  if (!id) return true;
  // 3. Lien direct vers l'immeuble sélectionné (données héritées).
  if (id === selected) return true;

  // 4. bienId = unité : l'immeuble de l'unité fait foi.
  const unit = (scope.units || []).find((u) => u && u.id === id);
  if (unit) return (unit.buildingId || "").trim() === selected;

  // 5. bienId = bien : buildingId du bien fait foi s'il existe.
  const property = (scope.properties || []).find((p) => p && p.id === id);
  if (property) {
    const buildingId = (property.buildingId || "").trim();
    return buildingId ? buildingId === selected : true;
  }

  // 6. bienId = immeuble connu : il n'appartient qu'à lui-même
  //    (l'égalité avec la sélection est traitée à l'étape 3).
  if ((scope.buildings || []).some((b) => b && b.id === id)) {
    return id === selected;
  }

  // 7. Non résolu : inclure plutôt que masquer.
  return true;
}

export interface DecaissementSource {
  id: string;
  libelle: string;
  montant: number;
  /** Bien rattaché éventuel (Property.id ou Unit.id). */
  bienId?: string;
}

export interface DecaissementLigne {
  id: string;
  libelle: string;
  montant: number;
  type: "PROPRIETAIRE" | "AUTRE";
}

/**
 * Construit les lignes de décaissement du bulletin en appliquant le
 * périmètre immeuble aux opérations rattachées à un bien.
 * Les déductions propriétaire sont toujours incluses (niveau propriétaire).
 */
export function buildDecaissementsLignes(args: {
  deductions: DecaissementSource[];
  invoices: DecaissementSource[];
  maintenance: DecaissementSource[];
  scope: BuildingScope;
}): DecaissementLigne[] {
  return [
    ...args.deductions.map((d) => ({
      id: d.id,
      libelle: d.libelle,
      montant: d.montant,
      type: "AUTRE" as const,
    })),
    ...args.invoices
      .filter((inv) => isInBuildingScope(inv.bienId, args.scope))
      .map((inv) => ({
        id: inv.id,
        libelle: inv.libelle,
        montant: inv.montant,
        type: "PROPRIETAIRE" as const,
      })),
    ...args.maintenance
      .filter((m) => isInBuildingScope(m.bienId, args.scope))
      .map((m) => ({
        id: m.id,
        libelle: m.libelle,
        montant: m.montant,
        type: "PROPRIETAIRE" as const,
      })),
  ];
}
