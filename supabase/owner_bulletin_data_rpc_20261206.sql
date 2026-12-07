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
          locataire_actuel_id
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
$function$;
