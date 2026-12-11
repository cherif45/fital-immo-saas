/**
 * ============================================================
 * TESTS A4 — BULLETIN DE VERSEMENT (mises en page + interactif)
 * ------------------------------------------------------------
 * Deux familles de vérifications sur le bulletin de versement :
 *
 *  1. MISE EN PAGE A4 (page `bulletin.html`, rendu réel du
 *     composant + CSS construit par Vite) :
 *       - `@page` unifié à 12 mm (3 règles) ;
 *       - conteneur = largeur imprimable exacte (186 mm = 703 px
 *         @96 dpi), centré, sans débordement horizontal ;
 *       - chaque tableau : somme des colonnes = largeur du
 *         tableau, aucune cellule rognée, proportions visées ;
 *       - fonds gris des colonnes conservés à l'impression
 *         (#ececec montants / #f7f7f7 texte, en-têtes #e5e5e5)
 *         avec `print-color-adjust: exact` ;
 *       - sections, montants FCFA (gros montant 9 999 999),
 *         noms longs, observatns longs : lisibles, sans coupure ;
 *       - PDF réel (`preferCSSPageSize`) : MediaBox A4 + coordonnées
 *         du texte dans la marge 12 mm (minX ∈ [30, 46] pt).
 *
 *  2. INTERACTIF (page `bulletin-live.html` + bundle
 *     `bulletin-client.js`) : scénarios A → H du sélecteur
 *     d'arriérés manuels (aucun ajout auto, ajout multiple,
 *     TOUS les locataires du bien — avec et sans arriéré —,
 *     isolation par bien et par propriétaire, changement de bien,
 *     anti-doublon, retrait, calculs, bien sans locataire).
 *
 * Aucun appel réseau ni écriture Supabase : le bundle embarque un
 * mock de persistance identique à `App.tsx`.
 *
 * Lancement : npx playwright test -c playwright.print.config.ts
 * ============================================================
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { parsePdfPages, normalizePdfText } from "./pdf-text";

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, "..", "..");
const artifactsDir = path.join(here, "artifacts");
const generatedDir = path.join(here, "generated");
fs.mkdirSync(artifactsDir, { recursive: true });

/** A4 portrait en px @96dpi. */
const A4 = { width: 794, height: 1123 };
/** 186 mm (210 − 2×12) en px @96dpi = largeur imprimable exacte. */
const PRINT_186MM = 703;
/** 12 mm en points PDF. */
const MM12_PT = (12 / 25.4) * 72; // ≈ 34.02 pt

// ----------------------------------------------------------------
// Génération du harnais (statique + bundle interactif)
// ----------------------------------------------------------------
function generateHarness() {
  const tsxCli = path.join(rootDir, "node_modules", "tsx", "dist", "cli.mjs");
  execFileSync(
    process.execPath,
    [tsxCli, path.join(here, "render-harness.tsx")],
    { cwd: rootDir, stdio: "inherit" },
  );
  execFileSync(process.execPath, [path.join(here, "build-client.mjs")], {
    cwd: rootDir,
    stdio: "inherit",
  });
}

generateHarness();

const BULLETIN = `file://${path.join(generatedDir, "bulletin.html")}`;
const BULLETIN_LIVE = `file://${path.join(generatedDir, "bulletin-live.html")}`;

// ============================================================
// OUTILS DE MESURE
// ============================================================

/** Toutes les règles `@page` du document (recursion @media/@supports). */
async function pageRules(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walk = (rules: CSSRuleList) => {
      for (const rule of Array.from(rules)) {
        const any = rule as unknown as { cssRules?: CSSRuleList };
        if (any.cssRules && any.cssRules.length > 0) walk(any.cssRules);
        const txt = (rule as CSSRule).cssText || "";
        if (txt.trim().startsWith("@page")) out.push(txt.trim());
      }
    };
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        walk(sheet.cssRules);
      } catch {
        /* feuille inaccessible : ignorée */
      }
    }
    return out;
  });
}

type ColInfo = {
  text: string;
  width: number;
  right: number;
  scrollWidth: number;
  clientWidth: number;
};

type TableInfo = {
  head: string;
  width: number;
  scrollWidth: number;
  colSum: number;
  cols: ColInfo[];
  overflowCells: number;
  cellCount: number;
};

type TablesReport = {
  container: { x: number; width: number } | null;
  docScrollWidth: number;
  docClientWidth: number;
  tables: TableInfo[];
  bg: Record<string, string | null>;
  adjust: Record<string, string | null>;
  texts: Record<string, boolean>;
};

/** Mesure complète des tableaux + fonds + sections (médias print). */
async function measureTables(page: Page): Promise<TablesReport> {
  return page.evaluate(() => {
    const container = document.querySelector(".bulletin-print-container");
    const cRect = container?.getBoundingClientRect();

    const tables: Array<{
      head: string;
      width: number;
      scrollWidth: number;
      colSum: number;
      cols: ColInfo[];
      overflowCells: number;
      cellCount: number;
    }> = [];
    for (const t of Array.from(
      document.querySelectorAll(".bulletin-print-container table"),
    )) {
      const head = (t.querySelector("thead")?.textContent || "")
        .replace(/\s+/g, " ")
        .trim();
      const cols: ColInfo[] = Array.from(
        t.querySelectorAll("thead th"),
      ).map((th) => {
        const r = th.getBoundingClientRect();
        return {
          text: (th.textContent || "").replace(/\s+/g, " ").trim(),
          width: Math.round(r.width * 10) / 10,
          right: Math.round(r.right * 10) / 10,
          scrollWidth: th.scrollWidth,
          clientWidth: th.clientWidth,
        };
      });
      const cells = Array.from(t.querySelectorAll("td, th"));
      const overflowCells = cells.filter(
        (c) => c.scrollWidth > c.clientWidth + 1,
      ).length;
      const r = t.getBoundingClientRect();
      tables.push({
        head,
        width: Math.round(r.width * 10) / 10,
        scrollWidth: t.scrollWidth,
        colSum:
          Math.round(cols.reduce((s, c) => s + c.width, 0) * 10) / 10,
        cols,
        overflowCells,
        cellCount: cells.length,
      });
    }

    const montant = document.querySelector("td.bulletin-col-montant");
    const obs = document.querySelector("td.bulletin-col-obs");
    const th = document.querySelector(
      ".bulletin-print-container table thead th",
    );
    const cs = (el: Element | null) =>
      el ? getComputedStyle(el) : (null as CSSStyleDeclaration | null);

    const full = (document.body.textContent || "").replace(/\s+/g, " ");
    const detail = (el: Element | null) =>
      el ? getComputedStyle(el) : (null as CSSStyleDeclaration | null);

    return {
      container: cRect
        ? {
            x: Math.round(cRect.x * 10) / 10,
            width: Math.round(cRect.width * 10) / 10,
          }
        : null,
      docScrollWidth: document.documentElement.scrollWidth,
      docClientWidth: document.documentElement.clientWidth,
      tables,
      bg: {
        montant: cs(montant)?.backgroundColor ?? null,
        obs: cs(obs)?.backgroundColor ?? null,
        th: cs(th)?.backgroundColor ?? null,
      },
      adjust: {
        montant:
          (detail(montant) as unknown as { printColorAdjust?: string })
            ?.printColorAdjust ?? null,
        obs:
          (detail(obs) as unknown as { printColorAdjust?: string })
            ?.printColorAdjust ?? null,
      },
      texts: {
        titre: full.includes("BULLETIN DE VERSEMENT"),
        net: full.includes("Net à Reverser"),
        arrete: full.includes("Arrêté le Présent Bulletin"),
        decaissement: full.includes("Décaissement"),
        encaissement: full.includes("Encaissement"),
        refIm: full.includes("Ref_Im."),
        bienLoue: full.includes("Bien Loué"),
        tauxCom: full.includes("Taux Com"),
        grosMontant: full.includes("9 999 999"),
      },
    };
  });
}

