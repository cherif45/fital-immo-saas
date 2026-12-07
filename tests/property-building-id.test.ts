/**
 * ============================================================
 * TESTS CIBLÉS — Rattachement bien -> immeuble
 * (properties.building_id, migration 20261206_01)
 *
 * Matrice exigée :
 *   - 2 immeubles du MÊME propriétaire (A et B) ;
 *   - 2 biens dans l'immeuble A, 1 bien dans l'immeuble B ;
 *   - 1 facture de travaux sur un bien de A ;
 *   - 1 ticket de maintenance sur un bien de A ;
 *   - ces 2 opérations n'apparaissent PAS dans le bulletin de B ;
 *   - les montants et le net à reverser de B restent inchangés ;
 *   - les opérations sans bienId gardent leur sémantique de
 *     charges de niveau propriétaire ;
 *   - les biens avec building_id NULL restent « non résolus »
 *     (comportement prudent, jamais déduit) ;
 *   - isolation entre 2 agences (filtre propriétaire + garde-fous
 *     structurels de la migration).
 *
 * Le helper testé est exactement celui qu'OwnerBulletinModal
 * utilise (buildDecaissementsLignes / isInBuildingScope).
 *
 * Lancement : npx tsx --test tests/property-building-id.test.ts
 * ============================================================
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  buildDecaissementsLignes,
  isInBuildingScope,
} from "../src/lib/bulletinScope";
import type { BuildingScope, DecaissementSource } from "../src/lib/bulletinScope";

// ----------------------------------------------------------------
// Jeu de données : UN propriétaire, DEUX immeubles, TROIS biens.
//   Immeuble A : biens A1 et A2   |   Immeuble B : bien B1
// ----------------------------------------------------------------
const bldA = { id: "bld-A", proprietaireId: "owner-1" };
const bldB = { id: "bld-B", proprietaireId: "owner-1" };
const buildings = [bldA, bldB];

const properties = [
  { id: "prp-A1", buildingId: "bld-A", proprietaireId: "owner-1" },
  { id: "prp-A2", buildingId: "bld-A", proprietaireId: "owner-1" },
  { id: "prp-B1", buildingId: "bld-B", proprietaireId: "owner-1" },
];

const units: Array<{ id: string; buildingId?: string }> = [];

// Facture de travaux sur un bien de l'immeuble A (statut non payé,
// comme dans OwnerBulletinModal : statut !== "Payée").
const factureTravauxA = {
  id: "fac-travaux-A",
  libelle: "Travaux toiture",
  montant: 100000,
  bienId: "prp-A1",
  proprietaireId: "owner-1",
  statut: "Émise",
};

// Ticket de maintenance sur un bien de l'immeuble A.
const ticketMaintenanceA = {
  id: "trv-A",
  libelle: "Fuite plomberie",
  montant: 50000,
  bienId: "prp-A1",
  proprietaireId: "owner-1",
  imputableA: "Propriétaire",
};

// Facture de niveau propriétaire (aucun bienId) : Adhésion / dossier.
const factureSansBien = {
  id: "fac-adhesion",
  libelle: "Adhésion mandat",
  montant: 150000,
  // pas de bienId
  proprietaireId: "owner-1",
  statut: "Émise",
};

// Déduction propriétaire (OwnerDeduction n'a pas de bienId).
const deductionSansBien = {
  id: "ded-1",
  libelle: "Frais de mandat",
  montant: 20000,
  // pas de bienId
  proprietaireId: "owner-1",
};

const scopeA: BuildingScope = {
  selectedBuildingId: "bld-A",
  properties,
  buildings,
  units,
};
const scopeB: BuildingScope = {
  selectedBuildingId: "bld-B",
  properties,
  buildings,
  units,
};

const total = (lignes: Array<{ montant: number }>) =>
  lignes.reduce((sum, l) => sum + l.montant, 0);

/** Net à reverser fictif mais fidèle : revenus fixes - décaissements. */
const NET_REVENUS_FIXE = 500000;
const netAReverser = (lignes: Array<{ montant: number }>) =>
  NET_REVENUS_FIXE - total(lignes);

