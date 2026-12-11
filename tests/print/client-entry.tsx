/**
 * ============================================================
 * BUNDLE INTERACTIF DU HARNAIS D'IMPRESSION
 * ------------------------------------------------------------
 * Monte le composant RÉEL `OwnerBulletinModal` dans la page
 * `bulletin-live.html` (générée par `render-harness.tsx`) pour que
 * les tests Playwright puissent CLIQUER : ouverture du sélecteur
 * d'arriérés, cochage multiple, ajout, retrait, changement d'immeuble.
 *
 * Le rendu statique (`react-dom/server`) n'exécute pas les effets
 * React : sans ce bundle, `selectedBuildingId` resterait vide et les
 * scénarios d'interaction seraient impossibles.
 *
 * `onSaveBulletinDetails` reproduit EXACTEMENT la fusion de App.tsx
 * (`handleSaveBulletinDetails`) : première valeur rencontrée pour une
 * clé qui fait foi, aucun appel Supabase, aucune écriture en base.
 *
 * Compilation : `node tests/print/build-client.mjs` (esbuild).
 * ============================================================
 */
import React from "react";
import { createRoot } from "react-dom/client";
import { OwnerBulletinModal } from "../../src/components/OwnerBulletinModal";
import type { BulletinVersement } from "../../src/types";
import { isSamePeriodValue } from "../../src/lib/period";
import {
  arrieresPayments,
  cautionPayment,
  currentUser,
  deductions,
  invoiceB2,
  maintenanceB2,
  owner,
  buildings,
  period,
  properties,
  settings,
  tenants,
  tenantAutreProprietaire,
  units,
  payments,
} from "./harness-data";

/** Observations de test saisies à l'écran (longues) pour l'impression. */
const OBSERVATION_LONGUE =
  "Loyer partiellement réglé en espèces — solde restant à recouvrer " +
  "après relance écrite du 12, confirmation téléphonique du 15 et " +
  "promesse de règlement avant la fin du mois suivant (dossier suivi).";

interface FitalTestApi {
  /** Bulletins courants (détails manuels enregistrés). */
  bulletins: () => BulletinVersement[];
  /** Bulletins soumis via « Enregistrer le bulletin ». */
  saved: () => BulletinVersement[];
  /** `detailsBulletin` fusionné du propriétaire / de la période. */
  details: () => Record<string, unknown>;
  /** Observation longue injectée dans la 1ʳᵉ ligne de loyers. */
  setObservationLongue: (texte?: string) => void;
}

declare global {
  interface Window {
    __fital?: FitalTestApi;
  }
}

const bulletinsRef: { current: BulletinVersement[] } = { current: [] };
const savedRef: { current: BulletinVersement[] } = { current: [] };

function App() {
  const [bulletins, setBulletins] = React.useState<BulletinVersement[]>([]);
  bulletinsRef.current = bulletins;

  /**
   * Miroir de `App.tsx` → `handleSaveBulletinDetails` (App.tsx l.1477) :
   * fusion des `detailsBulletin` des bulletins du propriétaire / de la
   * période, la première valeur rencontrée pour une clé faisant foi.
   * Aucune écriture Supabase (pas d'agencyId dans le harnais).
   */
  const handleSaveBulletinDetails = (
    ownerId: string,
    periode: string,
    detailsPatch: Record<string, unknown>,
  ) => {
    if (!ownerId) return;

    const correspondants = bulletinsRef.current.filter(
      (b) =>
        b.proprietaireId === ownerId && isSamePeriodValue(b.periode, periode),
    );

    const detailsFusionnes: Record<string, unknown> = {};
    correspondants.forEach((b) => {
      const details = b.detailsBulletin;
      if (!details || typeof details !== "object") return;
      Object.keys(details).forEach((cle) => {
        if (!(cle in detailsFusionnes)) detailsFusionnes[cle] = details[cle];
      });
    });
    const detailsSuivants = { ...detailsFusionnes, ...detailsPatch };

    const cible = correspondants[0];
    const bulletin: BulletinVersement = cible
      ? { ...cible, detailsBulletin: detailsSuivants }
      : {
          id: crypto.randomUUID(),
          reference: `BV-HARNAIS`,
          proprietaireId: ownerId,
          proprietaireNom: `${owner.prenom} ${owner.nom}`,
          periode,
          tauxCommission: owner.tauxCommission ?? 10,
          totalLoyersBruts: 0,
          totalCommission: 0,
          totalTvaCommission: 0,
          totalDecaissements: 0,
          totalEncaissements: 0,
          netAReverser: 0,
          statut: "Brouillon",
          detailsBulletin: detailsSuivants,
          createdById: currentUser?.id,
          createdByNom: `${currentUser.prenom} ${currentUser.nom}`,
          createdByRole: currentUser?.role,
          notes: "Données manuelles du bulletin (encaissements / arriérés).",
        };

    const suivant = cible
      ? bulletinsRef.current.map((b) => (b.id === bulletin.id ? bulletin : b))
      : [bulletin, ...bulletinsRef.current];

    setBulletins(suivant);
  };

  const handleSaveBulletin = (bulletin: BulletinVersement) => {
    savedRef.current = [...savedRef.current, bulletin];
    setBulletins((courants) => {
      const existe = courants.find((b) => b.id === bulletin.id);
      return existe
        ? courants.map((b) => (b.id === bulletin.id ? bulletin : b))
        : [bulletin, ...courants];
    });
  };

  return (
    <OwnerBulletinModal
      owner={owner}
      properties={properties}
      buildings={buildings}
      units={units}
      // Locataire d'un AUTRE propriétaire ajouté aux données du
      // bundle interactif : le sélecteur ne doit jamais le proposer
      // (isolation propriétaire vérifiée dans bulletin-a4.spec.ts).
      tenants={[...tenants, tenantAutreProprietaire]}
      payments={[...payments, ...arrieresPayments, cautionPayment]}
      invoices={[invoiceB2]}
      maintenance={[maintenanceB2]}
      deductions={deductions}
      selectedPeriod={period}
      currentUser={currentUser}
      settings={settings}
      bulletins={bulletins}
      onSaveBulletinDetails={handleSaveBulletinDetails}
      onSaveBulletin={handleSaveBulletin}
      onClose={() => {}}
    />
  );
}

const mount = document.querySelector('[data-h="mount"]');
if (!mount) {
  throw new Error(
    "Point de montage [data-h=\"mount\"] absent de bulletin-live.html.",
  );
}
createRoot(mount as HTMLElement).render(<App />);

window.__fital = {
  bulletins: () => bulletinsRef.current,
  saved: () => savedRef.current,
  details: () => {
    const fusion: Record<string, unknown> = {};
    bulletinsRef.current
      .filter(
        (b) =>
          b.proprietaireId === owner.id &&
          isSamePeriodValue(b.periode, period),
      )
      .forEach((b) => {
        const d = b.detailsBulletin;
        if (!d || typeof d !== "object") return;
        Object.keys(d).forEach((k) => {
          if (!(k in fusion)) fusion[k] = d[k];
        });
      });
    return fusion;
  },
  setObservationLongue: (texte?: string) => {
    const zone = document.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label^="Observation pour"]',
    );
    if (!zone) return;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )?.set;
    setter?.call(zone, texte ?? OBSERVATION_LONGUE);
    zone.dispatchEvent(new Event("input", { bubbles: true }));
  },
};
