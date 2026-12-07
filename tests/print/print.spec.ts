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
        const cell = tr.querySelector("td");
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
    const rows = Array.from(table.querySelectorAll("tbody tr"))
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
