/**
 * ============================================================
 * COMPILATION DU BUNDLE INTERACTIF DU HARNAIS
 * ------------------------------------------------------------
 * Compile `tests/print/client-entry.tsx` (composant réel
 * OwnerBulletinModal + mock de persistance de App.tsx) vers
 * `tests/print/generated/bulletin-client.js`, chargé par la page
 * `bulletin-live.html` en `<script classique>` :
 *   - format IIFE (un `type="module"` serait bloqué par le CORS
 *     des pages `file://` utilisées par Playwright) ;
 *   - `process.env.NODE_ENV` figé (React ne voit pas Node) ;
 *   - `import.meta` non supporté en IIFE → esbuild le remplace par
 *     `{}` : `src/lib/supabase/client.ts` retombe alors sur son
 *     repli « non configuré » → `supabase = null`, AUCUN appel réseau.
 *
 *   node tests/print/build-client.mjs
 * ============================================================
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const entry = path.join(here, "client-entry.tsx");
const outfile = path.join(here, "generated", "bulletin-client.js");

const result = await build({
  entryPoints: [entry],
  bundle: true,
  outfile,
  format: "iife",
  platform: "browser",
  target: ["chrome120"],
  jsx: "automatic",
  loader: { ".ts": "ts", ".tsx": "tsx" },
  define: { "process.env.NODE_ENV": '"development"' },
  logLevel: "warning",
  legalComments: "none",
});

if (result.errors.length > 0) {
  console.error("Échec de la compilation du bundle interactif.");
  process.exit(1);
}

console.log(`Bundle interactif compilé : ${outfile}`);