// ============================================================
// 1. Les opérations d'un bien de A n'apparaissent PAS dans B
// ============================================================
test("facture de travaux et ticket de maintenance d'un bien de A absents du bulletin de B", () => {
  const lignesB = buildDecaissementsLignes({
    deductions: [deductionSansBien],
    invoices: [factureTravauxA, factureSansBien],
    maintenance: [ticketMaintenanceA],
    scope: scopeB,
  });

  const ids = lignesB.map((l) => l.id);
  assert.ok(!ids.includes("fac-travaux-A"), "facture de travaux de A dans B");
  assert.ok(!ids.includes("trv-A"), "ticket de maintenance de A dans B");
});

test("les mêmes opérations sont bien présentes dans le bulletin de l'immeuble A", () => {
  const lignesA = buildDecaissementsLignes({
    deductions: [],
    invoices: [factureTravauxA, factureSansBien],
    maintenance: [ticketMaintenanceA],
    scope: scopeA,
  });

  const ids = lignesA.map((l) => l.id);
  assert.ok(ids.includes("fac-travaux-A"), "facture de travaux absente de A");
  assert.ok(ids.includes("trv-A"), "ticket de maintenance absent de A");
  assert.ok(ids.includes("fac-adhesion"), "facture sans bien absente de A");
});

// ============================================================
// 2. Montants et net à reverser de B inchangés
// ============================================================
test("total des décaissements de B inchangé quand les opérations de A existent", () => {
  const sourcesCompletes = {
    deductions: [deductionSansBien],
    invoices: [factureTravauxA, factureSansBien],
    maintenance: [ticketMaintenanceA],
  };
  // Référence : mêmes sources SANS les opérations rattachées à A.
  const sourcesSansA = {
    deductions: [deductionSansBien],
    invoices: [factureSansBien],
    maintenance: [],
  };

  const lignesB = buildDecaissementsLignes({ ...sourcesCompletes, scope: scopeB });
  const lignesBRef = buildDecaissementsLignes({ ...sourcesSansA, scope: scopeB });

  assert.equal(total(lignesB), total(lignesBRef), "total de B modifié par A");
  assert.equal(
    netAReverser(lignesB),
    netAReverser(lignesBRef),
    "net à reverser de B modifié par A",
  );
  // B ne contient que les deux lignes de niveau propriétaire.
  assert.equal(total(lignesB), 150000 + 20000);
  assert.equal(netAReverser(lignesB), 500000 - 170000);
});

test("total de A, lui, intègre bien ses propres opérations", () => {
  const lignesA = buildDecaissementsLignes({
    deductions: [deductionSansBien],
    invoices: [factureTravauxA, factureSansBien],
    maintenance: [ticketMaintenanceA],
    scope: scopeA,
  });
  assert.equal(total(lignesA), 100000 + 50000 + 150000 + 20000);
  assert.equal(netAReverser(lignesA), 500000 - 320000);
});

// ============================================================
// 3. Opérations sans bienId : sémantique niveau propriétaire
// ============================================================
test("les opérations sans bienId restent dans TOUS les immeubles du propriétaire", () => {
  const sources = {
    deductions: [deductionSansBien],
    invoices: [factureSansBien],
    maintenance: [],
  };
  const idsA = buildDecaissementsLignes({ ...sources, scope: scopeA }).map(
    (l) => l.id,
  );
  const idsB = buildDecaissementsLignes({ ...sources, scope: scopeB }).map(
    (l) => l.id,
  );
  for (const id of ["fac-adhesion", "ded-1"]) {
    assert.ok(idsA.includes(id), `${id} absent de A`);
    assert.ok(idsB.includes(id), `${id} absent de B`);
  }
});

test("vue d'ensemble (aucun immeuble sélectionné) : tout est affiché", () => {
  const lignes = buildDecaissementsLignes({
    deductions: [deductionSansBien],
    invoices: [factureTravauxA, factureSansBien],
    maintenance: [ticketMaintenanceA],
    scope: { selectedBuildingId: "", properties, buildings, units },
  });
  assert.equal(lignes.length, 4);
});

