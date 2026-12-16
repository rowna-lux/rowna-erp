/* 메뉴: 분석 › 상세 안내 대조 (대표님 요청 2026-12-16, 자동화 아이디어 12-16 4번)
   몰별 실제 설정값(배송비·반품비·교환비·출고일)을 한 번 입력해 두면,
   상세 안내 문구에서 금액·일수를 뽑아 다른 곳을 빨간색으로 표시. 몰 사이트는 접속하지 않음. */
(function () {
"use strict";
var ERP = window.ERP, U = ERP.U, S = ERP.S, esc = U.esc, num = U.num;
var KEY = "policy_check";
var F = [
  { k: "ship", l: "배송비(원)", re: /배송비[^\d\n]{0,12}?([\d,]+)\s*원/, free: /무료\s*배송|배송비[^\n]{0,8}무료/, skip: /반품|교환|편도|왕복|환불/ },
  { k: "ret", l: "반품비 편도(원)", re: /반품[^\d\n]{0,20}?([\d,]+)\s*원/ },
  { k: "exch", l: "교환비 왕복(원)", re: /교환[^\d\n]{0,20}?([\d,]+)\s*원/ },
  { k: "days", l: "출고 소요일(최대)", re: /(?:출고|발송|배송)[^\n]{0,20}?(\d+)\s*(?:[~\-]\s*(\d+)\s*)?(?:영업)?\s*일/, re2: /(\d+)\s*(?:[~\-]\s*(\d+)\s*)?(?:영업)?\s*일[^\n]{0,12}?(?:출고|발송)/ }
];
function cfg() { var c = S.SET[KEY] || {}; return { plats: c.plats || {}, texts: c.texts || {} }; }

/* 문구에서 값 뽑기 — 근거 문장(원문 그대로)도 함께 반환 */
function extract(text) {
  var o = {};
  var sent = (text || "").split(/[.\n。!]+/);
  F.forEach(function (f) {
    var m = null, free = null;
    sent.some(function (t) {
      if (f.skip && f.skip.test(t)) return false;
      m = t.match(f.re) || (f.re2 && t.match(f.re2)); if (m) return true;
      if (!free && f.free && f.free.test(t)) free = t.match(f.free)[0];
      return false;
    });
    if (!m && free) { o[f.k] = { v: 0, src: free }; return; }
    if (!m) return;
    o[f.k] = { v: f.k === "days" ? num(m[2] || m[1]) : num(String(m[1]).replace(/,/g, "")), src: m[0] };
  });
  return o;
}

function check() {
  var c = cfg(), rows = [];
  S.PLATS.forEach(function (p) {
    var set = c.plats[p.id] || {}, text = (c.texts[p.id] || "").trim() || (c.texts.common || ""), ex = extract(text);
    var cells = F.map(function (f) {
      var sv = set[f.k], e = ex[f.k];
      if (sv === undefined || sv === "" || sv === null) return { st: "noset", e: e };
      if (!e) return { st: "notext", sv: num(sv) };
      return { st: num(sv) === e.v ? "ok" : "bad", sv: num(sv), e: e };
    });
    rows.push({ p: p, cells: cells, own: !!(c.texts[p.id] || "").trim() });
  });
  return rows;
}

function render() {
  var c = cfg(), rows = check(), w = ERP.canWrite("app_settings") || (S.profile && S.profile.role === "owner");
  var bad = 0, miss = 0; rows.forEach(function (r) { r.cells.forEach(function (x) { if (x.st === "bad") bad++; if (x.st === "notext") miss++; }); });
  var h = '<div class="head"><div><h1>상세 안내 대조</h1><p>상세의 배송비·반품비·교환비·출고일 문구 ↔ 몰 실제 설정값 · 다르면 빨강</p></div></div>';
  h += '<div class="tiles">' + ERP.tile("불일치", bad + "건", "고쳐야 할 곳", bad ? "" : "hl") + ERP.tile("문구에서 못 찾음", miss + "건", "문구에 해당 내용이 없거나 표현이 달라요") + "</div>";

  h += '<div class="panel"><h2>대조 결과</h2><div class="tbl-wrap"><table class="tbl"><thead><tr><th>몰</th>' + F.map(function (f) { return '<th class="r">' + f.l + "</th>"; }).join("") + "</tr></thead><tbody>" +
    rows.map(function (r) {
      return "<tr><td>" + esc(r.p.name) + (r.own ? ' <small class="muted">몰 전용 문구</small>' : "") + "</td>" + r.cells.map(function (x) {
        if (x.st === "noset") return '<td class="r muted">설정값 미입력' + (x.e ? "<small>문구: " + U.num(x.e.v).toLocaleString() + "</small>" : "") + "</td>";
        if (x.st === "notext") return '<td class="r hl">설정 ' + x.sv.toLocaleString() + "<small>문구에서 못 찾음</small></td>";
        return '<td class="r num ' + (x.st === "bad" ? "neg" : "") + '"><b>' + (x.st === "bad" ? "✗ " : "✓ ") + "</b>설정 " + x.sv.toLocaleString() + " / 문구 " + x.e.v.toLocaleString() + '<small title="' + esc(x.e.src) + '">“' + esc(x.e.src.slice(0, 30)) + "”</small></td>";
      }).join("") + "</tr>";
    }).join("") + "</tbody></table></div>" +
    '<p class="note">작은 글씨 “ ”는 문구 원문에서 찾은 부분이에요. 표현이 달라 못 찾은 칸은 노란색 — 문구를 직접 확인해 주세요.</p></div>';

  h += '<div class="panel"><h2>① 몰별 실제 설정값</h2><p class="note">각 몰 판매자센터의 배송·반품 설정을 보고 한 번만 입력하세요. 바뀌면 여기만 고치면 돼요.</p><div class="tbl-wrap"><table class="tbl"><thead><tr><th>몰</th>' + F.map(function (f) { return "<th>" + f.l + "</th>"; }).join("") + "</tr></thead><tbody>" +
    S.PLATS.map(function (p) {
      var s = c.plats[p.id] || {};
      return "<tr><td>" + esc(p.name) + "</td>" + F.map(function (f) { return '<td><input class="ctl num" style="width:100px" inputmode="numeric" data-pc="' + esc(p.id) + '" data-k="' + f.k + '" value="' + esc(s[f.k] == null ? "" : s[f.k]) + '"' + (w ? "" : " disabled") + "></td>"; }).join("") + "</tr>";
    }).join("") + "</tbody></table></div></div>";

  h += '<div class="panel"><h2>② 상세 안내 문구</h2><p class="note">상세 맨 아래 공통 안내 문구를 그대로 붙여 넣으세요. 몰마다 문구가 다르면 아래 몰 칸에 따로 넣으면 그 몰은 그 문구로 대조해요.</p>' +
    '<label><b>공통 문구 (모든 몰)</b><textarea class="ctl" rows="6" style="width:100%" data-pt="common"' + (w ? "" : " disabled") + ">" + esc(c.texts.common || "") + "</textarea></label>" +
    "<details><summary>몰 전용 문구 (선택)</summary>" + S.PLATS.map(function (p) { return '<label><b>' + esc(p.name) + '</b><textarea class="ctl" rows="3" style="width:100%" data-pt="' + esc(p.id) + '"' + (w ? "" : " disabled") + ">" + esc(c.texts[p.id] || "") + "</textarea></label>"; }).join("") + "</details>" +
    (w ? '<p><button class="btn pri" data-act="pcSave">저장하고 다시 대조</button></p>' : "") + "</div>";
  return h;
}

ERP.acts.pcSave = async function () {
  var root = document, c = cfg(), plats = JSON.parse(JSON.stringify(c.plats)), texts = {};
  root.querySelectorAll("[data-pc]").forEach(function (el) { var p = el.dataset.pc; plats[p] = plats[p] || {}; plats[p][el.dataset.k] = el.value.trim() === "" ? null : num(el.value.replace(/,/g, "")); });
  root.querySelectorAll("[data-pt]").forEach(function (el) { if (el.value.trim()) texts[el.dataset.pt] = el.value; });
  await ERP.saveSetting(KEY, { plats: plats, texts: texts, updatedAt: new Date().toISOString() });
  ERP.render();
};
ERP.policyCheck = check; /* 아침 보고 등에서 재사용 */
ERP.page({ id: "policy-check", title: "상세 안내 대조", wide: true, roles: ["owner", "accountant"], render: render });
})();
