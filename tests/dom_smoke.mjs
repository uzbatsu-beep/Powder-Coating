import verifyIllustrations from "./illustrations.mjs";
// DOM smoke test (dev-only, requires jsdom: npm install). Run: node tests/dom_smoke.mjs
// Not part of the runtime; the single-file app itself has no dependencies beyond Google Fonts.
import { JSDOM, VirtualConsole } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const errors = [];
const vc = new VirtualConsole();
vc.on("jsdomError", e => errors.push("jsdomError: " + (e.detail?.stack || e.message)));
vc.on("error", m => errors.push("console.error: " + m));

const htmlPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "PowderCoating.html");
const html = fs.readFileSync(htmlPath, "utf8");
const dom = new JSDOM(html, {
  url: "https://example.test/powder",
  runScripts: "dangerously",
  pretendToBeVisual: true,
  virtualConsole: vc,
  beforeParse(window) {
    window.IntersectionObserver = class { constructor(cb) { this.cb = cb; } observe() {} unobserve() {} disconnect() {} };
    window.scrollTo = () => {};
    window.HTMLElement.prototype.scrollIntoView = function () {};
    window.matchMedia = q => ({ matches: q === "(max-width:1100px)", media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    window.requestAnimationFrame = cb => setTimeout(cb, 0);
  }
});
const { window } = dom;
const { document } = window;
await new Promise(r => setTimeout(r, 300));

let pass = 0, fail = 0;
const t = (name, cond, extra = "") => { if (cond) { pass++; console.log("ok:", name); } else { fail++; console.log("FAIL:", name, extra); } };

t("part1 rendered", document.querySelectorAll(".module").length >= 7, String(document.querySelectorAll(".module").length));
t("part1 title", document.body.textContent.includes("Технологическая линия порошковой"));
t("rinse widget output", (document.querySelector("#rnB")?.textContent || "").includes("норма"), document.querySelector("#rnB")?.textContent);
{
  const el = document.querySelector("#rnT"); el.value = "40"; el.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("rinse hot water warning", (document.querySelector("#rnB")?.textContent || "").includes("горячая"), document.querySelector("#rnB")?.textContent);
  el.value = ""; el.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("rinse missing T has no positive assessment", !document.querySelector("#rnB .b-good") && document.querySelector("#rnB").textContent.includes("нет оценки"));
  el.value = "22"; el.dispatchEvent(new window.Event("input", { bubbles: true }));
  const c = document.querySelector("#rnC"); c.value = ""; c.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("rinse missing conductivity clears output", document.querySelector("#rnS").textContent === "—" && !document.querySelector("#rnB .b-good"));
  c.value = "18"; c.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("rinse restores positive assessment", !!document.querySelector("#rnB .b-good"));
}
{
  const setv = (sel, v) => { const el = document.querySelector(sel); if (el) { el.value = v; el.dispatchEvent(new window.Event("input", { bubbles: true })); } return !!el; };
  t("etch widget present", setv("#etM1", "100.000") && setv("#etM2", "99.880") && setv("#etS", "0.05"));
  t("etch 2,40 Seaside", (document.querySelector("#etV")?.textContent || "").includes("2,40") && (document.querySelector("#etB")?.textContent || "").includes("Seaside"), document.querySelector("#etV")?.textContent + " / " + document.querySelector("#etB")?.textContent);
  setv("#etM2", "99.97");
  t("etch standard band", (document.querySelector("#etB")?.textContent || "").includes("Standard"), document.querySelector("#etB")?.textContent);
}

// switch parts via tab buttons
for (const pid of [2, 3, 4, 1]) {
  const btn = document.querySelector(`[data-part-btn="${pid}"]`);
  t(`tab ${pid} exists`, !!btn);
  if (btn) btn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 120));
  const mods = document.querySelectorAll(".module").length;
  t(`part ${pid} modules rendered`, mods >= 5, String(mods));
  const nan = /NaN|undefined/.test(document.querySelector("#main").textContent.replace(/undefined/g, (m, off, s) => s[off - 1] === "[" ? m : m)) && document.querySelector("#main").textContent.includes("NaN");
  t(`part ${pid} no NaN`, !document.querySelector("#main").innerHTML.includes(">NaN<"));
}