/**
 * Attend la fin des transitions de fond (`* { transition-property:
 * background-color … 200ms }` dans `src/index.css`) : sans cela,
 * `getComputedStyle` relève une couleur en cours d'interpolation
 * (ex. `rgba(229,229,229,0.647)`) au lieu de la couleur finale.
 * Renvoie la couleur stabilisée des colonnes de montants.
 */
async function stabiliserFonds(page: Page): Promise<string> {
  const lire = () =>
    page.evaluate(() => {
      const el = document.querySelector("td.bulletin-col-montant");
      return el ? getComputedStyle(el).backgroundColor : "";
    });
  let precedent = "";
  for (let i = 0; i < 25; i += 1) {
    const courant = await lire();
    if (courant && courant === precedent) return courant;
    precedent = courant;
    await page.waitForTimeout(120);
  }
  return precedent;
}

function logReport(label: string, r: TablesReport) {
  console.log(`\n=== ${label} — ${r.docClientWidth}px ===`);
  console.log(
    `  conteneur : x=${r.container?.x} w=${r.container?.width} | doc scroll=${r.docScrollWidth} client=${r.docClientWidth}`,
  );
  console.log(
    `  fonds : montant=${r.bg.montant} obs=${r.bg.obs} thead=${r.bg.th} | adjust=${r.adjust.montant}/${r.adjust.obs}`,
  );
  for (const t of r.tables) {
    console.log(
      `  [${t.head.slice(0, 46)}] w=${t.width} scroll=${t.scrollWidth} sommeCols=${t.colSum} cellules=${t.cellCount} rognees=${t.overflowCells}`,
    );
    for (const c of t.cols) {
      console.log(
        `      - ${c.text} : ${c.width}px (right=${c.right}, sw=${c.scrollWidth}/${c.clientWidth})`,
    );
    }
  }
}

// ============================================================
// ANALYSE PDF (MediaBox + coordonnées du texte)
// ============================================================
type PdfAnalysis = {
  mediaBox: number[] | null;
  minX: number;
  maxX: number;
  runs: number;
  /** Plus grande zone imprimable (clip `re W`) en points page. */
  clip: { x: number; width: number } | null;
};

/** Matrice PDF [a b c d e f] (convention x' = a·x + c·y + e). */
type Mat = { a: number; b: number; c: number; d: number; e: number; f: number };
const IDENT: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
/** CTM' = CTM × M (M s'applique EN PREMIER au point local). */
const mul = (A: Mat, B: Mat): Mat => ({
  a: A.a * B.a + A.c * B.b,
  b: A.b * B.a + A.d * B.b,
  c: A.a * B.c + A.c * B.d,
  d: A.b * B.c + A.d * B.d,
  e: A.a * B.e + A.c * B.f + A.e,
  f: A.b * B.e + A.d * B.f + A.f,
});

/**
 * Tokeniseur PDF minimal : nombres, opérateurs, noms `/X`,
 * chaînes `(…)` / `<…>` remplacées par un jeton neutre, tableaux
 * `[ … ]` conservés tels quels (opérateur TJ).
 */
function pdfTokens(src: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === "%") {
      while (i < src.length && src[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "(") {
      let depth = 1;
      i += 1;
      while (i < src.length && depth > 0) {
        if (src[i] === "\\") {
          i += 2;
          continue;
        }
        if (src[i] === "(") depth += 1;
        else if (src[i] === ")") depth -= 1;
        i += 1;
      }
      out.push("()");
      continue;
    }
    if (ch === "<") {
      const end = src.indexOf(">", i);
      i = end === -1 ? src.length : end + 1;
      out.push("<>");
      continue;
    }
    if (ch === "[") {
      let depth = 1;
      let j = i + 1;
      while (j < src.length && depth > 0) {
        if (src[j] === "[") depth += 1;
        else if (src[j] === "]") depth -= 1;
        j += 1;
      }
      out.push(src.slice(i, j));
      i = j;
      continue;
    }
    let j = i;
    while (j < src.length && !/[\s()<>\[\]%]/.test(src[j])) j += 1;
    out.push(src.slice(i, j));
    i = j;
  }
  return out;
}

/**
 * Analyse un PDF Chromium : MediaBox, étendue horizontale des
 * origines de texte et zone imprimable (clip).
 *
 * Chromium écrit le contenu dans un repère local (pixels CSS à
 * l'échelle 1/3,2 puis mise à l'échelle 0.75 = 72/96 et translation
 * de 33.75 pt ≈ 12 mm). Les opérateurs `cm` / `q` / `Q` sont donc
 * suivis pour convertir chaque origine de texte en coordonnées
 * PAGE (points), seule base valide pour vérifier les marges.
 */
function analyzePdf(pdf: Buffer): PdfAnalysis {
  const s = pdf.toString("latin1");
  const objects = new Map<number, string>();
  const re = /(\d+) 0 obj([\s\S]*?)endobj/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) objects.set(Number(m[1]), m[2]);

  const inflate = (objTxt: string): string | null => {
    const sm = objTxt.match(/stream\r?\n([\s\S]*?)endstream/);
    if (!sm) return null;
    try {
      return zlib.inflateSync(Buffer.from(sm[1], "latin1")).toString("latin1");
    } catch {
      return null;
    }
  };

  let mediaBox: number[] | null = null;
  for (const [, txt] of objects) {
    const mb = txt.match(/\/MediaBox\s*\[([^\]]+)\]/);
    if (mb) {
      mediaBox = mb[1].trim().split(/\s+/).map(Number);
      break;
    }
  }

  const xs: number[] = [];
  const clips: Array<{ x: number; width: number }> = [];

  for (const [, txt] of objects) {
    if (!/\/Type\s*\/Page[^s]/.test(txt)) continue;
    const ids: number[] = [];
    const c1 = txt.match(/\/Contents\s+(\d+)\s+0\s+R/);
    if (c1) ids.push(Number(c1[1]));
    const cA = txt.match(/\/Contents\s*\[([\s\S]*?)\]/);
    if (cA) for (const r of cA[1].matchAll(/(\d+)\s+0\s+R/g)) ids.push(Number(r[1]));

    for (const id of ids) {
      const content = inflate(objects.get(id) || "");
      if (!content) continue;

      let ctm: Mat = IDENT;
      const pile: Mat[] = [];
      let tx = 0;
      let ty = 0;
      let pending: number[] = [];
      let lastRect: [number, number, number, number] | null = null;

      for (const tok of pdfTokens(content)) {
        if (/^-?(\d+\.?\d*|\.\d+)$/.test(tok)) {
          pending.push(parseFloat(tok));
          continue;
        }
        if (tok.startsWith("/") || tok === "()" || tok === "<>") {
          pending = [];
          continue;
        }
        if (tok.startsWith("[")) {
          // Opérateur TJ : affichage du fragment courant.
          xs.push(ctm.a * tx + ctm.c * ty + ctm.e);
          pending = [];
          continue;
        }
        const n = pending.length;
        switch (tok) {
          case "q":
            pile.push(ctm);
            break;
          case "Q":
            ctm = pile.pop() ?? IDENT;
            break;
          case "cm":
            if (n >= 6) {
              const [a, b, c, d, e, f] = pending.slice(n - 6);
              ctm = mul(ctm, { a, b, c, d, e, f });
            }
            break;
          case "Tm":
            if (n >= 6) {
              tx = pending[n - 2];
              ty = pending[n - 1];
            }
            break;
          case "Td":
          case "TD":
            if (n >= 2) {
              tx += pending[n - 2];
              ty += pending[n - 1];
            }
            break;
          case "re":
            if (n >= 4) {
              lastRect = [pending[n - 4], pending[n - 3], pending[n - 2], pending[n - 1]];
            }
            break;
          case "W":
          case "W*":
            if (lastRect) {
              const [rx, , rw] = lastRect;
              const x0 = ctm.a * rx + ctm.e;
              const w = Math.abs(ctm.a * rw);
              if (w > 100 && w < 1000) clips.push({ x: x0, width: w });
            }
            break;
          case "Tj":
          case "TJ":
          case "'":
          case '"':
            xs.push(ctm.a * tx + ctm.c * ty + ctm.e);
            break;
          default:
            break;
        }
        pending = [];
      }
    }
  }

  // Plus grande zone de clip plausible = zone imprimable réelle.
  const clip = clips.length
    ? clips.reduce((best, c) => (c.width > best.width ? c : best))
    : null;

  return {
    mediaBox,
    minX: xs.length ? Math.min(...xs) : Number.NaN,
    maxX: xs.length ? Math.max(...xs) : Number.NaN,
    runs: xs.length,
    clip,
  };
}

