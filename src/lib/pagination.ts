/**
 * ============================================================
 * PAGINATION FIABLE EN LECTURE SEULE — FITAL-IMMO
 * ============================================================
 *
 * Problème : PostgREST (Supabase) tronque silencieusement chaque
 * réponse au réglage serveur `max-rows` (1000 par défaut). Une
 * simple `SELECT` sans fenêtre perd donc des lignes, et une
 * pagination naïve `range(page * size, ...)` crée des trous
 * lorsque le serveur renvoie MOINS de lignes que demandées.
 *
 * Ce module est pur (aucun accès réseau, aucune base) : il prend
 * en injection une fonction `fetchPage(offset, limit)` et garantit
 * :  1. AUCUNE LIGNE OUBLIÉE  : l'offset avance du nombre de
 *     lignes RÉELLEMENT reçues, jamais de la taille demandée →
 *     un plafond serveur plus petit que la page ne crée aucun
 *     trou ;
 *     2. AUCUN DOUBLON        : dédoublonnage par identifiant ;
 *     3. ORDRE STABLE         : l'appelant ordonne par une colonne
 *     business PLUS un identifiant unique (tie-break) — sans cela
 *     PostgREST n'a aucune garantie de stabilité entre deux
 *     pages ;
 *     4. FIN DÉTECTABLE       : on s'arrête sur une page VIDE
 *     (jamais sur « moins de lignes que la page »), ce qui reste
 *     vrai quel que soit le plafond serveur ;
 *     5. ANOMALIE SIGNALÉE    : un serveur qui ignore l'offset
 *     (page toujours identique) ou une erreur arrête la boucle
 *     avec `complete: false` au lieu de boucler à l'infini ou de
 *     faire passer des données partielles pour complètes.
 *
 * Aucune écriture n'est possible ici : le module ne fait que
 * consommer une fonction de lecture fournie par l'appelant.
 * ============================================================
 */

/** Fonction de lecture d'une fenêtre de lignes (offset, limit). */
export type FetchPageFn<T> = (
  offset: number,
  limit: number,
) => Promise<T[]>;

export type PaginationReason =
  /** Page vide atteinte : toutes les lignes ont été lues. */
  | "fin"
  /** Le serveur renvoie en boucle les mêmes lignes (offset ignoré). */
  | "page-identique"
  /** Exception levée pendant la lecture. */
  | "erreur"
  /** Garde-fous `maxRows` atteint. */
  | "max-lignes"
  /** Garde-fous `maxPages` atteint. */
  | "max-pages";

export interface FetchAllRowsOptions<T> {
  /** Lecture d'une fenêtre. Doit respecter l'ordre stable demandé. */
  fetchPage: FetchPageFn<T>;
  /** Identifiant unique d'une ligne (dédoublonnage). */
  getId?: (row: T) => string | number | null | undefined;
  /** Taille de page demandée au serveur (défaut 500). */
  pageSize?: number;
  /** Garde-fous : nombre maximal de lignes conservées (défaut 50 000). */
  maxRows?: number;
  /** Garde-fous : nombre maximal de requêtes (défaut 200). */
  maxPages?: number;
}

export interface FetchAllRowsResult<T> {
  rows: T[];
  /** Nombre de requêtes réellement émises (page vide comprise). */
  pages: number;
  /** `true` uniquement si la fin des données a été atteinte sans anomalie. */
  complete: boolean;
  reason: PaginationReason;
  error?: string;
}

export const DEFAULT_PAGE_SIZE = 500;
export const DEFAULT_MAX_ROWS = 50_000;
export const DEFAULT_MAX_PAGES = 200;

/**
 * Lit la totalité d'un ensemble de lignes par fenêtres successives,
 * sans omission et sans doublon.
 *
 * `complete: false` signifie que le jeu retourné est potentiellement
 * PARTIEL : l'appelant doit alors refuser d'afficher un total
 * (aucun écran ne doit présenter des données tronquées comme
 * complètes).
 */
export async function fetchAllRowsStable<T>(
  options: FetchAllRowsOptions<T>,
): Promise<FetchAllRowsResult<T>> {
  const pageSize = Math.max(
    1,
    Math.floor(options.pageSize ?? DEFAULT_PAGE_SIZE),
  );
  const maxRows = Math.max(
    1,
    Math.floor(options.maxRows ?? DEFAULT_MAX_ROWS),
  );
  const maxPages = Math.max(
    1,
    Math.floor(options.maxPages ?? DEFAULT_MAX_PAGES),
  );

  const seen = new Set<string>();
  const rows: T[] = [];
  let offset = 0;
  let pages = 0;

  while (pages < maxPages && rows.length < maxRows) {
    let page: T[];
    try {
      page = (await options.fetchPage(offset, pageSize)) ?? [];
    } catch (e) {
      return {
        rows,
        pages,
        complete: false,
        reason: "erreur",
        error: e instanceof Error ? e.message : String(e),
      };
    }
    pages += 1;

    // Fin des données : page réellement vide.
    if (page.length === 0) {
      return { rows, pages, complete: true, reason: "fin" };
    }

    const fresh: T[] = [];
    for (const row of page) {
      const id = options.getId?.(row);
      if (id !== undefined && id !== null && id !== "") {
        const key = String(id);
        if (seen.has(key)) continue;
        seen.add(key);
      }
      fresh.push(row);
    }

    // Page entièrement déjà vue : l'offset n'avance pas côté
    // serveur (ou ordre instable) — on signale l'anomalie plutôt
    // que de boucler à l'infini.
    if (fresh.length === 0) {
      return { rows, pages, complete: false, reason: "page-identique" };
    }

    rows.push(
      ...(fresh.length > maxRows - rows.length
        ? // Garde-fous mémoire : on ne conserve pas au-delà de
          // `maxRows`, et l'anomalie est signalée (jamais un
          // total tronqué déclaré complet).
          fresh.slice(0, maxRows - rows.length)
        : fresh),
    );
    if (rows.length >= maxRows) {
      return { rows, pages, complete: false, reason: "max-lignes" };
    }

    // Avance de la taille RÉELLE de la page reçue : si le serveur
    // a plafonné la réponse, aucun trou n'est créé.
    offset += page.length;
  }

  if (rows.length >= maxRows) {
    return { rows, pages, complete: false, reason: "max-lignes" };
  }
  return { rows, pages, complete: false, reason: "max-pages" };
}
