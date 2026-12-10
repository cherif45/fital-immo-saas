/**
 * ============================================================
 * HARNAIS D'IMPRESSION — Vérification des 2 bugs d'affichage
 * ------------------------------------------------------------
 *  - Problème 1 : bulletin de versement décalé à l'impression.
 *  - Problème 2 : tableau « Factures émises » vide à l'impression
 *                 du rapport de caisse du jour.
 *
 * Le HTML (composants réels rendus par react-dom/server + CSS construit
 * par Vite + coque exacte de App.tsx) est produit par
 * `tests/print/render-harness.tsx` (runtime tsx), puis mesuré ici en
 * média « print » : c'est la mise en page que le navigateur utilisera
 * pour le papier. Un PDF est généré dans tests/print/artifacts.
 *
 * Lancement : npx playwright test -c playwright.print.config.ts
 * (nécessite un build préalable : npm run build)
 * ============================================================
 */
import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parsePdfPages, normalizePdfText } from "./pdf-text";

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, "..", "..");
const artifactsDir = path.join(here, "artifacts");
const generatedDir = path.join(here, "generated");
fs.mkdirSync(artifactsDir, { recursive: true });

/** A4 portrait en px @96dpi. */
const A4 = { width: 794, height: 1123 };

// ----------------------------------------------------------------
// Génération du HTML (tsx + esbuild : le transformateur JSX de
// Playwright ne peut pas rendre des composants React)
// ----------------------------------------------------------------
function generateHarness() {
  const tsxCli = path.join(rootDir, "node_modules", "tsx", "dist", "cli.mjs");
  execFileSync(
    process.execPath,
    [tsxCli, path.join(here, "render-harness.tsx")],
    { cwd: rootDir, stdio: "inherit" },
  );
}

generateHarness();

// ----------------------------------------------------------------
// Mesures
// ----------------------------------------------------------------
type Rect = {
  x: number;
  y: number;
  w: number;
  h: number;
  display: string;
  position: string;
  visibility: string;
  paddingLeft: string;
};

async function measure(page: Page, selectors: string[]) {
  return page.evaluate((sels) => {
    const doc = document.documentElement;
    const out = {
      clientWidth: doc.clientWidth,
      scrollWidth: doc.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      els: {} as Record<string, Rect | null>,
    };
    for (const sel of sels) {
      const el = document.querySelector(sel);
      if (!el) {
        out.els[sel] = null;
        continue;
      }
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      out.els[sel] = {
        x: Math.round(r.x * 10) / 10,
        y: Math.round(r.y * 10) / 10,
        w: Math.round(r.width * 10) / 10,
        h: Math.round(r.height * 10) / 10,
        display: cs.display,
        position: cs.position,
        visibility: cs.visibility,
        paddingLeft: cs.paddingLeft,
      };
    }
    return out;
  }, selectors);
}

function logMeasures(label: string, m: Awaited<ReturnType<typeof measure>>) {
  console.log(`\n=== ${label} — largeur de page : ${m.clientWidth}px ===`);
  for (const [sel, rect] of Object.entries(m.els)) {
    console.log(
      rect === null
        ? `  ${sel} -> INTROUVABLE`
        : `  ${sel} -> x=${rect.x} y=${rect.y} w=${rect.w} h=${rect.h} display=${rect.display} position=${rect.position} visibility=${rect.visibility} padding-left=${rect.paddingLeft}`,
    );
  }
  console.log(
    `  scrollWidth(document)=${m.scrollWidth} scrollWidth(body)=${m.bodyScrollWidth}`,
  );
}

// ----------------------------------------------------------------
// État du tableau des locataires (bulletin) — sert à prouver que le
// NOM COMPLET du locataire est visible à l'impression, sans coupure.
// ----------------------------------------------------------------
type LocatairesTableState = {
  found: boolean;
  emptyState: boolean;
  rows: {
    text: string;
    display: string;
    visibility: string;
    height: number;
    nameCell: {
      text: string;
      x: number;
      right: number;
      width: number;
      scrollWidth: number;
      clientWidth: number;
    } | null;
  }[];
};

async function locatairesTableState(page: Page): Promise<LocatairesTableState> {
  return page.evaluate(() => {
    const tables = Array.from(document.querySelectorAll("table"));
    const table = tables.find((t) => {
      const head = t.querySelector("thead")?.textContent || "";
      return head.includes("Locataire") && head.includes("Bien Loué");
    });
    if (!table) return { found: false, emptyState: false, rows: [] };
    const body = table.querySelector("tbody");
    const emptyState = (body?.textContent || "").includes(
      "Aucun locataire pour cette période",
    );
    const rows = Array.from(body?.querySelectorAll("tr") || [])
      .filter(
        (tr) =>
          !(tr.textContent || "").includes("Aucun locataire pour cette période"),
      )
      .map((tr) => {
        const cs = getComputedStyle(tr);
        const r = tr.getBoundingClientRect();
        const cells = tr.querySelectorAll("td");
        // 1ʳᵉ colonne = « N° » de numérotation, 2ᵉ = nom du locataire.
        const cell = cells[1] ?? null;
        let nameCell: LocatairesTableState["rows"][number]["nameCell"] = null;
        if (cell) {
          const cr = cell.getBoundingClientRect();
          nameCell = {
            text: (cell.textContent || "").trim(),
            x: Math.round(cr.x * 10) / 10,
            right: Math.round(cr.right * 10) / 10,
            width: Math.round(cr.width * 10) / 10,
            scrollWidth: cell.scrollWidth,
            clientWidth: cell.clientWidth,
          };
        }
        return {
          text: (tr.textContent || "").replace(/\s+/g, " ").trim(),
          display: cs.display,
          visibility: cs.visibility,
          height: Math.round(r.height * 10) / 10,
          nameCell,
        };
      });
    return { found: true, emptyState, rows };
  });
}

