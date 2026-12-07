-- ============================================================
-- Migration : 2026-12-06
-- Objet    : properties.building_id — imputation des
--            décaissements au bon immeuble (bulletin propriétaire)
--
-- Contexte : une facture de travaux ou un ticket de maintenance
--   rattaché à un bien (invoices.bien_id / maintenance_tickets.bien_id
--   -> properties(id)) ne peut pas être rattaché à un immeuble :
--   la colonne properties.building_id n'existe pas. Résultat, le
--   bulletin l'affiche dans TOUS les immeubles du propriétaire.
--
-- Ce que fait cette migration :
--   1. Preflight (tables et colonnes requises)
--   2. Ajout de properties.building_id (NULL autorisé)
--   3. Clé étrangère simple : l'immeuble doit exister
--      (suppression de l'immeuble -> bien détaché, SET NULL)
--   4. Clé étrangère composite : (agency_id, building_id) doit
--      correspondre à un immeuble de la MÊME agence
--      -> impossible de rattacher un bien à un immeuble d'une
--         autre agence (isolation multi-tenant au niveau données)
--   5. Backfill PRUDENT : uniquement sur relation démontrée
--   6. Vérification des biens restant sans immeuble
--
-- Ce que cette migration NE fait PAS :
--   * aucune modification de montant, paiement, décaissement,
--     facture ou ticket existant ;
--   * aucune déduction par nom de bien, ref ou propriétaire ;
--   * aucune modification de politique RLS ;
--   * aucun effet sur les opérations de niveau propriétaire
--     (sans bienId) : elles restent au niveau propriétaire.
--
-- NON APPLIQUÉE en production : à tester sur base de recette
--   avant toute exécution sur Supabase production.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. PREFLIGHT : les tables et colonnes doivent exister
--    (buildings / units sont créées hors de ce dépôt)
-- ------------------------------------------------------------
DO $preflight$
BEGIN
  IF to_regclass('public.properties') IS NULL THEN
    RAISE EXCEPTION 'Preflight : table public.properties introuvable';
  END IF;
  IF to_regclass('public.buildings') IS NULL THEN
    RAISE EXCEPTION 'Preflight : table public.buildings introuvable (création attendue hors dépôt)';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name   = 'properties'
       AND column_name  = 'agency_id'
  ) THEN
    RAISE EXCEPTION 'Preflight : properties.agency_id introuvable';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name   = 'buildings'
       AND column_name  = 'agency_id'
  ) THEN
    RAISE EXCEPTION 'Preflight : buildings.agency_id introuvable';
  END IF;
END $preflight$;