// part 2 widgets interact
{
  const btn = document.querySelector('[data-part-btn="2"]');
  btn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
  const cn = document.querySelector("#cnOn");
  t("consumption on-part 0,63", (cn?.textContent || "").includes("0,63"), cn?.textContent);
  const set = (sel, v) => { const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new window.Event("input", { bubbles: true })); };
  set("#cnA", "2"); set("#cnD", "70"); set("#cnR", "1.5");
  t("consumption recompute 0,21", (document.querySelector("#cnOn")?.textContent || "").includes("0,21"), document.querySelector("#cnOn")?.textContent);
  await new Promise(r => setTimeout(r, 350));
  t("WS persist debounce writes pc-ws-v1", (() => { try { return JSON.parse(window.localStorage.getItem("pc-ws-v1") || "{}").cnA === 2; } catch { return false; } })());
  set("#cuTh", "2"); set("#cuT", "20"); set("#cuOv", "195");
  const hold = document.querySelector("#cuHoldOut")?.textContent || "";
  t("curesim hold computed", /\d/.test(hold) && !hold.includes("NaN"), hold);
  // P0 control point: Fe 6mm 200C cure180 nom15 dwell25
  const sel = document.querySelector("#cuMetal"); sel.value = "Fe"; sel.dispatchEvent(new window.Event("input", { bubbles: true }));
  set("#cuTh", "6"); set("#cuOv", "200"); set("#cuCure", "180"); set("#cuHold", "15"); set("#cuT", "25");
  t("curesim control CI 1,16", (document.querySelector("#cuCI")?.textContent || "").includes("1,16"), document.querySelector("#cuCI")?.textContent);
  t("curesim control PMT 194", (document.querySelector("#cuPmt")?.textContent || "").includes("194"), document.querySelector("#cuPmt")?.textContent);
  t("curesim control lag 15,8", (document.querySelector("#cuReach")?.textContent || "").includes("15,8"), document.querySelector("#cuReach")?.textContent);
  sel.value = "Al"; sel.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("curesim Al lag smaller", parseFloat((document.querySelector("#cuReach")?.textContent || "99").replace(",", ".")) < 15.8, document.querySelector("#cuReach")?.textContent);
  // conveyor -> curesim transfer
  set("#cvL", "18"); set("#cvV", "1.2");
  const take = document.querySelector("#cuTake");
  take.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("conveyor->curesim dwell 15", document.querySelector("#cuT")?.value === "15", document.querySelector("#cuT")?.value);
  set("#cvV", "1.5"); set("#cvP", "0.6");
  t("conveyor valid control 12 min / 150", document.querySelector("#cvT").textContent.includes("12,0") && document.querySelector("#cvN").textContent.includes("150"));
  set("#cuT", "30"); set("#cvV", "");
  t("conveyor invalid speed clears both outputs", ["#cvT","#cvN"].every(sel => document.querySelector(sel).textContent.startsWith("—")));
  t("conveyor invalid speed disables transfer", take.disabled);
  take.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("invalid conveyor cannot overwrite manual cure time", document.querySelector("#cuT").value === "30");
  set("#cvV", "1.5");
  t("conveyor restored enables transfer", !take.disabled);
  take.click();
  t("restored transfer uses current result", document.querySelector("#cuT").value === "12");
  set("#gnV", "70"); set("#gnD", "22");
  t("gun field 3,2", (document.querySelector("#gnE")?.textContent || "").includes("3,2"), document.querySelector("#gnE")?.textContent);
  set("#frD", "120"); set("#frW", "40");
  t("faraday ratio 3,00", (document.querySelector("#frK")?.textContent || "").includes("3,00"), document.querySelector("#frK")?.textContent);

  // ILL-05.3 · M8. Смена режима не меняет ни масштаб, ни размеры.
  const cavity = document.querySelector('[data-ill="PC07"]');
  const cut = name => cavity.querySelector('[data-section="' + name + '"]').getAttribute("d");
  const fixed = cut("A"), initial = cut("B");
  cavity.querySelector('[data-ratio="1.5"]').click();
  t("PC07 · меняется только D", cut("A") === fixed && cut("B") !== initial &&
    document.querySelector("#frD").value === "60" && document.querySelector("#frW").value === "40" && document.querySelector("#frR").value === "5");
  const current = cut("B");
  const mode = cavity.querySelector('[data-option="coat"]');
  mode.focus();
  mode.click();
  t("PC07 · проекции совпадают и фокус сохранён", cut("B") === current && document.activeElement === mode &&
    cavity.querySelector(".iLegend").textContent.includes("Осаждение"));
  set("#frR","2");
  t("PC07 · острый угол", document.querySelector("#frB").textContent.includes("острый угол"));
  set("#frR","22");
  t("PC07 · радиус больше половины W", !cavity.querySelector(".iArt svg") && document.querySelector("#frK").textContent === "—");
  set("#frR","5");set("#frW","");
  t("PC07 · пустое раскрытие", !cavity.querySelector(".iValues table") && document.querySelector("#frW").getAttribute("aria-invalid")==="true");
  window.dispatchEvent(new window.Event("beforeprint"));
  t("PC07 · старое значение не печатается", !cavity.querySelector(".iPrint svg") && cavity.querySelector(".iPrint").textContent.includes("снят"));
  window.dispatchEvent(new window.Event("afterprint"));
  cavity.querySelector("[data-restore]").click();
  t("PC07 · сброс", cut("B") === initial && document.querySelector("#frK").textContent === "3,00" && mode.getAttribute("aria-pressed") === "false");
  window.dispatchEvent(new window.Event("beforeprint"));
  t("PC07 · оба режима в печати", cavity.querySelectorAll(".iPrint svg.ill").length === 4 && !!cavity.querySelector(".iPrint table"));
  window.dispatchEvent(new window.Event("afterprint"));

  set("#gnF", "500");
  t("gun flow warning", (document.querySelector("#gnB")?.textContent || "").includes("расход велик"), document.querySelector("#gnB")?.textContent);
  t("m9b module present", !!document.querySelector("section#m9b"));
  set("#rcQ", "20"); set("#rcTE", "55"); set("#rcR", "90");
  const rcSel = document.querySelector("#rcType"); rcSel.value = "std"; rcSel.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("reclaim phi 40,5", (document.querySelector("#rcPhi")?.textContent || "").includes("40,5"), document.querySelector("#rcPhi")?.textContent);
  t("reclaim flows 8,10/11,90", (document.querySelector("#rcRec")?.textContent || "").includes("8,10") && (document.querySelector("#rcFresh")?.textContent || "").includes("11,90"), document.querySelector("#rcRec")?.textContent + "/" + document.querySelector("#rcFresh")?.textContent);
  rcSel.value = "dry"; rcSel.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("reclaim dry-blend zero return", (document.querySelector("#rcRec")?.textContent || "").includes("0,00") && (document.querySelector("#rcB")?.textContent || "").includes("dry-blend"), document.querySelector("#rcB")?.textContent);
  // spraysim defaults: corona nominal flat 70, cavity ~20; tribo cavity ~42
  const spM = document.querySelector("#spM"); spM.value = "corona"; spM.dispatchEvent(new window.Event("input", { bubbles: true }));
  set("#spV", "70"); set("#spD", "22"); set("#spF", "180");
  t("spraysim corona flat 70 / cavity ~20", (document.querySelector("#spFlat")?.textContent || "").includes("70") && parseInt(document.querySelector("#spCav")?.textContent || "99") <= 24, document.querySelector("#spFlat")?.textContent + "/" + document.querySelector("#spCav")?.textContent);
  spM.value = "tribo"; spM.dispatchEvent(new window.Event("input", { bubbles: true }));
  const cavTribo = parseInt(document.querySelector("#spCav")?.textContent || "0");
  t("spraysim tribo cavity > corona", cavTribo >= 38 && cavTribo <= 48, String(cavTribo));
  t("spraysim tribo disables voltage", document.querySelector("#spV")?.disabled === true && (document.querySelector("#spVv")?.textContent || "").includes("не используется"), document.querySelector("#spVv")?.textContent);
  spM.value = "corona"; spM.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("spraysim corona re-enables voltage", document.querySelector("#spV")?.disabled === false);
  set("#spV", "100"); set("#spF", "350"); set("#spD", "22");
  const spMaxRight = Math.max(...[...document.querySelectorAll("#spChart svg rect")].map(r => parseFloat(r.getAttribute("x") || 0) + parseFloat(r.getAttribute("width") || 0)));
  t("spraysim extreme edge ~122 within chart", (document.querySelector("#spEdge")?.textContent || "").includes("122") && spMaxRight <= 722, document.querySelector("#spEdge")?.textContent + " maxRight=" + spMaxRight);
  // ovenmap presets (m12, part 2)
  const coldBtn = [...document.querySelectorAll("#omPresets .mini-btn")].find(b => b.textContent.includes("Холодная"));
  t("ovenmap preset button", !!coldBtn);
  if (coldBtn) coldBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  t("ovenmap cold preset verdict", (document.querySelector("#omB")?.textContent || "").includes("вне окна"), document.querySelector("#omB")?.textContent);
  const omRange = document.querySelector("#omRange"); omRange.value = "240"; omRange.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("ovenmap slider updates zone", (document.querySelector("#omZones")?.textContent || "").includes("240"), document.querySelector("#omZones")?.textContent?.slice(0, 80));
  // ovenload defaults: steel 500 kg/h 20->180, eta45 margin20 -> ~29 kW installed
  const ovRate = document.querySelector("#ovRate");
  t("ovenload widget present", !!ovRate);
  if (ovRate) {
    const setov = (sel, v) => { const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new window.Event("input", { bubbles: true })); };
    setov("#ovRate", "500"); setov("#ovT0", "20"); setov("#ovT1", "180"); setov("#ovEta", "45"); setov("#ovMar", "20");
    t("ovenload installed ~29 kW", (document.querySelector("#ovInst")?.textContent || "").includes("29"), document.querySelector("#ovInst")?.textContent);
    t("ovenload theoretical ~10,9 kW", (document.querySelector("#ovTh")?.textContent || "").includes("10,9"), document.querySelector("#ovTh")?.textContent);
  }
  // ovenenergy defaults: 65,9 kW, 0,55 kWh/m2, save 31,4%
  t("ovenenergy defaults 65,9 / 0,55 / 31,4", (document.querySelector("#oeTot")?.textContent || "").includes("65,9") && (document.querySelector("#oeSpec")?.textContent || "").includes("0,55") && (document.querySelector("#oeSave")?.textContent || "").includes("31,4"), document.querySelector("#oeTot")?.textContent + "/" + document.querySelector("#oeSpec")?.textContent + "/" + document.querySelector("#oeSave")?.textContent);
  set("#oeRec", "25");
  t("ovenenergy rec 25% reduces total to 57,4", (document.querySelector("#oeTot")?.textContent || "").includes("57,4"), document.querySelector("#oeTot")?.textContent);
  set("#oeRec", "0");
  // ovencurves (m12, part 2)
  const ovTabs = document.querySelectorAll("#ovTabs .tab");
  t("ovencurves 5 tabs", ovTabs.length === 5, String(ovTabs.length));
  if (ovTabs[1]) ovTabs[1].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 50));
  t("ovencurves mass scenario info", (document.querySelector("#ovInfo")?.textContent || "").includes("Пик массивного узла"), document.querySelector("#ovInfo")?.textContent?.slice(0, 90));
  t("ovencurves chart svg", !!document.querySelector("#ovChart svg"));
  const ovFirst = document.querySelector("#ovTabs .tab");
  ovFirst.focus(); ovFirst.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  t("ovencurves arrow switches scenario", (document.querySelector("#ovTabs .tab.on")?.textContent || "").includes("Перепекание"), document.querySelector("#ovTabs .tab.on")?.textContent);
}

