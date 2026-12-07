# PROCÉDURE DE MIGRATION PRODUCTION — `properties.building_id`

> **STATUT : PRÉPARÉE, NON EXÉCUTÉE.**
> Aucune des opérations décrites ci-dessous n'a été réalisée sur la base
> Supabase de production. Ce document est une procédure à exécuter par un
> humain autorisé, dans l'ordre indiqué.
>
> Date de préparation : 2026-12-06 · Migrations concernées :
> `supabase/migrations/20261206_01_properties_building_id.sql` puis
> `supabase/migrations/20261206_02_get_owner_bulletin_data_building_id.sql`

---

## 0. Règles de sécurité (avant tout)

- Il n'existe **aucun environnement de staging** : la seule base est la
  production, avec de vraies données financières.
- **Ne jamais** exécuter de données fictives en production.
- **Ne jamais** désactiver la RLS ni affaiblir l'isolation entre agences.
- **Ne jamais** afficher ou copier de clé `service_role` dans un rapport.
- Les deux migrations ont été validées en local sur PostgreSQL 18
  (12 assertions : FK composite, isolation inter-agences 23503,
  RPC, backfill 0 ligne, `ON DELETE SET NULL`, idempotence).

---

## 1. Sauvegarde préalable et vérification

1. Dashboard Supabase → **Database → Backups** : déclencher un backup
   complet (ou `pg_dump` complet via l'éditeur SQL/CLI avec les
   droits admin).
   Commande type (à exécuter par l'administrateur, hors navigateur) :
   ```bash
   pg_dump "$PROD_URL" --no-owner --file=fital_backup_YYYYMMDD.sql
   ```
2. **Vérifier la sauvegarde** :
   - taille du fichier > 0 et cohérente avec les précédents ;
   - présence des tables clés dans le dump :
     `grep -c "CREATE TABLE public.properties" fital_backup_YYYYMMDD.sql` (> 0),
     idem `payments`, `invoices`, `maintenance_tickets` ;
   - si possible, restauration d'un extrait sur une base locale de test
     pour confirmer l'intégrité.
3. Noter l'heure du backup : c'est le point de retour arrière (§8).

## 2. Vérifications pré-migration (lecture seule)

Exécuter dans le SQL Editor de production et consigner les résultats :

```sql
-- 2.1 Tables et colonnes requises
SELECT table_name, column_name
FROM information_schema.columns
WHERE table_schema='public'
  AND ((table_name='properties' AND column_name IN ('agency_id','building_id'))
    OR (table_name='buildings'  AND column_name IN ('agency_id','id','deleted_at','numero_porte'))
    OR (table_name='units'      AND column_name IN ('building_id','agency_id')));
-- Attendu : properties.building_id ABSENT (c'est le but),
--           buildings.agency_id et units.building_id PRÉSENTS.

-- 2.2 L'agence est-elle cohérente ? (biens et immeubles de l'agence)
SELECT (SELECT COUNT(*) FROM properties WHERE deleted_at IS NULL)  AS biens,
       (SELECT COUNT(*) FROM buildings  WHERE deleted_at IS NULL)  AS immeubles;

-- 2.3 RPC existante
SELECT proname, prov FROM pg_proc
 WHERE proname = 'get_owner_bulletin_data';
-- Attendu : 1 ligne, prov = 'c' ou 'p'.

-- 2.4 RLS active sur les tables clées
SELECT relname, relrowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND relname IN
  ('properties','buildings','units','invoices','maintenance_tickets','payments');
-- Attendu : relrowsecurity = true partout (aucun changement après migration).

-- 2.5 Contraintes existantes sur properties (pour le rapport d'impact)
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint WHERE conrelid='public.properties'::regclass;
```

**Point d'attention** : si `units` possède déjà une colonne de liaison
vers `properties` (contrairement au sondage du 2026-12-06), le backfill
de la migration 01 s'activera. Relire alors le SELECT de la §5 avant et
après pour contrôler le nombre de biens rattachés automatiquement.

## 3. Application ordonnée des migrations

Ordre **impératif** : `01` puis `02`. En cas d'erreur, tout est annulé :
`01` est transactionnelle (`BEGIN … COMMIT`) ; `02` est **une seule
instruction atomique** (un bloc DO — aucun `BEGIN/COMMIT`, aucune table
temporaire), donc compatible avec un SQL Editor qui exécuterait les
instructions séparément.

1. Coller intégralement `20261206_01_properties_building_id.sql` dans un
   nouvel éditeur SQL → **Run**.
   - Succès attendu : `COMMIT` + un SELECT listant les biens sans immeuble.
2. Coller `20261206_02_get_owner_bulletin_data_building_id.sql` → **Run**.
   - Succès attendu : NOTICE « Post-check OK : building_id ajouté … ».
   - Si `building_id` est **déjà présent** (exécution antérieure
     commise), la migration le détecte (« déjà appliqué »), **ne
     réécrit pas la fonction** et finit par les mêmes post-checks :
     NOTICE « Migration 02 déjà appliquée … » puis « Post-check OK … ».
3. Ne pas exécuter d'autre script entre les deux.

## 4. Vérification des résultats

```sql
-- 4.1 Colonne et contraintes
SELECT column_name FROM information_schema.columns
 WHERE table_schema='public' AND table_name='properties'
   AND column_name='building_id';               -- attendu : 1 ligne
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
 WHERE conrelid='public.properties'::regclass
   AND conname IN ('properties_building_id_fkey','properties_agency_building_fkey');
-- Attendu : 2 contraintes, la 2e = FOREIGN KEY (agency_id, building_id)
--           REFERENCES buildings(agency_id, id)

-- 4.2 Isolation inter-agences (DOIT échouer avec 23503)
DO $$
BEGIN
  BEGIN
    UPDATE properties p SET building_id = b.id
      FROM buildings b
     WHERE p.agency_id <> b.agency_id
       AND p.building_id IS NULL
     LIMIT 1;
    RAISE EXCEPTION 'ECHEC : isolation inter-agences NON appliquee';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'OK : rattachement inter-agences refuse (23503)';
  END;
END $$;

-- 4.3 RPC retourne building_id
SELECT jsonb_pretty(
  (public.get_owner_bulletin_data(<agency_id>, <owner_id>)::jsonb -> 'properties') -> 0);
-- Attendu : building_id présent dans l'objet bien.

-- 4.4 RLS toujours active (identique à §2.4)
SELECT relname, relrowsecurity FROM pg_class c
 JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND relname IN ('properties','buildings','units');
```

## 5. Inventaire des biens sans immeuble

```sql
SELECT p.agency_id, p.id, p.ref, p.nom, o.nom AS proprietaire,
       p.building_id, p.deleted_at
FROM properties p LEFT JOIN owners o ON o.id = p.proprietaire_id
WHERE p.building_id IS NULL AND p.deleted_at IS NULL
ORDER BY p.agency_id, p.nom;
```

- Exporter ce résultat (CSV) : c'est la **liste de travail** du §6.
- **Tant que ce n'est pas renseigné, ces biens et leurs décaissements ne
  sont pas isolés par immeuble** (comportement prudent : tout reste inclus
  dans tous les immeubles du propriétaire). Ne jamais présenter ces biens
  comme isolés.

## 6. Rattachement manuel des biens existants

Aucun rattachement n'est déduit automatiquement (pas de backfill par nom).

1. Dans l'application (après déploiement du code, §7) : **Biens →
   Modifier un bien → « Immeuble de rattachement (optionnel) »**.
2. Le select ne propose que les immeubles **du propriétaire du bien** ;
   l'isolation d'agence est aussi garantie par la contrainte composite.
3. Choisir l'immeuble → Enregistrer. Laisser vide = bien non rattaché
   (comportement prudent conservé).
4. Avancer item par item sur l'export du §5, puis re-lancer le SELECT du
   §5 : le nombre de biens NULL doit diminuer à chaque lot traité.
5. Ne modifier **aucun montant, paiement, facture, ticket ou caution**
   pendant cette opération.

## 7. Déploiement du code (ordonnancement critique)

**La migration doit être appliquée AVANT le déploiement du code.**

- Le nouveau `savePropertyToDb` envoie systématiquement la colonne
  `building_id` : sans la migration, chaque sauvegarde de bien échouerait
  (erreur PostgREST « column does not exist »).
- Inversement, l'ancien code fonctionne avec le nouveau schéma (il n'envoie
  pas `building_id`, la colonne reste intacte) : le schéma d'abord est donc
  la seule séquence sûre.

