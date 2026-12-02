// ============================================================
// Helpers de gestion des périodes (mois / année)
// Utilisés par le bulletin propriétaire et par App pour retrouver
// le bulletin correspondant à un propriétaire et à une période.
// ============================================================

const MONTHS_BY_NAME: Record<string, string> = {
  janvier: "01",
  fevrier: "02",
  mars: "03",
  avril: "04",
  mai: "05",
  juin: "06",
  juillet: "07",
  aout: "08",
  septembre: "09",
  octobre: "10",
  novembre: "11",
  decembre: "12",
};

/**
 * Normalise une période ("octobre 2026", "Octobre 2026", "2026-10",
 * "2026-10-01", "10/2026", "février 2025"...) en clé "YYYY-MM".
 * Retourne une chaîne normalisée (sans accent, minuscules) si la
 * période ne peut pas être interprétée comme un mois.
 */
export function periodToInputValue(period: string): string {
  const normalized = (period || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  const inputMatch = normalized.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/);
  if (inputMatch) {
    const month = Number(inputMatch[2]);
    return month >= 1 && month <= 12
      ? `${inputMatch[1]}-${String(month).padStart(2, "0")}`
      : "";
  }

  // Formats "10/2026" ou "10-2026"
  const slashMatch = normalized.match(/^(\d{1,2})[/-](\d{4})$/);
  if (slashMatch) {
    const month = Number(slashMatch[1]);
    return month >= 1 && month <= 12
      ? `${slashMatch[2]}-${String(month).padStart(2, "0")}`
      : "";
  }

  const parts = normalized.split(/\s+/);
  const month = MONTHS_BY_NAME[parts[0]];
  const year = parts[1];
  return month && /^\d{4}$/.test(year || "") ? `${year}-${month}` : "";
}

export function periodFromInputValue(value: string): string {
  if (!/^\d{4}-\d{2}$/.test(value)) return "";
  const [year, month] = value.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
  });
}

/** Vrai si les deux périodes désignent le même mois. */
export function isSamePeriodValue(a: string, b: string): boolean {
  const periodA = periodToInputValue(a);
  const periodB = periodToInputValue(b);
  if (periodA && periodB) return periodA === periodB;
  const normalize = (value: string) =>
    (value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  return normalize(a) === normalize(b);
}

/**
 * Vrai si `candidate` désigne une période strictement antérieure à
 * `reference`. Gère les changements d'année et les accents.
 * Retourne false si l'une des deux périodes est illisible (prudence :
 * une avance ne doit jamais être présentée comme un arriéré).
 */
export function isPeriodBefore(candidate: string, reference: string): boolean {
  const keyCandidate = periodToInputValue(candidate);
  const keyReference = periodToInputValue(reference);
  if (!/^\d{4}-\d{2}$/.test(keyCandidate)) return false;
  if (!/^\d{4}-\d{2}$/.test(keyReference)) return false;
  return keyCandidate < keyReference;
}