// ============================================================
// 4. Building_id NULL : comportement prudent (non résolu -> inclus)
// ============================================================
test("bien sans building_id (NULL) : décaissement inclus dans tous les immeubles", () => {
  // Rappel : c'est le comportement voulu pour un rattachement non
  // démontré — on n'invente jamais d'immeuble, on ne masque jamais.
  const bienSansImmeuble = { id: "prp-X", proprietaireId: "owner-1" };
  const propsAvecOrphelin = [...properties, bienSansImmeuble];
  const factureSurOrphelin = {
    id: "fac-orphan",
    libelle: "Travaux orphelin",
    montant: 30000,
    bienId: "prp-X",
    proprietaireId: "owner-1",
    statut: "Émise",
  };

  const scopeA2: BuildingScope = {
    selectedBuildingId: "bld-A",
    properties: propsAvecOrphelin,
    buildings,
    units,
  };
  const scopeB2: BuildingScope = {
    selectedBuildingId: "bld-B",
    properties: propsAvecOrphelin,
    buildings,
    units,
  };

  assert.ok(
    isInBuildingScope("prp-X", scopeA2),
    "bien NULL exclu de A (inacceptable : non résolu = inclus)",
  );
  assert.ok(isInBuildingScope("prp-X", scopeB2), "bien NULL exclu de B");

  const idsA = buildDecaissementsLignes({
    deductions: [],
    invoices: [factureSurOrphelin],
    maintenance: [],
    scope: scopeA2,
  }).map((l) => l.id);
  const idsB = buildDecaissementsLignes({
    deductions: [],
    invoices: [factureSurOrphelin],
    maintenance: [],
    scope: scopeB2,
  }).map((l) => l.id);
  assert.ok(idsA.includes("fac-orphan"));
  assert.ok(idsB.includes("fac-orphan"));
});

test("bien rattaché : buildingId d'un AUTRE immeuble => exclu (règle 5)", () => {
  assert.ok(isInBuildingScope("prp-A1", scopeA), "bien de A exclu de A");
  assert.ok(!isInBuildingScope("prp-A1", scopeB), "bien de A inclus dans B");
  assert.ok(isInBuildingScope("prp-B1", scopeB), "bien de B exclu de B");
  assert.ok(!isInBuildingScope("prp-B1", scopeA), "bien de B inclus dans A");
  // Le 2e bien de A est indépendant du 1er.
  assert.ok(!isInBuildingScope("prp-A2", scopeB));
});

// ============================================================
// 5. Isolation entre deux agences
// ============================================================
test("isolation agences : filtrage propriétaire du bulletin (ownerInvoices/ownerMaintenance)", () => {
  // Reprise fidèle des filtres d'OwnerBulletinModal (l.892-901) :
  // une opération créée pour un autre propriétaire (autre agence)
  // n'entre jamais dans les sources du bulletin.
  const factureAgence2 = {
    id: "fac-ag2",
    libelle: "Travaux agence 2",
    montant: 999999,
    bienId: "prp-A1", // même bien simulé : le filtre doit suffire
    proprietaireId: "owner-2",
    statut: "Émise",
  };
  const ticketAgence2 = {
    id: "trv-ag2",
    libelle: "Panne agence 2",
    montant: 888888,
    bienId: "prp-A1",
    proprietaireId: "owner-2",
    imputableA: "Propriétaire",
  };

  const owner1Invoices = [factureTravauxA, factureAgence2].filter(
    (inv) => inv.proprietaireId === "owner-1" && inv.statut !== "Payée",
  );
  const owner1Maintenance = [ticketMaintenanceA, ticketAgence2].filter(
    (m) => m.proprietaireId === "owner-1" && m.imputableA === "Propriétaire",
  );

  assert.deepEqual(
    owner1Invoices.map((i) => i.id),
    ["fac-travaux-A"],
  );
  assert.deepEqual(
    owner1Maintenance.map((m) => m.id),
    ["trv-A"],
  );
});

