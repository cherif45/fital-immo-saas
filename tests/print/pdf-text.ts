/**
 * ============================================================
 * EXTRACTEUR DE TEXTE PDF (Chromium — page.pdf())
 * ------------------------------------------------------------
 * Décode les PDF générés par Chromium pour les tests
 * d'impression : objets indirects, streams FlateDecode, polices
 * Type0/Identity-H via leurs CMaps ToUnicode (bfchar + bfrange,
 * destinations simples ou en tableau).
 *
 * L'ordre des pages suit l'arbre /Kids (avec repli sur l'ordre
 * d'apparition des objets).
 *
 * Les runs de texte sont collés SANS séparateur : Chromium
 * découpe le texte en segments successifs (opérateur `Td`), avec
 * ou sans espace de word-spacing selon les cas. Pour comparer un
 * motif au texte d'une page, normaliser avec `normalizePdfText`
 * (espaces supprimés) : « OPÉRATIONS CAISSE DU JOUR » devient
 * « OPÉRATIONSCAISSEDUJOUR » et se retrouve dans les deux cas.
 * ============================================================
 */
import zlib from "node:zlib";

/** Texte brut d'une page (runs collés). */
export type PdfPageText = string;

/**
 * Parse un PDF Chromium et retourne le texte de chaque page,
 * dans l'ordre réel des pages.
 */