Étapes :
1. Migrations §3 + vérifications §4 → OK.
2. Commit/push du code (liste §7-b) puis déploiement Vercel.
3. Vérifier **Deployment READY** et absence d'erreurs runtime
   (Vercel → Observability → Errors).
4. Test fonctionnel sans opération financière réelle :
   - créer un bien de test **sans** le rattacher, puis le rattacher à un
     immeuble, vérifier la persistance au rechargement ;
   - ouvrir le bulletin propriétaire en mode serveur et vérifier que les
     biens affichent leur immeuble.

### 7-b. Liste des fichiers à publier

Modifiés :
- `src/App.tsx`, `src/components/PropertiesView.tsx`,
  `src/components/DailyCashReportModal.tsx`,
  `src/components/OwnerBulletinModal.tsx`, `src/index.css`,
  `src/lib/supabase/service.ts`, `src/types.ts`

Nouveaux (indispensables) :
- `src/lib/bulletinScope.ts` (**importé par OwnerBulletinModal :
  sans lui, la compilation échoue**)
- `supabase/migrations/20261206_01_properties_building_id.sql`
- `supabase/migrations/20261206_02_get_owner_bulletin_data_building_id.sql`
- `supabase/migrations/20261124_balance_aware_duplicate_guard.sql`
- `tests/property-building-id.test.ts`, `tests/property-form-building.test.ts`,
  `tests/bulletin-building-scope.test.ts`,
  `tests/daily-cash-invoices-date.test.ts`, `tests/tenant-reference.test.ts`,
  `tests/print/`, `playwright.print.config.ts`
