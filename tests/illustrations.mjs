// ILL-09. Run against the actual handbook, with the DOM supplied by the browser or jsdom.
export default async function verifyIllustrations(document) {
  // Part, module, FIG code, adjacent widgets (in module order), printed SVGs, paired views.
  const expected = [
    [1, "m1", "PC01", "", 8, 4],
    [1, "m2", "PC02", "", 4, 1],
    [1, "m4", "PC03", "", 6, 3],
    [1, "m5", "PC04", "etch", 6, 3],
    [1, "m6", "PC05", "rinse", 6, 3],
    [2, "m7", "PC06", "gun", 4, 2],
    [2, "m8", "PC07", "faraday spraysim", 4, 0],
    [2, "m9", "PC08", "reclaim", 6, 3],
    [2, "m9b", "PC09", "", 4, 2],
    [2, "m11", "PC10", "", 6, 3],
    [2, "m11", "PC11", "", 6, 3],
    [2, "m12", "PC12", "curesim ovencurves ovenmap ovenload ovenenergy", 2, 1],
    [2, "m12", "PC13", "curesim ovencurves ovenmap ovenload ovenenergy", 0, 0],
    [3, "m14", "PC14", "defects", 6, 3],
    [3, "m16", "PC15", "titration", 1, 0],
    [4, "m20c", "PC16", "radiator", 0, 0],
    [4, "m20d", "PC17", "", 2, 1]
  ];
  const win = document.defaultView;
  const all = (root, selector) => Array.from(root.querySelectorAll(selector));
  function check(ok, message) {
    if (!ok) throw new Error("ILL-09 · " + message);
  }
  // GA-06. Test CSS matching in jsdom and actual SVG rendering in browsers.
  const hasLayout = typeof win.SVGGraphicsElement?.prototype.getScreenCTM === "function";
  const defaults = {ln:1.2, ac:2.4, gd:2.2, wn:2.2, bd:2.2, cy:2.4, mg:2.4, bl:2.2, vi:2.2, lm:2.2, sL:1};
  function strokeRules() {
    const widths = Array.from(document.querySelector("style").sheet.cssRules)
      .filter(rule => rule.selectorText && rule.style.getPropertyValue("stroke-width"));
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "fig");
    svg.style.cssText = "position:absolute;visibility:hidden;width:1px;height:1px";
    document.body.appendChild(svg);
    try {
      for (const [name, base] of Object.entries(defaults)) {
        for (const value of [null, 0, 1.75, 3]) {
          const node = document.createElementNS(ns, name === "sL" ? "rect" : "path");
          node.setAttribute("class", name);
          if (value !== null) node.setAttribute("stroke-width", String(value));
          svg.appendChild(node);
          // A presentation attribute must not be shadowed by a class rule.
          const rules = widths.filter(rule => node.matches(rule.selectorText));
          if (value === null) {
            check(rules.length === 1 && Number(rules[0].style.getPropertyValue("stroke-width")) === base,
              "GA-06 " + name + " default " + base);
          } else {
            check(!rules.length, "GA-06 " + name + " overrides " + value);
          }
          if (hasLayout) {
            const actual = win.getComputedStyle(node).strokeWidth;
            check(parseFloat(actual) === (value ?? base), "GA-06 " + name + " width " + actual);
          }
        }
      }
    } finally {
      svg.remove();
    }
  }
  function checkStrokes(root, label) {
    check(!root.querySelector("[sL], [sl]"), label + " bare sL attribute");
    if (!hasLayout) return;
    for (const node of all(root, "[stroke-width]")) {
      const actual = parseFloat(win.getComputedStyle(node).strokeWidth);
      const intended = Number(node.getAttribute("stroke-width"));
      check(Math.abs(actual - intended) < .001, label + " stroke " + actual + " vs " + intended);
    }
    for (const node of all(root, ".sL, rect[stroke]:not([stroke='none'])")) {
      const style = win.getComputedStyle(node);
      check(style.stroke !== "none" && parseFloat(style.strokeWidth) > 0, label + " missing outline");
    }
  }
  strokeRules();

  const show = async part => {
    document.querySelector('[data-part-btn="' + part + '"]').click();
    await new Promise(resolve => win.setTimeout(resolve, 100));
  };
  function checkIds(stage) {
    const ids = new Set();
    for (const node of all(document, "[id]")) {
      check(!ids.has(node.id), stage + " duplicate id " + node.id);
      ids.add(node.id);
    }
    for (const node of all(document, ".iFrame [fill], .iFrame [stroke], .iFrame [clip-path], .iFrame [aria-describedby], .iFrame [aria-labelledby]")) {
      for (const name of ["fill", "stroke", "clip-path", "aria-describedby", "aria-labelledby"]) {
        const raw = node.getAttribute(name);
        if (!raw) continue;
        const ref = /^url\(#([^)]+)\)$/.exec(raw);
        const refs = ref ? [ref[1]] : name.startsWith("aria-") ? raw.split(/\s+/) : [];
        for (const id of refs) check(ids.has(id), stage + " unresolved " + name + " " + id);
      }
    }
  }
  const printEvent = name => win.dispatchEvent(new win.Event(name));
  function paper(root, rows) {
    check(all(root, ".iFrame").length === rows.length, "print coverage");
    for (const [, , code, , count, views] of rows) {
      const frame = root.querySelector('[data-ill="' + code + '"]');
      check(frame && all(frame, ".iPrint svg.ill").length === count, code + " printed SVG count");
      if (!count) check(frame.querySelector(".iArt svg") && !frame.classList.contains("has-print"), code + " static SVG");
      const pairs = all(frame, ".iPrint .iPair");
      check(pairs.length === views, code + " print views");
      if (views) {
        const title = pairs[0].querySelector(".iPrintTitle");
        const caption = pairs[views - 1].querySelector(".iPrintCaption");
        check(title && title.textContent === frame.querySelector(".iBar strong").textContent, code + " first view");
        check(caption && caption.textContent === frame.querySelector(".figcap").textContent, code + " last view");
        check(pairs.every(pair => all(pair, "svg.ill").length >= 2), code + " incomplete pair");
      }
    }
  }
  // GA-03. HTML data is available independently of SVG text and zoom.
  const units = {"PC03": "мкм", "PC08": "кг/ч", "PC10": "мин", "PC12": "мин", "PC13": "мин"};
  function readData(frame, code) {
    const data = frame.querySelector(".iData");
    if (!(code in units)) return;
    check(data?.querySelector("summary") && data.querySelector("dd"), code + " data panel");
    const text = data.querySelector("dl").textContent;
    check(!/undefined|NaN|Infinity/.test(text), code + " invalid data");
    check(text.includes(units[code]) || /Проверьте ввод M/.test(text), code + " missing unit");
    check(all(data, "dt").length === all(data, "dd").length, code + " unpaired rows");
  }

  const destinations = new Set();
  const links = new Set();
  for (let part = 1; part <= 4; part++) {
    await show(part);
    const main = document.querySelector("#main");
    for (const svg of all(main, "svg.fig")) checkStrokes(svg, svg.parentNode.id);
    if (part === 2) {
      for (const id of ["omChart", "rpSvg"]) {
        check(main.querySelector("#" + id + " svg.fig rect.fS2.sL"), id + " missing frame");
      }
    }
    if (part === 4) {
      const art = main.querySelector('[data-ill="PC16"] .iArt');
      const fins = all(art, '[data-fin="top"]');
      const gap = art.querySelector('[data-gap="2"]');
      const x = el => Number(el.getAttribute("x"));
      const right = el => x(el) + Number(el.getAttribute("width"));
      check(fins.length === 6 && all(art, '[data-fin="bottom"]').length === 6, "PC16 fins");
      check(gap && right(fins[1]) === x(gap) && right(gap) === x(fins[2]) &&
        x(gap) < right(gap) && gap.hasAttribute("stroke-dasharray"), "PC16 clear gap");
    }
    const rows = expected.filter(row => row[0] === part);
    const frames = all(main, ".iFrame");
    check(frames.length === rows.length, "part " + part + " count");
    destinations.add(String(part) + "|");
    for (const el of all(main, "[id]")) destinations.add(part + "|" + el.id);
    for (const link of all(document, "main [data-go], #main [data-go], aside [data-go]")) {
      const to = link.dataset.go;
      links.add(to);
      if (link.hasAttribute("href")) check(link.getAttribute("href") === "#p" + to.replace(/\|$/, "").replace("|", "-"), to + " href");
    }
    rows.forEach(([, module, code, neighbours], i) => {
      const frame = frames[i];
      const parent = frame.closest(".module");
      check(frame.dataset.ill === code && Number(frame.dataset.fig) === Number(code.slice(2)), code + " numbering");
      check(parent.id === module && frame.getAttribute("aria-label") && frame.querySelector(".iView[aria-label] .iArt svg"), code + " module or description");
      const widgets = all(parent, "[data-widget]");
      check(widgets.map(w => w.dataset.widget).join(" ") === neighbours, code + " neighbours");
      for (const w of widgets) check(w.querySelector(".w-body")?.children.length, code + " empty " + w.dataset.widget);
      checkStrokes(frame.querySelector(".iArt"), code);
      readData(frame, code);
      const panel = frame.querySelector(".iData");
      if (panel) panel.open = true;
      for (const button of all(frame, "button[data-cut], button[data-event], button[data-phase]")) {
        button.click();
        checkStrokes(frame.querySelector(".iArt"), code);
        readData(frame, code);
        check(!panel || (panel.open && panel.isConnected), code + " collapsed data panel");
        check(button.getAttribute("aria-pressed") === "true" && frame.querySelector(".iArt svg"), code + " state " + button.textContent);
      }
      frame.querySelector('[data-scale="1"]').click();
      frame.querySelector('[data-scale="0"]').click();
      if (panel) panel.open = false;
    });
    checkIds("part " + part);
    printEvent("beforeprint");
    try {
      checkIds("print " + part);
      paper(main, rows);
    } finally {
      printEvent("afterprint");
    }
    check(!main.querySelector(".has-print, .iPrint svg"), "cleanup in part " + part);
  }
  for (const to of links) check(destinations.has(to), "broken route " + to);

  return expected.length;
}
