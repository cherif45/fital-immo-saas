/**
 * ============================================================
 * NUMÉROTATION DES LOCATAIRES DU BULLETIN DE VERSEMENT
 * ------------------------------------------------------------
 * Colonne « N° » ajoutée devant chaque ligne de locataire, sur
 * l'ensemble du bulletin (tableau 2 = loyers, tableau 3 =
 * arriérés ajoutés MANUELLEMENT).
 *
 * RÈGLES (mission « numérotation des locataires ») :
 *
 *   1. nombres simples 1, 2, 3, 4… attribués dans l'ordre des
 *      lignes du bulletin, d'abord le tableau des loyers puis le
 *      tableau des arriérés ;
 *   2. UN SEUL numéro par locataire : si le même locataire
 *      apparaît dans plusieurs tableaux (loyer ET arriéré), il
 *      garde partout le MÊME numéro — il n'est jamais compté
 *      deux fois ;
 *   3. sans doublon (deux locataires distincts n'ont jamais le
 *      même numéro) et sans numéro manquant (la suite va de 1 à
 *      N sans trou) ;
 *   4. la numérotation est RECALCULÉE à chaque composition du
 *      bulletin : retirer une ligne fait automatiquement
 *      décaler les numéros suivants ;
 *   5. AUCUNE donnée locataire n'est modifiée : la fonction est
 *      pure — elle ne fait que ranger des numéros.
 *
 * IDENTITÉ DU LOCATAIRE (ordre de résolution) :
 *
 *   a. la RÉFÉRENCE (`LOC-0042`…) est faisante loi lorsqu'elle
 *      est présente : c'est la même source dans les deux
 *      tableaux, donc le même locataire porte la même référence
 *      et retrouve son numéro ;
 *   b. une référence inconnue ne rejoint un numéro existant
 *      QUE par un nom enregistré auprès d'une ligne SANS
 *      référence (cas d'une ligne dont la référence n'a pas pu
 *      être résolue) : deux homonymes porteurs de références
 *      DIFFÉRENTES restent donc deux locataires distincts,
 *      numérotés 1, 2… ;
 *   c. sans référence exploitable (`—`, vide, absente), le NOM
 *      normalisé (casse et espaces ignorés) sert de clé.
 * ============================================================
 */

/** Ligne de locataire à numéroter (référence + nom affiché). */
export interface LigneLocataire {
  /** Référence du locataire (`LOC-0042`) si disponible. */
  ref?: string;
  /** Nom affiché du locataire. */
  nom?: string;
}

/** Référence exploitable : non vide et différente du tiret « — ». */
function refValide(ref?: string): string | null {
  const r = (ref ?? "").trim();
  return r && r !== "—" ? r : null;
}

/** Nom normalisé pour la comparaison (casse, espaces). */
function nomNormalise(nom?: string): string {
  return (nom ?? "").trim().replace(/\s+/g, " ").toUpperCase();
}

/**
 * Attribue à chaque ligne son numéro de locataire.
 *
 * @param lignes lignes de locataires dans l'ordre d'affichage
 *   (tableau des loyers puis tableau des arriérés).
 * @returns un tableau parallèle : `resultat[i]` est le numéro
 *   affiché à la iᵉ ligne. Même locataire → même numéro ;
 *   locataires distincts → numéros distincts ; la suite est
 *   contiguë de 1 à N.
 */
export function numeroterLocataires(lignes: LigneLocataire[]): number[] {
  const numerosParRef = new Map<string, number>(); // `LOC-0042` → n°
  const numerosParNom = new Map<string, number>(); // `JOHN DOE` → n°
  /** Noms enregistrés par une ligne SANS référence (règle b). */
  const nomsSansRef = new Map<string, number>();
  const resultat: number[] = [];
  let suivant = 1;

  for (const ligne of lignes) {
    const ref = refValide(ligne.ref);
    const nom = nomNormalise(ligne.nom);

    // a. Même référence que déjà numéroté → même locataire.
    let numero = ref ? numerosParRef.get(ref) : undefined;
    // b. Référence inconnue → seul un nom venu d'une ligne sans
    //    référence peut rattacher ce locataire à son numéro.
    if (numero === undefined && ref && nom) numero = nomsSansRef.get(nom);
    // c. Sans référence : même nom que déjà numéroté → même
    //    locataire (ex. ligne d'arriéré dont la référence manque).
    if (numero === undefined && !ref && nom) numero = numerosParNom.get(nom);

    if (numero !== undefined) {
      if (ref) numerosParRef.set(ref, numero); // rattacher la réf.
      resultat.push(numero);
      continue;
    }

    // Nouveau locataire : numéro suivant (1, 2, 3… sans trou).
    const neuf = suivant;
    suivant += 1;
    if (ref) numerosParRef.set(ref, neuf);
    // Index par nom : le premier arrivé garde le nom, ce qui
    // laisse deux homonymes à références distinctes numérotés
    // comme deux locataires distincts.
    if (nom && !numerosParNom.has(nom)) numerosParNom.set(nom, neuf);
    if (!ref && nom && !nomsSansRef.has(nom)) nomsSansRef.set(nom, neuf);
    resultat.push(neuf);
  }

  return resultat;
}
