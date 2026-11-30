import type { BuildPhase } from "../types";

// Build phases can depend on other phases (BuildPhase.dependsOn). When a phase's end moves by N days, every phase
// that depends on it, directly or through others, moves by N days as well and keeps its length. A phase with
// several predecessors moves by the largest shift among them, so it never starts earlier than one of them allows.
// Finished phases ("done") stay where they are.

const dayMs = 24 * 60 * 60 * 1000;

export function addDays(iso: string, days: number): string {
  if (!iso) return iso;
  const date = new Date(`${iso}T00:00:00Z`);
  return new Date(date.getTime() + days * dayMs).toISOString().slice(0, 10);
}

export function daysBetween(fromIso?: string, toIso?: string): number {
  if (!fromIso || !toIso) return 0;
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / dayMs);
}

/** How far a saved phase moved: by its end date, or by its start date if it has no end. */
export function phaseShift(before: Pick<BuildPhase, "startDate" | "endDate"> | undefined, after: Pick<BuildPhase, "startDate" | "endDate">): number {
  if (!before) return 0;
  if (before.endDate && after.endDate) return daysBetween(before.endDate, after.endDate);
  if (before.startDate && after.startDate) return daysBetween(before.startDate, after.startDate);
  return 0;
}

/** Ids of all phases that depend on `id`, directly or indirectly. */
export function dependentsOf(phases: BuildPhase[], id: string): Set<string> {
  const found = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const current = queue.shift()!;
    for (const phase of phases) {
      if (!found.has(phase.id) && phase.id !== id && (phase.dependsOn ?? []).includes(current)) {
        found.add(phase.id);
        queue.push(phase.id);
      }
    }
  }
  return found;
}

/**
 * Moves the phases that depend on `changedId` after it moved by `days`.
 * Returns only the phases whose dates changed, with their new dates.
 */
export function shiftDependents(phases: BuildPhase[], changedId: string, days: number): BuildPhase[] {
  if (!days) return [];
  const affected = dependentsOf(phases, changedId);
  if (!affected.size) return [];
  const byId = new Map(phases.map((phase) => [phase.id, phase]));
  const shift = new Map<string, number>([[changedId, days]]);
  const pending = new Set(affected);
  const changed: BuildPhase[] = [];

  // Process each affected phase once all of its affected predecessors are known.
  let progress = true;
  while (pending.size && progress) {
    progress = false;
    for (const id of [...pending]) {
      const phase = byId.get(id)!;
      const deps = phase.dependsOn ?? [];
      if (deps.some((dep) => pending.has(dep))) continue;
      pending.delete(id);
      progress = true;
      const own = Math.max(...deps.map((dep) => shift.get(dep) ?? 0));
      const moved = phase.status === "done" ? 0 : own;
      shift.set(id, moved);
      if (moved && (phase.startDate || phase.endDate)) {
        changed.push({
          ...phase,
          startDate: addDays(phase.startDate ?? "", moved),
          endDate: addDays(phase.endDate ?? "", moved),
        });
      }
    }
  }
  return changed;
}