// ============================================================
// PROBLÈME 1 — Bulletin de versement
// ============================================================
const BULLETIN_SELECTORS = [
  "body",
  "#root",
  '[data-h="app"]',
  '[data-h="column"]',
  '[data-h="main"]',
  '[data-h="app"] > .fixed',
  ".bulletin-print-modal",
  ".bulletin-print-container",
  ".bulletin-print-modal > div:first-child",
];

test("Problème 1 — bulletin de versement : position à l'impression", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(`file://${path.join(generatedDir, "bulletin.html")}`);

  // Contrôle : mise en page écran
  await page.emulateMedia({ media: "screen" });
  const screen = await measure(page, BULLETIN_SELECTORS);
  logMeasures("BULLETIN — écran", screen);

  // Impression
  await page.emulateMedia({ media: "print" });
  const print = await measure(page, BULLETIN_SELECTORS);
  logMeasures("BULLETIN — print", print);

  await page.screenshot({
    path: path.join(artifactsDir, "bulletin-print.png"),
    fullPage: true,
  });
  await page.pdf({
    path: path.join(artifactsDir, "bulletin.pdf"),
    preferCSSPageSize: true,
    printBackground: true,
  });

  const container = print.els[".bulletin-print-container"];
  expect(container, ".bulletin-print-container absent du DOM").not.toBeNull();
  // 1. Le document doit commencer au bord gauche de la zone imprimable.
  expect(Math.abs(container!.x)).toBeLessThanOrEqual(2);
  // 2. Il doit occuper toute la largeur imprimable (pas de réduction « shrink-to-fit »).
  expect(container!.w).toBeGreaterThanOrEqual(print.clientWidth - 2);
  // 3. Aucun débordement horizontal (= pas de contenu coupé à droite).
  expect(print.scrollWidth).toBeLessThanOrEqual(print.clientWidth + 1);
  expect(print.bodyScrollWidth).toBeLessThanOrEqual(print.clientWidth + 1);
  // 4. L'en-tête écran ne doit pas apparaître sur le papier.
  expect(print.els[".bulletin-print-modal > div:first-child"]!.display).toBe(
    "none",
  );
  // 5. Le conteneur doit être visible.
  expect(container!.visibility).toBe("visible");
  expect(container!.h).toBeGreaterThan(100);

  // 6. Le tableau des locataires est rempli (mode local du harnais :
  //    les effets React ne s'exécutent pas au rendu statique) — pas
  //    d'état vide qui masquerait les noms.
  const locTable = await locatairesTableState(page);
  console.log("  locataires (print) :", JSON.stringify(locTable, null, 2));
  expect(locTable.found, "tableau des locataires absent").toBeTruthy();
  expect(
    locTable.emptyState,
    "état vide « Aucun locataire pour cette période » affiché",
  ).toBe(false);
  expect(locTable.rows.length).toBeGreaterThanOrEqual(4);

  // 7. NOM COMPLET visible : ni coupure à gauche, ni troncature.
  const aissatou = locTable.rows.find((r) =>
    r.text.includes("Aïssatou Ndiaye"),
  );
  expect(aissatou, "ligne « Aïssatou Ndiaye » absente").toBeTruthy();
  expect(aissatou!.display).toBe("table-row");
  expect(aissatou!.visibility).toBe("visible");
  expect(aissatou!.height).toBeGreaterThan(0);
  const cell = aissatou!.nameCell!;
  expect(cell.text, "nom complet dans la cellule").toBe("Aïssatou Ndiaye");
  // Pas de contenu horizontal coupé dans la cellule (pas d'ellipsis/crop).
  expect(cell.scrollWidth).toBeLessThanOrEqual(cell.clientWidth + 1);
  // La cellule commence bien à gauche de la zone imprimable…
  expect(cell.x).toBeGreaterThanOrEqual(0);
  // …et se termine dans la page (pas rognée à droite).
  expect(cell.right).toBeLessThanOrEqual(print.clientWidth + 1);
  expect(cell.width).toBeGreaterThan(50);

  // 8. La rubrique « Encaissements » du bulletin affiche aussi une
  //    ligne réelle (versement de caution du harnais).
  const cautionRow = await page.evaluate(() => {
    const tr = Array.from(document.querySelectorAll("tr")).find((t) =>
      (t.textContent || "").includes("CAUTION"),
    );
    if (!tr) return null;
    const cs = getComputedStyle(tr);
    const r = tr.getBoundingClientRect();
    return {
      text: (tr.textContent || "").replace(/\s+/g, " ").trim(),
      display: cs.display,
      visibility: cs.visibility,
      height: Math.round(r.height * 10) / 10,
      width: Math.round(r.width * 10) / 10,
    };
  });
  console.log("  encaissement (print) :", JSON.stringify(cautionRow, null, 2));
  expect(cautionRow, "ligne d'encaissement (CAUTION) absente").not.toBeNull();
  expect(cautionRow!.display).toBe("table-row");
  expect(cautionRow!.visibility).toBe("visible");
  expect(cautionRow!.height).toBeGreaterThan(0);
  expect(cautionRow!.width).toBeGreaterThan(0);
});