// ============================================================
// 1. CSS @page UNIFIÉ À 12 mm
// ============================================================
test("A4 — @page unifié à 12 mm (3 règles) + conteneur 186 mm centré", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(BULLETIN);
  await page.emulateMedia({ media: "print" });

  const rules = await pageRules(page);
  console.log("  règles @page :", JSON.stringify(rules, null, 2));

  // Seules les règles `@page { … }` (page par défaut) portent le
  // format et les marges : `@page cash { … }` est une page NOMMÉE
  // (pied de page du rapport de caisse) sans marge propre.
  const defaut = rules.filter((r) => /^@page\s*\{/.test(r));
  expect(
    defaut.length,
    "au moins les 3 règles @page par défaut du CSS construit",
  ).toBeGreaterThanOrEqual(3);
  for (const r of defaut) {
    expect(r, `marge non unifiée : ${r}`).toMatch(/margin:\s*12mm/);
    // Le minifieur Vite/CSS passe `A4 portrait` en `a4` : les deux
    // formes décrivent le même format (portrait par défaut).
    expect(r, `format non A4 : ${r}`).toMatch(/size:\s*a4(\s+portrait)?/i);
  }
  // Aucune règle `@page` par défaut NE DIVERGE (marge ≠ 12 mm) :
  // la liste `rules` ne contient que ces pages + les pages nommées.
  expect(
    rules.filter((r) => /^@page\s*\{/.test(r) && !/margin:\s*12mm/.test(r)),
    "rôle @page divergente détectée",
  ).toEqual([]);

  // Zone imprimable : le conteneur occupe EXACTEMENT 186 mm
  // (703 px @96 dpi), centré, sans débordement.
  await page.setViewportSize({ width: PRINT_186MM, height: A4.height });
  await page.emulateMedia({ media: "print" });
  const r = await measureTables(page);
  logReport("PRINT 186 mm", r);

  expect(r.container, ".bulletin-print-container absent").not.toBeNull();
  expect(Math.abs(r.container!.x), "conteneur non centré").toBeLessThanOrEqual(2);
  expect(
    r.container!.width,
    "conteneur ≠ 186 mm de largeur imprimable",
  ).toBeGreaterThanOrEqual(PRINT_186MM - 3);
  expect(r.container!.width).toBeLessThanOrEqual(PRINT_186MM + 3);
  expect(
    r.docScrollWidth,
    "débordement horizontal du document",
  ).toBeLessThanOrEqual(r.docClientWidth + 1);

  // Chaque tableau tient dans le conteneur : somme des colonnes
  // (thead) ≤ largeur du tableau, aucun tableau qui dépasse.
  expect(r.tables.length).toBeGreaterThanOrEqual(4);
  for (const t of r.tables) {
    expect(t.width, `tableau « ${t.head} » trop large`).toBeLessThanOrEqual(
      PRINT_186MM + 1,
    );
    expect(t.scrollWidth, `débordement du tableau « ${t.head} »`).toBeLessThanOrEqual(
      t.width + 1,
    );
    expect(
      t.colSum,
      `somme des colonnes > largeur du tableau « ${t.head} »`,
    ).toBeLessThanOrEqual(t.width + 2);
    expect(t.overflowCells, `cellules rognées dans « ${t.head} »`).toBe(0);
  }

  // Sections + gros montant présents.
  expect(r.texts.titre, "titre absent").toBe(true);
  expect(r.texts.net, "bloc Net à Reverser absent").toBe(true);
  expect(r.texts.arrete, "bloc Arrêté absent").toBe(true);
  expect(r.texts.decaissement, "rubrique Décaissement absente").toBe(true);
  expect(r.texts.encaissement, "rubrique Encaissement absente").toBe(true);
  expect(r.texts.grosMontant, "gros montant 9 999 999 absent").toBe(true);

  await page.screenshot({
    path: path.join(artifactsDir, "bulletin-print-186.png"),
    fullPage: true,
  });
});

// ============================================================
// 2. PROPORTIONS, FONDS GRIS ET LISIBILITÉ (print 794 px)
// ============================================================
test("A4 — proportions des colonnes, fonds gris conservés, aucun rognage", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(BULLETIN);
  await page.emulateMedia({ media: "print" });
  // Les fonds changent (écran → impression) avec une transition de
  // 200 ms : on attend la couleur stable avant de mesurer.
  console.log("  fonds stabilisés :", await stabiliserFonds(page));

  const r = await measureTables(page);
  logReport("PRINT A4", r);

  expect(r.container!.width).toBeGreaterThanOrEqual(A4.width - 3);
  expect(r.docScrollWidth).toBeLessThanOrEqual(r.docClientWidth + 1);

  // Fonds gris des colonnes conservés à l'impression.
  expect(r.bg.montant, "fond des colonnes de montants absent").toBe(
    "rgb(236, 236, 236)",
  );
  expect(r.bg.obs, "fond des colonnes de texte absent").toBe(
    "rgb(247, 247, 247)",
  );
  expect(r.bg.th, "en-tête non distinct").toBe("rgb(229, 229, 229)");
  expect(r.adjust.montant, "print-color-adjust manquant (montants)").toBe(
    "exact",
  );
  expect(r.adjust.obs, "print-color-adjust manquant (texte)").toBe("exact");

  // Proportions du tableau des locataires (794 px) :
  // 28 / 9 / 12.5 / 12 / 12 / 26.5 %.
  const t2 = r.tables.find((t) => t.head.includes("Bien Loué"));
  expect(t2, "tableau des locataires absent").toBeTruthy();
  const attendu: Array<[string, number, number]> = [
    ["N°", 20, 60],
    ["Locataire", 150, 280],
    ["Ref", 60, 120],
    ["Bien Loué", 90, 110],
    ["Loyer", 80, 150],
    ["Net", 80, 150],
    ["Observations", 120, 220],
  ];
  for (const [texte, min, max] of attendu) {
    const col = t2!.cols.find((c) => c.text === texte);
    expect(col, `colonne « ${texte} » absente`).toBeTruthy();
    expect(col!.width, `largeur de « ${texte} »`).toBeGreaterThanOrEqual(min);
    expect(col!.width, `largeur de « ${texte} »`).toBeLessThanOrEqual(max);
    expect(
      col!.scrollWidth,
      `en-tête « ${texte} » rogné`,
    ).toBeLessThanOrEqual(col!.clientWidth + 1);
  }
  // Somme des colonnes = largeur du tableau (aucun écrasement).
  expect(t2!.colSum).toBeLessThanOrEqual(t2!.width + 2);
  expect(t2!.width).toBeGreaterThanOrEqual(A4.width - 6);

  // Tous les tableaux : aucune cellule rognée, somme ≤ largeur.
  for (const t of r.tables) {
    expect(t.overflowCells, `cellules rognées dans « ${t.head} »`).toBe(0);
    expect(t.colSum).toBeLessThanOrEqual(t.width + 2);
  }

  await page.screenshot({
    path: path.join(artifactsDir, "bulletin-tables-print.png"),
    fullPage: true,
  });
});

