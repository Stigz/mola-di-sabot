import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { AppState, BuildPhase, Resident, WorkStatus } from "../types";
import vorschlag from "./vorschlag.json";
import "./perspektive.css";

// Public, read-only roadmap for the WG. It reads the app's shared cloud copy (GET /sync) and shows the
// build phases that have dates. Until the WG enters dated phases in the app, it shows the proposal in
// vorschlag.json. No build-out costs or floor plans on this page.

type RowTask = { title: string; status: WorkStatus; estimateHours: number };
type Row = Pick<BuildPhase, "id" | "title" | "status" | "notes"> & {
  startDate: string;
  endDate: string;
  dependsOn?: string[];
  tasks: RowTask[];
};

const apiBase = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "");
const appUrl = import.meta.env.BASE_URL ?? "/";

const monthFmt = new Intl.DateTimeFormat("de-CH", { month: "short", year: "numeric" });
const dayFmt = new Intl.DateTimeFormat("de-CH", { day: "numeric", month: "long", year: "numeric" });
const statusLabel: Record<WorkStatus, string> = { planned: "geplant", active: "läuft", done: "erledigt" };

const toDate = (iso: string) => new Date(`${iso}T12:00:00`);
const month = (iso: string) => monthFmt.format(toDate(iso));
const span = (a: string, b: string) => (month(a) === month(b) ? month(a) : `${month(a)} – ${month(b)}`);

function proposalRows(): Row[] {
  return vorschlag.phases.map((p) => ({
    ...p,
    status: p.status as WorkStatus,
    tasks: p.tasks.map((t) => ({ ...t, status: "planned" as WorkStatus })),
  }));
}

function appRows(state: AppState): Row[] {
  return state.phases
    .filter((p): p is BuildPhase & { startDate: string; endDate: string } => Boolean(p.startDate && p.endDate))
    .map((p) => ({
      id: p.id,
      title: p.title,
      status: p.status,
      notes: p.notes,
      startDate: p.startDate,
      endDate: p.endDate,
      dependsOn: p.dependsOn,
      tasks: state.tasks
        .filter((t) => t.phaseId === p.id)
        .map((t) => ({ title: t.title, status: t.status, estimateHours: t.estimateHours })),
    }));
}

function findRow(rows: Row[], pattern: RegExp) {
  return rows.find((r) => pattern.test(r.title));
}

