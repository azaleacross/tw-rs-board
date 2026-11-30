/* RS 看板的條件篩選、我的清單、欄位選擇、CSV 下載、橫向捲軸（2026-11-30）。
   線上版（index.html）與私人工作台的 /board 共用這一個檔（工作台從 /static/rs/rsfilter.js 讀同一個檔）。
   只處理畫面狀態；資料欄位見 apps/rs_board/extras.py。 */
(function () {
  "use strict";
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
  const has = v => v !== null && v !== undefined && !(typeof v === "number" && isNaN(v));
  const ge = (v, x) => has(v) && v >= x;

  // ---------- 條件（每一個都是 AND；同一列只能選一個值） ----------
  const GROUPS = [
    {g: "新高", items: [
      {k: "hl", t: "今天創 N 日新高", opts: [20, 60, 120, 250], lab: v => `${v} 日`, test: (r, v) => ge(r.hl, v)},
      {k: "nd", t: "近 N 天內曾創 250 日新高", opts: [5, 10, 20, 60], lab: v => `${v} 天`,
       test: (r, v) => has(r.nh_days) && r.nh_days <= v - 1},
      {k: "dh", t: "距一年高點不超過", opts: [3, 5, 10, 20], lab: v => `${v}%`, test: (r, v) => has(r.dist_hi) && r.dist_hi >= -v},
    ]},
    {g: "RS", items: [
      {k: "rs", t: "短 RS ≥", opts: [60, 70, 80, 90], test: (r, v) => ge(r.rs_s, v)},
      {k: "rq", t: "季 RS ≥", opts: [60, 70, 80, 90], test: (r, v) => ge(r.rs_q, v)},
      {k: "ry", t: "年 RS ≥", opts: [60, 70, 80, 90], test: (r, v) => ge(r.rs_y, v)},
      {k: "ps", t: "短 RS 在範圍內前", opts: [10, 20, 30, 50], lab: v => `${v}%`, test: (r, v) => ge(r.p_rs_s, 1 - v / 100 - 1e-9),
       d: "範圍：20 日均額 ≥ 0.5 億且收盤 ≥ 10 元"},
      {k: "pq", t: "季 RS 在範圍內前", opts: [10, 20, 30, 50], lab: v => `${v}%`, test: (r, v) => ge(r.p_rs_q, 1 - v / 100 - 1e-9),
       d: "範圍：20 日均額 ≥ 0.5 億且收盤 ≥ 10 元"},
    ]},
    {g: "R²", items: [10, 20, 60, 120].map(n => ({k: "r" + n, t: `R² ${n} ≥`, opts: [0.5, 0.7, 0.8], test: (r, v) => ge(r["r2_" + n], v)}))},
    {g: "營收", items: [
      {k: "yy", t: "營收年增 >", opts: [0, 20, 30, 50], lab: v => `${v}%`, test: (r, v) => has(r.rev_yoy) && r.rev_yoy > v},
      {k: "rh", t: "營收創 12 個月新高", opts: [1], lab: () => "是", test: r => r.rev_hi12 === true},
      {k: "ro", t: "S1 營收條件", opts: [1], lab: () => "符合", test: r => r.rev_ok === true,
       d: "最新可用月營收年增 > 30% 且是 12 個月新高；可用日 = max（次月 10 日, 公布日）"},
    ]},
  ];
  const ITEMS = Object.fromEntries(GROUPS.flatMap(g => g.items).map(x => [x.k, x]));
  const cf = {};                       // 目前的條件 {k: 值}

  function test(r){ for (const k in cf) { if (!ITEMS[k].test(r, cf[k])) return false; } return true; }
  const count = () => Object.keys(cf).length;
  function clear(){ for (const k in cf) delete cf[k]; }
  // 網址：c=hl:250,nd:20
  function readHash(h){
    clear();
    (h.get("c") || "").split(",").forEach(p => {
      const [k, v] = p.split(":"); const it = ITEMS[k]; const n = parseFloat(v);
      if (it && it.opts.includes(n)) cf[k] = n;
    });
  }
  function writeHash(h){
    const s = Object.keys(ITEMS).filter(k => k in cf).map(k => `${k}:${cf[k]}`).join(",");
    if (s) h.set("c", s);
  }
  const lab = (it, v) => it.lab ? it.lab(v) : String(v);
  function summary(){
    return Object.keys(ITEMS).filter(k => k in cf).map(k => `${ITEMS[k].t.replace(/[ ≥>]+$/, "")} ${lab(ITEMS[k], cf[k])}`);
  }

  // ---------- 我的清單（localStorage，壞了就略過） ----------
  const LKEY = "rs-mylists";
  function lists(){ try { const a = JSON.parse(localStorage.getItem(LKEY) || "[]"); return Array.isArray(a) ? a.filter(x => x && x.n && typeof x.h === "string") : []; } catch (e) { return []; } }
  function saveLists(a){ try { localStorage.setItem(LKEY, JSON.stringify(a)); return true; } catch (e) { return false; } }

  // ---------- 面板 ----------
  let H = null;     // host：{panel, btn, onChange, hashString, loadHash, renderTabs}
  function renderPanel(){
    if (!H) return;
    const n = count();
    H.btn.innerHTML = `條件${n ? `<span class="cbadge">${n}</span>` : ""}`;
    H.btn.setAttribute("aria-expanded", H.panel.hidden ? "false" : "true");
    if (H.panel.hidden) return;
    const my = lists();
    H.panel.innerHTML = GROUPS.map(g => `<div class="cgrp"><div class="cgh">${esc(g.g)}</div><div class="citems">${g.items.map(it => `
      <div class="crow"><span class="ct"${it.d ? ` title="${esc(it.d)}"` : ""}>${esc(it.t)}${it.d ? ' <span class="mut">ⓘ</span>' : ""}</span>
        <span class="copts">${it.opts.map(v => `<button type="button" class="copt${cf[it.k] === v ? " on" : ""}" data-ck="${it.k}" data-cv="${v}" aria-pressed="${cf[it.k] === v}">${esc(lab(it, v))}</button>`).join("")}</span></div>`).join("")}</div></div>`).join("")
      + `<div class="cfoot">
          <button type="button" class="cact" data-cact="clear"${n ? "" : " disabled"}>清除全部條件</button>
          <button type="button" class="cact" data-cact="save">存成我的清單</button>
          <button type="button" class="cact" data-cact="close">收起</button>
          <span class="mut cnote">條件都要同時符合；市場、產業、均額、搜尋也一起算。網址會記住目前的條件，可以加書籤或傳給別人。</span>
        </div>`
      + (my.length ? `<div class="cmine"><span class="mut">我的清單（只存在這台裝置的瀏覽器）：</span>${my.map((x, i) =>
          `<span class="mchip"><button type="button" data-mine="${i}">${esc(x.n)}</button><button type="button" class="mdel" data-mdel="${i}" aria-label="刪除 ${esc(x.n)}">×</button></span>`).join("")}</div>` : "");
  }
  function init(host){
    H = host;
    H.panel.hidden = true;
    H.btn.addEventListener("click", () => { H.panel.hidden = !H.panel.hidden; renderPanel(); });
    H.panel.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.ck) {
        const k = b.dataset.ck, v = parseFloat(b.dataset.cv);
        if (cf[k] === v) delete cf[k]; else cf[k] = v;
        renderPanel(); H.onChange();
      } else if (b.dataset.cact === "close") { H.panel.hidden = true; renderPanel(); H.btn.scrollIntoView({block: "nearest"}); }
      else if (b.dataset.cact === "clear") { clear(); renderPanel(); H.onChange(); }
      else if (b.dataset.cact === "save") {
        const name = (prompt("清單名稱（存在這台裝置的瀏覽器）", summary().join("＋").slice(0, 30) || "我的清單") || "").trim().slice(0, 30);
        if (!name) return;
        const a = lists().filter(x => x.n !== name); a.push({n: name, h: H.hashString()});
        if (!saveLists(a)) alert("這個瀏覽器不能存（可能是私密瀏覽）；可以改用書籤記住網址。");
        renderPanel(); H.renderTabs();
      } else if (b.dataset.mine != null) { const x = lists()[+b.dataset.mine]; if (x) H.loadHash(x.h); }
      else if (b.dataset.mdel != null) {
        const a = lists(); const x = a[+b.dataset.mdel];
        if (x && confirm(`刪除「${x.n}」？`)) { a.splice(+b.dataset.mdel, 1); saveLists(a); renderPanel(); H.renderTabs(); }
      }
    });
  }
  // 分頁列後面的「我的清單」按鈕
  const mineTabs = () => lists().map((x, i) => `<button class="tab mine" type="button" data-mine="${i}" title="我的清單：${esc(x.n)}">☆ ${esc(x.n)}</button>`).join("");
  const mineHash = i => (lists()[i] || {}).h;

  // ---------- 欄位選擇（localStorage） ----------
  function colPicker(btn, box, key, cols, onChange){
    let hid = new Set();
    try { (JSON.parse(localStorage.getItem(key) || "[]") || []).forEach(k => hid.add(k)); } catch (e) {}
    const save = () => { try { localStorage.setItem(key, JSON.stringify([...hid])); } catch (e) {} };
    const paint = () => {
      box.innerHTML = `<div class="colgrid">${cols.filter(c => !c.fixed).map(c => `<label><input type="checkbox" data-col="${c.k}"${hid.has(c.k) ? "" : " checked"}> ${esc(c.lt || c.t)}</label>`).join("")}</div>
        <div class="cfoot"><button type="button" class="cact" data-colall="1">全部顯示</button><span class="mut cnote">只存在這台裝置的瀏覽器。「股票」欄一定顯示。</span></div>`;
    };
    box.hidden = true;
    btn.addEventListener("click", () => { box.hidden = !box.hidden; btn.setAttribute("aria-expanded", !box.hidden); if (!box.hidden) paint(); });
    box.addEventListener("change", e => { const k = e.target.dataset.col; if (!k) return; e.target.checked ? hid.delete(k) : hid.add(k); save(); onChange(); });
    box.addEventListener("click", e => { if (e.target.dataset.colall) { hid = new Set(); save(); paint(); onChange(); } });
    return {visible: c => c.fixed || !hid.has(c.k), hidden: () => hid.size};
  }

  // ---------- CSV ----------
  function csv(rows, cols, name){
    const q = v => { if (!has(v)) return ""; const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [cols.map(c => q(c.t)).join(",")].concat(rows.map(r => cols.map(c => q(c.v(r))).join(",")));
    const blob = new Blob(["﻿" + lines.join("\r\n")], {type: "text/csv;charset=utf-8"});
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ---------- 橫向捲軸：表格上方一條同步的捲軸＋左右按鈕（Mac 觸控板會把原生捲軸藏起來） ----------
  function hscroll(o){
    const {scroll, row, bar, inner, left, right} = o;
    const hint = row.querySelector(".hint");
    const ends = () => {
      left.disabled = scroll.scrollLeft <= 0;
      right.disabled = scroll.scrollLeft + scroll.clientWidth >= scroll.scrollWidth - 1;
      if (hint) hint.style.visibility = right.disabled ? "hidden" : "";
    };
    const sync = () => {
      const need = scroll.scrollWidth > scroll.clientWidth + 1;
      row.hidden = !need;
      // 上方捲軸比表格窄（兩邊有按鈕）：內層寬度讓兩邊能捲的距離一樣，scrollLeft 才能一對一
      inner.style.width = (scroll.scrollWidth - scroll.clientWidth + bar.clientWidth) + "px";
      bar.scrollLeft = scroll.scrollLeft;
      ends();
    };
    bar.addEventListener("scroll", () => { if (Math.abs(scroll.scrollLeft - bar.scrollLeft) > 1) scroll.scrollLeft = bar.scrollLeft; });
    scroll.addEventListener("scroll", () => {
      if (Math.abs(scroll.scrollLeft - bar.scrollLeft) > 1) bar.scrollLeft = scroll.scrollLeft;
      ends();
    });
    const step = d => scroll.scrollBy({left: d * Math.max(scroll.clientWidth * 0.6, 240), behavior: "smooth"});
    left.addEventListener("click", () => step(-1));
    right.addEventListener("click", () => step(1));
    if (window.ResizeObserver) { const ro = new ResizeObserver(sync); ro.observe(scroll); if (scroll.firstElementChild) ro.observe(scroll.firstElementChild); }
    addEventListener("resize", sync);
    return sync;
  }

  window.RSF = {GROUPS, ITEMS, cf, test, count, clear, readHash, writeHash, summary, init, renderPanel, mineTabs, mineHash, colPicker, csv, hscroll};
})();