// ============================================================
// PROBLÈME 2 — Rapport de caisse du jour : tableau des factures
// ============================================================
const DAILY_SELECTORS = [
  '[data-h="column"]',
  '[data-h="main"]',
  ".daily-cash-report-modal",
  ".daily-cash-report-content",
];

type TableState = {
  found: boolean;
  rows: {
    text: string;
    display: string;
    visibility: string;
    opacity: string;
    height: number;
    width: number;
    color: string;
  }[];
};

async function facturesTableState(page: Page): Promise<TableState> {
  return page.evaluate(() => {
    const tables = Array.from(document.querySelectorAll("table"));
    const table = tables.find((t) =>
      (t.querySelector("thead")?.textContent || "").includes("N° facture"),
    );
    if (!table) return { found: false, rows: [] };
    // `:scope > tbody tr` : on limite aux lignes du CORPS PROPRE du
    // tableau. Le rapport de caisse est enveloppé dans un tableau
    // wrapper dont le <tbody> est aussi un ancêtre de ce tableau —
    // une requête `tbody tr` simple remonterait jusqu'à lui et
    // compterait la rangée d'en-tête du thead.
    const rows = Array.from(table.querySelectorAll(":scope > tbody tr"))
      // On ignore la ligne de total et l'état vide : ce ne sont pas des factures.
      .filter((tr) => !(tr.textContent || "").includes("Total facturé"))
      .filter((tr) => !(tr.textContent || "").includes("Aucune facture émise"))
      .map((tr) => {
      const cs = getComputedStyle(tr);
      const r = tr.getBoundingClientRect();
      return {
        text: (tr.textContent || "").replace(/\s+/g, " ").trim(),
        display: cs.display,
        visibility: cs.visibility,
        opacity: cs.opacity,
        height: Math.round(r.height * 10) / 10,
        width: Math.round(r.width * 10) / 10,
        color: cs.color,
      };
    });
    return { found: true, rows };
  });
}

// ----------------------------------------------------------------
// État du tableau « Solde » : l'invariant du fix Problème 2 est que
// le filtre des factures ne touche JAMAIS l'encaissement ni le solde.
// ----------------------------------------------------------------
type SoldeState = Record<string, string>;

async function soldeTableState(page: Page): Promise<SoldeState> {
  return page.evaluate(() => {
    const normalize = (s: string) => s.replace(/[\s\u00a0\u202f]/g, "");
    const out: SoldeState = {};
    for (const tr of Array.from(document.querySelectorAll("tr"))) {
      const tds = tr.querySelectorAll("td");
      if (tds.length !== 2) continue;
      const label = (tds[0].textContent || "").trim();
      if (
        label === "Total Encaissement" ||
        label === "Total Décaissement" ||
        label === "Solde Caisse"
      ) {
        out[label] = normalize(tds[1].textContent || "");
      }
    }
    return out;
  });
}

test("Problème 2 — tableau des factures du rapport de caisse imprimé", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(`file://${path.join(generatedDir, "daily-cash.html")}`);

  // Contrôle écran
  await page.emulateMedia({ media: "screen" });
  const screenTable = await facturesTableState(page);
  const screen = await measure(page, DAILY_SELECTORS);
  logMeasures("RAPPORT CAISSE — écran", screen);
  console.log("  factures (écran) :", JSON.stringify(screenTable, null, 2));

  // Impression
  await page.emulateMedia({ media: "print" });
  const printTable = await facturesTableState(page);
  const print = await measure(page, DAILY_SELECTORS);
  logMeasures("RAPPORT CAISSE — print", print);
  console.log("  factures (print) :", JSON.stringify(printTable, null, 2));

  await page.screenshot({
    path: path.join(artifactsDir, "daily-cash-print.png"),
    fullPage: true,
  });
  await page.pdf({
    path: path.join(artifactsDir, "daily-cash.pdf"),
    preferCSSPageSize: true,
    printBackground: true,
  });

  expect(printTable.found, "tableau « N° facture » absent").toBeTruthy();
  // Les 3 factures du jour doivent être imprimées (et visibles) :
  //  - FAC-2026-0151 et 0152 (createdAt + dateFacture du jour),
  //  - FAC-2026-0153 (SANS createdAt, dateFacture du jour) : c'est
  //    elle qui était absente avant le fix (Problème 2).
  expect(printTable.rows.length).toBe(3);
  for (const row of printTable.rows) {
    expect(row.display).not.toBe("none");
    expect(row.visibility).toBe("visible");
    expect(Number(row.opacity)).toBeGreaterThan(0);
    expect(row.height).toBeGreaterThan(0);
    expect(row.width).toBeGreaterThan(0);
  }
  const texts = printTable.rows.map((r) => r.text).join(" | ");
  expect(texts).toContain("FAC-2026-0151");
  expect(texts).toContain("FAC-2026-0152");
  expect(texts).toContain("FAC-2026-0153");
  // La facture de la veille n'appartient pas au rapport du jour.
  expect(texts).not.toContain("FAC-2026-0149");
  expect(texts).not.toContain("Aucune facture émise");

  // Invariant : le filtre des factures ne touche ni l'encaissement
  // ni le solde de caisse (240 000 loyers + 12 500 autres - 7 500).
  const soldes = await soldeTableState(page);
  console.log("  soldes (print) :", JSON.stringify(soldes, null, 2));
  expect(soldes["Total Encaissement"]).toBe("252500");
  expect(soldes["Total Décaissement"]).toBe("7500");
  expect(soldes["Solde Caisse"]).toBe("245000");

  // Le contenu imprimé reste dans la page.
  expect(print.scrollWidth).toBeLessThanOrEqual(print.clientWidth + 1);
});