- `docs-dev/06-MIGRATION-PRODUCTION-building_id.md` (ce document)

Exclus : `.backups/**`, `backup_solde_*/`, `*.backup*`, `*.before-restore-*`,
`.env`, `.env.local`, `test-results/`, `dist/`.

## 8. Test de séparation des bulletins entre deux immeubles

1. Deux immeubles du même propriétaire, biens rattachés (§6).
2. Créer (ou identifier) une facture de travaux **non payée** sur un bien
   de l'immeuble A et une intervention de maintenance imputable au
   propriétaire sur un bien de A — **uniquement si le client le demande ;
   ne jamais créer d'opération financière réelle pour un test**.
   À défaut, utiliser des opérations déjà existantes en base.
3. Bulletin du propriétaire, onglet immeuble **B** :
   - la facture et le ticket de A **n'apparaissent pas** ;
   - le total des décaissements et le net à reverser de B sont
     **identiques** à l'état d'avant.
4. Bulletin immeuble **A** : les deux opérations apparaissent.
5. Une opération **sans bien** (niveau propriétaire) reste visible dans
   les deux : c'est la sémantique voulue.

## 9. Retour arrière (rollback) — risques et limites

À utiliser seulement si la migration casse un fonctionnement. **Aucun
retour arrière ne doit être lancé sans sauvegarde vérifiée (§1).**

1. **Code** : Vercel → Deployments → *Redeploy* de la version précédente.
   Compatible dans les deux sens (l'ancien code ignore `building_id`).
2. **RPC** : réappliquer
   `supabase/owner_bulletin_data_rpc_20261206.sql`
   (définition de production du 06/12/2026, version d'avant) —
   restaure l'ancien select sans `building_id`.
3. **Schéma** (dernier recours) :
   ```sql
   -- ⚠️ AVANT TOUT : exporter les rattachements existants !
   COPY (SELECT id, building_id FROM properties WHERE building_id IS NOT NULL)
     TO '/tmp/property_building_export.csv' WITH CSV HEADER;

   ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_agency_building_fkey;
   ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_building_id_fkey;
   ALTER TABLE properties DROP COLUMN IF EXISTS building_id;  -- PERD LES RATTACHEMENTS
   -- uq_buildings_agency_id : ne la supprimer QUE si la migration 01
   -- l'a créée (vérifier pg_constraint) ; elle est inoffensive sinon.
   ```
   **Conséquences** : la colonne et tous les rattachements saisis sont
   perdus (d'où l'export préalable) ; les factures, paiements, cautions et
   tickets **ne sont pas touchés** (aucune écriture les concernant dans la
   migration). L'ancien code redevient pleinement compatible.
4. Après rollback : relancer le SELECT du §5 et consigner l'état.

---

### Récapitulatif de la séquence de mise en production

| # | Étape | Statut |
|---|-------|--------|
| 1 | Sauvegarde vérifiée | ⬜ À faire (humain) |
| 2 | Vérifications pré-migration | ⬜ À faire |
| 3 | Migration 01 puis 02 | ⬜ **Non exécutée** |
| 4 | Vérifications post-migration | ⬜ À faire |
| 5 | Inventaire biens NULL + rattachement manuel | ⬜ À faire |
| 6 | Commit / push / déploiement Vercel (après 3) | ⬜ Préparé, non exécuté |
| 7 | Vérification runtime + tests des 3 bugs | ⬜ À faire |
| 8 | Test de séparation des bulletins | ⬜ À faire |