test("isolation agences : un immeuble d'une autre agence n'est jamais la cible", () => {
  // Même si une opération fuyait dans les sources, son bien rattaché
  // à un immeuble d'une autre agence (buildingId différent) ne
  // peut pas être imputé à l'immeuble sélectionné (règle 5).
  const propsDeuxAgences = [
    ...properties,
    { id: "prp-AG2", buildingId: "bld-AG2", proprietaireId: "owner-2" },
  ];
  const scope: BuildingScope = {
    selectedBuildingId: "bld-A",
    properties: propsDeuxAgences,
    buildings,
    units,
  };
  assert.ok(
    !isInBuildingScope("prp-AG2", scope),
    "bien d'une autre agence imputé à l'immeuble A",
  );
});

// ============================================================
// 6. Garde-fous structurels : code et migrations
// ============================================================
const read = (rel: string) =>
  readFileSync(path.join(process.cwd(), rel), "utf8");

test("savePropertyToDb écrit building_id (jamais déduit, NULL si absent)", () => {
  const src = read("src/lib/supabase/service.ts");
  assert.ok(
    /building_id:\s*property\.buildingId\s*\|\|\s*null/.test(src),
    "savePropertyToDb ne persiste pas property.buildingId",
  );
  // Lecture : mapPropertyFromDb doit lire building_id.
  assert.ok(
    /buildingId:\s*r\.building_id\s*\|\|\s*r\.buildingId/.test(src),
    "mapPropertyFromDb ne lit pas building_id",
  );
});

test("OwnerBulletinModal passe bien le scope au helper de périmètre", () => {
  const src = read("src/components/OwnerBulletinModal.tsx");
  assert.ok(src.includes("buildDecaissementsLignes({"));
  assert.ok(/scope:\s*\{[\s\S]*selectedBuildingId,[\s\S]*properties:\s*displayProperties/.test(src));
  // Aucun appariement par nom de bien.
  assert.ok(!/bienNom.*===|===.*bienNom/.test(src));
});

test("migration 01 : clé composite (agency_id, building_id) vers buildings", () => {
  const sql = read("supabase/migrations/20261206_01_properties_building_id.sql");
  assert.ok(sql.includes("ADD COLUMN IF NOT EXISTS building_id UUID"));
  assert.ok(
    /FOREIGN KEY \(agency_id, building_id\)\s*REFERENCES public\.buildings \(agency_id, id\)/.test(
      sql,
    ),
    "isolation agences : clé composite absente",
  );
  assert.ok(sql.includes("ON DELETE SET NULL"));
});

test("migration 01 : backfill prudent sans déduction ni toucher aux opérations", () => {
  const sql = read("supabase/migrations/20261206_01_properties_building_id.sql");
  // Aucune écriture sur les tables d'opérations financières.
  const tablesInterdites = [
    "invoices",
    "maintenance_tickets",
    "payments",
    "disbursements",
    "cash_movements",
    "owner_deductions",
    "owner_charges",
    "penalties",
  ];
  for (const table of tablesInterdites) {
    assert.ok(
      !new RegExp(`UPDATE\\s+(public\\.)?${table}\\b`, "i").test(sql),
      `migration : écriture sur ${table}`,
    );
  }
  // Backfill : même agence, rattachement unique, jamais d'écrasement.
  assert.ok(sql.includes("p.agency_id = src.agency_id"));
  assert.ok(sql.includes("src.nb_immeubles = 1"));
  assert.ok(sql.includes("p.building_id IS NULL"));
  // Jamais de déduction par nom ou propriétaire dans le backfill.
  assert.ok(!/SET building_id.*\bnom\b/is.test(sql.replace(/--[^\n]*/g, "")));
});

test("migration 02 : la RPC retourne building_id des biens", () => {
  const sql = read(
    "supabase/migrations/20261206_02_get_owner_bulletin_data_building_id.sql",
  );
  // SELECT qualifié (search_path = pg_catalog) : building_id exactement
  // après locataire_actuel_id, avant FROM public.properties.
  assert.ok(
    /locataire_actuel_id,\s*building_id\s+FROM public\.properties/.test(sql),
    "building_id absent du SELECT properties de la RPC",
  );
  // Le post-check (e) doit cibler CE select (motif scoped), jamais une
  // occurrence quelconque de building_id dans le corps de la fonction.
  assert.ok(
    sql.includes(
      "locataire_actuel_id[[:space:]]*,[[:space:]]*building_id[[:space:]]+FROM[[:space:]]+public\\.properties",
    ),
    "post-check (e) non scoped sur le SELECT properties",
  );
  assert.ok(
    !/position\(\s*'building_id'\s*IN/.test(sql),
    "post-check (e) : simple occurrence de building_id insuffisant",
  );
  // Le preflight vérifie le point d'insertion AVANT tout remplacement.
  assert.ok(
    sql.includes("ancrage building_id absent ou non unique"),
    "preflight sans vérification du point d'insertion",
  );
  // La preuve (h) tolère les fins de ligne Windows (\r\n) sans changer
  // le corps : normalisation des deux côtés avant comparaison.
  assert.ok(
    (sql.match(/E'\\r\\n'/g) || []).length >= 3,
    "normalisation EOL absente (preflight + post-check h)",
  );
  // Les sections autres que properties sont inchangées.
  assert.ok(sql.includes("'payments'"));
  assert.ok(sql.includes("'buildings'"));
  assert.ok(sql.includes("'units'"));
  assert.ok(sql.includes("'tenants'"));
});

// ----------------------------------------------------------------
// Découpe d'un script SQL en instructions de niveau supérieur :
// commentaires et chaînes dollar-quoted ($tag$…$tag$) ignorés —
// c'est le comportement d'un exécuteur qui séparerait les
// instructions du script (mode d'exécution du SQL Editor).
// ----------------------------------------------------------------
function splitTopLevelStatements(sql: string): string[] {
  const out: string[] = [];
  let cur = "";
  let i = 0;
  while (i < sql.length) {
    const rest = sql.slice(i);
    if (rest.startsWith("--")) {
      const nl = sql.indexOf("\n", i);
      const end = nl === -1 ? sql.length : nl;
      cur += sql.slice(i, end);
      i = end;
    } else if (rest.startsWith("/*")) {
      const close = sql.indexOf("*/", i + 2);
      const end = close === -1 ? sql.length : close + 2;
      cur += sql.slice(i, end);
      i = end;
    } else if (sql[i] === "'") {
      // Chaîne simple : '' = quote échappée (les « ; » internes
      // ne terminent pas une instruction).
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") {
            j += 2;
            continue;
          }
          j += 1;
          break;
        }
        j += 1;
      }
      cur += sql.slice(i, j);
      i = j;
    } else if (sql[i] === "$") {
      const m = rest.match(/^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/);
      if (m) {
        const tag = m[0];
        const end = sql.indexOf(tag, i + tag.length);
        if (end === -1) {
          cur += rest;
          break;
        }
        cur += sql.slice(i, end + tag.length);
        i = end + tag.length;
      } else {
        cur += "$";
        i += 1;
      }
    } else if (sql[i] === ";") {
      out.push(cur);
      cur = "";
      i += 1;
    } else {
      cur += sql[i];
      i += 1;
    }
  }
  out.push(cur);
  return out;
}