// ============================================================
// PROBLÈME 3 — Pagination du rapport « Opération caisse du jour »
// ------------------------------------------------------------
//  A. Rapport LONG (≥2 pages) : en-tête répété sur chaque page,
//     numéros « Page X / Y » corrects, opérations ni perdues ni
//     dupliquées (marqueurs uniques du harnais).
//  B. Rapport de BASE : contenu du jour intact sur toute la
//     pagination (factures du jour ×1, veille exclue, solde).
//  C. Rapport MINIMAL (le plus court possible — aucune opération) :
//     chaque section et le pied de page exactement une fois, numéros
//     justes. C'est le cas le plus proche du « une page unique » :
//     au format A4 (marges 12mm, 1032px de hauteur utile), le
//     rapport (8 sections fixes + en-tête + solde + pied) mesure
//     au minimum 1068px — un rapport d'UNE seule page est donc
//     impossible sans changer le format, et ce déjà avant la correction
//     (vérifié sur la version d'origine). Le test reste indifférencié
//     du nombre de pages : s'il n'y en a qu'une, la boucle exige
//     « Page 1 / 1 » et un contenu intact.
//  D. Les autres impressions (bulletin) ne reçoivent AUCUNE
//     numérotation — le margin box est scopé à la page nommée
//     `cash` du rapport de caisse uniquement.
// ============================================================

/** Structure du wrapper d'en-tête en média « print ». */
async function dailyTableStructure(page: Page) {
  return page.evaluate(() => {
    const table = document.querySelector(
      ".daily-cash-report-content .daily-cash-report-table",
    );
    if (!table) return null;
    const thead = table.querySelector(":scope > thead");
    return {
      tableDisplay: getComputedStyle(table).display,
      theadDisplay: thead ? getComputedStyle(thead).display : null,
      theadText: thead
        ? (thead.textContent || "").replace(/\s+/g, " ").trim()
        : null,
    };
  });
}

/** Analyse des numéros de page dans le texte PDF d'une page. */
function pageNumberOn(raw: string): { current: number; total: number } | null {
  const m = raw.match(/Page\s*(\d+)\s*\/\s*(\d+)/);
  return m ? { current: Number(m[1]), total: Number(m[2]) } : null;
}

test("Problème 3 — rapport de caisse ≥2 pages : en-tête répété + numéros + opérations", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(`file://${path.join(generatedDir, "daily-cash-long.html")}`);
  await page.emulateMedia({ media: "print" });

  // Structure : l'en-tête est bien la <thead> d'un tableau à
  // en-tête répété (la répétition vient de table-header-group).
  const structure = await dailyTableStructure(page);
  console.log("  structure (print) :", JSON.stringify(structure));
  expect(structure, "tableau wrapper .daily-cash-report-table absent").not.toBeNull();
  expect(structure!.tableDisplay, "wrapper non paginable").toBe("table");
  expect(structure!.theadDisplay, "thead non répété").toBe("table-header-group");
  expect(structure!.theadText).toContain("OPÉRATIONS CAISSE DU JOUR");

  const pdfPath = path.join(artifactsDir, "daily-cash-long.pdf");
  await page.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true });
  const pages = parsePdfPages(fs.readFileSync(pdfPath));
  console.log(`  rapport long : ${pages.length} page(s)`);
  expect(pages.length, "le rapport long doit tenir sur ≥2 pages").toBeGreaterThanOrEqual(2);

  // 1. Titre centré répété + 2. numéro correct sur CHAQUE page.
  const total = pages.length;
  pages.forEach((raw, i) => {
    const n = normalizePdfText(raw);
    expect(n, `titre absent de la page ${i + 1}`).toContain(
      "OPÉRATIONSCAISSEDUJOUR",
    );
    const num = pageNumberOn(raw);
    expect(
      num,
      `numéro « Page X / Y » absent de la page ${i + 1} (début de page : ${JSON.stringify(raw.slice(0, 80))})`,
    ).not.toBeNull();
    expect(num!.current, `numéro de page courant faux (page ${i + 1})`).toBe(i + 1);
    expect(num!.total, `nombre total de pages faux (page ${i + 1})`).toBe(total);
  });

  // 3. Opérations ni perdues ni dupliquées : chaque marqueur unique
  //    du harnais long apparaît EXACTEMENT une fois dans tout le PDF.
  const allNorm = normalizePdfText(pages.join("\n"));
  const markers: string[] = [];
  for (let i = 1; i <= 30; i++) markers.push(`LONG-${String(i).padStart(2, "0")}`);
  for (let i = 1; i <= 10; i++) markers.push(`LONGCM-${String(i).padStart(2, "0")}`);
  for (const marker of markers) {
    const count = allNorm.split(marker).length - 1;
    expect(count, `marqueur ${marker} : ${count} occurrence(s), attendu 1`).toBe(1);
  }

  // Sections de synthèse toujours présentes (aucune perdue).
  expect(allNorm).toContain("SoldeCaisse");
  expect(allNorm).toContain("AutresEncaissements");
  expect(allNorm).toContain("AutresDécaissements");
});

