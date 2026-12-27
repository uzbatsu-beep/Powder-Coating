import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = fs.readFileSync(path.join(root, "PowderCoating.html"), "utf8");
let pass = 0, fail = 0;
const t = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL:", name, extra); } };

const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const main = scripts[scripts.length - 1];

// 1. syntax of both scripts
try { new vm.Script(main); pass++; } catch (e) { fail++; console.log("FAIL main syntax:", e.message); }
try { new vm.Script(scripts[0]); pass++; } catch (e) { fail++; console.log("FAIL early syntax:", e.message); }

// 2. evaluate data segment (helpers -> before widget state)
const cut = main.indexOf("/* ---------- widget state ---------- */");
t("data segment found", cut > 0);
const dataCode = main.slice(main.indexOf('"use strict";'), cut) +
  "\n;globalThis.__x={PARTS,FIGS,CONTROL,DEFECTS,DGROUPS,GLOSSARY,GLOSSARY_EN,MONITOR,CHECKLIST};";
let X = null;
try { const ctx = {}; vm.runInNewContext(dataCode, ctx); X = ctx.__x; pass++; }
catch (e) { fail++; console.log("FAIL data eval:", e.message); }

if (X) {
  const { PARTS, FIGS, CONTROL, DEFECTS, DGROUPS, GLOSSARY, GLOSSARY_EN, MONITOR, CHECKLIST } = X;
  t("4 parts", PARTS.length === 4);
  t("part ids 1..4", PARTS.map(p => p.id).join(",") === "1,2,3,4");

  let dup = [];
  for (const p of PARTS) {
    const ids = [...p.modules.map(m => m.id), p.summary.id];
    if (new Set(ids).size !== ids.length) dup.push(`p${p.id}`);
    // note: "summary" repeats across parts by design (only one part renders at a time)
    for (const [, items] of p.nav) for (const [id] of items) {
      if (!ids.includes(id)) { fail++; console.log(`FAIL nav anchor p${p.id}: ${id}`); }
      else pass++;
    }
    t(`summary p${p.id}`, !!p.summary.title && p.summary.cols.length >= 3);
  }
  t("no dup module ids", dup.length === 0, dup.join(","));

  // CONTROL coverage for non-ref modules
  for (const p of PARTS) for (const m of p.modules) {
    if (m.id.startsWith("ref-")) continue;
    const c = CONTROL[m.id];
    t(`CONTROL ${m.id}`, !!c && c.g.length === 2 && c.q.length === 3 && c.q.every(([q, a]) => q.length > 5 && a.length > 10));
  }

  // FIGS referenced exist and render
  const figRefs = new Set([...html.matchAll(/\bFIG\(\s*(\d+)\s*,/g)].map(m => +m[1]));
  for (const n of figRefs) {
    t(`FIG ${n} exists`, typeof FIGS[n] === "function");
    if (FIGS[n]) {
      let svg = "";
      try { svg = FIGS[n](); } catch (e) { fail++; console.log(`FAIL FIG ${n} render:`, e.message); continue; }
      t(`FIG ${n} svg ok`, svg.includes("<svg") && !svg.includes("undefined") && !svg.includes("NaN"));
      t(`FIG ${n} no numeric dasharray`, !/stroke-dasharray="\d+(\.\d+)?"/.test(svg));
    }
  }
  for (const k of Object.keys(FIGS)) t(`FIG ${k} used`, figRefs.has(+k));
  t("figures exactly 17", Object.keys(FIGS).length === 17, String(Object.keys(FIGS).length));
  // numbering invariant: reading order (file order of PARTS) is 1..N ascending, definitions too
  const figSeq = [...html.matchAll(/\bFIG\(\s*(\d+)\s*,/g)].map(m => +m[1]);
  t("FIG reading order 1..N", figSeq.join(",") === [...figSeq].sort((a, b) => a - b).join(",") && figSeq.every((v, i) => v === i + 1), figSeq.join(","));
  const figDefs = [...main.matchAll(/^(\d+):\(\)=>/gm)].map(m => +m[1]);
  t("FIG definitions in numeric order", figDefs.join(",") === figDefs.map((_, i) => i + 1).join(","), figDefs.join(","));

  // WID refs subset of WIDGETS keys
  const widRefs = new Set([...html.matchAll(/\bWID\(\s*"(\w+)"/g)].map(m => m[1]));
  const wstart = main.indexOf("const WIDGETS={");
  const wkeys = new Set([...main.slice(wstart).matchAll(/\n(\w+)\(root\)\{/g)].map(m => m[1]));
  for (const w of widRefs) t(`WID ${w} implemented`, wkeys.has(w), [...wkeys].join(","));
  for (const w of wkeys) t(`widget ${w} used`, widRefs.has(w));
  t("widgets exactly 27", wkeys.size === 27, String(wkeys.size));

  // xref anchors
  const anchorsByPart = {};
  for (const p of PARTS) anchorsByPart[p.id] = new Set([...p.modules.map(m => m.id), p.summary.id]);
  for (const m of html.matchAll(/href="#p(\d)-([\w-]+)"/g)) {
    const [, pid, a] = m;
    t(`xref p${pid}-${a}`, anchorsByPart[pid]?.has(a), "");
  }

  // defects (exact count is part of the published contract: plan §4 and §7)
  t("defects exactly 23", DEFECTS.length === 23, String(DEFECTS.length));
  for (const d of DEFECTS) {
    t(`defect group ${d[0]}`, d[1] in DGROUPS && d[1] !== "all");
    t(`defect fields ${d[0]}`, d.length === 6 && d.every(x => typeof x === "string" && x.length > 3));
  }
  // diagwiz names resolve into catalog (2-step tree, 100% coverage)
  const diagSlice = main.slice(main.indexOf("const DIAG=["));
  const diagNames = [...diagSlice.slice(0, diagSlice.indexOf("];") ).matchAll(/\["[^"]+","([^"]+)"]/g)].map(m => m[1]);
  t("diagwiz covers all defects", diagNames.length === DEFECTS.length, `${diagNames.length}/${DEFECTS.length}`);
  t("diagwiz no duplicates", new Set(diagNames).size === diagNames.length);
  for (const d of DEFECTS) t(`diagwiz covers: ${d[0]}`, diagNames.includes(d[0]));

  // linkTerms targets must find >=1 glossary entry (widget search semantics)
  const termsSlice = main.slice(main.indexOf("const terms="), main.indexOf("];", main.indexOf("const terms=")));
  const linkPairs = [...termsSlice.matchAll(/\["([^"]+)","([^"]+)"]/g)];
  t("linkTerms pairs parsed", linkPairs.length >= 5, String(linkPairs.length));
  for (const [, , q] of linkPairs) {
    const needle = q.toLowerCase();
    const hit = GLOSSARY.some((g, i) => (g[0] + " " + g[1] + " " + (GLOSSARY_EN[i] || "")).toLowerCase().includes(needle));
    t(`linkTerms q -> glossary: ${q}`, hit);
  }

  // glossary (exact count is part of the published contract: plan §4)
  t("glossary EN parallel, exactly 77", GLOSSARY.length === GLOSSARY_EN.length && GLOSSARY.length === 77,
    `${GLOSSARY.length}/${GLOSSARY_EN.length}`);

  // mixed Cyrillic/Latin adjacent letters in book data (typos like Latin 'a' in a Russian word)
  {
    const EXC = ["Tотв", "Tвозд", "tном", "Qуст"];
    const mixed = [];
    const walk = (v, path) => {
      if (typeof v === "string") {
        let t = v;
        for (const e of EXC) t = t.split(e).join(" ");
        const m = t.match(/(?:[А-Яа-яЁё][A-Za-z]|[A-Za-z][А-Яа-яЁё])/);
        if (m) mixed.push(path + ":" + m[0]);
      } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
      else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => walk(x, `${path}.${k}`));
    };
    walk(PARTS, "PARTS"); walk(CONTROL, "CONTROL"); walk(DEFECTS, "DEFECTS");
    walk(GLOSSARY, "GLOSSARY"); walk(GLOSSARY_EN, "GLOSSARY_EN"); walk(CHECKLIST, "CHECKLIST");
    t("no mixed-script typos in book data", mixed.length === 0, mixed.slice(0, 5).join(", "));
  }

  // monitor + checklist shapes
  t("monitor entries", Object.keys(MONITOR).length >= 3 && Object.values(MONITOR).every(m => m.segs.length >= 2 && typeof m.zone === "function"));
  t("checklist groups", CHECKLIST.length >= 3 && CHECKLIST.every(g => Array.isArray(g[1]) && g[1].length >= 3));

  // numeric spot checks (independent recomputation)
  const mass = 6.2 * 70 * 1.45 / 1000;
  t("case mass 0.63 kg", Math.abs(mass - 0.6293) < 0.001, String(mass));
  t("conveyor 18/1.2=15", Math.abs(18 / 1.2 - 15) < 1e-9);
  // curesim v1.1 control point: Fe, 6 mm, air 200, cure 180, nominal 15, dwell 25
  const tau = 1.20 * 6, tReach = -tau * Math.log((200 - 180) / (200 - 20));
  const pmt = 200 - 180 * Math.exp(-25 / tau);
  const tempAt = t => 200 - 180 * Math.exp(-t / tau);
  const rate = Tv => Tv < 160 ? 0 : Math.pow(2, (Tv - 180) / 15);
  let ciInt = 0, pt = 0, pf = rate(20);
  for (let tt = 0.1; tt <= 25 + 1e-9; tt += 0.1) { const t2 = Math.min(tt, 25), f2 = rate(tempAt(t2)); ciInt += (f2 + pf) / 2 * (t2 - pt); pt = t2; pf = f2; if (t2 >= 25) break; }
  const CI = ciInt / 15;
  t("curesim tau 7.2", Math.abs(tau - 7.2) < 1e-9, String(tau));
  t("curesim lag 15,8", Math.abs(tReach - 15.8) < 0.05, tReach.toFixed(2));
  t("curesim hold 9,2", Math.abs((25 - tReach) - 9.2) < 0.05, (25 - tReach).toFixed(2));
  t("curesim PMT 194,4", Math.abs(pmt - 194.4) < 0.05, pmt.toFixed(2));
  t("curesim CI 1,16±0,02", Math.abs(CI - 1.16) <= 0.02, CI.toFixed(3));
  // consumption steady-state contract (per m2): h=80, rho=1.5, TE=60%, R=90%, $8/kg
  const mFreshPerM2 = 80 * 1.5 * (1 - (1 - 0.60) * 0.90) / 0.60;
  t("consumption steady 128,0 g/m2", Math.abs(mFreshPerM2 - 128.0) < 0.05, mFreshPerM2.toFixed(1));
  t("consumption cost $1,02/m2", Math.abs(mFreshPerM2 / 1000 * 8 - 1.02) < 0.01, (mFreshPerM2 / 1000 * 8).toFixed(3));
  t("eta steady 93,75%", Math.abs(0.60 / (1 - (1 - 0.60) * 0.90) - 0.9375) < 1e-9);
  // reclaim contract constants (widget lands in P2; formula locked here)
  const phiRec = (1 - 0.55) * 0.90;
  t("reclaim phi 40,5%", Math.abs(phiRec - 0.405) < 1e-9, String(phiRec));
  t("reclaim flows 8,10/11,90 kg/h", Math.abs(20 * phiRec - 8.10) < 0.01 && Math.abs(20 * (1 - phiRec) - 11.90) < 0.01);
  // radiator contract: bi_sec N=10 h=70 rho=1.5 Tair200 Cure180 (TZ §4)
  {
    const A = 10 * 0.40, mdet = A * 70 * 1.5 / 1000;
    const mfresh = mdet * (1 - (1 - 0.50) * 0.90) / 0.50;
    const lag = tau => -tau * Math.log((200 - 180) / (200 - 20));
    const lt = lag(0.80 * 1.5), lm = lag(1.20 * 4.5);
    t("radiator area 4,00 m2", Math.abs(A - 4.0) < 1e-9, String(A));
    t("radiator powder 0,42/0,462 kg", Math.abs(mdet - 0.42) < 1e-9 && Math.abs(mfresh - 0.462) < 1e-9, `${mdet}/${mfresh}`);
    t("radiator lags 2,6/11,9 delta 9,2", Math.abs(lt - 2.6) < 0.05 && Math.abs(lm - 11.9) < 0.05 && Math.abs((lm - lt) - 9.2) < 0.1, `${lt.toFixed(1)}/${lm.toFixed(1)}/${(lm - lt).toFixed(1)}`);
  }
  // ovenload contract: steel 500 kg/h, 20->180 C, eta 45%, margin 20%
  const qTh = 500 * 0.49 * 160 / 3600, qInst = qTh / 0.45 * 1.2;
  t("ovenload theoretical 10,9 kW", Math.abs(qTh - 10.9) < 0.05, qTh.toFixed(2));
  t("ovenload installed 29,0 kW", Math.abs(qInst - 29.0) < 0.2, qInst.toFixed(2));
  // msa contract: deterministic dataset mirror of widget defaults (range method)
  {
    const TRUTH = [62, 70, 78, 84, 68], BIAS = [-1.5, 0, 1.5];
    const cell = (op, p, t) => TRUTH[p] + BIAS[op] + (((p * 2 + op + t * 3) % 5) - 2) * 0.5;
    const data = [0, 1, 2].map(op => [0, 1, 2, 3, 4].map(p => [cell(op, p, 0), cell(op, p, 1)]));
    const Rbar = data.flatMap(op => op.map(pr => Math.abs(pr[0] - pr[1]))).reduce((s, v) => s + v, 0) / 15;
    const EV = Rbar * 0.8862;
    const partAvgs = [0, 1, 2, 3, 4].map(p => data.flatMap(op => op[p]).reduce((s, v) => s + v, 0) / 6);
    const PV = (Math.max(...partAvgs) - Math.min(...partAvgs)) * 0.4030;
    const opAvgs = data.map(op => op.flat().reduce((s, v) => s + v, 0) / 10);
    const Xdiff = Math.max(...opAvgs) - Math.min(...opAvgs);
    const av2 = Math.pow(Xdiff * 0.5231, 2) - EV * EV / 10;
    const AV = av2 > 0 ? Math.sqrt(av2) : 0;
    const GRR = Math.hypot(EV, AV), pctStudy = GRR / Math.hypot(GRR, PV) * 100;
    const ndc = Math.floor(1.41 * PV / GRR);
    t("msa %study ~20,5 (погранично)", Math.abs(pctStudy - 20.5) < 0.6, pctStudy.toFixed(1));
    t("msa GRR ~1,87", Math.abs(GRR - 1.87) < 0.05, GRR.toFixed(2));
    t("msa ndc 6", ndc === 6, String(ndc));
  }
  // etch / titration contract constants (widgets land in P1/P3)
  t("etch 2,40 g/m2", Math.abs((100.000 - 99.880) / 0.05 - 2.40) < 1e-9);
  t("titration TA/FA 7,0", Math.abs(12.6 / 1.8 - 7.0) < 1e-9);
  const cp = (90 - 50) / (6 * 5), cpk = Math.min((90 - 70) / (3 * 5), (70 - 50) / (3 * 5));
  t("cpk example 1.33", Math.abs(cp - 1.3333) < 0.001 && Math.abs(cpk - 1.3333) < 0.001);
  t("gun field 70/22", Math.abs(70 / 22 - 3.1818) < 0.001);
  t("faraday case ratio 3", Math.abs(120 / 40 - 3) < 1e-9);
  // recip contract: v=1.8, H=1.2, s=18, N=4, W=0.25 -> pitch=0.24 m, overlap=4.17
  {
    const pitch = 1.8 * (2 * 1.2 / 18), ov = (4 * 0.25) / pitch;
    t("recip pitch 0,24 m", Math.abs(pitch - 0.24) < 1e-9, String(pitch));
    t("recip overlap 4,17x", Math.abs(ov - 4.1667) < 0.01, ov.toFixed(3));
  }
  // cost contract: DFT=70, rho=1.5, P=650, TE=60%, R=90%, E=35, scrap=4% -> mat 72.8, tot 112.3
  {
    const mDet = 70 * 1.5 / 1000, mFresh = mDet * (1 - 0.4 * 0.9) / 0.6;
    const mat = mFresh * 650, tot = (mat + 35) / 0.96;
    t("cost mat 72,8 RUB/m2", Math.abs(mat - 72.8) < 0.05, mat.toFixed(2));
    t("cost tot 112,3 RUB/m2", Math.abs(tot - 112.29) < 0.05, tot.toFixed(2));
  }
  // ovenenergy contract: Fe 600 kg/h, 190 C (dT 170), exh 600 m3/h, rec 0%, loss 18 kW, area 120 m2/h -> 65.9 kW, 0.55 kWh/m2, LTC save ~31.4%
  {
    const qMet = 600 * 0.49 * 170 / 3600, qExh = 600 * 1.2 * 170 / 3600, qTot = qMet + qExh + 18;
    const spec = qTot / 120;
    const qTot2 = 600 * 0.49 * 130 / 3600 + 600 * 1.2 * 130 / 3600 * 0.8 + 18 * (130 / 170);
    const savePct = (1 - qTot2 / qTot) * 100;
    t("ovenenergy total 65,9 kW", Math.abs(qTot - 65.88) < 0.05, qTot.toFixed(2));
    t("ovenenergy specific 0,55 kWh/m2", Math.abs(spec - 0.549) < 0.005, spec.toFixed(3));
    t("ovenenergy LTC+rec save 31,4%", Math.abs(savePct - 31.4) < 0.2, savePct.toFixed(2));
  }
  // dielectric contract: Hipot 4.0 kV, E 30 kV/mm, SF 2.0, edge 60% -> hMin 267 um, hFlat 444 um, uBd 8.0 kV
  {
    const hMin = (4.0 * 2.0 / 30) * 1000, hFlat = hMin / 0.60, uBd = 30 * hMin / 1000;
    t("dielectric hMin 267 um", Math.abs(hMin - 266.67) < 0.5, hMin.toFixed(1));
    t("dielectric hFlat 444 um", Math.abs(hFlat - 444.44) < 0.5, hFlat.toFixed(1));
    t("dielectric uBd 8,0 kV", Math.abs(uBd - 8.0) < 0.05, uBd.toFixed(2));
  }

  // no output-id / input-id collisions (would make setOut write into an <input>)
  const outIds = new Set([...main.matchAll(/\bout\("(\w+)"/g)].map(m => m[1]));
  const inIds = new Set([...main.matchAll(/id="(\w+)"/g)].map(m => m[1]));
  const collide = [...outIds].filter(id => inIds.has(id));
  t("no out/input id collisions", collide.length === 0, collide.join(","));
}

// version consistency
const vcount = [...html.matchAll(/5\.0 от 21 декабря 2026/g)].length;
t("version 5.0 present x2+", vcount >= 2, String(vcount));
t("no hpdc keys left", !/hpdc-/.test(html));
t("no figProfile remnant", !/figProfile/.test(html));
t("no placeholder markers", !/__[A-Z0-9_]+__/.test(html));

// documentation consistency: the current-state sections (§3 onward) must match the data
const plan = fs.readFileSync(path.join(root, "DEVELOPMENT_PLAN.md"), "utf8");
const planCurrent = plan.slice(plan.indexOf("## 3. Индекс разделов"));
t("plan has current-state sections", planCurrent.length > 0);
t("plan current catalog 23", planCurrent.includes("Каталог 23 дефектов"));
t("plan current diagwiz 23/23", planCurrent.includes("(23/23)"));
t("plan current glossary 77", planCurrent.includes("из 77"));
t("plan current catalog limit 23", planCurrent.includes("Каталог дефектов (23)"));
t("plan no stale catalog/glossary counts", !/16 дефект|16\/16|из 48|Каталог дефектов \(16\)|19 дефектов|19\/19|из 55|Каталог дефектов \(19\)|21 дефекта|21\/21|из 65|Каталог дефектов \(21\)/.test(planCurrent));


// ILL-04. Те же функции, которые вызывают рисунки и виджеты пособия.
{
  const start = main.indexOf("const ILL=(()=>{");
  const end = main.indexOf("const FIGS={", start);
  const ill = vm.runInNewContext(main.slice(start, end) + "\nILL");
  const first = ill.stage(), second = ill.stage();
  const ids = s => [...s.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  const check = (condition, message) => t(message, condition);
  check(!/NaN|undefined|Infinity/.test(first) && first.includes('role="img"'), "ILL-04 · роль и конечные координаты");
  check(ids(first).length > 0 && ids(first).every(id => !ids(second).includes(id)), "ILL-04 · независимые SVG для урока и печати");

  for (const axis of ["vertical", "horizontal"]) {
    check(first.split('data-cut="' + axis + '"').length === 7, "PC15 · шесть резов " + axis);
  }
  check(first.includes("25 ячеек") && first.includes('data-cell="selected"'), "PC15 · 5 × 5 ячеек");
  check(ill.cycleMinutes(1,3) === 4 && ill.cycleMinutes(3,6) === 9, "PC13 · границы при последовательном проходе");
  check(ill.cycleMinutes(3,6,1) === 8 && ill.cycleMinutes(1,3,2) === null, "PC13 · перекрытие учитывается один раз");
  const fins = ill.sectionDraw();
  check(["top","bottom"].every(k => fins.split('data-fin="' + k + '"').length === 7) &&
    fins.includes('data-gap="2"') && !/\ssL[\s/>]/.test(fins), "PC16 · 6 + 6 рёбер и выноска в зазор");

  // ILL-05.3. Границы индикатора M8, парные разрезы и ошибочная геометрия.
  const calc=(frD,frW=40,frR=5)=>ill.cavityModel({frD,frW,frR});
  for(const [depth,level] of [[20,0],[31.999,0],[32,1],[59.999,1],[60,2],[99.999,2],[100,3],[120,3]]){
    const m=calc(depth),ref=ill.cavityReference(m);
    check(m.ok && m.level===level && Math.abs(m.k-depth/40)<1e-10,"PC07 · глубина "+depth+" мм");
    check(ref.frD===20 && ref.frW===m.frW && ref.frR===m.frR && ref.k===.5,"PC07 · неизменная база при D = "+depth);
  }
  check(!calc(55,40,2).sharp && calc(60,40,2).sharp && !calc(60,40,3).sharp, "PC07 · острый угол с 1,5 при R < 3");
  check(calc(5,10,5).ok && calc(600,10,0).broken && !calc(128).broken && calc(129).broken,"PC07 · границы геометрии и разрыв");
  for(const v of [["",40,5],[0,40,5],[601,40,5],[120,0,5],[120,40,""],[120,40,-1],[120,40,21],[5,40,6],[120,40,NaN]]){
    const sample=calc(...v);
    check(!sample.ok && !ill.cavityPair(sample,"coat") && !("k" in sample),"PC07 · недопустимые размеры "+v.join("/"));
  }
  const views=["field","coat"].map(mode=>ill.cavityPair(calc(120),mode));
  const outlines=s=>[...s.matchAll(/<path d="([^"]+)" [^>]*data-section=/g)].map(t=>t[1]);
  check(outlines(views[0]).length===2 && outlines(views[0]).join()===outlines(views[1]).join() &&
    outlines(views[0])[0]===outlines(ill.cavityPair(calc(60),"field"))[0],"PC07 · единая геометрия в двух режимах");
  const pair=views.join("");
  check(!/мкм|NaN|Infinity|undefined/.test(pair) && new Set(ids(pair)).size===ids(pair).length,"PC07 · без фиктивной толщины, все ID уникальны");
// ILL-06. Проверка всех состояний, включая невидимые на экране при печати.
  for(const [n,names] of [[2, ["Четыре кромки"]], [9, ["Чистый контакт", "Загрязнение"]], [11, ["TGIC", "HAA · выход", "HAA · захват"]], [14, ["Пинхол", "Кратер", "Шагрень"]], [17, ["Порошок и грунт"]]]){
    const paper=ill.printCut(n),seen=new Set(ids(paper));
    check(seen.size===ids(paper).length && (paper.match(/class="iPair"/g)||[]).length===names.length,`ILL-06 · ${n} · печать`);
    names.forEach((name,i)=>{
      const s=ill.cutFrame(n,i);
      check(s.includes(name) && paper.includes(name) && (s.match(/role="img"/g)||[]).length>=2,`ILL-06 · ${n} · ${name}`);
      check(ids(s).every(id=>!seen.has(id)) && [...s.matchAll(/url\(#([^)]+)\)/g)].every(m=>ids(s).includes(m[1])),`ILL-06 · ${n} · локальные заливки`);
      check(!/NaN|Infinity|undefined/.test(s+paper) && paper.includes('Проверка'),`ILL-06 · ${n} · геометрия и пояснения`);
    });
  }

// ILL-07. Проверка всех состояний, включая невидимые на экране при печати.
  for(const [n,names] of [[3, ["D10", "D50", "D90"]], [6, ["У иглы", "К изделию"]], [8, ["Изделие", "Возврат", "Отход"]], [10, ["Плавление", "Минимум η", "Гелеобразование"]]]){
    const paper=ill.printCut(n),seen=new Set(ids(paper));
    check(seen.size===ids(paper).length && (paper.match(/class="iPair"/g)||[]).length===names.length,`ILL-07 · ${n} · печать`);
    names.forEach((name,i)=>{
      const s=ill.cutFrame(n,i);
      check(s.includes(name) && paper.includes(name) && (s.match(/role="img"/g)||[]).length>=2,`ILL-07 · ${n} · ${name}`);
      check(ids(s).every(id=>!seen.has(id)) && [...s.matchAll(/url\(#([^)]+)\)/g)].every(m=>ids(s).includes(m[1])),`ILL-07 · ${n} · локальные заливки`);
      check(!/NaN|Infinity|undefined/.test(s+paper) && paper.includes('Проверка'),`ILL-07 · ${n} · геометрия и пояснения`);
    });
  }
for(const [kind,expected] of [['std',8.1],['bonded',5],['dry',0]]){
   const b=ill.reclaimG(20,55,90,kind);
   check(Math.abs(b.back-expected)<1e-8 && Math.abs(b.fresh-b.discard-b.use-b.loss)<1e-8 && Math.abs(b.Q-b.fresh-b.back)<1e-8,'PC08 · баланс '+kind);
  }
  check(!ill.reclaimG(0,55,90) && !ill.reclaimG(20,55,101),'PC08 · неверные данные');
  check([10,50,90].map(ill.quantileG).join(',')==='17,40,72','PC03 · квантили из накопленной доли');

// ILL-08. Проверка всех состояний, включая невидимые на экране при печати.
  for(const [n,names] of [[1, ["Подвеска", "Подготовка", "Нанесение", "Печь"]], [4, ["Травление", "Десматтинг", "Конверсия"]], [5, ["Изделие", "Вода", "Унос раствора"]], [12, ["Одна печь"]]]){
    const paper=ill.printCut(n),seen=new Set(ids(paper));
    check(seen.size===ids(paper).length && (paper.match(/class="iPair"/g)||[]).length===names.length,`ILL-08 · ${n} · печать`);
    names.forEach((name,i)=>{
      const s=ill.cutFrame(n,i);
      check(s.includes(name) && paper.includes(name) && (s.match(/role="img"/g)||[]).length>=2,`ILL-08 · ${n} · ${name}`);
      check(ids(s).every(id=>!seen.has(id)) && [...s.matchAll(/url\(#([^)]+)\)/g)].every(m=>ids(s).includes(m[1])),`ILL-08 · ${n} · локальные заливки`);
      check(!/NaN|Infinity|undefined/.test(s+paper) && paper.includes('Проверка'),`ILL-08 · ${n} · геометрия и пояснения`);
    });
  }
  check(ill.cutFrame(12).includes('25,1 мин') && ill.cutFrame(12).includes('15,8 мин'),'PC12 · выдержка на общей шкале');
  check(ill.cutFrame(5,1).includes('← Вода') && ill.cutFrame(5,2).includes('Капли →'),'PC05 · независимые пути');
  check(ill.cutFrame(4,2).includes('Слой Zr/Ti') && !ill.cutFrame(4,1).includes('Слой Zr/Ti'),'PC04 · конверсия после очистки');

}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