export function Perspektive() {
  const [state, setState] = useState<AppState | null>(null);
  const [load, setLoad] = useState<"loading" | "ok" | "offline">(apiBase ? "loading" : "offline");

  useEffect(() => {
    document.title = "Perspektive · Halle 172";
    if (!apiBase) return;
    let alive = true;
    fetch(`${apiBase}/sync`)
      .then((r) => (r.ok ? (r.json() as Promise<AppState | null>) : Promise.reject(new Error(String(r.status)))))
      .then((s) => {
        if (!alive) return;
        setState(s);
        setLoad("ok");
      })
      .catch(() => alive && setLoad("offline"));
    return () => {
      alive = false;
    };
  }, []);

  const fromApp = useMemo(() => (state ? appRows(state) : []), [state]);
  const usesApp = fromApp.length > 0;
  const rows = useMemo(
    () => (usesApp ? fromApp : proposalRows()).sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [usesApp, fromApp],
  );
  const residents: Resident[] = state?.residents ?? [];

  const milestones = [
    { label: "Architekturbüro gewählt", row: findRow(rows, /architektur/i), at: "end" as const },
    { label: "Baugesuch eingereicht", row: findRow(rows, /baugesuch/i), at: "end" as const },
    { label: "Umzug", row: findRow(rows, /umzug/i), at: "start" as const },
    { label: "Einzug in die umgebaute Halle", row: findRow(rows, /einzug/i), at: "start" as const },
  ];

  return (
    <div className="pv">
      <header className="pv-hero">
        <div className="pv-wrap">
          <p className="pv-eyebrow">Mola di Sabot · Halle 172 · Eymatt Bern</p>
          <h1>Perspektive</h1>
          <p className="pv-lead">
            Wir wohnen in der Halle und wollen sie umbauen. Hier steht, wann was passiert, wo wir während dem Bau
            wohnen und wie wir die Finanzierung angehen.
          </p>
          <SourceBadge load={load} usesApp={usesApp} savedAt={state?.savedAt} />
          <dl className="pv-milestones">
            {milestones.map((m) => (
              <div key={m.label}>
                <dt>{m.label}</dt>
                <dd>{m.row ? month(m.at === "end" ? m.row.endDate : m.row.startDate) : "offen"}</dd>
              </div>
            ))}
          </dl>
          {residents.length > 0 && (
            <p className="pv-wg">
              Die WG: {residents.map((r) => r.name).join(", ")}
            </p>
          )}
        </div>
      </header>

      <nav className="pv-nav" aria-label="Abschnitte">
        <div className="pv-wrap">
          <a href="#zeitplan">Zeitplan</a>
          <a href="#wohnen">Wohnen während dem Bau</a>
          <a href="#finanzierung">Finanzierung</a>
          <a href="#architektur">Architekturbüro</a>
          <a href="#entscheide">Was jetzt ansteht</a>
        </div>
      </nav>

      <main>
        <section id="zeitplan" className="pv-section">
          <div className="pv-wrap">
            <SectionHead eyebrow={usesApp ? "Aus der App" : "Vorschlag"} title="Zeitplan">
              {usesApp
                ? "Die Bauphasen mit Datum aus der App. Verschiebt ihr eine Phase in der App, rücken die abhängigen Phasen um gleich viele Tage mit. Nach dem Speichern in die Cloud zeigt auch diese Seite die neuen Daten."
                : "Ein realistischer Ablauf für einen Umbau in der Stadt Bern, gerechnet ab Dezember 2026. Die Daten sind ein Vorschlag für die WG und noch nicht entschieden."}
            </SectionHead>
            <Gantt rows={rows} />
            <ol className="pv-phases">
              {rows.map((r) => (
                <li key={r.id} className={`pv-phase is-${r.status}`}>
                  <div className="pv-phase-head">
                    <h3>{r.title}</h3>
                    <span className="pv-when">{span(r.startDate, r.endDate)}</span>
                    <span className={`pv-status is-${r.status}`}>{statusLabel[r.status]}</span>
                  </div>
                  {(r.dependsOn ?? []).length > 0 && (
                    <p className="pv-after">
                      Nach:{" "}
                      {(r.dependsOn ?? [])
                        .map((id) => rows.find((x) => x.id === id)?.title)
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  )}
                  {r.notes && <p>{r.notes}</p>}
                  {r.tasks.length > 0 && (
                    <ul className="pv-tasks">
                      {r.tasks.map((t) => (
                        <li key={t.title} className={`is-${t.status}`}>
                          {t.title}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
            <p className="pv-small">
              Was den Plan verschieben kann: Rückfragen der Denkmalpflege, Einsprachen gegen das Baugesuch, eine
              langsame Finanzierung und Entscheide, die in der WG länger dauern. Geht alles zügig, ist ein Einzug
              etwa ein halbes Jahr früher möglich.
            </p>
          </div>
        </section>

        <section id="wohnen" className="pv-section">
          <div className="pv-wrap">
            <SectionHead eyebrow="Wo wohnen wir?" title="Wohnen während dem Bau">
              Dach und Dämmung betreffen die ganze Halle. Für rund ein Jahr ist sie eine Baustelle. Drei Wege sind
              denkbar. Entscheiden sollten wir bis Herbst 2027, weil zwei davon selbst Planung und eine Bewilligung
              brauchen.
            </SectionHead>
            <div className="pv-options">
              <Option
                title="Nebenan in die Mühle"
                good={["Nah an der Baustelle, Eigenleistung bleibt einfach", "Material und Werkstatt in der Nähe"]}
                needs={[
                  "Räume in der Mühle müssen bewohnbar sein: Küche, Bad, Heizung, Brandschutz",
                  "Das ist ein eigenes kleines Bauprojekt, das vor dem Umzug fertig sein muss",
                  "Die Mühle ist als erhaltenswert eingestuft: früh mit der Denkmalpflege reden und in die Bauvoranfrage aufnehmen",
                ]}
                when="Planung 2027 zusammen mit der Halle, Bau Frühling 2028"
              />
              <Option
                title="In der Halle bleiben, in Etappen bauen"
                good={["Kein Umzug", "Die WG bleibt zusammen am Ort"]}
                needs={[
                  "Ein Etappenplan mit dem Architekturbüro: zuerst ein Teil, dann der Rest",
                  "Staub, Lärm, Sicherheit auf der Baustelle und Heizung im Winter",
                  "Das Dach in Etappen erneuern kostet mehr und dauert länger",
                ]}
                when="Machbarkeit in der Vorstudie prüfen, Frühling–Sommer 2027"
              />
              <Option
                title="Zwischenlösung auf dem Areal oder auswärts"
                good={["Die Baustelle ist frei, der Bau geht am schnellsten", "Kein Ausbau in der Mühle nötig"]}
                needs={[
                  "Wohncontainer auf dem Areal brauchen eine befristete Bewilligung und Anschlüsse",
                  "Auswärts: Miete für rund ein Jahr, die WG ist eventuell verteilt",
                ]}
                when="Entscheid mit dem Bauprojekt, Herbst 2027"
              />
            </div>
          </div>
        </section>

        <section id="finanzierung" className="pv-section">
          <div className="pv-wrap">
            <SectionHead eyebrow="Wann und wie" title="Finanzierung">
              Eine Bank finanziert erst, wenn klar ist, wer baut und was es etwa kostet. Darum kommt die Finanzierung
              in Schritten, passend zum Zeitplan.
            </SectionHead>
            <ol className="pv-steps">
              <Step when="Dez 2026 – Feb 2027" title="Wer baut und mit welchen Mitteln?">
                Eigentum und Trägerschaft klären: Eigentümer, Verein oder Genossenschaft. Eigenmittel und mögliche
                Eigenleistung der WG zusammentragen. Ohne Bauherrschaft gibt es keinen Kredit.
              </Step>
              <Step when="Frühling 2027" title="Erstes Gespräch mit einer Bank">
                Unverbindlich, mit der groben Kostenschätzung: Welcher Rahmen ist denkbar, was braucht die Bank?
              </Step>
              <Step when="Sommer – Herbst 2027" title="Anfrage mit Vorstudie">
                Mit Plänen, Kostenschätzung des Architekturbüros, Eigentum und Eigenmitteln zu zwei oder drei
                Banken, auch zu alternativen Banken. Bei einem gemeinnützigen Modell den Fonds de roulement des Bundes
                prüfen (zinsgünstiges Darlehen je Wohnung, rückzahlbar).
              </Step>
              <Step when="Vor den Fristen" title="Förderbeiträge beantragen">
                Die Energie-Grobanalyse des Kantons vor der Studie, Gebäude- und Solarförderung vor Baubeginn,
                Beiträge der Denkmalpflege nach Absprache. Im Budget erst zählen, wenn sie zugesagt sind.
              </Step>
              <Step when="Frühling 2028" title="Baukredit">
                Nach der Bewilligung und mit dem Kostenvoranschlag. Nach dem Bau wird der Baukredit in eine Hypothek
                umgewandelt.
              </Step>
            </ol>
            <p className="pv-small">
              Allgemeiner Ablauf, keine Finanzberatung. Was für uns passt, klären wir mit der Bank und, wenn nötig,
              mit einer Fachperson.
            </p>
          </div>
        </section>

        <section id="architektur" className="pv-section">
          <div className="pv-wrap">
            <SectionHead eyebrow="Januar bis März 2027" title="Ein Architekturbüro finden">
              Die ersten Perspektiven und eine belastbare Kostenschätzung kommen aus der Vorstudie eines Büros. Wir
              bringen schon viel mit, das spart Zeit.
            </SectionHead>
            <div className="pv-cols">
              <div>
                <h3>Was wir mitbringen</h3>
                <ul>
                  <li>Ein 3D-Modell der bestehenden Halle mit Tragwerk, aus Geodaten und einem Rundgang-Video</li>
                  <li>Eigene Entwurfsskizzen und Ideen der WG</li>
                  <li>Eine erste Auswertung von Bauzone, Raumhöhen, Waldabstand und Denkmalpflege</li>
                  <li>Eine Liste möglicher Förderprogramme</li>
                </ul>
              </div>
              <div>
                <h3>Was wir vom Büro wollen</h3>
                <ul>
                  <li>Eine Vorstudie mit zwei oder drei Varianten</li>
                  <li>Erste Perspektiven, innen und aussen</li>
                  <li>Eine Kostenschätzung als Grundlage für die Bank</li>
                  <li>Begleitung der Bauvoranfrage bei der Stadt</li>
                </ul>
              </div>
              <div>
                <h3>Wie wir wählen</h3>
                <ul>
                  <li>3–4 Büros mit Erfahrung im Umbau und im Holzbau anfragen</li>
                  <li>Referenzen anschauen, Gespräch mit der ganzen WG</li>
                  <li>Honorar nach Phasen (SIA 102) vergleichen</li>
                  <li>Zuerst nur die Vorstudie vergeben, dann weiter entscheiden</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section id="entscheide" className="pv-section">
          <div className="pv-wrap">
            <SectionHead eyebrow="Für die nächsten WG-Abende" title="Was jetzt ansteht" />
            <ul className="pv-decisions">
              <li><b>Wer will bleiben?</b> Wer wohnt nach dem Umbau in der Halle, wer zieht vielleicht weg, wer kommt dazu.</li>
              <li><b>Wer baut?</b> Eigentum und Trägerschaft klären, das braucht jede Bank.</li>
              <li><b>Rahmen.</b> Wie viel Geld und wie viel Eigenleistung kann die WG einbringen.</li>
              <li><b>Ausweichen.</b> Die drei Wege oben besprechen, die Mühle früh mit der Denkmalpflege anschauen.</li>
              <li><b>Büro.</b> Bis Ende Januar 3–4 Büros anfragen.</li>
            </ul>
          </div>
        </section>
      </main>

      <footer className="pv-footer">
        <div className="pv-wrap">
          <p>
            Die Zeitplan-Daten kommen aus der <a href={appUrl}>Mola-App</a> (Bauphasen und Aufgaben). Wer sie ändern
            will, macht das dort und speichert in die Cloud. Kosten und Pläne des Umbaus stehen in einer separaten
            Übersicht.
          </p>
          <p>Stand des Vorschlags: {dayFmt.format(toDate(vorschlag.stand))}.</p>
        </div>
      </footer>
    </div>
  );
}

function SourceBadge({ load, usesApp, savedAt }: { load: string; usesApp: boolean; savedAt?: string }) {
  let text = "Daten werden geladen …";
  if (load === "offline") text = "App-Daten nicht erreichbar · der Zeitplan zeigt den Vorschlag";
  else if (load === "ok" && usesApp)
    text = `Zeitplan aus der App${savedAt ? ` · gespeichert am ${dayFmt.format(new Date(savedAt))}` : ""}`;
  else if (load === "ok") text = "Vorschlag · in der App stehen noch keine Bauphasen mit Datum";
  return <p className={`pv-badge${usesApp ? " is-app" : ""}`}>{text}</p>;
}

function SectionHead({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <div className="pv-head">
      <p className="pv-eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  );
}

function Option({ title, good, needs, when }: { title: string; good: string[]; needs: string[]; when: string }) {
  return (
    <article className="pv-option">
      <h3>{title}</h3>
      <p className="pv-label">Spricht dafür</p>
      <ul className="pv-good">{good.map((g) => <li key={g}>{g}</li>)}</ul>
      <p className="pv-label">Braucht</p>
      <ul className="pv-needs">{needs.map((n) => <li key={n}>{n}</li>)}</ul>
      <p className="pv-option-when">{when}</p>
    </article>
  );
}

function Step({ when, title, children }: { when: string; title: string; children: ReactNode }) {
  return (
    <li>
      <span className="pv-step-when">{when}</span>
      <div>
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
    </li>
  );
}

function Gantt({ rows }: { rows: Row[] }) {
  if (!rows.length) return null;
  const start = toDate(rows.reduce((m, r) => (r.startDate < m ? r.startDate : m), rows[0].startDate));
  const end = toDate(rows.reduce((m, r) => (r.endDate > m ? r.endDate : m), rows[0].endDate));
  const from = new Date(start.getFullYear(), start.getMonth(), 1);
  const to = new Date(end.getFullYear(), end.getMonth() + 1, 1);
  const total = to.getTime() - from.getTime();
  const pos = (d: Date) => ((d.getTime() - from.getTime()) / total) * 100;
  const years: { y: number; left: number; width: number }[] = [];
  for (let y = from.getFullYear(); y <= to.getFullYear(); y++) {
    const a = Math.max(from.getTime(), new Date(y, 0, 1).getTime());
    const b = Math.min(to.getTime(), new Date(y + 1, 0, 1).getTime());
    if (b > a) years.push({ y, left: pos(new Date(a)), width: ((b - a) / total) * 100 });
  }
  const quarters: number[] = [];
  for (let d = new Date(from); d < to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    if (d.getMonth() % 3 === 0) quarters.push(pos(d));
  }
  const today = new Date();
  const todayPos = today >= from && today <= to ? pos(today) : null;

  return (
    <div className="pv-gantt-wrap">
      <div className="pv-gantt" role="img" aria-label="Zeitplan als Balken">
        <div className="pv-gantt-years">
          {years.map((y) => (
            <span key={y.y} style={{ left: `${y.left}%`, width: `${y.width}%` }}>{y.width > 6 ? y.y : ""}</span>
          ))}
        </div>
        <div className="pv-gantt-body">
          <div className="pv-gantt-grid" aria-hidden="true">
            {quarters.map((q) => <i key={q} className="pv-q" style={{ left: `${q}%` }} />)}
            {todayPos !== null && <i className="pv-today" style={{ left: `${todayPos}%` }}><b>heute</b></i>}
          </div>
          {rows.map((r) => {
            const a = pos(toDate(r.startDate));
            const b = pos(toDate(r.endDate));
            return (
              <div key={r.id} className="pv-gantt-row">
                <span className="pv-gantt-label">{r.title}</span>
                <span className="pv-gantt-track">
                  <span className={`pv-bar is-${r.status}`} style={{ left: `${a}%`, width: `${Math.max(b - a, 1.2)}%` }} />
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