const stripSqlComments = (s: string) =>
  s
    .replace(/--[^\n]*/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .trim();

test("migration 02 : une seule instruction — reproduction et correction du 42P01 _mig02_before", () => {
  const sql = read(
    "supabase/migrations/20261206_02_get_owner_bulletin_data_building_id.sql",
  );
  const stmts = splitTopLevelStatements(sql);

  // --- REPRODUCTION de l'erreur observée ---
  // Structure historique : `CREATE TEMP TABLE _mig02_before` dans UNE
  // instruction, lecture dans UNE AUTRE (DO $postcheck$). Si le SQL
  // Editor exécute les instructions séparément (session ou
  // transaction distinctes), la table a disparu au moment de la
  // lecture :
  //   ERROR 42P01: relation "_mig02_before" does not exist
  // Ce contrôle échoue sur l'ancienne structure : c'est la
  // reproduction de la panne.
  stmts.forEach((stmt, idx) => {
    const m = stmt.match(
      /CREATE\s+(?:TEMP\s+)?TABLE\s+([A-Za-z_][A-Za-z0-9_]*)/i,
    );
    if (!m) return;
    const name = m[1];
    const readers = stmts.filter(
      (s, j) => j !== idx && new RegExp(`\\b${name}\\b`).test(s),
    );
    assert.strictEqual(
      readers.length,
      0,
      `relation "${name}" créée dans une instruction et lue dans une autre : 42P01 possible`,
    );
  });
  assert.ok(
    !/\b_mig02_before\b/.test(stripSqlComments(sql)),
    "relation temporaire _mig02_before toujours présente dans le code",
  );

  // --- PREUVE de la correction ---
  // 1. Le script complet = UNE SEULE instruction exécutable.
  const executable = stmts.map(stripSqlComments).filter((s) => s.length > 0);
  assert.strictEqual(
    executable.length,
    1,
    `le script doit contenir une seule instruction exécutable (trouvé ${executable.length})`,
  );
  assert.ok(
    executable[0].startsWith("DO $mig02$"),
    "l'instruction unique doit être le bloc DO $mig02$",
  );

  // 2. Snapshot AVANT → texte embarqué → exécution conditionnelle →
  //    preuve : dans CE bloc.
  const iSnap = sql.indexOf("INTO v_before");
  const iCreate = sql.indexOf("v_create := $create$");
  const iExec = sql.indexOf("EXECUTE v_create");
  const iProof = sql.indexOf("IS DISTINCT FROM v_expected");
  assert.ok(
    iSnap > -1 && iCreate > iSnap && iExec > iCreate && iProof > iExec,
    "ordre snapshot → texte embarqué → exécution → preuve (ancien vs nouveau) non respecté",
  );
  // L'exécution n'a lieu QUE dans l'état « todo » (jamais réécriture
  // quand la modification est déjà appliquée).
  assert.ok(
    /IF v_state = 'todo' THEN\s+EXECUTE v_create;/.test(sql),
    "remplacement non conditionné à l'état todo",
  );

  // 3. La preuve « ancien corps vs nouveau corps » est conservée :
  //    seul building_id a été ajouté.
  assert.ok(
    sql.includes("replace(v_before_n, v_anchor, v_added)"),
    "preuve ancien → nouveau absente",
  );

  // 4. Pas de BEGIN/COMMIT : inutiles (une instruction est déjà
  //    atomique) et risqués si le SQL Editor sépare les instructions
  //    (transaction abandonnée sur une connexion du pool).
  assert.ok(
    !/^BEGIN;$/m.test(sql) && !/^COMMIT;$/m.test(sql),
    "BEGIN/COMMIT présents : dépendance transactionnelle inter-instructions",
  );
});

test("migration 02 : déjà appliqué — détection de l'état, non-réécriture, contrôles conservés", () => {
  const sql = read(
    "supabase/migrations/20261206_02_get_owner_bulletin_data_building_id.sql",
  );
  const src = read("supabase/owner_bulletin_data_rpc_20261206.sql");
  const DQ = "$function$";
  const between = (t: string) => {
    const a = t.indexOf(DQ);
    const b = t.indexOf(DQ, a + DQ.length);
    return t.slice(a + DQ.length, b);
  };
  const oldBody = between(src); // état avant application (version du 06/12)
  const newBody = between(sql); // état attendu après application
  const norm = (s: string) => s.replace(/\r\n/g, "\n");
  const anchor = "          locataire_actuel_id\n        FROM public.properties";
  // Équivalent JS du motif SQL v_pat_new ([[:space:]] = \s en JS).
  const patSrc =
    "locataire_actuel_id\\s*,\\s*building_id\\s+FROM\\s+public\\.properties";
  const count = (h: string, n: string) => h.split(n).length - 1;

  // --- REPRODUCTION de l'erreur observée en production ---
  // Extrait RÉEL constaté en production (l'exécution n°2 a commis le
  // CREATE OR REPLACE avant l'échec du post-check) :
  const prodExcerpt =
    "          locataire_actuel_id,\n          building_id\n        FROM public.properties";
  // L'ancien préflight ne cherchait que l'ancien ancrage exact :
  assert.strictEqual(
    count(norm(newBody), anchor),
    0,
    "reproduction : l'ancien ancrage est absent du corps déjà appliqué (échec constaté)",
  );
  assert.strictEqual(
    count(prodExcerpt, anchor),
    0,
    "reproduction : l'ancien ancrage est absent de l'extrait réel de production",
  );
  // ... alors que le motif tolérant (même motif que le post-check e)
  // y détecte building_id :
  assert.strictEqual(
    (norm(newBody).match(new RegExp(patSrc, "g")) || []).length,
    1,
    "le motif tolérant ne détecte pas le corps déjà appliqué",
  );
  assert.strictEqual(
    (prodExcerpt.match(new RegExp(patSrc, "g")) || []).length,
    1,
    "le motif tolérant ne détecte pas l'extrait de production",
  );
  // État initial (avant application) : l'ancien préflight passait.
  assert.strictEqual(
    count(norm(oldBody), anchor),
    1,
    "état initial : ancrage présent exactement 1×",
  );

  // --- LOGIQUE DE DÉTECTION : même règle que le SQL ---
  const classify = (body: string) => {
    const n = norm(body);
    const cNew = (n.match(new RegExp(patSrc, "g")) || []).length;
    const cOld = count(n, anchor);
    if (cNew === 1 && cOld === 0) return "applied";
    if (cNew === 0 && cOld === 1) return "todo";
    return "error";
  };
  assert.strictEqual(classify(oldBody), "todo", "corps du 06/12 → à remplacer");
  assert.strictEqual(
    classify(newBody),
    "applied",
    "corps en production → déjà appliqué",
  );
  assert.strictEqual(
    classify(newBody.replace(/\n/g, "\r\n")),
    "applied",
    "collage CRLF → déjà appliqué",
  );
  assert.strictEqual(
    classify(prodExcerpt),
    "applied",
    "extrait réel de production → déjà appliqué",
  );
  assert.strictEqual(
    classify(newBody + "\n" + anchor),
    "error",
    "les deux états présents → non reconnu (fail-safe)",
  );
  assert.strictEqual(
    classify(oldBody.replace(anchor, "")),
    "error",
    "aucun état → non reconnu (fail-safe)",
  );

  // --- PREUVE dans le script ---
  // 1. Détection d'état sur le corps normalisé (motif partagé v_pat_new).
  assert.ok(
    sql.includes("regexp_matches(v_before_n, v_pat_new, 'g')"),
    "détection d'état absente",
  );
  assert.ok(
    sql.includes("v_state := 'applied'") && sql.includes("v_state := 'todo'"),
    "états applied/todo non codés",
  );
  // 2. Non-réécriture : EXECUTE uniquement en todo, sinon NOTICE.
  assert.ok(
    /IF v_state = 'todo' THEN\s+EXECUTE v_create;/.test(sql),
    "EXECUTE non conditionné à l'état todo",
  );
  assert.ok(
    /ELSE\s+RAISE NOTICE 'Migration 02 déjà appliquée/.test(sql),
    "NOTICE « déjà appliquée » absent",
  );
  // 3. Preuve de l'état déjà appliqué : corps en production ==
  //    texte embarqué de la migration (extraction + comparaison).
  assert.ok(sql.includes("v_exp_body"), "extraction du texte embarqué absente");
  assert.ok(
    /v_after_n IS DISTINCT FROM v_exp_n/.test(sql),
    "preuve du corps attendu (état déjà appliqué) absente",
  );
  // 4. TOUS les garde-fous conservés : préflight sécurité + (a)→(h).
  const gardeFous = [
    "Preflight : fonction public.get_owner_bulletin_data",
    "Preflight : properties.building_id introuvable",
    "n''est pas SECURITY DEFINER + search_path pg_catalog + auth.uid()",
    "Post-check : SECURITY DEFINER perdu",
    "SET search_path pg_catalog perdu",
    "Post-check : signature de la fonction modifiée",
    "Post-check : propriétaire de la fonction modifié",
    "Post-check : privilèges (ACL) de la fonction modifiés",
    "Post-check : building_id absent du SELECT properties",
    "Post-check : section % absente du corps",
    "Post-check : auth.uid() absent",
    "ERRCODE 42501 attendu au moins 3 fois",
    "Post-check : le corps diffère de la version du 06/12",
    "ancrage building_id absent ou non unique",
  ];
  for (const g of gardeFous) {
    assert.ok(sql.includes(g), `contrôle perdu : ${g}`);
  }
});
