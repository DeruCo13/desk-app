/* Original pixel-art office + agent ring for the home live view. No copied assets. */
(function (w) {
  const NS = "http://www.w3.org/2000/svg";
  function el(tag, attrs, kids) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") e.setAttribute("class", v);
      else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : String(v));
    }
    for (const c of kids || []) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  function rect(x, y, w, h, fill, extra) { return el("rect", Object.assign({ x, y, width: w, height: h, fill, "shape-rendering": "crispEdges" }, extra || {})); }
  function circ(cx, cy, r, fill, extra) { return el("circle", Object.assign({ cx, cy, r, fill }, extra || {})); }

  function character(color, status) {
    const g = el("g", { class: status === "active" && !prefersReduce() ? "agentbob" : "" });
    // chair
    g.append(rect(6, 18, 20, 6, "#1a1a24"));
    g.append(rect(8, 10, 16, 12, "#252532"));
    g.append(rect(5, 12, 3, 10, "#1a1a24"));
    g.append(rect(24, 12, 3, 10, "#1a1a24"));
    // body
    g.append(rect(10, 14, 12, 10, shade(color, -0.25)));
    g.append(rect(11, 15, 10, 8, color));
    // head
    g.append(rect(12, 6, 8, 8, "#f0d0b0"));
    g.append(rect(13, 7, 6, 6, "#f0d0b0"));
    // visor / uniquely tinted hair band (color of the role, not a copied sprite)
    g.append(rect(12, 6, 8, 3, color));
    g.append(rect(13, 9, 6, 2, shade(color, 0.35)));
    return g;
  }

  function shade(hex, amt) {
    const n = hex.replace("#", "");
    const v = parseInt(n.length === 3 ? n.split("").map((c) => c + c).join("") : n, 16);
    let r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
    r = Math.max(0, Math.min(255, Math.round(r + amt * 255)));
    g = Math.max(0, Math.min(255, Math.round(g + amt * 255)));
    b = Math.max(0, Math.min(255, Math.round(b + amt * 255)));
    return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
  }

  function prefersReduce() {
    return !!(w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function desk(x, y, agent, onOpen) {
    const st = agent.status || "active";
    const scr = st === "active" ? agent.color : st === "paused" ? "#8e8e93" : "#ff453a";
    const g = el("g", {
      class: "officeg",
      tabindex: "0",
      role: "button",
      "aria-label": (agent.nick || agent.name) + " · " + (agent.statusLabel || st),
      transform: "translate(" + x + " " + y + ")",
      onclick: () => onOpen && onOpen(agent.name),
      onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen && onOpen(agent.name); } }
    });
    // desk top
    g.append(rect(0, 28, 88, 10, "#2c2a3a"));
    g.append(rect(2, 26, 84, 3, "#3a3850"));
    // two monitors
    g.append(rect(8, 8, 28, 20, "#0b0b12"));
    g.append(rect(10, 10, 24, 15, "#12121c"));
    g.append(rect(12, 12, 20, 10, scr, { class: st === "active" ? "scanline" : "", opacity: st === "active" ? "0.95" : "0.35" }));
    g.append(rect(48, 6, 32, 22, "#0b0b12"));
    g.append(rect(50, 8, 28, 17, "#12121c"));
    g.append(rect(52, 10, 24, 12, shade(scr, -0.3), { opacity: st === "stalled" ? "0.4" : "0.85" }));
    // name plate
    g.append(rect(18, 36, 52, 9, "#16141f"));
    const lab = el("text", { x: 44, y: 43, fill: agent.color, "font-size": "7", "font-weight": "700", "font-family": "ui-monospace,monospace", "text-anchor": "middle" }, [agent.nick || agent.name]);
    g.append(lab);
    const ch = character(agent.color, st);
    ch.setAttribute("transform", "translate(28 28)");
    g.append(ch);
    // status lamp
    g.append(circ(80, 22, 3, st === "active" ? "#00d35a" : st === "paused" ? "#ff9f0a" : "#ff453a"));
    return g;
  }

  function plant(x, y) {
    const g = el("g", { transform: "translate(" + x + " " + y + ")" });
    g.append(rect(6, 22, 12, 10, "#3a2a1a"));
    g.append(rect(8, 20, 8, 4, "#4a3824"));
    g.append(rect(10, 6, 4, 16, "#1d6b3a"));
    g.append(rect(6, 10, 4, 6, "#228044"));
    g.append(rect(14, 8, 5, 7, "#2a9a52"));
    return g;
  }

  function office(agents, banner, onOpen) {
    const svg = el("svg", { viewBox: "0 0 360 228", role: "img", "aria-label": banner || "Oficina del desk" });
    svg.append(rect(0, 0, 360, 228, "#12101c"));
    // tile floor
    for (let y = 36; y < 228; y += 12)
      for (let x = 0; x < 360; x += 12)
        svg.append(rect(x, y, 12, 12, ((x + y) / 12) % 2 === 0 ? "#191628" : "#151222"));
    // neon trim
    svg.append(rect(0, 0, 360, 4, "#7a3cff"));
    svg.append(rect(0, 224, 360, 4, "#7a3cff"));
    svg.append(rect(0, 28, 360, 2, "#3d5cff"));
    // wall screen
    svg.append(rect(110, 8, 140, 22, "#0b0b14"));
    svg.append(el("text", { x: 180, y: 22, fill: "#d8d4ff", "font-size": "8", "font-weight": "700", "font-family": "ui-monospace,monospace", "text-anchor": "middle" }, [banner || "PAPER"]));
    const spots = [[28, 48], [200, 48], [28, 112], [200, 112], [114, 176]];
    (agents || []).slice(0, 5).forEach((a, i) => {
      const [x, y] = spots[i];
      svg.append(desk(x, y, a, onOpen));
    });
    svg.append(plant(8, 168));
    svg.append(plant(328, 168));
    return svg;
  }

  function ring(agents, center, onOpen) {
    const svg = el("svg", { viewBox: "0 0 360 220", role: "img", "aria-label": "Anillo de agentes" });
    svg.append(rect(0, 0, 360, 220, "#12101c"));
    const cx = 180, cy = 112, rx = 118, ry = 68, n = Math.max(1, (agents || []).length);
    // faint orbit
    svg.append(el("ellipse", { cx, cy, rx, ry, fill: "none", stroke: "rgba(140,120,255,.35)", "stroke-width": 2 }));
    svg.append(el("ellipse", { cx, cy, rx: rx - 18, ry: ry - 12, fill: "none", stroke: "rgba(61,92,255,.2)", "stroke-width": 1 }));
    // short chords, not a 1600-strand hairball
    (agents || []).forEach((a, i) => {
      const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      const a1 = -Math.PI / 2 + ((i + 1) % n * 2 * Math.PI) / n;
      const x0 = cx + Math.cos(a0) * rx, y0 = cy + Math.sin(a0) * ry;
      const x1 = cx + Math.cos(a1) * rx, y1 = cy + Math.sin(a1) * ry;
      svg.append(el("line", { x1: x0, y1: y0, x2: x1, y2: y1, stroke: a.color, "stroke-opacity": "0.35", "stroke-width": "1.5" }));
    });
    // center
    svg.append(circ(cx, cy, 34, "#1a1730", { stroke: "rgba(200,190,255,.35)", "stroke-width": 2 }));
    svg.append(el("text", { x: cx, y: cy - 4, fill: "#fff", "font-size": "11", "font-weight": "700", "text-anchor": "middle", "font-family": "ui-monospace,monospace" }, [center && center.title || "DESK"]));
    svg.append(el("text", { x: cx, y: cy + 12, fill: "#8e8e93", "font-size": "8", "text-anchor": "middle", "font-family": "ui-monospace,monospace" }, [center && center.sub || ""]));
    (agents || []).forEach((a, i) => {
      const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      const x = cx + Math.cos(ang) * rx, y = cy + Math.sin(ang) * ry;
      const st = a.status || "active";
      const g = el("g", {
        class: "officeg",
        tabindex: "0",
        role: "button",
        "aria-label": (a.nick || a.name) + " · " + (a.statusLabel || st),
        transform: "translate(" + x + " " + y + ")",
        onclick: () => onOpen && onOpen(a.name),
        onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen && onOpen(a.name); } }
      });
      g.append(circ(0, 0, 16, "#1c1a2a", { stroke: a.color, "stroke-width": 2.5 }));
      g.append(circ(0, 0, 7, a.color, { class: st === "active" && !prefersReduce() ? "scanline" : "", opacity: st === "stalled" ? "0.4" : "1" }));
      const lamp = st === "active" ? "#00d35a" : st === "paused" ? "#ff9f0a" : "#ff453a";
      g.append(circ(11, -11, 3.5, lamp));
      g.append(el("text", { x: 0, y: 28, fill: a.color, "font-size": "8", "font-weight": "700", "text-anchor": "middle", "font-family": "ui-monospace,monospace" }, [a.nick || a.name]));
      svg.append(g);
    });
    return svg;
  }

  w.DeskArt = { office, ring };
})(window);