// part 3 defects + diagwiz + cpk
{
  document.querySelector('[data-part-btn="3"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
  const cards = document.querySelectorAll(".dcard").length;
  t("defects catalog cards", cards >= 12, String(cards));
  const search = document.querySelector('[data-widget="defects"] .dsearch');
  search.value = "Кратеры"; search.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 50));
  t("defects search 1 card", document.querySelectorAll(".dcard").length === 1, String(document.querySelectorAll(".dcard").length));
  const diagBtn = [...document.querySelectorAll("#dwSigns .tab")].find(b => b.textContent.includes("Пузыри"));
  t("diagwiz step1 buttons", !!diagBtn);
  if (diagBtn) diagBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 50));
  const optBtn = [...document.querySelectorAll("#dwSigns .tab")].find(b => b.textContent.includes("пору от подложки"));
  t("diagwiz step2 options", !!optBtn, [...document.querySelectorAll("#dwSigns .tab")].map(b => b.textContent).join("|"));
  if (optBtn) optBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("diagwiz result", (document.querySelector("#dwRes")?.textContent || "").includes("Пузыри и поры из подложки"));
  // keyboard arrows on step tabs
  const firstTab = document.querySelector("#dwSigns .tab");
  firstTab.focus();
  firstTab.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  t("diagwiz arrows move selection (acid bleed option)", (document.querySelector("#dwRes")?.textContent || "").includes("Выпотевание химии из щелей"), document.querySelector("#dwRes")?.textContent?.slice(0, 80));
  // filiform branch via reset
  document.querySelector("#dwReset")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  const corrBtn = [...document.querySelectorAll("#dwSigns .tab")].find(b => b.textContent.includes("Дорожки"));
  t("diagwiz corrosion group", !!corrBtn);
  if (corrBtn) corrBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  const filBtn = [...document.querySelectorAll("#dwSigns .tab")].find(b => b.textContent.includes("нитевидные"));
  if (filBtn) filBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("diagwiz filiform result", (document.querySelector("#dwRes")?.textContent || "").includes("Нитевидная коррозия алюминия"));
  // Al T6 temper loss branch in diagwiz
  document.querySelector("#dwReset")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  const defBtn = [...document.querySelectorAll("#dwSigns .tab")].find(b => b.textContent.includes("Деформация"));
  t("diagwiz Al T6 deformation group", !!defBtn);
  if (defBtn) defBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  const t6Btn = [...document.querySelectorAll("#dwSigns .tab")].find(b => b.textContent.includes("6061-T6"));
  if (t6Btn) t6Btn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("diagwiz Al T6 result", (document.querySelector("#dwRes")?.textContent || "").includes("переотпуск T6"));
  // titration widget (m16)
  const sett = (sel, v) => { const el = document.querySelector(sel); if (el) { el.value = v; el.dispatchEvent(new window.Event("input", { bubbles: true })); } };
  sett("#ttFA", "1.8"); sett("#ttTA", "12.6"); sett("#ttS", "10");
  t("titration ratio 7,0 window", (document.querySelector("#ttR")?.textContent || "").includes("7,0") && (document.querySelector("#ttB")?.textContent || "").includes("в окне"), document.querySelector("#ttR")?.textContent + " / " + document.querySelector("#ttB")?.textContent);
  t("cpk 1,33", (document.querySelector("#pCp")?.textContent || "").includes("1,33"), document.querySelector("#pCp")?.textContent);
  const doeTabs = document.querySelectorAll("#doeTabs .tab");
  t("doe 3 response tabs", doeTabs.length === 3, String(doeTabs.length));
  const peelTab = [...doeTabs].find(b => b.textContent.includes("Апельсиновая"));
  if (peelTab) peelTab.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  t("doe peel badges", (document.querySelector("#doeBadges")?.textContent || "").includes("Выдержка"), document.querySelector("#doeBadges")?.textContent);
  t("doe chart svg", !!document.querySelector("#doeChart svg"));
  // msa defaults: %study ~20,5 (погранично), ndc 6
  t("msa %study 20,5 погранично", (document.querySelector("#msStudy")?.textContent || "").includes("20,5") && (document.querySelector("#msB")?.textContent || "").includes("погранично"), document.querySelector("#msStudy")?.textContent + " / " + document.querySelector("#msB")?.textContent);
  t("msa ndc 6", (document.querySelector("#msNdc")?.textContent || "").trim() === "6", document.querySelector("#msNdc")?.textContent);
  // msa edge cases: zero variation (TV=0) and perfect gauge (GRR=0, PV>0)
  const setMsa = (fn) => {
    for (let op = 0; op < 3; op++) for (let p = 0; p < 5; p++) for (let t = 0; t < 2; t++) {
      const el = document.querySelector(`#ms${op}${p}${t}`);
      if (el) el.value = fn(op, p, t);
    }
    document.querySelector("#ms000").dispatchEvent(new window.Event("input", { bubbles: true }));
  };
  setMsa(() => 70);
  await new Promise(r => setTimeout(r, 40));
  t("msa zero variation: 0,0 and no NaN/Infinity", (document.querySelector("#msStudy")?.textContent || "").includes("0,0") && !/NaN|Infinity/.test(document.querySelector('[data-widget="msa"]')?.textContent || ""), document.querySelector("#msStudy")?.textContent);
  setMsa((op, p) => [62, 70, 78, 84, 68][p]);
  await new Promise(r => setTimeout(r, 40));
  t("msa GRR=0: ndc infinity sign", (document.querySelector("#msNdc")?.textContent || "").includes("∞"), document.querySelector("#msNdc")?.textContent);
}

