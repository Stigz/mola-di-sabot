#!/usr/bin/env node
// Carries the roadmap proposal (frontend/src/perspektive/vorschlag.json) into the Mola app as build phases
// and tasks, so the WG can change the dates in the app and the Perspektive page follows.
//
//   node scripts/perspektive/vorschlag-in-app.mjs              shows what would be added (changes nothing)
//   node scripts/perspektive/vorschlag-in-app.mjs --schreiben  adds the missing phases to the shared cloud copy
//
// Only phases/tasks whose id is not there yet are added. Existing proposal phases only get their dependencies
// (dependsOn) if they have none; nothing else is changed or removed. Dependencies need the server with dependsOn.
// The previous cloud copy is saved to output/perspektive/ first.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const api = (process.env.VITE_API_BASE_URL ?? "https://jtng6bt2ai.execute-api.eu-central-1.amazonaws.com").replace(/\/$/, "");
const write = process.argv.includes("--schreiben");

const proposal = JSON.parse(await readFile(resolve(root, "frontend/src/perspektive/vorschlag.json"), "utf8"));
const res = await fetch(`${api}/sync`);
if (!res.ok) throw new Error(`GET /sync: ${res.status}`);
const state = (await res.json()) ?? {};
state.phases ??= [];
state.tasks ??= [];

const now = new Date().toISOString();
const newPhases = [];
const newTasks = [];
const depUpdates = [];
for (const p of proposal.phases) {
  const existing = state.phases.find((x) => x.id === p.id);
  // Dependencies go onto proposal phases already in the app, unless the WG has set some there.
  if (existing && p.dependsOn?.length && !existing.dependsOn?.length) {
    const deps = p.dependsOn.filter((id) => state.phases.some((x) => x.id === id));
    if (deps.length) depUpdates.push([existing, deps]);
  }
  if (!existing) {
    const { tasks, ...phase } = p;
    newPhases.push({ ...phase, createdAt: now, updatedAt: now });
  }
  p.tasks.forEach((t, i) => {
    const id = `${p.id}-${i + 1}`;
    if (!state.tasks.some((x) => x.id === id)) {
      newTasks.push({ id, phaseId: p.id, title: t.title, status: "planned", estimateHours: t.estimateHours, createdAt: now, updatedAt: now });
    }
  });
}

console.log(`Cloud copy saved ${state.savedAt ?? "(never)"}: ${state.phases.length} phases, ${state.tasks.length} tasks.`);
console.log(`To add: ${newPhases.length} phases, ${newTasks.length} tasks; dependencies on ${depUpdates.length} existing phases.`);
for (const p of newPhases) console.log(`  + ${p.startDate} – ${p.endDate}  ${p.title}`);
for (const [p, deps] of depUpdates) console.log(`  ~ ${p.title}  nach: ${deps.join(", ")}`);
if (!newPhases.length && !newTasks.length && !depUpdates.length) process.exit(0);
if (!write) {
  console.log("\nNothing written. Run again with --schreiben to add them.");
  process.exit(0);
}

const backupDir = resolve(root, "output/perspektive");
await mkdir(backupDir, { recursive: true });
const backup = resolve(backupDir, `cloud-vorher-${now.replace(/[:.]/g, "-")}.json`);
await writeFile(backup, JSON.stringify(state, null, 2));

const depById = new Map(depUpdates.map(([p, deps]) => [p.id, deps]));
const phases = state.phases.map((p) => (depById.has(p.id) ? { ...p, dependsOn: depById.get(p.id), updatedAt: now } : p));
const next = { ...state, phases: [...phases, ...newPhases], tasks: [...state.tasks, ...newTasks], savedAt: now };
const put = await fetch(`${api}/sync`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
if (!put.ok) throw new Error(`PUT /sync: ${put.status}`);
console.log(`\nAdded. Previous copy: ${backup}`);
console.log("In the app: load from the cloud before saving again, or a local copy without these phases overwrites them.");