test("Problème 3 — rapport de base : contenu du jour intact sur toute la pagination", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(`file://${path.join(generatedDir, "daily-cash.html")}`);
  await page.emulateMedia({ media: "print" });

  const pdfPath = path.join(artifactsDir, "daily-cash-base.pdf");
  await page.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true });
  const pages = parsePdfPages(fs.readFileSync(pdfPath));
  console.log(`  rapport de base : ${pages.length} page(s)`);
  expect(pages.length).toBeGreaterThanOrEqual(1);

  // Titre répété + numéro correct sur CHAQUE page (quel que soit
  // le nombre de pages du rapport de base).
  const total = pages.length;
  pages.forEach((raw, i) => {
    const n = normalizePdfText(raw);
    expect(n, `titre absent de la page ${i + 1}`).toContain(
      "OPÉRATIONSCAISSEDUJOUR",
    );
    const num = pageNumberOn(raw);
    expect(num, `numéro absent de la page ${i + 1}`).not.toBeNull();
    expect(num!.current, `numéro de page courant faux (page ${i + 1})`).toBe(i + 1);
    expect(num!.total, `total de pages faux (page ${i + 1})`).toBe(total);
  });

  const all = normalizePdfText(pages.join("\n"));

  // Les 3 factures du jour, chacune EXACTEMENT une fois (ni perte,
  // ni duplication) ; la facture de la veille reste exclue.
  for (const ref of ["FAC-2026-0151", "FAC-2026-0152", "FAC-2026-0153"]) {
    const count = all.split(ref).length - 1;
    expect(count, `${ref} : ${count} occurrence(s), attendu 1`).toBe(1);
  }
  expect(all).not.toContain("FAC-2026-0149");
  // Encaissements, synthèse et pied de page intacts.
  expect(all).toContain("AïssatouNdiaye");
  expect(all).toContain("SoldeCaisse");
  expect(all).toContain("Rapportgénéréle");
  expect(all).toContain("FITAL-IMMOSAS");
});

test("Problème 3 — rapport minimal (le plus court) : contenu intact partout", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(`file://${path.join(generatedDir, "daily-cash-1page.html")}`);
  await page.emulateMedia({ media: "print" });

  const pdfPath = path.join(artifactsDir, "daily-cash-minimal.pdf");
  await page.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true });
  const pages = parsePdfPages(fs.readFileSync(pdfPath));
  console.log(`  rapport minimal : ${pages.length} page(s)`);
  expect(pages.length).toBeGreaterThanOrEqual(1);

  // Titre + numéro sur chaque page. Si le rapport tient sur une
  // seule page, cette boucle exige « Page 1 / 1 » et le titre ;
  // sinon « Page i / N » sur chacune.
  const total = pages.length;
  pages.forEach((raw, i) => {
    const n = normalizePdfText(raw);
    expect(n, `titre absent de la page ${i + 1}`).toContain(
      "OPÉRATIONSCAISSEDUJOUR",
    );
    const num = pageNumberOn(raw);
    expect(num, `numéro absent de la page ${i + 1}`).not.toBeNull();
    expect(num!.current, `numéro de page courant faux (page ${i + 1})`).toBe(i + 1);
    expect(num!.total, `total de pages faux (page ${i + 1})`).toBe(total);
  });

  // Chaque section, la synthèse et le pied de page : EXACTEMENT
  // une fois dans tout le PDF — ni perte, ni duplication.
  const all = normalizePdfText(pages.join("\n"));
  const once = [
    "Loyers_Encaissés",
    // NB : l'état vide des loyers (« Aucun encaissement ») n'est pas
    // listé — la note du bloc Contrat (« Aucun encaissement
    // contrat… ») contient la même phrase normalisée.
    "Aucunefactureémise",
    "EncaissementContrat",
    "AutresEncaissements",
    "DécaissementsàlaCharge",
    "AutresDécaissements",
    "SoldeCaisse",
    // « Arrêté à la somme de » — marqueur ASCII (« la somme de »)
    // pour éviter tout écart d'accentuation texte/PDF.
    "lasommede",
    "Rapportgénéréle",
    "FITAL-IMMOSAS",
  ];
  for (const marker of once) {
    const count = all.split(marker).length - 1;
    expect(count, `marqueur ${marker} : ${count} occurrence(s), attendu 1`).toBe(1);
  }
  // Le titre, lui, doit être présent une fois PAR page.
  const titleCount = all.split("OPÉRATIONSCAISSEDUJOUR").length - 1;
  expect(titleCount, "titre : présence par page incohérente").toBe(total);
});

