-- ============================================================
-- Migration : 2026-12-06 — 2/2
-- Objet    : get_owner_bulletin_data retourne building_id des
--            biens (properties) — suite de
--            20261206_01_properties_building_id.sql
--
-- Pourquoi : le bulletin propriétaire (mode « server ») mappe les
--   biens avec `buildingId: p.building_id || p.buildingId`. Sans
--   building_id dans la réponse de la RPC, la colonne ajoutée par
--   la migration 01 ne remonte jamais et l'imputation des
--   décaissements reste non résolue en mode serveur.
--
-- Source : supabase/owner_bulletin_data_rpc_20261206.sql
--   (définition de production exportée le 06/12/2026,
--    SHA256 6F4CE0AE56FC98D8FB1F8E27CFA6016D57B201FACD631065DF0A342041CD86EB). Le corps de la fonction ci-dessous en est
--   une copie INTÉGRALE (octet pour octet) à laquelle est ajoutée
--   UNE SEULE ligne : `building_id` dans le SELECT de la section
--   `properties`. Aucune autre section (payments, buildings,
--   units, tenants), aucun montant, aucune condition, filtre ou
--   paramètre n'est modifié.
--
--   Contrôles conservés à l'identique : SECURITY DEFINER,
--   SET search_path TO 'pg_catalog', auth.uid(), v_role,
--   v_profile_owner_id, validations d'agence/propriétaire
--   (ERRCODE 42501), propriétaire et ACL de la fonction.
--
--   Note d'encodage : le fichier source contient des accents
--   double-encodés sur 13 lignes (commentaires et messages
--   RAISE uniquement) — artefact de l'export. Copiés TELS QUELS :
--   les corriger dépasserait le périmètre autorisé (« uniquement
--   building_id »). Aucun impact sur l'exécution, les montants
--   ou les données.
--
-- Garde-fous : §1 preflight (fonction cible, colonne building_id
--   présente, SECURITY DEFINER + search_path + auth.uid() sur la
--   version existante) ; §3 post-vérification (protections,
--   propriétaire/ACL, signature, 5 sections, et PREUVE que le
--   nouveau corps = ancien corps + la seule ligne ajoutée).
--   La migration échoue plutôt que de perdre une protection.
--
-- Exécution : UN SEUL bloc DO — preflight, snapshot, détection
--   d'état, remplacement (SQL dynamique) et post-vérification dans
--   la MÊME instruction. Si building_id est DÉJÀ présent dans le
--   SELECT properties (état « déjà appliqué »), la fonction n'est
--   PAS réécrite : la migration le détecte et ne fait que vérifier.
--   Aucune table temporaire, aucun BEGIN/COMMIT : la migration est
--   atomique quel que soit le mode d'exécution du SQL Editor
--   (script complet ou instructions exécutées séparément).
--
-- À exécuter APRÈS 20261206_01_properties_building_id.sql.
-- NON APPLIQUÉE en production : tester sur recette d'abord.
-- ============================================================

