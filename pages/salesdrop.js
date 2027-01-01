/* 메뉴: 분석 › 매출 급감 진단 (대표님 요청 2026-12-16, 자동화 아이디어 12-16 3번)
   주문이 직전 7일 평균의 50% 이하로 떨어진 날을 찾아 '의심 원인 1개 + 확인할 상품 5개'를 보여 줌.
   ERP에 없는 데이터(사방넷 품절 전환·몰 전송 실패·광고비)는 '데이터 없음'으로만 표시 — 추정하지 않음. */
(function () {
"use strict";
var ERP = window.ERP, U = ERP.U, esc = U.esc, won = U.won, num = U.num, v = ERP.view;
var DAYS = 60, BASE = 7, RATIO = 0.5, MIN_BASE = 3, LOOK = 28;
var DOW = ["일", "월", "화", "수", "목", "금", "토"];

function dk(d) { return d.getFullYear() + "-" + U.p2(d.getMonth() + 1) + "-" + U.p2(d.getDate()); }
function addD(k, n) { var d = new Date(k + "T00:00:00"); d.setDate(d.getDate() + n); return dk(d); }
function keyOf(s) { return (s.itemCode || s.productName || "").trim() || s.id; }
function retDay(r) { return ((r.dates && (r.dates["접수"] || r.dates["회수중"] || r.dates["완료"])) || r.date || r.returnDate || "").slice(0, 10); }

function build() {
  var today = dk(new Date()), start = addD(today, -(DAYS + BASE + LOOK));
  var sales = ERP.list("sales").filter(function (s) { return s.date && s.date >= start && s.date <= today && num(s.salePrice) > 0 && !ERP.excluded(s); });
  var byDay = {}, byDayPlat = {};
  sales.forEach(function (s) {
    var d = s.date.slice(0, 10), p = s.platformId || "";
    byDay[d] = (byDay[d] || 0) + 1;
    (byDayPlat[d] = byDayPlat[d] || {})[p] = (byDayPlat[d][p] || 0) + 1;
  });
  var retByDay = {};
  ERP.list("returns").forEach(function (r) { var d = retDay(r); if (d && d >= start) retByDay[d] = (retByDay[d] || 0) + 1; });
  var prices = ERP.DATA.price_items ? ERP.list("price_items") : [], hasPriceTime = prices.some(function (p) { return p.updatedAt; });

  var out = [];
  for (var i = DAYS - 1; i >= 0; i--) {
    var d = addD(today, -i), n = byDay[d] || 0, base = 0, pb = {}, rb = 0;
    for (var j = 1; j <= BASE; j++) {
      var pd = addD(d, -j); base += byDay[pd] || 0; rb += retByDay[pd] || 0;
      var bp = byDayPlat[pd] || {}; for (var p in bp) pb[p] = (pb[p] || 0) + bp[p];
    }
    base /= BASE; rb /= BASE;
    if (base < MIN_BASE || n > base * RATIO) continue;
    out.push(diagnose(d, n, base, pb, byDayPlat[d] || {}, retByDay[d] || 0, rb, sales, prices, hasPriceTime, d === today));
  }
  return out.reverse();
}

function diagnose(d, n, base, pb, pd, ret, retBase, sales, prices, hasPriceTime, isToday) {
  /* 판로별 감소량 */
  var drops = Object.keys(pb).map(function (p) { var avg = pb[p] / BASE; return { p: p, avg: avg, n: pd[p] || 0, drop: avg - (pd[p] || 0) }; })
    .sort(function (a, b) { return b.drop - a.drop; });
  var totalDrop = Math.max(0.0001, base - n), top = drops[0];
  var causes = [];
  if (top && top.drop / totalDrop >= 0.6 && top.drop >= 1.5)
    causes.push({ s: 3, t: ERP.platName(top.p) + " 주문 급감 (평소 " + top.avg.toFixed(1) + "건 → " + top.n + "건)", a: "그 몰 판매중지·노출 제외·전송 오류 여부 확인", plat: top.p });
  if (ret >= 3 && ret >= retBase * 2)
    causes.push({ s: 2, t: "취소·반품 접수 급증 (" + ret + "건, 평소 " + retBase.toFixed(1) + "건)", a: "취소 사유 확인 — 품절·배송지연이면 매입처 재고 확인" });
  if (hasPriceTime) {
    var pc = prices.filter(function (p) { var u = String(p.updatedAt || "").slice(0, 10); return u && u >= addD(d, -2) && u <= d; }).length;
    if (pc >= 5) causes.push({ s: 1.5, t: "직전 3일 가격표 수정 " + pc + "건", a: "가격 올린 상품이 최저가에서 밀렸는지 확인" });
  }
  var dowN = 0, dowC = 0;
  for (var w = 1; w <= 4; w++) { var wd = addD(d, -7 * w); dowC++; dowN += sales.filter(function (s) { return s.date.slice(0, 10) === wd; }).length; }
  var dowAvg = dowC ? dowN / dowC : 0;
  if (dowAvg && n >= dowAvg * 0.7)
    causes.push({ s: 1, t: DOW[new Date(d + "T00:00:00").getDay()] + "요일은 원래 적음 (최근 4주 같은 요일 평균 " + dowAvg.toFixed(1) + "건)", a: "요일 영향 — 조치 불필요할 수 있음" });
  if (isToday) causes.push({ s: 0.5, t: "오늘 집계 중 — 아직 주문이 다 안 들어왔을 수 있음", a: "내일 아침 다시 확인" });
  if (!causes.length) causes.push({ s: 0, t: "여러 몰에서 고르게 감소 — ERP 데이터로는 원인 특정 불가", a: "사방넷 품절 전환·광고 상태 직접 확인" });
  causes.sort(function (a, b) { return b.s - a.s; });
  var main = causes[0];

  /* 확인할 상품 5개: (의심 몰 기준) 직전 28일 많이 팔렸는데 그날 0건 */
  var from = addD(d, -LOOK), cnt = {}, info = {}, sold = {};
  sales.forEach(function (s) {
    if (main.plat && s.platformId !== main.plat) return;
    var day = s.date.slice(0, 10), k = keyOf(s);
    if (day === d) { sold[k] = 1; return; }
    if (day < from || day >= d) return;
    cnt[k] = (cnt[k] || 0) + 1; info[k] = info[k] || { code: s.itemCode || "", brand: s.brand || "", name: s.productName || "", rev: 0 }; info[k].rev += num(s.salePrice);
  });
  var items = Object.keys(cnt).filter(function (k) { return !sold[k]; }).sort(function (a, b) { return cnt[b] - cnt[a] || info[b].rev - info[a].rev; }).slice(0, 5)
    .map(function (k) { return Object.assign({ n: cnt[k] }, info[k]); });
  return { d: d, n: n, base: base, main: main, causes: causes, drops: drops.slice(0, 3), items: items, hasPriceTime: hasPriceTime };
}

function card(x) {
  var h = '<div class="panel"><h2>' + esc(x.d) + " (" + DOW[new Date(x.d + "T00:00:00").getDay()] + ') · 주문 <b class="neg">' + x.n + "건</b> <small class=\"muted\">직전 7일 평균 " + x.base.toFixed(1) + "건 (" + Math.round(x.n / x.base * 100) + "%)</small></h2>";
  h += '<p><b>의심 원인:</b> ' + esc(x.main.t) + '<br><small class="muted">할 일: ' + esc(x.main.a) + "</small></p>";
  if (x.causes.length > 1) h += '<p class="note">다른 후보: ' + x.causes.slice(1).map(function (c) { return esc(c.t); }).join(" / ") + "</p>";
  h += '<p class="note">판로별 감소: ' + x.drops.map(function (r) { return esc(ERP.platName(r.p)) + " " + r.avg.toFixed(1) + "→" + r.n; }).join(" · ") + "</p>";
  h += '<p class="note">데이터 없음(판단에서 제외): 사방넷 품절 전환 · 몰 전송 실패 · 광고비' + (x.hasPriceTime ? "" : " · 가격 변경 시각") + "</p>";
  h += x.items.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>확인할 상품' + (x.main.plat ? " (" + esc(ERP.platName(x.main.plat)) + ")" : "") + '</th><th class="r">직전 28일 주문</th><th class="r">매출</th></tr></thead><tbody>' +
    x.items.map(function (it) { return "<tr><td>" + esc(it.brand) + " <small>" + esc(it.code) + "</small> " + esc((it.name || "").slice(0, 45)) + '</td><td class="r num">' + it.n + '</td><td class="r num">' + won(it.rev) + "</td></tr>"; }).join("") + "</tbody></table></div>"
    : '<p class="muted">확인할 상품 없음</p>';
  return h + "</div>";
}

function render() {
  var list = build();
  var h = '<div class="head"><div><h1>매출 급감 진단</h1><p>최근 ' + DAYS + "일 중 주문이 직전 7일 평균의 50% 이하로 떨어진 날 · 평균 3건 미만인 날은 오차가 커서 제외 · 반품·취소된 주문 제외</p></div></div>";
  h += '<div class="tiles">' + ERP.tile("급감한 날", list.length + "일", "최근 " + DAYS + "일") + ERP.tile("가장 최근", list[0] ? list[0].d.slice(5) : "-", list[0] ? list[0].main.t.slice(0, 30) : "없음", list[0] ? "" : "hl") + "</div>";
  h += list.length ? list.map(card).join("") : '<div class="panel"><p class="muted">최근 ' + DAYS + "일 동안 급감한 날이 없어요.</p></div>";
  h += '<p class="note">의심 원인은 ERP 데이터로 본 추정이에요. 품절·전송 실패·광고는 ERP에 기록이 없어서 반영되지 않아요.</p>';
  return h;
}
ERP.salesDrop = build; /* 아침 보고 등에서 재사용 */
ERP.page({ id: "sales-drop", title: "매출 급감 진단", wide: true, roles: ["owner", "accountant"], render: render });
})();
