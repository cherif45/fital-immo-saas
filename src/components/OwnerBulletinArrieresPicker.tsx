/**
 * ============================================================
 * SÉLECTEUR D'ARRIÉRÉS MANUELS DU BULLETIN (nouveau)
 * ------------------------------------------------------------
 * Fenêtre de sélection à sélection MULTIPLE qui liste TOUS les
 * locataires rattachés au bien / immeuble sélectionné dans le
 * bulletin — avec ou sans arriéré (les candidats sont calculés par
 * `construireCandidatsArrieres` : fonctions métier existantes,
 * aucune formule nouvelle, périmètre propriétaire / immeuble /
 * occupation strictement conservé).
 *
 * Les montants affichés sont les montants RÉELS : un locataire
 * sans arriéré est proposé pour 0 FCFA — aucun montant n'est
 * inventé ni majoré.
 *
 * Aucun ajout automatique : rien n'est ajouté au bulletin sans un
 * clic explicite sur « Ajouter au bulletin ». Le retrait d'une
 * ligne ajoutée se fait depuis le bulletin lui-même et ne supprime
 * AUCUN paiement en base.
 *
 * Rendu écran uniquement (`print:hidden`) : jamais imprimé.
 *
 * Testé par `tests/owner-bulletin-arrieres-manuels.test.ts`
 * (rendu statique via react-dom/server) et par le scénario
 * interactif de `tests/print/bulletin-a4.spec.ts`.
 * ============================================================
 */
import React from "react";
import { X, CheckCircle2, CircleAlert } from "lucide-react";
import { formatNumber } from "../lib/utils";
import type { ArriereAjoutee } from "../lib/bulletinArrieresManuels";

export interface OwnerBulletinArrieresPickerProps {
  /** La fenêtre n'est rendue que si `open` est vrai. */
  open: boolean;
  /** Libellé du bien / immeuble sélectionné (contexte affiché). */
  immeubleLabel: string;
  /** Candidats strictement rattachés au bien sélectionné (tous les
   * locataires admissibles, avec ou sans arriéré). */
  candidats: ArriereAjoutee[];
  /** Identifiants déjà présents dans le bulletin (étiquette « Déjà ajouté »). */
  ajoutes: Set<string>;
  /** Identifiants cochés dans la fenêtre. */
  selection: Set<string>;
  onToggle: (id: string) => void;
  onAdd: () => void;
  onClose: () => void;
}

/**
 * Composant pur (aucun hook, aucun état) : rendable tel quel par
 * `renderToStaticMarkup` pour les tests node.
 */
export const OwnerBulletinArrieresPicker = ({
  open,
  immeubleLabel,
  candidats,
  ajoutes,
  selection,
  onToggle,
  onAdd,
  onClose,
}: OwnerBulletinArrieresPickerProps) => {
  if (!open) return null;

  const selectionnables = candidats.filter((c) => !ajoutes.has(c.id));
  const nbSelectionnes = candidats.filter(
    (c) => selection.has(c.id) && !ajoutes.has(c.id),
  ).length;

  return (
    <div
      data-testid="arrieres-picker-overlay"
      className="fixed inset-0 z-[70] bg-black/80 flex items-center justify-center p-4 print:hidden"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Ajouter des locataires en arriéré"
        className="bg-[#162133] border border-[#C9A96E]/40 rounded-2xl w-full max-w-3xl max-h-[85vh] flex flex-col shadow-2xl"
      >
        {/* En-tête */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-6 py-4">
          <div>
            <h3 className="font-bold text-white text-base">
              Ajouter des locataires en arriéré
            </h3>
            <p className="text-[11px] text-[#A8B4C4] mt-1">
              Biens concernés :{" "}
              <span className="text-[#E8D5B0] font-semibold">
                {immeubleLabel || "Tous les biens du propriétaire"}
              </span>
            </p>
            <p className="text-[10px] text-[#6B7C94] mt-1">
              Tous les locataires de ce bien sont proposés, y compris ceux
              qui n'ont pas d'arriéré (montant réel affiché : 0). Aucun
              montant n'est ajouté sans votre validation.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le sélecteur d'arriérés"
            className="text-slate-400 hover:text-white shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Liste */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-2">
          {candidats.length === 0 ? (
            <p
              data-testid="arriere-empty"
              className="text-[12px] text-[#A8B4C4] italic bg-[#1E2E45] border border-white/10 rounded-xl p-4 text-center"
            >
              Aucun locataire disponible pour ce bien.
            </p>
          ) : (
            candidats.map((c) => {
              const dejaAjoute = ajoutes.has(c.id);
              const coche = selection.has(c.id) && !dejaAjoute;
              return (
                <label
                  key={c.id}
                  data-testid="arriere-option"
                  data-arriere-id={c.id}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 cursor-pointer ${
                    dejaAjoute
                      ? "border-emerald-700/50 bg-emerald-900/20 cursor-not-allowed"
                      : coche
                        ? "border-[#C9A96E] bg-[#C9A96E]/10"
                        : "border-white/10 bg-[#1E2E45] hover:border-[#C9A96E]/50"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={coche}
                    disabled={dejaAjoute}
                    onChange={() => onToggle(c.id)}
                    aria-label={`Sélectionner ${c.locataire} (${c.ref})`}
                    className="w-4 h-4 accent-[#C9A96E] shrink-0"
                  />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[12px] font-bold text-white uppercase truncate">
                      {c.locataire}
                    </span>
                    <span className="block text-[10px] text-[#A8B4C4] font-mono">
                      {c.ref} · {c.bienNom || "—"}
                    </span>
                    <span className="block text-[10px] text-[#6B7C94] italic truncate">
                      {c.observations}
                    </span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block text-[12px] font-mono font-bold text-[#E8D5B0]">
                      {formatNumber(c.arrieres)} FCFA
                    </span>
                    {dejaAjoute ? (
                      <span
                        data-testid="arriere-deja-ajoute"
                        className="inline-flex items-center gap-1 text-[10px] text-emerald-300 font-semibold"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Déjà ajouté
                      </span>
                    ) : coche ? (
                      <span className="text-[10px] text-[#C9A96E] font-semibold">
                        sélectionné
                      </span>
                    ) : null}
                  </span>
                </label>
              );
            })
          )}
        </div>

        {/* Pied : compteur + actions */}
        <div className="border-t border-white/10 px-6 py-4 flex items-center justify-between gap-4">
          <p
            data-testid="arriere-selected-count"
            className="text-[11px] text-[#A8B4C4] flex items-center gap-1"
          >
            <CircleAlert className="w-3.5 h-3.5 text-[#C9A96E]" />
            {nbSelectionnes} locataire(s) sélectionné(s) sur{" "}
            {selectionnables.length} disponible(s)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-[#1E2E45] text-slate-300 text-[12px]"
            >
              Annuler
            </button>
            <button
              type="button"
              data-testid="arrieres-confirm"
              onClick={onAdd}
              disabled={nbSelectionnes === 0}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#C9A96E] to-[#A07840] text-[#0F1B2D] text-[12px] font-bold disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Ajouter au bulletin
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OwnerBulletinArrieresPicker;