// ============================================================
// 3. PDF RÉEL : A4 + MARGE 12 mm
// ============================================================
test("A4 — PDF réel : MediaBox A4 + texte dans la marge de 12 mm", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(BULLETIN);
  await page.emulateMedia({ media: "print" });

  const pdfPath = path.join(artifactsDir, "bulletin-a4.pdf");
  await page.pdf({
    path: pdfPath,
    preferCSSPageSize: true,
    printBackground: true,
  });

  const pdf = fs.readFileSync(pdfPath);
  const analysis = analyzePdf(pdf);
  console.log(
    `  MediaBox=${JSON.stringify(analysis.mediaBox)} minX=${analysis.minX.toFixed(2)}pt maxX=${analysis.maxX.toFixed(2)}pt runs=${analysis.runs} clip=${JSON.stringify(analysis.clip)}`,
  );

  // Format A4 portrait (595.28 × 841.89 pt).
  expect(analysis.mediaBox, "MediaBox absent").not.toBeNull();
  const [x0, y0, x1, y1] = analysis.mediaBox!;
  expect(x0).toBe(0);
  expect(y0).toBe(0);
  expect(Math.abs(x1 - 595.28), "largeur ≠ A4").toBeLessThanOrEqual(1);
  expect(Math.abs(y1 - 841.89), "hauteur ≠ A4").toBeLessThanOrEqual(1);

  // Marges : le texte commence à la marge gauche de 12 mm
  // (34.02 pt) — tolérance d'empattement/padding de cellule.
  expect(analysis.runs, "aucun texte dans le PDF").toBeGreaterThan(50);
  expect(
    analysis.minX,
    `texte trop à gauche (marge < 12 mm) : ${analysis.minX} pt`,
  ).toBeGreaterThanOrEqual(30);
  expect(
    analysis.minX,
    `texte trop en retrait (marge > 12 mm + padding) : ${analysis.minX} pt`,
  ).toBeLessThanOrEqual(46);

  // Aucun texte ne franchit la marge droite (12 mm = 34 pt).
  expect(
    analysis.maxX,
    `texte débordant à droite : ${analysis.maxX} pt`,
  ).toBeLessThanOrEqual(595.28 - MM12_PT + 12);

  // Zone imprimable réelle (clip Chromium) : 186 mm de large,
  // calée exactement à 12 mm du bord gauche — preuve directe que
  // `@page { margin: 12mm }` est appliqué et que le contenu tient
  // dans la largeur autorisée.
  expect(analysis.clip, "zone imprimable (clip) introuvable").not.toBeNull();
  expect(
    analysis.clip!.x,
    `marge gauche du clip = ${analysis.clip!.x.toFixed(2)} pt (12 mm = ${MM12_PT.toFixed(2)})`,
  ).toBeGreaterThanOrEqual(MM12_PT - 1.5);
  expect(analysis.clip!.x).toBeLessThanOrEqual(MM12_PT + 1.5);
  const clipWidthMm = (analysis.clip!.width / 72) * 25.4;
  expect(
    clipWidthMm,
    `largeur imprimable = ${clipWidthMm.toFixed(2)} mm (attendu 186)`,
  ).toBeGreaterThanOrEqual(185);
  expect(clipWidthMm).toBeLessThanOrEqual(187);
  // Aucune origine de texte hors de la zone imprimable.
  expect(
    analysis.maxX,
    `texte au-delà du bord droit du clip : ${analysis.maxX} pt`,
  ).toBeLessThanOrEqual(analysis.clip!.x + analysis.clip!.width + 1);

  // Le contenu attendu est bien imprimé.
  const pages = parsePdfPages(pdf);
  expect(pages.length).toBeGreaterThanOrEqual(1);
  const all = normalizePdfText(pages.join("\n"));
  expect(all).toContain("BULLETINDEVERSEMENT");
  expect(all).toContain("NETÀREVERSER");
  expect(all).toContain("9999999");
});