// part 4 checklist/monitor/glossary
{
  document.querySelector('[data-part-btn="4"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
  const gl = document.querySelector("#glQ");
  gl.value = "Faraday"; gl.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 50));
  t("glossary EN search", document.querySelectorAll(".gterm").length === 1, String(document.querySelectorAll(".gterm").length));
  const firstCheck = document.querySelector('input[data-ck="ck0"]');
  t("checklist native checkbox focusable", window.getComputedStyle(firstCheck).display !== "none" && firstCheck.tabIndex === 0);
  firstCheck.focus();
  t("checklist receives focus", document.activeElement === firstCheck);
  firstCheck.checked = true; firstCheck.dispatchEvent(new window.Event("change", { bubbles: true }));
  t("checklist counts", (document.querySelector("#ckCnt")?.textContent || "").includes("1 из"));
  const rng = document.querySelector("#mnRange");
  t("monitor value", /\d/.test(document.querySelector("#mnVal")?.textContent || ""), document.querySelector("#mnVal")?.textContent);
  // radiator widget defaults (bi_sec N=10): A=4,00 m2, fresh 0,46 kg, delta lag 9,2 warn
  t("radiator defaults area/fresh/delta", (document.querySelector("#rdArea")?.textContent || "").includes("4,00") && (document.querySelector("#rdFresh")?.textContent || "").includes("0,46") && (document.querySelector("#rdDelta")?.textContent || "").includes("9,2"), document.querySelector("#rdArea")?.textContent + "/" + document.querySelector("#rdFresh")?.textContent + "/" + document.querySelector("#rdDelta")?.textContent);
  t("radiator & recoat & functional modules present", !!document.querySelector("section#m20c") && !!document.querySelector("section#m20d") && !!document.querySelector("section#m20e") && !!document.querySelector("section#m20f"));
  // dielectric widget defaults (4 kV, 30 kV/mm, SF 2, edge 60%): 267 / 444 / 8,0
  t("dielectric defaults 267 / 444 / 8,0", (document.querySelector("#dlMin")?.textContent || "").includes("267") && (document.querySelector("#dlFlat")?.textContent || "").includes("444") && (document.querySelector("#dlBd")?.textContent || "").includes("8,0") && !!document.querySelector("#dlBar svg"), document.querySelector("#dlMin")?.textContent + "/" + document.querySelector("#dlFlat")?.textContent + "/" + document.querySelector("#dlBd")?.textContent);
  {
    const ed = document.querySelector("#dlEdge");
    ed.value = "35"; ed.dispatchEvent(new window.Event("input", { bubbles: true }));
    t("dielectric sharp edge warns <45%", (document.querySelector("#dlB")?.textContent || "").includes("острая кромка"), document.querySelector("#dlB")?.textContent);
    ed.value = "60"; ed.dispatchEvent(new window.Event("input", { bubbles: true }));
  }
  // shiftsim trainer (m21): 7 tabs, answering case 1 correctly updates stat and tab checkmark
  const shTabs = document.querySelectorAll("#shTabs .tab");
  t("shiftsim 7 cases", shTabs.length === 7, String(shTabs.length));
  const shOpts = document.querySelectorAll("#shBody .rc-opt");
  if (shOpts[1]) shOpts[1].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  t("shiftsim correct answer increments solved", (document.querySelector("#shStat")?.textContent || "").includes("Решено 1 из 7") && (document.querySelector("#shTabs .tab")?.textContent || "").includes("✓"), document.querySelector("#shStat")?.textContent);
}