-- ------------------------------------------------------------
-- 2. COLONNE : rattachement optionnel du bien à un immeuble
--    NULL = bien non rattaché (comportement prudent conservé :
--    il reste affiché dans la vue d'ensemble, jamais déduit)
-- ------------------------------------------------------------
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS building_id UUID;

COMMENT ON COLUMN public.properties.building_id IS
  'Immeuble auquel appartient le bien (isolation des décaissements '
  'du bulletin propriétaire). NULL = rattachement non démontré.';

-- ------------------------------------------------------------
-- 3. CLÉ ÉTRANGÈRE SIMPLE : l'immeuble référencé doit exister
--    Suppression de l'immeuble -> bien détaché (SET NULL),
--    identique au comportement de units.building_id.
--    Créée AVANT la contrainte composite (voir note §4).
-- ------------------------------------------------------------
ALTER TABLE public.properties
  DROP CONSTRAINT IF EXISTS properties_building_id_fkey;

ALTER TABLE public.properties
  ADD CONSTRAINT properties_building_id_fkey
  FOREIGN KEY (building_id)
  REFERENCES public.buildings (id)
  ON DELETE SET NULL;

-- ------------------------------------------------------------
-- 4. ISOLATION DES AGENCES : contrainte UNIQUE (agency_id, id)
--    sur buildings, puis clé étrangère composite.
--    (agency_id, building_id) doit exister dans buildings =>
--    un bien de l'agence A ne peut jamais pointer vers un
--    immeuble de l'agence B, même avec un service qui contourne
--    les politiques RLS.
--
--    Ordre important : la clé simple (§3) est créée AVANT la
--    clé composite. Au DELETE d'un immeuble, l'action SET NULL
--    de la clé simple s'exécute d'abord (déclencheurs internes
--    dans l'ordre de création), puis la contrainte composite est
--    validée sur building_id NULL => la suppression d'immeuble
--    reste possible. Vérifié par test sur base locale.
-- ------------------------------------------------------------
DO $unique_building_agency$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint c
     WHERE c.conrelid = 'public.buildings'::regclass
       AND c.contype IN ('u', 'p')
       AND (
             SELECT array_agg(a.attname ORDER BY a.attname)
               FROM pg_attribute a
              WHERE a.attrelid = c.conrelid
                AND a.attnum   = ANY (c.conkey)
           ) = ARRAY['agency_id', 'id']::name[]
  ) THEN
    ALTER TABLE public.buildings
      ADD CONSTRAINT uq_buildings_agency_id UNIQUE (agency_id, id);
  END IF;
END $unique_building_agency$;

ALTER TABLE public.properties
  DROP CONSTRAINT IF EXISTS properties_agency_building_fkey;

ALTER TABLE public.properties
  ADD CONSTRAINT properties_agency_building_fkey
  FOREIGN KEY (agency_id, building_id)
  REFERENCES public.buildings (agency_id, id);

-- ------------------------------------------------------------
-- 5. BACKFILL PRUDENT — rattachement DÉMONTRÉ uniquement
-- ------------------------------------------------------------
-- Règle : building_id n'est renseigné que si une relation
--   explicite property -> immeuble existe, est non ambiguë
--   (un seul immeuble pour ce bien) et reste dans la même agence.
-- Interdit : déduction par nom de bien, ref ou propriétaire.
--
-- ÉTAT au 2026-12-06 (sondage READ-ONLY de la production) :
--   * units n'A AUCUNE colonne vers properties
--     (ni bien_id ni property_id -> HTTP 400 / 42703) ;
--   * aucune table de liaison property <-> building n'existe ;
--   * aucune clé ne relie properties à buildings.
--   => 0 ligne éligible : CE BACKFILL N'ÉCRIT RIEN en l'état.
--
-- Il ne s'activera que SI ET SEULEMENT SI une colonne de
--   liaison explicite `units.property_id` (clé vers properties)
--   venait à exister : rattachement unique + même agence requis,
--   jamais d'écrasement d'un building_id déjà renseigné.
-- ------------------------------------------------------------
DO $backfill_property_building$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name   = 'units'
       AND column_name  = 'property_id'
  ) THEN
    UPDATE public.properties p
       SET building_id = src.building_id
      FROM (
            SELECT u.property_id,
                   u.building_id,
                   u.agency_id,
                   COUNT(DISTINCT u.building_id)
                     OVER (PARTITION BY u.property_id) AS nb_immeubles
              FROM public.units u
             WHERE u.property_id IS NOT NULL
               AND u.building_id IS NOT NULL
           ) src
     WHERE p.id = src.property_id
       AND p.agency_id = src.agency_id   -- même agence obligatoire
       AND src.nb_immeubles = 1          -- rattachement non ambigu
       AND p.building_id IS NULL;        -- jamais d'écrasement
  END IF;
END $backfill_property_building$;

-- ------------------------------------------------------------
-- 6. VÉRIFICATION : biens qui resteront SANS immeuble
--    (ces biens restent « non résolus » côté bulletin : inclus
--     dans la vue d'ensemble et dans chaque immeuble du
--     propriétaire — comportement prudent, jamais déduit)
-- ------------------------------------------------------------
SELECT p.agency_id,
       COUNT(*) AS biens_sans_immeuble
  FROM public.properties p
 WHERE p.building_id IS NULL
   AND p.deleted_at IS NULL
 GROUP BY p.agency_id
 ORDER BY biens_sans_immeuble DESC;

COMMIT;