// ============================================================
// 4. INTERACTIF — SCÉNARIOS A + B (aucun ajout auto / ajout manuel)
// ============================================================
test("Interactif — A : aucun ajout automatique ; B : ajout manuel via le sélecteur", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(BULLETIN_LIVE);
  await page.waitForSelector(".bulletin-print-modal");
  await page.waitForFunction(() => Boolean(window.__fital));

  // ── Scénario A : normal, aucun locataire ajouté automatiquement.
  const lignes0 = page.locator('[data-testid="arriere-ligne-bulletin"]');
  await expect(lignes0, "ligne d'arriéré ajoutée automatiquement").toHaveCount(
    0,
  );
  const hint = page.locator('[data-testid="arrieres-hint"]');
  await expect(hint).toContainText("aucun ajout automatique");
  // L'immeuble bld-1 est auto-sélectionné : ses 2 locataires
  // (tous deux avec un arriéré) — et eux seuls du propriétaire
  // appartenant à bld-1.
  await expect(hint).toContainText(/2 locataire\(s\) disponible/);
  await expect(
    page.locator('[data-testid="arrieres-picker-overlay"]'),
    "fenêtre fermée au départ",
  ).toHaveCount(0);

  // ── Ouverture du sélecteur : candidats stricts de bld-1.
  await page.click('[data-testid="open-arrieres-picker"]');
  const overlay = page.locator('[data-testid="arrieres-picker-overlay"]');
  await expect(overlay).toBeVisible();
  const options = page.locator('[data-testid="arriere-option"]');
  await expect(options, "nombre de candidats de bld-1").toHaveCount(2);
  await expect(options.filter({ hasText: "Aïssatou Ndiaye" })).toHaveCount(1);
  await expect(options.filter({ hasText: "Ibrahima Sarr" })).toHaveCount(1);
  // Isolation : aucun candidat d'un autre bien / autre propriétaire /
  // locataire d'un AUTRE propriétaire même sans arriéré.
  await expect(options.filter({ hasText: "Fatou Diop" })).toHaveCount(0);
  await expect(
    options.filter({ hasText: "Locataire Autre Propriétaire" }),
    "locataire d'un autre propriétaire jamais proposé",
  ).toHaveCount(0);
  await expect(options.filter({ hasText: "Ousmane Fall" })).toHaveCount(0);
  await expect(options.filter({ hasText: "Khadija" })).toHaveCount(0);
  await expect(page.locator('[data-testid="arrieres-confirm"]')).toBeDisabled();

  await page.screenshot({
    path: path.join(artifactsDir, "bulletin-picker.png"),
    fullPage: false,
  });

  // ── Scénario B : sélection multiple + validation.
  for (const opt of await options.all()) {
    await opt.locator('input[type="checkbox"]').check();
  }
  await expect(
    page.locator('[data-testid="arriere-selected-count"]'),
  ).toContainText("2 locataire(s) sélectionné(s)");
  await page.click('[data-testid="arrieres-confirm"]');
  await expect(overlay).toHaveCount(0);

  await expect(lignes0, "les 2 lignes ajoutées doivent apparaître").toHaveCount(
    2,
  );
  await expect(
    page.locator('[data-testid="arriere-ligne-bulletin"]').first(),
  ).toContainText("Aïssatou Ndiaye");

  const details = await page.evaluate(() => window.__fital?.details());
  const ajoutees = (details as { arrieresAjoutes?: unknown[] })
    ?.arrieresAjoutes as Array<{ id: string; arrieres: number }>;
  expect(ajoutees, "persistance detailsBulletin.arrieresAjoutes").toHaveLength(
    2,
  );
  expect(ajoutees.map((a) => a.id).sort()).toEqual([
    "pay-ar-1",
    "pay-ar-2",
  ]);
  expect(ajoutees.map((a) => a.arrieres).sort((x, y) => x - y)).toEqual([
    100000,
    125000,
  ]);

  // Montants exacts affichés dans le tableau.
  const t3 = page.locator("table").filter({ hasText: "Règlement" });
  await expect(t3).toContainText("100 000");
  await expect(t3).toContainText("125 000");

  await page.screenshot({
    path: path.join(artifactsDir, "bulletin-after-add.png"),
    fullPage: true,
  });

  // ── Ré-ouverture : les lignes déjà ajoutées sont marquées.
  await page.click('[data-testid="open-arrieres-picker"]');
  await expect(
    page.locator('[data-testid="arriere-deja-ajoute"]'),
  ).toHaveCount(2);
  await expect(page.locator('[data-testid="arrieres-confirm"]')).toBeDisabled();
  await expect(
    page.locator('[data-testid="arriere-selected-count"]'),
  ).toContainText("sur 0 disponible(s)");
  await page.screenshot({
    path: path.join(artifactsDir, "bulletin-picker-deja-ajoute.png"),
    fullPage: false,
  });
  await page.click('button:has-text("Annuler")');
  await expect(overlay).toHaveCount(0);
});

// ============================================================
// 5. INTERACTIF — SCÉNARIOS C + D + E + H (isolation / bien /
//    doublons / locataire sans arriéré)
// ============================================================
test("Interactif — C/D : isolation et changement de bien ; E : doublons ; H : locataire sans arriéré", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(BULLETIN_LIVE);
  await page.waitForSelector(".bulletin-print-modal");
  await page.waitForFunction(() => Boolean(window.__fital));

  const select = page.locator(".bulletin-print-modal select");
  const lignes = page.locator('[data-testid="arriere-ligne-bulletin"]');
  const hint = page.locator('[data-testid="arrieres-hint"]');
  const overlay = page.locator('[data-testid="arrieres-picker-overlay"]');

  // Ajout des 2 lignes de bld-1 (base des scénarios suivants).
  await page.click('[data-testid="open-arrieres-picker"]');
  for (const opt of await page
    .locator('[data-testid="arriere-option"]')
    .all()) {
    await opt.locator('input[type="checkbox"]').check();
  }
  await page.click('[data-testid="arrieres-confirm"]');
  await expect(lignes).toHaveCount(2);

  // ── Scénario D : changement de bien → recalcul complet.
  // bld-2 : les lignes de bld-1 sont RETIRÉES (pas masquées).
  await select.selectOption("bld-2");
  await expect(lignes, "lignes d'un autre immeuble conservées").toHaveCount(0);
  // bld-2 : 2 locataires — Fatou Diop (arriéré) + Ousmane Fall
  // (SANS arriéré) : le filtre « possède un arriéré » a disparu.
  await expect(hint).toContainText("2 locataire\(s\) disponible");
  // La persistance est écrite par un `useEffect` (recalcul complet) :
  // on POLLE jusqu'à ce que `detailsBulletin.arrieresAjoutes` soit
  // vidé, faute de quoi le test échouerait sur une simple course
  // entre l'évaluation et le cycle d'effets React.
  await expect
    .poll(
      async () => {
        const d = await page.evaluate(() => window.__fital?.details());
        return (
          (d as { arrieresAjoutes?: unknown[] })?.arrieresAjoutes ?? []
        ).length;
      },
      { message: "persistance non recalculée au changement de bien" },
    )
    .toBe(0);

  // ── C : bld-2 ne propose QUE SES locataires (arriéré ou non).
  await page.click('[data-testid="open-arrieres-picker"]');
  const optionsBld2 = page.locator('[data-testid="arriere-option"]');
  await expect(optionsBld2).toHaveCount(2);
  await expect(optionsBld2.nth(0)).toContainText("Fatou Diop");
  await expect(optionsBld2.nth(0)).toContainText("90 000");
  // Le locataire SANS arriéré du même bien est aussi proposé,
  // pour son montant réel (0 — aucun arriéré fictif).
  await expect(optionsBld2.nth(1)).toContainText("Ousmane Fall");
  await expect(optionsBld2.nth(1)).toContainText("0 FCFA");
  await page.screenshot({
    path: path.join(artifactsDir, "bulletin-picker-bld2.png"),
    fullPage: false,
  });
  await page.click('button:has-text("Annuler")');

  // ── H : bld-3 → pas d'arriéré, mais son locataire est proposé
  //    (montant réel 0) ; l'état vide n'apparaît que si le bien est
  //    réellement vide (couvert par le test node du composant).
  await select.selectOption("bld-3");
  await expect(hint).toContainText("1 locataire\(s\) disponible");
  await expect(lignes).toHaveCount(0);
  await page.click('[data-testid="open-arrieres-picker"]');
  const optionsBld3 = page.locator('[data-testid="arriere-option"]');
  await expect(optionsBld3).toHaveCount(1);
  await expect(optionsBld3.first()).toContainText(
    "Khadija Ndiaye-Cissokho Bâ",
  );
  await expect(optionsBld3.first()).toContainText("0 FCFA");
  await expect(
    page.locator('[data-testid="arriere-empty"]'),
    "bld-3 a un locataire : pas d'état vide",
  ).toHaveCount(0);
  await page.screenshot({
    path: path.join(artifactsDir, "bulletin-picker-empty.png"),
    fullPage: false,
  });
  await page.click('button:has-text("Annuler")');

  // ── Retour bld-1 : aucune accumulation (recalcul complet).
  await select.selectOption("bld-1");
  await expect(lignes).toHaveCount(0);
  await expect(hint).toContainText("2 locataire\(s\) disponible");

  // ── E : ré-ajout → une seule fois, option marquée « Déjà ajouté ».
  await page.click('[data-testid="open-arrieres-picker"]');
  for (const opt of await page
    .locator('[data-testid="arriere-option"]')
    .all()) {
    await opt.locator('input[type="checkbox"]').check();
  }
  await page.click('[data-testid="arrieres-confirm"]');
  await expect(lignes, "doublon à l'ajout").toHaveCount(2);

  const details = await page.evaluate(() => window.__fital?.details());
  const ids = (
    (details as { arrieresAjoutes?: Array<{ id: string }> })
      ?.arrieresAjoutes ?? []
  ).map((a) => a.id);
  expect(ids.sort()).toEqual(["pay-ar-1", "pay-ar-2"]);

  // Ré-ouverture : plus rien de sélectionnable (anti-doublon actif).
  await page.click('[data-testid="open-arrieres-picker"]');
  await expect(
    page.locator('[data-testid="arriere-deja-ajoute"]'),
  ).toHaveCount(2);
  await expect(page.locator('[data-testid="arrieres-confirm"]')).toBeDisabled();
  await page.click('button:has-text("Annuler")');
});