test("Problème 3 — les autres impressions ne reçoivent aucune numérotation", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(`file://${path.join(generatedDir, "bulletin.html")}`);
  await page.emulateMedia({ media: "print" });

  const pdfPath = path.join(artifactsDir, "bulletin-pagination.pdf");
  await page.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true });
  const pages = parsePdfPages(fs.readFileSync(pdfPath));
  const all = pages.join("\n");
  console.log(`  bulletin : ${pages.length} page(s)`);

  // Aucun margin box de numérotation sur le bulletin (la margin box
  // vit dans la page nommée `cash`, propre au rapport de caisse).
  expect(
    all,
    "le bulletin a reçu une numérotation de page ajoutée",
  ).not.toMatch(/Page\s*\d+\s*\/\s*\d+/);

  // Le bulletin reste bien imprimé (contenu présent — le bulletin
  // est composé en MAJUSCULES : « AÏSSATOUNDIAYE »).
  expect(pages.length).toBeGreaterThanOrEqual(1);
  expect(normalizePdfText(all)).toContain("AÏSSATOUNDIAYE");
});

// ============================================================
// ANOMALIE 1 — Colonne « Bien Loué » : le nom d'un bien long
// faisait déborder le tableau des locataires et coupait les
// colonnes (Loyer / Net / Observations) à l'impression.
// ============================================================
const BIEN_LONG =
  "AppartementTresLongSansEspaceAvecDesMentionsSupplementairesPourForcerLeDebordementDuTableau";

test("Anomalie 1 — colonne « Bien Loué » : nom long sans débordement", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(`file://${path.join(generatedDir, "bulletin.html")}`);

  // Injection d'un nom de bien injoignable (sans espace) dans la
  // 4ᵉ colonne du tableau des locataires (N° / Locataire / Ref /
  // Bien Loué).
  await page.evaluate((text) => {
    const table = Array.from(document.querySelectorAll("table")).find((t) =>
      (t.querySelector("thead")?.textContent || "").includes("Bien Loué"),
    );
    const cell = table?.querySelector("tbody tr td:nth-child(4)");
    if (cell) cell.textContent = text;
  }, BIEN_LONG);

  await page.emulateMedia({ media: "print" });

  const info = await page.evaluate((long) => {
    const table = Array.from(document.querySelectorAll("table")).find((t) =>
      (t.querySelector("thead")?.textContent || "").includes("Bien Loué"),
    );
    if (!table) return { found: false } as const;
    const container =
      table.closest(".bulletin-print-container") || table.parentElement!;
    const cols = Array.from(table.querySelectorAll("thead th")).map((th) => ({
      text: (th.textContent || "").trim(),
      width: Math.round(th.getBoundingClientRect().width),
      scrollWidth: th.scrollWidth,
      clientWidth: th.clientWidth,
    }));
    const cell = table.querySelector("tbody tr td:nth-child(4)");
    const cellRect = cell?.getBoundingClientRect();
    const lignes = Array.from(
      table.querySelectorAll("tbody tr"),
    ).filter(
      (tr) =>
        !(tr.textContent || "").includes("Aucun locataire pour cette période"),
    );
    return {
      found: true,
      rows: lignes.length,
      tableWidth: Math.round(table.getBoundingClientRect().width),
      tableScrollWidth: table.scrollWidth,
      containerWidth: Math.round(container.getBoundingClientRect().width),
      docScrollWidth: document.documentElement.scrollWidth,
      docClientWidth: document.documentElement.clientWidth,
      cols,
      cell: cell
        ? {
            text: (cell.textContent || "").trim(),
            scrollWidth: cell.scrollWidth,
            clientWidth: cell.clientWidth,
            right: Math.round((cellRect?.right || 0) * 10) / 10,
          }
        : null,
      long,
    };
  }, BIEN_LONG);

  console.log("  ANOMALIE 1 (print) :", JSON.stringify(info, null, 2));

  expect(info.found, "tableau « Bien Loué » absent du DOM").toBeTruthy();
  if (!info.found) return;

  // 1. Le tableau ne dépasse PLUS son conteneur (cas reproduit :
  //    873px de tableau pour 794px de conteneur = colonnes coupées).
  expect(info.tableScrollWidth).toBeLessThanOrEqual(info.containerWidth + 1);
  expect(info.tableWidth).toBeLessThanOrEqual(info.containerWidth + 1);
  expect(info.docScrollWidth).toBeLessThanOrEqual(info.docClientWidth + 1);

  // 2. Le nom long reste affiché et est coupé (retour à la ligne).
  expect(info.cell?.text).toBe(BIEN_LONG);
  expect(info.cell!.scrollWidth).toBeLessThanOrEqual(
    info.cell!.clientWidth + 1,
  );
  expect(info.cell!.right).toBeLessThanOrEqual(info.containerWidth + 1);

  // 3. La colonne « Bien Loué » est FIXÉE à l'impression à la
  //    largeur visée par le Problème 3 : 90-100 px en A4
  //    (12 % de la largeur imprimable, contre ~138 px avant).
  const bienCol = info.cols.find((c) => c.text === "Bien Loué");
  expect(bienCol, "colonne « Bien Loué » absente").toBeTruthy();
  expect(bienCol!.width).toBeLessThanOrEqual(100);
  expect(bienCol!.width).toBeGreaterThanOrEqual(90);

  // 3bis. Plusieurs lignes de locataires cohabitent dans le tableau
  //       (la largeur réduite ne doit pas faire disparaître une
  //       seule ligne).
  expect(
    info.rows,
    "le tableau doit contenir plusieurs lignes de locataires",
  ).toBeGreaterThanOrEqual(4);

  // 4. …et les autres colonnes conservent leurs largeurs (ni
  //    rognées, ni écrasées par le nom du bien).
  const attendu: Array<[string, number, number]> = [
    ["N°", 20, 60],
    ["Locataire", 150, 280],
    ["Ref", 60, 120],
    ["Loyer", 80, 150],
    ["Net", 80, 150],
    ["Observations", 120, 220],
  ];
  for (const [texte, min, max] of attendu) {
    const col = info.cols.find((c) => c.text === texte);
    expect(col, `colonne « ${texte} » absente`).toBeTruthy();
    expect(col!.width, `largeur de « ${texte} »`).toBeGreaterThanOrEqual(min);
    expect(col!.width, `largeur de « ${texte} »`).toBeLessThanOrEqual(max);
  }

  // Le nom du bien ne doit PLUS dominer le tableau : avant la
  // correction, « Bien Loué » occupait 545px sur 873px (62 %).
  expect(
    bienCol!.width / info.tableWidth,
    "la colonne « Bien Loué » reste trop large",
  ).toBeLessThan(0.3);
  // …et le tableau doit toujours remplir la largeur imprimable.
  expect(info.tableWidth).toBeGreaterThanOrEqual(info.containerWidth - 4);

  // 5. Aucune cellule d'en-tête tronquée.
  for (const col of info.cols) {
    expect(
      col.scrollWidth,
      `en-tête « ${col.text} » rogné`,
    ).toBeLessThanOrEqual(col.clientWidth + 1);
  }
});

