/* 메뉴: 일별 마진 — 하루하루 매출·원가·마진 금액 */
(function () {
"use strict";
var ERP = window.ERP, U = ERP.U, C = ERP.C, S = ERP.S, won = U.won, pct = U.pct;
function agg(fn) { var sales = ERP.list("sales").filter(function (s) { return +s.salePrice > 0; }); return C.aggregate(sales, ERP.list("returns"), ERP.plat, S.retBySale, fn); }
var DOW = ["일", "월", "화", "수", "목", "금", "토"];
function render() {
  var m = ERP.view.month, y = +m.slice(0, 4), mo = +m.slice(5), last = new Date(y, mo, 0).getDate();
  var today = new Date(), tk = today.getFullYear() + "-" + U.p2(today.getMonth() + 1) + "-" + U.p2(today.getDate());
  var days = [], T = { n: 0, rev: 0, settled: 0, cost: 0, retLoss: 0, margin: 0, marginRev: 0, net: 0, noCost: 0 }, max = 1, act = 0;
  for (var d = 1; d <= last; d++) {
    var dk = m + "-" + U.p2(d);
    if (dk > tk) break;
    var a = agg(function (x) { return x === dk; });
    var net = a.net || 0;
    days.push({ d: d, dk: dk, a: a, net: net, dow: new Date(y, mo - 1, d).getDay() });
    for (var k in T) T[k] += a[k] || 0;
    if (Math.abs(net) > max) max = Math.abs(net);
    if (a.n) act++;
  }
  var zero = ERP.list("sales").filter(function (s) { return (s.date || "").slice(0, 7) === m && !(+s.salePrice > 0); }).length;
  var avg = act ? T.net / act : 0;
  var best = days.slice().sort(function (p, q) { return q.net - p.net; })[0];
  var tiles = '<div class="lux-tiles" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:10px 0">' +
    tile("이번 달 마진 합계", won(T.net), T.net < 0) +
    tile("하루 평균 (주문 있는 날 " + act + "일)", won(Math.round(avg)), avg < 0) +
    tile("오늘 마진", won((days.filter(function (x) { return x.dk === tk; })[0] || { net: 0 }).net), false) +
    tile("최고의 날", best && best.a.n ? best.d + "일 · " + won(best.net) : "-", false) + "</div>";
  var rows = days.slice().reverse().map(function (x) {
    var a = x.a, w = Math.round(Math.abs(x.net) / max * 100), neg = x.net < 0;
    return '<tr class="click' + (x.dk === tk ? " today" : "") + '" data-go="sales:month=' + m + '&saleFilter=all" tabindex="0"><td>' + x.d + "일 <small class=\"muted\">(" + DOW[x.dow] + ")</small></td>" +
      '<td class="r num">' + (a.n || 0) + '</td><td class="r num">' + won(a.rev || 0) + '</td><td class="r num">' + won(a.settled || 0) + '</td><td class="r num">' + won(a.cost || 0) + '</td><td class="r num">' + won(a.retLoss || 0) + "</td>" +
      '<td class="r num ' + (neg ? "neg" : "") + '"><b>' + won(x.net) + '</b></td><td class="r num">' + pct(a.marginRev ? a.margin / a.marginRev : 0) + '</td><td class="r num">' + (a.noCost ? '<span class="neg">' + a.noCost + "</span>" : "-") + "</td>" +
      '<td style="min-width:120px"><div style="height:10px;border-radius:5px;width:' + w + '%;background:' + (neg ? "var(--neg,#d33)" : "var(--accent,#3a7)") + '"></div></td></tr>';
  }).join("");
  return '<div class="head"><div><h1>일별 마진</h1><p>하루하루 실제로 남은 금액 · 원가 입력된 주문 기준 (수수료·후정산 광고비·반품손실 반영)</p></div>' + ERP.monthBar() + "</div>" + tiles +
    '<div class="table-wrap"><table style="min-width:900px"><thead><tr><th>날짜</th><th class="r">주문</th><th class="r">매출</th><th class="r">정산액</th><th class="r">원가</th><th class="r">반품손실</th><th class="r">마진 금액</th><th class="r">마진율</th><th class="r">원가 미입력</th><th></th></tr></thead><tbody>' +
    rows + '<tr class="sum"><td>' + mo + '월 합계</td><td class="r num">' + T.n + '</td><td class="r num">' + won(T.rev) + '</td><td class="r num">' + won(T.settled) + '</td><td class="r num">' + won(T.cost) + '</td><td class="r num">' + won(T.retLoss) + '</td><td class="r num"><b>' + won(T.net) + '</b></td><td class="r num">' + pct(T.marginRev ? T.margin / T.marginRev : 0) + '</td><td class="r num">' + T.noCost + "</td><td></td></tr></tbody></table></div>" +
    '<p class="note">마진 금액은 \'기간 리포트\'의 순이익과 같은 계산입니다. 원가 미입력 주문은 마진에서 빠지니, 빨간 숫자가 있는 날은 매출 메뉴에서 원가를 넣어 주세요. 크림 보판 수익은 \'크림 보판 수익\' 메뉴에 따로 있습니다.' + (zero ? ' <b class="neg">판매가 0원(미확정)인 주문 ' + zero + '건은 계산에서 뺐습니다.</b>' : '') + '</p>';
}
function tile(label, val, neg) { return '<div class="panel" style="padding:12px"><small class="muted">' + label + '</small><div class="num' + (neg ? " neg" : "") + '" style="font-size:20px;font-weight:700;margin-top:4px">' + val + "</div></div>"; }
ERP.page({ id: "daily-margin", title: "일별 마진", roles: ["owner", "accountant"], render: render });
})();