// ============================================================
// 6. INTERACTIF — SCÉNARIOS F + G (retrait / calculs)
// ============================================================
test("Interactif — F : retrait avant validation ; G : montants et totaux exacts", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(BULLETIN_LIVE);
  await page.waitForSelector(".bulletin-print-modal");
  await page.waitForFunction(() => Boolean(window.__fital));

  const lignes = page.locator('[data-testid="arriere-ligne-bulletin"]');

  // Ajout des 2 lignes de bld-1.
  await page.click('[data-testid="open-arrieres-picker"]');
  for (const opt of await page
    .locator('[data-testid="arriere-option"]')
    .all()) {
    await opt.locator('input[type="checkbox"]').check();
  }
  await page.click('[data-testid="arrieres-confirm"]');
  await expect(lignes).toHaveCount(2);

  // ── G : la ligne affiche bien le solde exact, règlement et net à 0.
  const row = lignes.filter({ hasText: "Aïssatou Ndiaye" });
  await expect(row).toContainText("100 000"); // solde réel (partiel)
  const cells = row.locator("td");
  // 8 cellules dans une ligne d'arriéré : N° / Locataire / Ref /
  // Règlement / Arriérés / Net / Observations / retrait.
  await expect(cells.nth(3)).toContainText("0"); // Règlement : jamais re-crédité
  await expect(cells.nth(5)).toContainText("0"); // Net : 0 par défaut

  // ── F : retrait d'une ligne → plus que 1 ligne, persistance à jour.
  await row.locator('[data-testid="arriere-retirer"]').click();
  await expect(lignes).toHaveCount(1);
  await expect(lignes.first()).toContainText("Ibrahima Sarr");

  const details = await page.evaluate(() => window.__fital?.details());
  const ajoutees = (
    (details as { arrieresAjoutes?: Array<{ id: string }> })
      ?.arrieresAjoutes ?? []
  ).map((a) => a.id);
  expect(ajoutees, "le retrait n'a pas été persisté").toEqual(["pay-ar-2"]);

  await page.screenshot({
    path: path.join(artifactsDir, "bulletin-after-remove.png"),
    fullPage: true,
  });
});

// ============================================================
// 7. IMPRESSION DU BULLETIN AVEC ARRIÉRÉS AJOUTÉS + OBSERVATION LONGUE
// ============================================================
test("A4 — impression avec arriérés ajoutés : marges, colonnes, observation longue", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(BULLETIN_LIVE);
  await page.waitForSelector(".bulletin-print-modal");
  await page.waitForFunction(() => Boolean(window.__fital));

  // Ajout des 2 lignes de bld-1.
  await page.click('[data-testid="open-arrieres-picker"]');
  for (const opt of await page
    .locator('[data-testid="arriere-option"]')
    .all()) {
    await opt.locator('input[type="checkbox"]').check();
  }
  await page.click('[data-testid="arrieres-confirm"]');
  await expect(
    page.locator('[data-testid="arriere-ligne-bulletin"]'),
  ).toHaveCount(2);

  // Observation longue saisie à l'écran (scénario noms/obs longs).
  await page.evaluate(() => window.__fital?.setObservationLongue());

  await page.emulateMedia({ media: "print" });

  // Mesures 186 mm avec le tableau 3 (arriérés) affiché.
  await page.setViewportSize({ width: PRINT_186MM, height: A4.height });
  console.log("  fonds stabilisés :", await stabiliserFonds(page));
  const r = await measureTables(page);
  logReport("PRINT 186 mm + arriérés", r);

  expect(r.container!.x).toBeLessThanOrEqual(2);
  expect(r.container!.width).toBeGreaterThanOrEqual(PRINT_186MM - 3);
  expect(r.container!.width).toBeLessThanOrEqual(PRINT_186MM + 3);
  expect(r.docScrollWidth).toBeLessThanOrEqual(r.docClientWidth + 1);

  // 6 tableaux : immeuble, locataires, ARRIÉRÉS, décaissement,
  // encaissement (+ signature ?) — au moins 5, tous sans rognage.
  expect(r.tables.length).toBeGreaterThanOrEqual(5);
  const t3 = r.tables.find((t) => t.head.includes("Règlement"));
  expect(t3, "tableau des arriérés absent à l'impression").toBeTruthy();
  // 8ᵉ colonne (retrait) `print:hidden` : elle existe dans le DOM
  // mais occupe 0 px à l'impression → seules 7 colonnes visibles
  // (N° / Locataire / Ref / Règlement / Arriérés / Net /
  // Observations).
  const visibles = t3!.cols.filter((c) => c.width > 0);
  expect(
    t3!.cols.length - visibles.length,
    "la colonne de retrait doit être exactement une et sans largeur",
  ).toBe(1);
  expect(visibles.map((c) => c.text)).toEqual([
    "N°",
    "Locataire",
    "Ref",
    "Règlement",
    "Arriérés",
    "Net",
    "Observations",
  ]);
  for (const t of r.tables) {
    expect(t.overflowCells, `cellules rognées dans « ${t.head} »`).toBe(0);
    expect(t.scrollWidth).toBeLessThanOrEqual(t.width + 1);
    expect(t.colSum).toBeLessThanOrEqual(t.width + 2);
    expect(t.width).toBeLessThanOrEqual(PRINT_186MM + 1);
  }
  // La colonne de retrait est masquée à l'impression : 7 colonnes
  // VISIBLES (la 8ᵉ `print:hidden` ne prend aucune largeur).
  expect(t3!.cols.filter((c) => c.width > 0)).toHaveLength(7);

  // Fonds gris aussi sur le tableau des arriérés.
  const fonds = await page.evaluate(() => {
    const t = Array.from(document.querySelectorAll("table")).find((x) =>
      (x.querySelector("thead")?.textContent || "").includes("Règlement"),
    );
    const montant = t?.querySelector("td.bulletin-col-montant");
    const obs = t?.querySelector("td.bulletin-col-obs");
    return {
      montant: montant ? getComputedStyle(montant).backgroundColor : null,
      obs: obs ? getComputedStyle(obs).backgroundColor : null,
    };
  });
  expect(fonds.montant).toBe("rgb(236, 236, 236)");
  expect(fonds.obs).toBe("rgb(247, 247, 247)");

  // Observation longue : visible à l'impression, sans débordement.
  const obsInfo = await page.evaluate(() => {
    const divs = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".bulletin-print-container td .whitespace-pre-wrap",
      ),
    );
    const cible = divs.find((d) => (d.textContent || "").includes("relance"));
    if (!cible) return null;
    const r = cible.getBoundingClientRect();
    const container = document
      .querySelector(".bulletin-print-container")!
      .getBoundingClientRect();
    return {
      text: (cible.textContent || "").trim().slice(0, 60),
      display: getComputedStyle(cible).display,
      right: Math.round(r.right * 10) / 10,
      containerRight: Math.round(container.right * 10) / 10,
      scrollWidth: cible.scrollWidth,
      clientWidth: cible.clientWidth,
    };
  });
  console.log("  observation longue (print) :", JSON.stringify(obsInfo));
  expect(obsInfo, "observation longue absente du rendu print").not.toBeNull();
  expect(obsInfo!.display).toBe("block");
  expect(obsInfo!.scrollWidth).toBeLessThanOrEqual(obsInfo!.clientWidth + 1);
  expect(obsInfo!.right).toBeLessThanOrEqual(obsInfo!.containerRight + 1);

  await page.screenshot({
    path: path.join(artifactsDir, "bulletin-print-arrieres.png"),
    fullPage: true,
  });

  // PDF avec arriérés : mêmes garanties A4 / marges.
  await page.setViewportSize(A4);
  const pdfPath = path.join(artifactsDir, "bulletin-a4-arrieres.pdf");
  await page.pdf({
    path: pdfPath,
    preferCSSPageSize: true,
    printBackground: true,
  });
  const pdf = fs.readFileSync(pdfPath);
  const analysis = analyzePdf(pdf);
  console.log(
    `  MediaBox=${JSON.stringify(analysis.mediaBox)} minX=${analysis.minX.toFixed(2)}pt maxX=${analysis.maxX.toFixed(2)}pt`,
  );
  expect(Math.abs(analysis.mediaBox![2] - 595.28)).toBeLessThanOrEqual(1);
  expect(Math.abs(analysis.mediaBox![3] - 841.89)).toBeLessThanOrEqual(1);
  expect(analysis.minX).toBeGreaterThanOrEqual(30);
  expect(analysis.minX).toBeLessThanOrEqual(46);
  expect(analysis.maxX).toBeLessThanOrEqual(595.28 - MM12_PT + 12);

  const pages = parsePdfPages(pdf);
  const all = normalizePdfText(pages.join("\n"));
  expect(all).toContain("AÏSSATOUNDIAYE");
  expect(all).toContain("IBRAHIMASARR");
  expect(all).toContain("100000");
  expect(all).toContain("125000");
});

