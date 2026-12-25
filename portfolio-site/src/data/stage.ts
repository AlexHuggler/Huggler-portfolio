/**
 * What the 3D scenes count. Everything here is read from the same places the
 * page's numbers come from (the résumé record, measured.json, the SQL corpus),
 * so a re-measured project changes its scene as well as its caption.
 */
import corpus from "./sqlopt/corpus.json";
import { roles } from "./experience";
import { evaluation } from "./measured";
import { capitalize, inWords } from "../lib/words";
import { siteConfig } from "../site.config";
import { BARS, type CodeLine, type SceneName, type StageData } from "../scripts/stage/formations";

/** A career figure as the résumé record words it. */
function worded(role: string, label: string): string {
  const f = roles.find((r) => r.id === role)?.impact.find((i) => i.label.startsWith(label));
  if (!f) throw new Error(`stage data: no figure "${label}" in ${role}`);
  return f.value;
}
/** The numbers in it: "3 → 25" is [3, 25]. */
function figure(role: string, label: string): number[] {
  const n = worded(role, label)
    .split("→")
    .map((v) => Number(v.replace(/[^\d.]/g, "")));
  if (n.some((v) => !v)) throw new Error(`stage data: can't count "${label}" in ${role}`);
  return n;
}

/** Which lines a finding is about. The analyzer reports per query, not per line. */
const about: Record<string, RegExp> = {
  select_star: /^select \*/i,
  consider_broadcast: /^(left |inner )?join\b/i,
  correlated_subquery: /^\(select\b/i,
  many_ctes: /\bas \($/i,
};

const code: CodeLine[] = corpus.queries.flatMap((query, q) =>
  query.sql
    .trimEnd()
    .split("\n")
    .map((line, n) => {
      const text = line.trim();
      return {
        q,
        n,
        indent: line.length - line.trimStart().length,
        chars: text.length,
        hit: query.findings.some((f) => about[f.rule]?.test(text)),
      };
    }),
);

const fraud = evaluation("fraud-signals");
const geo = fraud.scores.find((s) => s.kind === "geo")!;
const lake = evaluation("telecom-lakehouse");
const lakeTests = lake.tests.passed + lake.dbt.testsPassed;
const sql = evaluation("ai-sql-optimizer");
const [before, after] = figure("att-forecasting", "leadership forecasts automated");
const [surfaced] = figure("att-fraud", "anomalous accounts surfaced");
const [saved] = figure("att-fraud", "fraud-loss reduction");
const [hours] = figure("att-forecasting", "manual work removed");
const money = worded("att-fraud", "fraud-loss reduction").split("/")[0];
if (money !== `$${saved}K`) throw new Error(`stage data: "${money}" isn't in thousands, so a bar can't be $1,000`);

export const stageData: StageData = {
  forecasts: [before, after],
  surfaced,
  accounts: fraud.dataset.accounts,
  caught: geo.truePositives,
  rowsPerBar: 20,
  bronze: lake.rowCounts.bronze,
  silver: lake.rowCounts.silver,
  gold: [lake.rowCounts["gold.revenue_by_market"], lake.rowCounts["gold.arpu_monthly"]],
  tests: [fraud.tests.passed, lakeTests, sql.tests.passed],
  figures: {
    money: { text: money, bars: saved },
    accounts: { text: worded("att-fraud", "anomalous accounts surfaced"), bars: surfaced },
    yours: { text: "$???K", bars: saved },
    name: { text: siteConfig.name.toUpperCase(), bars: saved },
  },
  hours,
  workday: 8,
  code,
};

const n = (v: number) => v.toLocaleString("en-US");

const falseAlarms = geo.flaggedAccounts - geo.truePositives;
const flagged = corpus.queries.filter((q) => q.findings.length > 0).length;
const quiet = corpus.queries.length - flagged;

/** The line under each scene that says what one bar is. */
export const keys = {
  tower: "Every bar on this page is counted. Each scene tells you what one stands for.",
  three: `One ribbon is one leadership forecast. There were ${inWords(before)}. The curves are illustrative.`,
  forecasts: `${after} ribbons, one per forecast. The tapering ends are the part that hasn't happened yet.`,
  // The résumé figure is "1,200+", so the caption says what the bars leave out.
  field: `${n(surfaced)} bars stand up, one per account surfaced; the real count is at least that. The field around them isn't to scale.`,
  tests: `One bar is one passing test: ${fraud.tests.passed} for fraud signals, ${lakeTests} for the lakehouse (${lake.dbt.testsPassed} of them dbt), ${sql.tests.passed} for the SQL optimizer.`,
  wall: `${n(fraud.dataset.accounts)} bars, one per test account. The ${geo.truePositives} that step out are the impossible-travel cases: ${
    geo.recall === 1 ? "all caught" : `${geo.truePositives} of ${geo.trueAccounts} caught`
  }, ${falseAlarms ? `${falseAlarms} false alarms` : "no false alarms"}.`,
  tiers: `In Bronze and Silver one bar is ${stageData.rowsPerBar} call records, ${n(lake.rowCounts.bronze)} in all. In Gold one bar is one row: ${
    stageData.gold[0]
  } of revenue by market, ${stageData.gold[1]} of monthly ARPU.`,
  code: `${capitalize(inWords(corpus.queries.length))} test queries, one bar per line of SQL. The lines that stand out are the ones the findings are about.${
    quiet ? ` ${capitalize(inWords(quiet))} ${quiet === 1 ? "query" : "queries"} got none.` : ""
  }`,
  finish: `The same ${n(BARS)} bars you started with, all in place.`,
  money: `${saved} bars. Each one is $1,000.`,
  crowd: "Every plate stands for an account. In real life there are far more.",
  accounts: `${stageData.figures.accounts.text} accounts flagged. Each one is a bar. The flat plates are everyone else, and aren't to scale.`,
  days: `${hours} hours of manual work. One bar is one hour, and one stack is an eight-hour day.`,
  yours: "The same bars as the first number. The question marks are waiting for yours.",
  name: `The same ${saved} bars as the ${money}.`,
};
/** Scenes a page can show: the ones with a key. */
export type KeyedScene = keyof typeof keys;

/**
 * The pace of the home page's story: how far you scroll before a scene starts
 * to form, and while it forms, in window heights.
 */
export const pace = {
  crowd: [0, 0.62],
  found: [0.3, 0.66],
  accounts: [0.1, 0.52],
  days: [0.36, 0.62],
  free: [0.24, 0.56],
} satisfies Partial<Record<SceneName, [wait: number, move: number]>>;

/** Which scene belongs to which project. */
export const projectScene = {
  "fraud-signals": "wall",
  "telecom-lakehouse": "tiers",
  "ai-sql-optimizer": "code",
} as const;