// part 2 new widgets: cost (m10) & recip (m13)
{
  document.querySelector('[data-part-btn="2"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
  t("cost widget defaults 72,8 / 112,3", (document.querySelector("#csMat")?.textContent || "").includes("72,8") && (document.querySelector("#csTot")?.textContent || "").includes("112,3"), document.querySelector("#csMat")?.textContent + "/" + document.querySelector("#csTot")?.textContent);
  t("recip widget defaults 0,24 / 4,17", (document.querySelector("#rpPitch")?.textContent || "").includes("0,24") && (document.querySelector("#rpPass")?.textContent || "").includes("4,17") && !!document.querySelector("#rpSvg svg"), document.querySelector("#rpPitch")?.textContent + "/" + document.querySelector("#rpPass")?.textContent);
  const rpV = document.querySelector("#rpV");
  rpV.value = "6"; rpV.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  t("recip high conveyor warns zebra", (document.querySelector("#rpB")?.textContent || "").includes("погранич") || (document.querySelector("#rpB")?.textContent || "").includes("зебра"), document.querySelector("#rpB")?.textContent);
}

// role routes (#roleSel) & control progress (CTRL_DONE)
{
  const sel = document.querySelector("#roleSel");
  t("role selector present", !!sel);
  sel.value = "qc"; sel.dispatchEvent(new window.Event("change", { bubbles: true }));
  await new Promise(r => setTimeout(r, 50));
  t("role banner & stars rendered", !!document.querySelector("#roleBanner") && document.querySelectorAll("#sideNav .rstar").length > 0 && window.localStorage.getItem("pc-role") === "qc");
  document.querySelector("[data-role-reset]")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  t("role reset clears banner", !document.querySelector("#roleBanner") && window.localStorage.getItem("pc-role") === "all");
  const det = document.querySelector("details.hint[data-ctrl-q]");
  if (det) { det.open = true; det.dispatchEvent(new window.Event("toggle")); }
  await new Promise(r => setTimeout(r, 40));
  t("control question progress updates stat", (document.querySelector("[data-ctrl-stat]")?.textContent || "").includes("1/3"), document.querySelector("[data-ctrl-stat]")?.textContent);
}

// global search (Ctrl+K modal): query -> module navigation
{
  document.querySelector("#searchBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 60));
  const smIn = document.querySelector("#smInput");
  smIn.value = "десматтинг";
  smIn.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 60));
  const hits = [...document.querySelectorAll(".sm-item")];
  const hit = hits.find(h => h.textContent.includes("Обезжиривание")) || hits[0];
  t("search finds desmutting", !!hit, document.querySelector("#smResults")?.textContent?.slice(0, 80));
  if (hit) hit.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 120));
  t("search navigates to part1 m5", document.body.dataset.part === "1" && !!document.querySelector("section#m5"), document.body.dataset.part);
}