// ============================================================
// 8. NUMÉROTATION DES LOCATAIRES (colonne « N° »)
// ============================================================
type NumeroLigne = { numero: string; nom: string };

/**
 * Lit `N°` + nom de chaque ligne de locataire d'un tableau
 * (T2 loyers via « Bien Loué », T3 arriérés via « Règlement »).
 * Les lignes de totaux et l'état vide sont écartés : ils ne
 * portent jamais de numéro (première cellule non numérique).
 */
async function lireNumerosTableau(
  page: Page,
  enTete: string,
): Promise<NumeroLigne[]> {
  return page.evaluate((head) => {
    const table = Array.from(
      document.querySelectorAll(".bulletin-print-container table"),
    ).find((t) =>
      (t.querySelector("thead")?.textContent || "").includes(head),
    );
    if (!table) return [];
    return Array.from(table.querySelectorAll("tbody tr"))
      .map((tr) => {
        const tds = tr.querySelectorAll("td");
        return {
          numero: (tds[0]?.textContent || "").trim(),
          nom: (tds[1]?.textContent || "").replace(/\s+/g, " ").trim(),
        };
      })
      .filter((l) => /^\d+$/.test(l.numero));
  }, enTete);
}

/** 1, 2, 3… sans trou ni doublon entre locataires DISTINCTS. */
function assertNumerotationCoherente(lignes: NumeroLigne[]) {
  const numeros = lignes.map((l) => Number(l.numero));
  const distincts = [...new Set(numeros)].sort((a, b) => a - b);
  // Suite contiguë démarrant à 1 (aucun numéro manquant).
  expect(distincts, "numéros non contigus / trou dans la suite").toEqual(
    distincts.map((_, i) => i + 1),
  );
  // Un seul numéro par locataire (jamais compté deux fois).
  const parNom = new Map<string, string>();
  for (const l of lignes) {
    if (parNom.has(l.nom)) {
      expect(
        parNom.get(l.nom),
        `locataire « ${l.nom} » porteur de deux numéros`,
      ).toBe(l.numero);
    } else {
      parNom.set(l.nom, l.numero);
    }
  }
}

test("Numérotation — locataires 1, 2, 3, 4 ; en-tête N° ; aucun numéro sur les totaux", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(BULLETIN);
  await page.emulateMedia({ media: "print" });
  await stabiliserFonds(page);

  const r = await measureTables(page);
  const t2 = r.tables.find((t) => t.head.includes("Bien Loué"));
  expect(t2, "tableau des locataires absent").toBeTruthy();
  // La colonne de numérotation est la PREMIÈRE du tableau.
  expect(t2!.cols[0].text, "en-tête de la colonne N°").toBe("N°");
  expect(t2!.cols[0].width, "colonne N° sans largeur").toBeGreaterThan(15);

  // Nombres simples 1, 2, 3, 4… sur les lignes de locataires.
  const lignes = await lireNumerosTableau(page, "Bien Loué");
  console.log(
    "  numéros (T2) :",
    JSON.stringify(lignes),
  );
  expect(lignes.length, "aucune ligne de locataire numérotée").toBeGreaterThanOrEqual(4);
  // Nombres simples dans l'ordre : 1, 2, 3, 4, … sans trou.
  expect(lignes.map((l) => l.numero)).toEqual(
    lignes.map((_, i) => String(i + 1)),
  );
  // Les 4 premières lignes portent exactement 1, 2, 3, 4.
  expect(lignes.slice(0, 4).map((l) => l.numero)).toEqual([
    "1",
    "2",
    "3",
    "4",
  ]);
  assertNumerotationCoherente(lignes);

  // Aucun numéro sur la ligne de TOTAUX (tfoot, colSpan couvre la
  // colonne N°) et aucun sur l'état vide.
  const pied = await page.evaluate(() => {
    const table = Array.from(document.querySelectorAll("table")).find((t) =>
      (t.querySelector("thead")?.textContent || "").includes("Bien Loué"),
    );
    const tr = table?.querySelector("tfoot tr");
    const td = tr?.querySelector("td");
    return {
      cellules: tr ? tr.querySelectorAll("td").length : -1,
      colSpan: td ? Number(td.getAttribute("colspan")) : -1,
      texte: (td?.textContent || "").trim(),
    };
  });
  expect(pied.cellules, "ligne de totaux : nombre de cellules").toBe(4);
  expect(pied.colSpan, "la1ʳᵉ cellule du total doit couvrir N°").toBe(4);
  expect(pied.texte, "numéro présent sur la ligne de totaux").toBe("");

  // Colonne N° visible à l'impression (pas masquée, pas rognée).
  const visible = await page.evaluate(() => {
    const table = Array.from(document.querySelectorAll("table")).find((t) =>
      (t.querySelector("thead")?.textContent || "").includes("Bien Loué"),
    );
    const td = table?.querySelector("tbody tr td");
    const th = table?.querySelector("thead th");
    const cs = (el: Element | null) => (el ? getComputedStyle(el) : null);
    return {
      tdDisplay: cs(td)?.display,
      tdVisibility: cs(td)?.visibility,
      tdWidth: td?.getBoundingClientRect().width ?? 0,
      thText: (th?.textContent || "").trim(),
      rogne: td ? td.scrollWidth > td.clientWidth + 1 : true,
    };
  });
  expect(visible.thText).toBe("N°");
  expect(visible.tdDisplay, "cellule N° masquée à l'impression").not.toBe("none");
  expect(visible.tdVisibility).toBe("visible");
  expect(visible.tdWidth).toBeGreaterThan(15);
  expect(visible.rogne, "numéro rogné dans sa cellule").toBe(false);

  // Aucun débordement horizontal avec la colonne supplémentaire.
  expect(r.docScrollWidth).toBeLessThanOrEqual(r.docClientWidth + 1);
  expect(t2!.colSum).toBeLessThanOrEqual(t2!.width + 2);
  expect(t2!.overflowCells, "cellules rognées dans le tableau numéroté").toBe(0);

  await page.screenshot({
    path: path.join(artifactsDir, "bulletin-numerotation.png"),
    fullPage: true,
  });
});