// ============================================================
// ANOMALIE 1 (suite) — nom de bien COURT et PDF A4
// ============================================================
const BIEN_COURT = "Chambre 02";

type InfoTableauBien = {
  found: boolean;
  rows?: number;
  tableWidth?: number;
  tableScrollWidth?: number;
  containerWidth?: number;
  docScrollWidth?: number;
  docClientWidth?: number;
  cols: Array<{
    text: string;
    width: number;
    scrollWidth: number;
    clientWidth: number;
  }>;
  cell: {
    text: string;
    scrollWidth: number;
    clientWidth: number;
    right: number;
  } | null;
};

/**
 * Mesure le tableau des locataires en média print, après injection
 * éventuelle d'un nom de bien dans la colonne « Bien Loué ».
 */
async function mesurerTableauBien(
  page: Page,
  bienTexte?: string,
): Promise<InfoTableauBien> {
  if (bienTexte !== undefined) {
    await page.evaluate((text) => {
      const table = Array.from(document.querySelectorAll("table")).find((t) =>
        (t.querySelector("thead")?.textContent || "").includes("Bien Loué"),
      );
      const cell = table?.querySelector("tbody tr td:nth-child(4)");
      if (cell) cell.textContent = text;
    }, bienTexte);
  }

  await page.emulateMedia({ media: "print" });

  return page.evaluate(() => {
    const table = Array.from(document.querySelectorAll("table")).find((t) =>
      (t.querySelector("thead")?.textContent || "").includes("Bien Loué"),
    );
    if (!table) {
      return { found: false, cols: [], cell: null } as unknown as InfoTableauBien;
    }
    const container =
      table.closest(".bulletin-print-container") || table.parentElement!;
    const cols = Array.from(table.querySelectorAll("thead th")).map((th) => ({
      text: (th.textContent || "").trim(),
      width: Math.round(th.getBoundingClientRect().width),
      scrollWidth: th.scrollWidth,
      clientWidth: th.clientWidth,
    }));
    const cell = table.querySelector("tbody tr td:nth-child(4)");
    const cellRect = cell?.getBoundingClientRect();
    const lignes = Array.from(table.querySelectorAll("tbody tr")).filter(
      (tr) =>
        !(tr.textContent || "").includes("Aucun locataire pour cette période"),
    );
    return {
      found: true,
      rows: lignes.length,
      tableWidth: Math.round(table.getBoundingClientRect().width),
      tableScrollWidth: table.scrollWidth,
      containerWidth: Math.round(container.getBoundingClientRect().width),
      docScrollWidth: document.documentElement.scrollWidth,
      docClientWidth: document.documentElement.clientWidth,
      cols,
      cell: cell
        ? {
            text: (cell.textContent || "").trim(),
            scrollWidth: cell.scrollWidth,
            clientWidth: cell.clientWidth,
            right: Math.round((cellRect?.right || 0) * 10) / 10,
          }
        : null,
    } as unknown as InfoTableauBien;
  });
}