// a11y probes per part: unlabeled controls, heading-order skips, duplicate ids
for (const pid of [1, 2, 3, 4]) {
  document.querySelector(`[data-part-btn="${pid}"]`).dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 120));
  const controls = [...document.querySelectorAll("#main input, #main select")].filter(el => el.type !== "hidden");
  const unlabeled = controls.filter(el => {
    if (el.getAttribute("aria-label")) return false;
    if (el.id && document.querySelector(`label[for="${el.id}"]`)) return false;
    if (el.closest("label")) return false;
    return true;
  });
  t(`a11y part${pid}: unlabeled controls 0`, unlabeled.length === 0, unlabeled.map(el => el.id || el.type).join(","));
  const heads = [...document.querySelectorAll("#main h2, #main h3, #main h4")].map(h => +h.tagName[1]);
  let skip = false, prev = 0;
  for (const lv of heads) { if (prev && lv > prev + 1) skip = true; prev = lv; }
  t(`a11y part${pid}: heading order`, !skip, heads.join(","));
  const ids = [...document.querySelectorAll("#main [id]")].map(el => el.id);
  const dup = [...new Set(ids.filter((v, i) => ids.indexOf(v) !== i))];
  t(`a11y part${pid}: no duplicate ids`, dup.length === 0, dup.join(","));
}