export function parsePdfPages(pdf: Buffer): PdfPageText[] {
  const s = pdf.toString("latin1");

  // Objets indirects : `N 0 obj ... endobj`
  const objects = new Map<number, string>();
  const re = /(\d+) 0 obj([\s\S]*?)endobj/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) objects.set(Number(m[1]), m[2]);

  const ref = (txt: string, key: string): number | null => {
    const r = txt.match(new RegExp(`/${key}\\s+(\\d+)\\s+0\\s+R`));
    return r ? Number(r[1]) : null;
  };

  const inflate = (objTxt: string): string | null => {
    const sm = objTxt.match(/stream\r?\n([\s\S]*?)endstream/);
    if (!sm) return null;
    try {
      return zlib.inflateSync(Buffer.from(sm[1], "latin1")).toString("latin1");
    } catch {
      return null;
    }
  };

  /** CMap ToUnicode : code (hex) -> unicode (hex). */
  const parseCMap = (cmap: string): Map<string, string> => {
    const map = new Map<string, string>();
    let bm: RegExpExecArray | null;

    const bf = /beginbfchar([\s\S]*?)endbfchar/g;
    while ((bm = bf.exec(cmap))) {
      const pairs = bm[1].match(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g) || [];
      for (const p of pairs) {
        const g = p.match(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/);
        if (g) map.set(g[1].toLowerCase(), g[2]);
      }
    }

    const br = /beginbfrange([\s\S]*?)endbfrange/g;
    while ((bm = br.exec(cmap))) {
      const entries =
        bm[1].match(
          /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([^\]]*)\])/g,
        ) || [];
      for (const e of entries) {
        const g = e.match(
          /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([^\]]*)\])/,
        );
        if (!g) continue;
        const start = parseInt(g[1], 16);
        const end = parseInt(g[2], 16);
        const w = g[1].length;
        if (g[3] !== undefined) {
          // <a> <b> <dst> : plage continue
          const base = parseInt(g[3], 16);
          const bw = g[3].length;
          for (let c = start; c <= end && c - start < 65536; c++) {
            map.set(
              c.toString(16).padStart(w, "0"),
              (base + (c - start)).toString(16).padStart(bw, "0"),
            );
          }
        } else if (g[4] !== undefined) {
          // <a> <b> [<d1> <d2> ...] : destinations explicites
          const dsts = g[4].match(/<([0-9A-Fa-f]+)>/g) || [];
          let i = 0;
          for (let c = start; c <= end && i < dsts.length; c++, i++) {
            map.set(
              c.toString(16).padStart(w, "0"),
              dsts[i].replace(/[<>]/g, ""),
            );
          }
        }
      }
    }
    return map;
  };

  // Ordre réel des pages : /Kids de l'arbre Pages, sinon ordre
  // d'apparition des objets /Type /Page.
  let pageIds: number[] = [];
  for (const [, txt] of objects) {
    if (/\/Type\s*\/Pages\b/.test(txt)) {
      const kids = txt.match(/\/Kids\s*\[([\s\S]*?)\]/);
      if (kids) {
        pageIds = Array.from(kids[1].matchAll(/(\d+)\s+0\s+R/g)).map((r) =>
          Number(r[1]),
        );
        if (pageIds.length) break;
      }
    }
  }
  if (!pageIds.length) {
    pageIds = [];
    for (const [num, txt] of objects) {
      if (/\/Type\s*\/Page[^s]/.test(txt)) pageIds.push(num);
    }
  }

  const pages: PdfPageText[] = [];
  for (const id of pageIds) {
    const txt = objects.get(id);
    if (!txt) continue;

    // Ressources : inline ou référence
    let resTxt = txt;
    const resRef = ref(txt, "Resources");
    if (resRef !== null && objects.has(resRef)) resTxt = objects.get(resRef)!;
    let fontTxt = resTxt;
    const fm = resTxt.match(/\/Font\s*<<([\s\S]*?)>>/);
    if (fm) fontTxt = fm[1];
    else {
      const fr = ref(resTxt, "Font");
      if (fr !== null && objects.has(fr)) fontTxt = objects.get(fr)!;
    }
    const fontMaps = new Map<string, Map<string, string>>();
    for (const f of fontTxt.matchAll(/\/(F\d+)\s+(\d+)\s+0\s+R/g)) {
      const fobj = objects.get(Number(f[2])) || "";
      const tu = ref(fobj, "ToUnicode");
      if (tu !== null && objects.has(tu)) {
        const cmap = inflate(objects.get(tu)!);
        if (cmap) fontMaps.set(f[1], parseCMap(cmap));
      }
    }

    // Streams de contenu de la page
    const contents: number[] = [];
    const c1 = txt.match(/\/Contents\s+(\d+)\s+0\s+R/);
    if (c1) contents.push(Number(c1[1]));
    const cA = txt.match(/\/Contents\s*\[([\s\S]*?)\]/);
    if (cA) for (const r of cA[1].matchAll(/(\d+)\s+0\s+R/g)) contents.push(Number(r[1]));

    let raw = "";
    for (const cr of contents) {
      const obj = objects.get(cr);
      if (!obj) continue;
      const content = inflate(obj);
      if (!content) continue;
      let curFont: string | null = null;
      // /F<n> <size> Tf  |  <hex> Tj  |  <hex> TJ  |  (litéral) Tj
      const tok =
        /\/(F\d+)\s+[\d.]+\s+Tf|<([0-9A-Fa-f\s]+)>|\(((?:\\.|[^\\()])*)\)\s*Tj|\bTJ\b|\bTj\b/g;
      let t: RegExpExecArray | null;
      while ((t = tok.exec(content))) {
        if (t[1]) {
          curFont = t[1];
        } else if (t[2] !== undefined) {
          const hex = t[2].replace(/\s+/g, "");
          const cmap = curFont ? fontMaps.get(curFont) : undefined;
          for (let i = 0; i + 4 <= hex.length; i += 4) {
            const code = hex.slice(i, i + 4).toLowerCase();
            const uni = cmap ? cmap.get(code) : undefined;
            if (uni) raw += String.fromCharCode(parseInt(uni, 16));
          }
        } else if (t[3] !== undefined) {
          // Chaîne littérale (rare chez Chromium, mais sans dépendre)
          raw += t[3].replace(/\\([nrtbf()\\])/g, (_, c: string) =>
            ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" })[c] ?? c,
          );
        }
      }
    }
    pages.push(raw);
  }
  return pages;
}

/** Normalise un texte PDF pour les comparaisons (espaces supprimés). */
export function normalizePdfText(text: string): string {
  return text.replace(/\s+/g, "");
}