test("Anomalie 1 — nom de bien court : largeurs A4 et tableau complets", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(`file://${path.join(generatedDir, "bulletin.html")}`);

  const info = await mesurerTableauBien(page, BIEN_COURT);
  console.log("  ANOMALIE 1 (nom court, print) :", JSON.stringify(info, null, 2));

  expect(info.found, "tableau « Bien Loué » absent du DOM").toBeTruthy();
  if (!info.found) return;

  // Débordement : le tableau ne dépasse jamais son conteneur.
  expect(info.tableScrollWidth!).toBeLessThanOrEqual(info.containerWidth! + 1);
  expect(info.tableWidth!).toBeLessThanOrEqual(info.containerWidth! + 1);
  expect(info.docScrollWidth!).toBeLessThanOrEqual(info.docClientWidth! + 1);

  // Le nom court est intact.
  expect(info.cell?.text).toBe(BIEN_COURT);
  expect(info.cell!.scrollWidth).toBeLessThanOrEqual(info.cell!.clientWidth + 1);

  // Plusieurs lignes de locataires affichées.
  expect(info.rows).toBeGreaterThanOrEqual(4);

  // Mêmes bornes de largeur que le cas « nom long » : le rendu est
  // déterministe, quelle que soit la longueur du nom.
  const bienCol = info.cols.find((c) => c.text === "Bien Loué");
  expect(bienCol, "colonne « Bien Loué » absente").toBeTruthy();
  expect(bienCol!.width).toBeGreaterThanOrEqual(90);
  expect(bienCol!.width).toBeLessThanOrEqual(100);

  const attendu: Array<[string, number, number]> = [
    ["N°", 20, 60],
    ["Locataire", 150, 280],
    ["Ref", 60, 120],
    ["Loyer", 80, 150],
    ["Net", 80, 150],
    ["Observations", 120, 220],
  ];
  for (const [texte, min, max] of attendu) {
    const col = info.cols.find((c) => c.text === texte);
    expect(col, `colonne « ${texte} » absente`).toBeTruthy();
    expect(col!.width, `largeur de « ${texte} »`).toBeGreaterThanOrEqual(min);
    expect(col!.width, `largeur de « ${texte} »`).toBeLessThanOrEqual(max);
  }

  // Le tableau remplit toute la largeur imprimable.
  expect(info.tableWidth!).toBeGreaterThanOrEqual(info.containerWidth! - 4);

  // Aucun en-tête rogné.
  for (const col of info.cols) {
    expect(col.scrollWidth, `en-tête « ${col.text} » rogné`).toBeLessThanOrEqual(
      col.clientWidth + 1,
    );
  }
});

test("Anomalie 1 — PDF A4 : en-têtes, noms et montants lisibles", async ({
  page,
}) => {
  await page.setViewportSize(A4);
  await page.goto(`file://${path.join(generatedDir, "bulletin.html")}`);

  // Nom de bien très long SANS espace : c'est le cas le plus dur.
  await mesurerTableauBien(page, BIEN_LONG);

  // Montants réellement affichés dans les colonnes Loyer / Net.
  const montants = await page.evaluate(() => {
    const table = Array.from(document.querySelectorAll("table")).find((t) =>
      (t.querySelector("thead")?.textContent || "").includes("Bien Loué"),
    );
    const out: string[] = [];
    for (const tr of Array.from(table?.querySelectorAll("tbody tr") || [])) {
      const tds = tr.querySelectorAll("td");
      // 7 cellules : N° / Locataire / Ref / Bien Loué / Loyer /
      // Net / Observations — montants en 5ᵉ (Loyer) et 6ᵉ (Net).
      if (tds.length < 7) continue;
      out.push((tds[4].textContent || "").trim());
      out.push((tds[5].textContent || "").trim());
    }
    return out.filter((m) => m.length > 0);
  });

  const pdfPath = path.join(artifactsDir, "bulletin-bien-loue.pdf");
  await page.pdf({
    path: pdfPath,
    preferCSSPageSize: true,
    printBackground: true,
  });
  const pages = parsePdfPages(fs.readFileSync(pdfPath));
  console.log(
    `  ANOMALIE 1 (PDF) : ${pages.length} page(s), ${montants.length} montant(s) mesuré(s)`,
  );
  expect(pages.length, "le bulletin doit être imprimable").toBeGreaterThanOrEqual(
    1,
  );

  const norm = (s: string) => s.replace(/[\s\u00a0\u202f]/g, "");
  const all = norm(pages.join("\n"));

  // 1. Tous les en-têtes de colonnes sont présents et lisibles.
  for (const enTete of [
    "N°",
    "Locataire",
    "Ref",
    "Bien Loué",
    "Loyer",
    "Net",
    "Observations",
  ]) {
    expect(all, `en-tête « ${enTete} » absent du PDF`).toContain(norm(enTete));
  }

  // 2. Le nom long du bien est imprimé en entier (retour à la ligne
  //    conservé, aucun caractère perdu à la coupure).
  expect(all, "nom de bien long tronqué dans le PDF").toContain(
    norm(BIEN_LONG),
  );

  // 3. Les montants affichés à l'écran sont bien dans le PDF.
  expect(montants.length, "aucun montant mesuré dans le tableau").toBeGreaterThan(
    0,
  );
  for (const montant of montants) {
    expect(all, `montant « ${montant} » absent du PDF`).toContain(norm(montant));
  }

  // 4. Les noms de locataires restent lisibles (comme vérifié par le
  //    test « Problème 1 » : « AÏSSATOUNDIAYE »).
  expect(all).toContain("AÏSSATOUNDIAYE");
});