// print: beforeprint must open all closed answer <details>
{
  document.querySelectorAll("details.hint").forEach(d => d.open = false);
  const firstAnswer = document.querySelector("details.hint[data-ctrl-q]");
  firstAnswer.open = true;
  await new Promise(r => setTimeout(r, 30));
  const savedProgress = window.localStorage.getItem("pc-ctrl-v1");
  window.dispatchEvent(new window.Event("beforeprint"));
  window.dispatchEvent(new window.Event("beforeprint"));
  const all = document.querySelectorAll("details.hint");
  const opened = [...all].filter(d => d.open).length;
  t("beforeprint opens all details", all.length > 0 && opened === all.length, `${opened}/${all.length}`);
  await new Promise(r => setTimeout(r, 30));
  t("print preview keeps progress", window.localStorage.getItem("pc-ctrl-v1") === savedProgress);
  window.dispatchEvent(new window.Event("afterprint"));
  await new Promise(r => setTimeout(r, 30));
  t("afterprint restores only the originally open answer", [...all].every(d => d.open === (d === firstAnswer)));
  t("printing does not mark answers as read", window.localStorage.getItem("pc-ctrl-v1") === savedProgress);
}

{
// ILL-06. Выбор сохраняется после печати и перехода в другую часть.
  const cutsByPart={"1": [2], "2": [9, 11], "3": [14], "4": [17]};
  const cutPart=async id=>{
    document.querySelector(`[data-part-btn="${id}"]`).click();
    await new Promise(resolve=>setTimeout(resolve,150));
  };
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const f=document.querySelector(`#main .iCut[data-fig="${n}"]`);
      const buttons=[...f.querySelectorAll('[data-cut]')];
      const count=Math.max(1,buttons.length);
      for(const b of buttons){
        b.focus();
        b.click();
        t('ILL-06 · выбор '+n+' · '+b.textContent,document.activeElement===b &&
          b.getAttribute('aria-pressed')==='true' && f.querySelector('.iSummary strong').textContent===b.textContent);
      }
      window.dispatchEvent(new window.Event("beforeprint"));
      t('ILL-06 · печать '+n,f.querySelectorAll('.iPrint .iPair').length===count);
      window.dispatchEvent(new window.Event("afterprint"));
      t('ILL-06 · возврат '+n,!f.querySelector('.iPrint svg') &&
        (!buttons.length || buttons[count-1].getAttribute('aria-pressed')==='true'));
    }
  }
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const options=document.querySelectorAll(`#main .iCut[data-fig="${n}"] [data-cut]`);
      if(options.length)t('ILL-06 · выбор после перехода '+n,options[options.length-1].getAttribute('aria-pressed')==='true');
    }
  }
}

{
// ILL-07. Выбор сохраняется после печати и перехода в другую часть.
  const cutsByPart={"1": [3], "2": [6, 8, 10]};
  const cutPart=async id=>{
    document.querySelector(`[data-part-btn="${id}"]`).click();
    await new Promise(resolve=>setTimeout(resolve,150));
  };
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const f=document.querySelector(`#main .iGraph[data-fig="${n}"]`);
      const buttons=[...f.querySelectorAll('[data-cut]')];
      const count=Math.max(1,buttons.length);
      for(const b of buttons){
        b.focus();
        b.click();
        t('ILL-07 · выбор '+n+' · '+b.textContent,document.activeElement===b &&
          b.getAttribute('aria-pressed')==='true' && f.querySelector('.iSummary strong').textContent===b.textContent);
      }
      window.dispatchEvent(new window.Event("beforeprint"));
      t('ILL-07 · печать '+n,f.querySelectorAll('.iPrint .iPair').length===count);
      window.dispatchEvent(new window.Event("afterprint"));
      t('ILL-07 · возврат '+n,!f.querySelector('.iPrint svg') &&
        (!buttons.length || buttons[count-1].getAttribute('aria-pressed')==='true'));
    }
  }
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const options=document.querySelectorAll(`#main .iGraph[data-fig="${n}"] [data-cut]`);
      if(options.length)t('ILL-07 · выбор после перехода '+n,options[options.length-1].getAttribute('aria-pressed')==='true');
    }
  }
}