-- ------------------------------------------------------------
-- UN SEUL BLOC DO — quatre étapes dans la MÊME instruction :
--   1. PREFLIGHT (fail-safe : en cas d'écart, on n'écrase rien) ;
--   2. SNAPSHOT du corps / propriétaire / ACL en variables plpgsql
--      — JAMAIS une table temporaire : celles-ci dépendent de la
--      session et de la transaction, et le SQL Editor peut exécuter
--      les instructions séparément (erreur observée :
--      42P01 relation "_mig02_before" does not exist) — puis
--      DÉTECTION DE L'ÉTAT du corps :
--        - « todo »    : l'ancien corps est en place -> à remplacer ;
--        - « applied » : building_id déjà présent après
--          locataire_actuel_id dans le SELECT de public.properties
--          -> DÉJÀ APPLIQUÉ : la fonction n'est PAS réécrite ;
--        - sinon : état non reconnu -> exception, rien n'est écrasé ;
--   3. REMPLACEMENT conditionnel en SQL dynamique (EXECUTE) ;
--   4. POST-VÉRIFICATION (§3) dans ce même bloc, y compris la
--      preuve (h) adaptée à l'état déjà appliqué.
-- Une seule instruction = atomique : si un contrôle échoue, tout est
--   annulé, y compris le remplacement, quel que soit le mode
--   d'exécution (script complet ou instructions séparées).
-- ------------------------------------------------------------
DO $mig02$
DECLARE
  v_before   RECORD;
  v_after    RECORD;
  v_expected TEXT;
  v_section  TEXT;
  v_42501    INT;
  v_matches  INT;
  v_before_n TEXT;
  v_after_n  TEXT;
  v_hits     INT;
  v_anchor   CONSTANT TEXT := E'          locataire_actuel_id\n        FROM public.properties';
  v_added    CONSTANT TEXT := E'          locataire_actuel_id,\n          building_id\n        FROM public.properties';
  -- Motif tolérant (indentation et EOL indifférents) : c'est lui qui
  -- décide si building_id est DÉJÀ présent après locataire_actuel_id
  -- dans le SELECT de public.properties — même motif que le (e).
  v_pat_new  CONSTANT TEXT := 'locataire_actuel_id[[:space:]]*,[[:space:]]*building_id[[:space:]]+FROM[[:space:]]+public\.properties';
  v_state    TEXT;
  v_cnt_new  INT;
  v_create   TEXT;
  v_rest     TEXT;
  v_exp_body TEXT;
  v_exp_n    TEXT;
  v_pos      INT;
  v_end      INT;
BEGIN
  -- ===== PREFLIGHT =====
  IF to_regprocedure('public.get_owner_bulletin_data(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight : fonction public.get_owner_bulletin_data(uuid, uuid) introuvable';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name   = 'properties'
       AND column_name  = 'building_id'
  ) THEN
    RAISE EXCEPTION 'Preflight : properties.building_id introuvable (exécuter 20261206_01_properties_building_id.sql d''abord)';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
     WHERE p.oid = to_regprocedure('public.get_owner_bulletin_data(uuid, uuid)')
       AND p.prosecdef
       AND EXISTS (
         SELECT 1 FROM unnest(p.proconfig) c
          WHERE c LIKE 'search_path=%pg_catalog%'
       )
       AND p.prosrc LIKE '%auth.uid()%'
  ) THEN
    RAISE EXCEPTION 'Preflight : la fonction existante n''est pas SECURITY DEFINER + search_path pg_catalog + auth.uid() (définition inattendue, rien n''est écrasé)';
  END IF;

  -- ===== SNAPSHOT de l'état courant (variables — pas de table temporaire) =====
  SELECT p.proowner, p.proacl, p.prosrc
    INTO v_before
    FROM pg_proc p
   WHERE p.oid = to_regprocedure('public.get_owner_bulletin_data(uuid, uuid)');
  IF v_before.prosrc IS NULL THEN
    RAISE EXCEPTION 'Post-check : snapshot avant remplacement vide';
  END IF;
  v_before_n := replace(v_before.prosrc, E'\r\n', E'\n');

  -- ===== DÉTECTION DE L'ÉTAT (corps réel, fins de ligne normalisées) =====
  -- « applied » : building_id déjà présent immédiatement après
  --     locataire_actuel_id dans le SELECT de public.properties
  --     (motif tolérant, exactement 1× ; l'ancien ancrage exact est
  --     absent) -> modification DÉJÀ APPLIQUÉE : on ne réécrit rien ;
  --   « todo » : l'ancien corps est en place (ancrage exact 1×,
  --     motif absent) -> remplacement à exécuter ;
  --   sinon : état non reconnu (ni avant ni après, ou non unique)
  --     -> exception, rien n'est écrasé.
  SELECT count(*) INTO v_cnt_new
    FROM regexp_matches(v_before_n, v_pat_new, 'g');
  v_hits := (length(v_before_n) - length(replace(v_before_n, v_anchor, ''))) / length(v_anchor);
  IF v_cnt_new = 1 AND v_hits = 0 THEN
    v_state := 'applied';
  ELSIF v_cnt_new = 0 AND v_hits = 1 THEN
    v_state := 'todo';
  ELSE
    RAISE EXCEPTION 'Preflight : ancrage building_id absent ou non unique dans le corps actuel (insertion impossible, rien n''est écrasé)';
  END IF;

  -- ===== TEXTE EMBARQUÉ : source du remplacement, et référence de
  --      preuve pour l'état déjà appliqué (contrôle (h)) =====
  v_create := $create$