test("Interactif — numérotation après ajout puis retrait d'un arriéré", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(BULLETIN_LIVE);
  await page.waitForSelector(".bulletin-print-modal");
  await page.waitForFunction(() => Boolean(window.__fital));

  // ── Avant : le tableau des loyers est déjà numéroté.
  const loyers = await lireNumerosTableau(page, "Bien Loué");
  expect(loyers.length, "lignes de loyers numérotées").toBeGreaterThanOrEqual(2);
  expect(loyers.map((l) => l.numero)).toEqual(
    loyers.map((_, i) => String(i + 1)),
  );
  assertNumerotationCoherente(loyers);

  // ── Ajout manuel des 2 locataires en arriéré.
  await page.click('[data-testid="open-arrieres-picker"]');
  for (const opt of await page
    .locator('[data-testid="arriere-option"]')
    .all()) {
    await opt.locator('input[type="checkbox"]').check();
  }
  await page.click('[data-testid="arrieres-confirm"]');
  await expect(
    page.locator('[data-testid="arriere-ligne-bulletin"]'),
  ).toHaveCount(2);

  // ── Les arriérés sont numérotés avec LEUR numéro global.
  const arrieres = await lireNumerosTableau(page, "Règlement");
  console.log(
    "  numéros (T3 après ajout) :",
    JSON.stringify(arrieres),
    "| T2 :",
    JSON.stringify(loyers),
  );
  expect(arrieres, "lignes d'arriéré non numérotées").toHaveLength(2);
  const numeroDe = (lignes: NumeroLigne[], nom: string) =>
    lignes.find((l) => l.nom === nom)?.numero;
  for (const ligne of arrieres) {
    const dansLoyers = numeroDe(loyers, ligne.nom);
    if (dansLoyers !== undefined) {
      // Même locataire dans les deux tableaux → même numéro.
      expect(
        ligne.numero,
        `locataire « ${ligne.nom} » : numéro différent entre loyers et arriérés`,
      ).toBe(dansLoyers);
    }
  }
  // Aucun doublon entre locataires distincts sur l'ensemble du
  // bulletin, suite contiguë 1..N.
  assertNumerotationCoherente([...loyers, ...arrieres]);

  // La ligne de TOTAUX des arriérés ne porte aucun numéro.
  const piedT3 = await page.evaluate(() => {
    const table = Array.from(document.querySelectorAll("table")).find((t) =>
      (t.querySelector("thead")?.textContent || "").includes("Règlement"),
    );
    const lignes = table?.querySelectorAll("tbody tr");
    const total = lignes ? lignes[lignes.length - 1] : null;
    const td = total?.querySelector("td");
    return {
      texte: (td?.textContent || "").trim(),
      colSpan: td ? Number(td.getAttribute("colspan")) : -1,
    };
  });
  expect(piedT3.colSpan, "1ʳᵉ cellule du total arriérés").toBe(3);
  expect(piedT3.texte, "numéro sur la ligne de totaux des arriérés").toBe("");

  // Capture en média PRINT (preuve d'impression : numéros visibles,
  // fonds gris, boutons/sélecteur masqués).
  await page.emulateMedia({ media: "print" });
  await stabiliserFonds(page);
  await page.screenshot({
    path: path.join(artifactsDir, "bulletin-numerotation-arrieres.png"),
    fullPage: true,
  });
  // Retour en écran pour pouvoir cliquer sur le bouton de retrait
  // (masqué à l'impression).
  await page.emulateMedia({ media: "screen" });

  // ── Retrait d'un locataire en arriéré : numérotation
  //    recalculée automatiquement, sans doublon ni numéro orphelin.
  const aRetirer = arrieres[0];
  await page
    .locator('[data-testid="arriere-ligne-bulletin"]')
    .filter({ hasText: aRetirer.nom })
    .locator('[data-testid="arriere-retirer"]')
    .click();
  await expect(
    page.locator('[data-testid="arriere-ligne-bulletin"]'),
  ).toHaveCount(1);

  const loyersApres = await lireNumerosTableau(page, "Bien Loué");
  const arrieresApres = await lireNumerosTableau(page, "Règlement");
  console.log(
    "  numéros après retrait — T2 :",
    JSON.stringify(loyersApres),
    "| T3 :",
    JSON.stringify(arrieresApres),
  );
  expect(arrieresApres, "la ligne retirée est toujours numérotée").toHaveLength(1);
  expect(arrieresApres[0].nom, "mauvaise ligne retirée").not.toBe(aRetirer.nom);
  // Les loyers ne changent pas ; la suite reste cohérente.
  expect(loyersApres.map((l) => l.numero)).toEqual(
    loyers.map((l) => l.numero),
  );
  assertNumerotationCoherente([...loyersApres, ...arrieresApres]);

  // Le locataire retiré n'apparaît plus dans le tableau des
  // arriérés (mais reste numéroté dans les loyers s'il y est).
  expect(arrieresApres.map((l) => l.nom)).not.toContain(aRetirer.nom);

  // Capture finale en média PRINT : la renumérotation après retrait
  // est visible à l'impression (1 ligne d'arriéré, suite cohérente).
  await page.emulateMedia({ media: "print" });
  await stabiliserFonds(page);
  await page.screenshot({
    path: path.join(artifactsDir, "bulletin-numerotation-retrait.png"),
    fullPage: true,
  });
});