document.querySelector('[data-part-btn="2"]').click();
  await new Promise(resolve=>setTimeout(resolve,150));
  const graph8=document.querySelector('[data-ill="PC08"]');
  const ty8=document.getElementById('rcType');
  for(const ty of ['dry','std']){
    ty8.value=ty;
    ty8.dispatchEvent(new window.Event('input',{bubbles:true}));
    const m=graph8.cutModel;
    const values=graph8.querySelector('.iData dl').textContent;
    t('GA-03 · PC08 · возврат '+ty,values.includes('Возврат'+Number(m.back.toFixed(2)).toLocaleString('ru-RU',{useGrouping:false})+' кг/ч'));
    t('PC08 · схема связана с M9 · '+ty,!!m && Math.abs(m.back-m.Q*(ty==='dry'?0:Math.min(.45,(1-Number(document.getElementById('rcTE').value)/100)*Number(document.getElementById('rcR').value)/100)))<1e-8);
  }

{
// ILL-08. Выбор сохраняется после печати и перехода в другую часть.
  const cutsByPart={"1": [1, 4, 5], "2": [12]};
  const cutPart=async id=>{
    document.querySelector(`[data-part-btn="${id}"]`).click();
    await new Promise(resolve=>setTimeout(resolve,150));
  };
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const f=document.querySelector(`#main .iGraph[data-fig="${n}"]`);
      const buttons=[...f.querySelectorAll('[data-cut]')];
      const count=Math.max(1,buttons.length);
      for(const b of buttons){
        b.focus();
        b.click();
        t('ILL-08 · выбор '+n+' · '+b.textContent,document.activeElement===b &&
          b.getAttribute('aria-pressed')==='true' && f.querySelector('.iSummary strong').textContent===b.textContent);
      }
      window.dispatchEvent(new window.Event("beforeprint"));
      t('ILL-08 · печать '+n,f.querySelectorAll('.iPrint .iPair').length===count);
      window.dispatchEvent(new window.Event("afterprint"));
      t('ILL-08 · возврат '+n,!f.querySelector('.iPrint svg') &&
        (!buttons.length || buttons[count-1].getAttribute('aria-pressed')==='true'));
    }
  }
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const options=document.querySelectorAll(`#main .iGraph[data-fig="${n}"] [data-cut]`);
      if(options.length)t('ILL-08 · выбор после перехода '+n,options[options.length-1].getAttribute('aria-pressed')==='true');
    }
  }
}

t("ILL-09 · modules, links, widgets and print", await verifyIllustrations(document) === 17);

// GA-01/02/08. The media query above emulates the collapsible table of contents.
{
  const find = selector => document.querySelector(selector);
  const toc = find("#tocBtn"), sidebar = find("#sidebar");
  const key = (element, value) => element.dispatchEvent(new window.KeyboardEvent("keydown", {
    key: value, bubbles: true, cancelable: true
  }));
  const tabs = Array.from(document.querySelectorAll("#partTabs [data-part-btn]"));
  const folded = () => !document.body.classList.contains("toc-open") &&
    sidebar.hasAttribute("inert") && toc.getAttribute("aria-expanded") === "false";
  t("GA-08 · named disclosure", folded() && toc.getAttribute("aria-label")?.includes("Оглавление") &&
    toc.getAttribute("aria-controls") === sidebar.id);
  tabs[0].focus();
  for (const [code, index] of [["ArrowLeft", 3], ["ArrowRight", 0], ["End", 3], ["Home", 0]]) {
    key(document.activeElement, code);
    t("GA-01 · " + code, document.activeElement === tabs[index]);
  }
  for (const [index, tab] of tabs.entries()) {
    tab.focus();
    tab.click();
    t("GA-01 · part " + (index + 1), document.activeElement === tab &&
      tab.matches('.on[aria-current="page"]') && document.querySelectorAll("#partTabs [aria-current]").length === 1);
  }
  for (const action of ["Escape", "scrim", "toggle", "link"]) {
    toc.focus();
    toc.click();
    t("GA-08 · open before " + action, !sidebar.hasAttribute("inert") &&
      toc.getAttribute("aria-expanded") === "true" && sidebar.contains(document.activeElement));
    if (action === "Escape") key(document.activeElement, "Escape");
    if (action === "scrim") find("#scrim").click();
    if (action === "toggle") toc.click();
    if (action === "link") {
      const link = find('#sideNav a[data-go*="|m"]');
      link.click();
      t("GA-02 · module address", window.location.hash === link.getAttribute("href"));
    }
    t("GA-08 · " + action + " closes and restores focus", folded() && document.activeElement === toc);
  }
}

console.log("jsdom errors:", errors.slice(0, 5));
t("no jsdom errors", errors.length === 0, errors[0] || "");
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