CREATE OR REPLACE FUNCTION public.get_owner_bulletin_data(p_agency_id uuid, p_owner_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$

DECLARE
  result JSON;
  v_role TEXT;
  v_profile_owner_id UUID;

BEGIN

  -- ParamÃ¨tres obligatoires
  IF p_agency_id IS NULL OR p_owner_id IS NULL THEN
    RAISE EXCEPTION 'Agence et propriÃ©taire obligatoires'
      USING ERRCODE = '42501';
  END IF;

  -- Authentification
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification requise'
      USING ERRCODE = '42501';
  END IF;

  -- Profil actif
  SELECT role, proprietaire_id
  INTO v_role, v_profile_owner_id
  FROM public.profiles
  WHERE id = auth.uid()
    AND statut = 'actif';

  -- Autorisation identique Ã  la RPC actuelle
  IF v_role IS NULL OR NOT (
    public.current_user_is_saas_admin()
    OR (
      p_agency_id = public.current_user_agency_id()
      AND (
        v_role IN (
          'SUPER_ADMIN',
          'ADMIN',
          'GESTIONNAIRE',
          'CAISSIER'
        )
        OR (
          v_role = 'PROPRIETAIRE'
          AND v_profile_owner_id = p_owner_id
        )
      )
    )
  ) THEN
    RAISE EXCEPTION
      'AccÃ¨s interdit aux donnÃ©es du propriÃ©taire'
      USING ERRCODE = '42501';
  END IF;

  -- VÃ©rification du propriÃ©taire
  IF NOT EXISTS (
    SELECT 1
    FROM public.owners
    WHERE id = p_owner_id
      AND agency_id = p_agency_id
      AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION
      'PropriÃ©taire introuvable dans cette agence'
      USING ERRCODE = '42501';
  END IF;

  -- ------------------------------------------------
  -- CONSTRUCTION DU BULLETIN
  -- ------------------------------------------------

  SELECT json_build_object(

    -- PAIEMENTS
    'payments', (
      SELECT COALESCE(
        json_agg(row_to_json(t)),
        '[]'::json
      )
      FROM (
        SELECT
          p.id,
          p.ref,
          p.quittance_numero,
          p.locataire_id,
          p.bien_id,
          p.proprietaire_id,
          p.contrat_id,
          p.periode,
          p.loyer_base,
          p.charges,
          p.tva,
          p.tom,
          p.penalites,
          p.indemnites_occupation,
          p.montant_total,
          p.montant_paye,
          p.montant_restant,
          p.statut,
          p.mode_paiement,
          p.moyen_paiement_code,
          p.date_paiement,
          p.date_echeance,
          p.type_recu,
          p.recu_par,
          p.created_at,

          tenant.nom AS locataire_nom_calc,
          tenant.prenom AS locataire_prenom_calc,
          tenant.loyer_mensuel,
          tenant.ref AS locataire_ref,
          tenant.bien_id AS tenant_bien_id,

          COALESCE(
            pr.nom,
            b_direct.nom,
            b_unit.nom,
            u.nom,
            p.bien_nom
          ) AS bien_nom_calc

        FROM public.payments p

        LEFT JOIN public.tenants tenant
          ON tenant.id = p.locataire_id
         AND tenant.agency_id = p.agency_id

        LEFT JOIN public.properties pr
          ON pr.id = p.bien_id
         AND pr.agency_id = p.agency_id
         AND pr.deleted_at IS NULL

        LEFT JOIN public.units u
          ON u.id = p.bien_id
         AND u.agency_id = p.agency_id

        LEFT JOIN public.buildings b_direct
          ON b_direct.id = p.bien_id
         AND b_direct.agency_id = p.agency_id
         AND b_direct.deleted_at IS NULL

        LEFT JOIN public.buildings b_unit
          ON b_unit.id = u.building_id
         AND b_unit.agency_id = p.agency_id
         AND b_unit.deleted_at IS NULL

        WHERE p.agency_id = p_agency_id
          AND p.deleted_at IS NULL
          AND (
            p.proprietaire_id = p_owner_id

            OR EXISTS (
              SELECT 1
              FROM public.properties pr2
              WHERE pr2.id = p.bien_id
                AND pr2.agency_id = p.agency_id
                AND pr2.proprietaire_id = p_owner_id
                AND pr2.deleted_at IS NULL
            )

            OR EXISTS (
              SELECT 1
              FROM public.buildings b2
              WHERE b2.id = p.bien_id
                AND b2.agency_id = p.agency_id
                AND b2.proprietaire_id = p_owner_id
                AND b2.deleted_at IS NULL
            )

            OR EXISTS (
              SELECT 1
              FROM public.units u2
              LEFT JOIN public.buildings b2
                ON b2.id = u2.building_id
               AND b2.agency_id = u2.agency_id
               AND b2.deleted_at IS NULL
              WHERE u2.id = p.bien_id
                AND u2.agency_id = p.agency_id
                AND (
                  u2.proprietaire_id = p_owner_id
                  OR b2.proprietaire_id = p_owner_id
                )
            )
            OR EXISTS (
              SELECT 1
              FROM public.tenants tenant_owner
              WHERE tenant_owner.id = p.locataire_id
                AND tenant_owner.agency_id = p.agency_id
                AND tenant_owner.deleted_at IS NULL
                AND (
                  tenant_owner.proprietaire_id = p_owner_id
                  OR EXISTS (
                    SELECT 1
                    FROM public.properties pr_owner
                    WHERE pr_owner.id = tenant_owner.bien_id
                      AND pr_owner.agency_id = p.agency_id
                      AND pr_owner.proprietaire_id = p_owner_id
                      AND pr_owner.deleted_at IS NULL
                  )
                  OR EXISTS (
                    SELECT 1
                    FROM public.buildings b_owner
                    WHERE b_owner.id = tenant_owner.bien_id
                      AND b_owner.agency_id = p.agency_id
                      AND b_owner.proprietaire_id = p_owner_id
                      AND b_owner.deleted_at IS NULL
                  )
                  OR EXISTS (
                    SELECT 1
                    FROM public.units u_owner
                    LEFT JOIN public.buildings b_owner
                      ON b_owner.id = u_owner.building_id
                     AND b_owner.agency_id = u_owner.agency_id
                     AND b_owner.deleted_at IS NULL
                    WHERE u_owner.id = tenant_owner.bien_id
                      AND u_owner.agency_id = p.agency_id
                      AND (
                        u_owner.proprietaire_id = p_owner_id
                        OR b_owner.proprietaire_id = p_owner_id
                      )
                  )
                )
            )
          )

        ORDER BY
          p.date_paiement DESC NULLS LAST,
          p.created_at DESC

        LIMIT 5000
      ) t
    ),

    -- PROPRIÃ‰TÃ‰S
    'properties', (
      SELECT COALESCE(
        json_agg(row_to_json(t)),
        '[]'::json
      )
      FROM (
        SELECT
          id, nom, ref, type, adresse, quartier, ville,
          proprietaire_id, loyer_base, charges, statut,
          etage, nombre_pieces, superficie,
          locataire_actuel_id,
          building_id
        FROM public.properties
        WHERE agency_id = p_agency_id
          AND proprietaire_id = p_owner_id
          AND deleted_at IS NULL
      ) t
    ),

    -- IMMEUBLES
    'buildings', (
      SELECT COALESCE(
        json_agg(row_to_json(t)),
        '[]'::json
      )
      FROM (
        SELECT
          id, nom, ref, type, adresse, quartier, ville,
          proprietaire_id, loyer_base, charges, statut,
          nombre_pieces, superficie, locataire_actuel_id,
          numero_porte, taux_commission
        FROM public.buildings
        WHERE agency_id = p_agency_id
          AND proprietaire_id = p_owner_id
          AND deleted_at IS NULL
      ) t
    ),

    -- UNITÃ‰S
    'units', (
      SELECT COALESCE(
        json_agg(row_to_json(t)),
        '[]'::json
      )
      FROM (
        SELECT
          u.id,
          u.nom,
          u.type,
          u.etage,
          u.statut,
          u.proprietaire_id,
          u.building_id,
          u.loyer_base,
          u.charges,
          u.nombre_pieces,
          u.superficie,
          u.locataire_actuel_id,
          b.nom AS batiment_nom,
          b.ref AS batiment_ref,
          b.adresse AS batiment_adresse

        FROM public.units u

        LEFT JOIN public.buildings b
          ON b.id = u.building_id
         AND b.agency_id = u.agency_id
         AND b.deleted_at IS NULL

        WHERE u.agency_id = p_agency_id
          AND (
            u.proprietaire_id = p_owner_id
            OR b.proprietaire_id = p_owner_id
          )
      ) t
    ),

    -- LOCATAIRES
    'tenants', (
      SELECT COALESCE(
        json_agg(row_to_json(t)),
        '[]'::json
      )
      FROM (
        SELECT
          tenant.id,
          tenant.nom,
          tenant.prenom,
          tenant.ref,
          tenant.bien_id,
          tenant.proprietaire_id,
          tenant.statut,
          tenant.loyer_mensuel,
          tenant.date_entree,
          tenant.date_sortie,

          tenant.telephone,
          tenant.cni

        FROM public.tenants tenant

        WHERE tenant.agency_id = p_agency_id
          AND tenant.deleted_at IS NULL
          AND (
            tenant.proprietaire_id = p_owner_id

            -- Lien direct vers une propriÃ©tÃ©
            OR EXISTS (
              SELECT 1
              FROM public.properties pr
              WHERE pr.id = tenant.bien_id
                AND pr.agency_id = tenant.agency_id
                AND pr.proprietaire_id = p_owner_id
                AND pr.deleted_at IS NULL
            )

            -- Lien direct vers un immeuble
            OR EXISTS (
              SELECT 1
              FROM public.buildings b
              WHERE b.id = tenant.bien_id
                AND b.agency_id = tenant.agency_id
                AND b.proprietaire_id = p_owner_id
                AND b.deleted_at IS NULL
            )


            -- Lien direct via le locataire actuel déclaré sur une propriété
            OR EXISTS (
              SELECT 1
              FROM public.properties pr_current
              WHERE pr_current.agency_id = tenant.agency_id
                AND pr_current.locataire_actuel_id = tenant.id
                AND pr_current.proprietaire_id = p_owner_id
                AND pr_current.deleted_at IS NULL
            )

            -- Lien direct via le locataire actuel déclaré sur un immeuble
            OR EXISTS (
              SELECT 1
              FROM public.buildings b_current
              WHERE b_current.agency_id = tenant.agency_id
                AND b_current.locataire_actuel_id = tenant.id
                AND b_current.proprietaire_id = p_owner_id
                AND b_current.deleted_at IS NULL
            )

            -- Lien direct via le locataire actuel déclaré sur une unité
            OR EXISTS (
              SELECT 1
              FROM public.units u_current
              JOIN public.buildings b_current
                ON b_current.id = u_current.building_id
               AND b_current.agency_id = u_current.agency_id
               AND b_current.deleted_at IS NULL
              WHERE u_current.agency_id = tenant.agency_id
                AND u_current.locataire_actuel_id = tenant.id
                AND b_current.proprietaire_id = p_owner_id
            )

            -- Lien vers une unitÃ© ou son immeuble
            OR EXISTS (
              SELECT 1
              FROM public.units u
              LEFT JOIN public.buildings b
                ON b.id = u.building_id
               AND b.agency_id = u.agency_id
               AND b.deleted_at IS NULL
              WHERE u.id = tenant.bien_id
                AND u.agency_id = tenant.agency_id
                AND (
                  u.proprietaire_id = p_owner_id
                  OR b.proprietaire_id = p_owner_id
                )
            )
          )
      ) t
    )

  )
  INTO result;

  RETURN result;

END;
$function$
  $create$;

  -- ===== REMPLACEMENT CONDITIONNEL =====
  -- En état « déjà appliqué », la fonction existante est intacte :
  -- on ne la réécrit pas, mais les post-vérifications (a)→(h)
  -- suivent quand même.
  IF v_state = 'todo' THEN
    EXECUTE v_create;
  ELSE
    RAISE NOTICE 'Migration 02 déjà appliquée : building_id déjà présent dans le SELECT properties — fonction non réécrite.';
  END IF;

  -- ===== POST-VÉRIFICATION (§3) : rien d'autre que building_id n'a changé =====
  SELECT p.proowner,
         p.proacl,
         p.prosrc,
         p.prosecdef,
         p.proconfig,
         pg_get_function_identity_arguments(p.oid) AS ident_args,
         pg_get_function_result(p.oid)             AS ident_result
    INTO v_after
    FROM pg_proc p
   WHERE p.oid = to_regprocedure('public.get_owner_bulletin_data(uuid, uuid)');

  IF v_after.prosrc IS NULL THEN
    RAISE EXCEPTION 'Post-check : fonction introuvable après remplacement';
  END IF;

  -- (a) SECURITY DEFINER conservé
  IF NOT v_after.prosecdef THEN
    RAISE EXCEPTION 'Post-check : SECURITY DEFINER perdu';
  END IF;

  -- (b) SET search_path = pg_catalog conservé
  IF NOT EXISTS (
    SELECT 1 FROM unnest(v_after.proconfig) c
     WHERE c LIKE 'search_path=%pg_catalog%'
  ) THEN
    RAISE EXCEPTION 'Post-check : SET search_path pg_catalog perdu';
  END IF;

  -- (c) signature inchangée
  IF v_after.ident_args IS DISTINCT FROM 'p_agency_id uuid, p_owner_id uuid'
     OR v_after.ident_result IS DISTINCT FROM 'json' THEN
    RAISE EXCEPTION 'Post-check : signature de la fonction modifiée';
  END IF;

  -- (d) propriétaire et ACL inchangés
  IF v_after.proowner IS DISTINCT FROM v_before.proowner THEN
    RAISE EXCEPTION 'Post-check : propriétaire de la fonction modifié';
  END IF;
  IF v_after.proacl IS DISTINCT FROM v_before.proacl THEN
    RAISE EXCEPTION 'Post-check : privilèges (ACL) de la fonction modifiés';
  END IF;

  -- (e) building_id présent dans le SELECT properties EXACT
  --      (après locataire_actuel_id, avant FROM public.properties).
  --      Motif volontairement SCOPÉ sur ce SELECT : une autre occurrence
  --      de building_id dans le corps (section units, jointures immeubles,
  --      etc.) ne peut pas satisfaire ce contrôle. Le motif tolère les
  --      variations d'indentation et de fins de ligne (\r\n), qui sont
  --      sans effet sur le SQL exécuté. Motif partagé avec la détection
  --      d'état (v_pat_new) : les deux contrôles restent cohérents.
  SELECT count(*)
    INTO v_matches
    FROM regexp_matches(v_after.prosrc, v_pat_new, 'g');
  IF v_matches <> 1 THEN
    RAISE EXCEPTION 'Post-check : building_id absent du SELECT properties (occurrences attendues : 1, trouvées : %)', v_matches;
  END IF;

  -- (f) les 5 sections JSON sont présentes
  FOREACH v_section IN ARRAY ARRAY['payments','properties','buildings','units','tenants'] LOOP
    IF position('''' || v_section || '''' IN v_after.prosrc) = 0 THEN
      RAISE EXCEPTION 'Post-check : section % absente du corps', v_section;
    END IF;
  END LOOP;

  -- (g) contrôles d'authentification et ERRCODE 42501 présents
  IF position('auth.uid()' IN v_after.prosrc) = 0 THEN
    RAISE EXCEPTION 'Post-check : auth.uid() absent';
  END IF;
  v_42501 := (length(v_after.prosrc) - length(replace(v_after.prosrc, '42501', ''))) / length('42501');
  IF v_42501 < 3 THEN
    RAISE EXCEPTION 'Post-check : ERRCODE 42501 attendu au moins 3 fois, trouvé %', v_42501;
  END IF;

  -- (h) PREUVE : le corps est EXACTEMENT la version attendue.
  --      Les fins de ligne sont normalisées (\r\n -> \n) des DEUX côtés :
  --      un collage avec des retours à la ligne Windows ne change ni une
  --      instruction ni une donnée, mais casserait une comparaison octet
  --      à octet. Tout le reste du corps reste comparé à l'octet près.
  v_before_n := replace(v_before.prosrc, E'\r\n', E'\n');
  v_after_n  := replace(v_after.prosrc,  E'\r\n', E'\n');
  IF v_state = 'applied' THEN
    -- Déjà appliqué : on n'a rien réécrit, mais le corps en production
    -- doit être identique (hors EOL) au texte embarqué que cette
    -- migration exécuterait — preuve que SEUL building_id y figure et
    -- que rien d'autre n'a divergé. Toute différence -> exception.
    v_pos := position('AS $function$' IN v_create);
    IF v_pos = 0 THEN
      RAISE EXCEPTION 'Post-check : marqueur AS $function$ introuvable dans le texte embarqué';
    END IF;
    v_rest := substring(v_create FROM v_pos + length('AS $function$'));
    v_end := position('$function$' IN v_rest);
    IF v_end = 0 THEN
      RAISE EXCEPTION 'Post-check : délimiteur final $function$ introuvable dans le texte embarqué';
    END IF;
    v_exp_body := substring(v_rest FROM 1 FOR v_end - 1);
    v_exp_n := replace(v_exp_body, E'\r\n', E'\n');
    IF v_after_n IS DISTINCT FROM v_exp_n THEN
      RAISE EXCEPTION 'Post-check : le corps en production diffère de la version attendue par cette migration (état déjà appliqué mais non conforme — rien n''est réécrit)';
    END IF;
  ELSE
    -- À remplacer : nouveau corps = ancien corps + la seule ligne ajoutée.
    v_expected := replace(v_before_n, v_anchor, v_added);
    IF v_expected = v_before_n THEN
      RAISE EXCEPTION 'Post-check : ancrage building_id absent de l''ancien corps (état inattendu, rien n''est accepté)';
    END IF;
    IF v_after_n IS DISTINCT FROM v_expected THEN
      RAISE EXCEPTION 'Post-check : le corps diffère de la version du 06/12 au-delà de la ligne building_id ajoutée (migration interrompue)';
    END IF;
  END IF;

  RAISE NOTICE 'Post-check OK : building_id ajouté ; sécurité, privilèges, sections et corps inchangés.';
END $mig02$;
