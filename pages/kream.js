/* 메뉴: 크림 › 열무 크림도매 (열무·무우 등 도매처별) — 크림 조회는 전용 확장 ‘로우나 열무 크림도매 도우미’(통로 rownaW)
   도매 리스트 사진을 올리면 ChatGPT로 표를 읽고(크롬 확장 '로우나 크림 도우미'),
   크림 상세페이지를 한 장씩 열어 모델번호를 끝자리까지 확인한 뒤 즉시구매가·최근 체결가·거래량을 채워요.
   크림 가격이 바뀔 때마다 시세 기록(kream_price_log)에 쌓여 추이를 볼 수 있어요. */
(function () {
"use strict";
var ERP = window.ERP, U = ERP.U, S = ERP.S, C = ERP.C, esc = U.esc, won = U.won, pct = U.pct, num = U.num;
var v = ERP.view;
function KB(it) { return ((it && it.extra) || {}).kreamBasis || {}; }   /* 크림 가격 2칸: 보판가(빠른배송·사업자) / 일반가 — 95점 제외 */
function SUP() { return v.kSup || "열무"; }
/* 국내몰(리셀 소싱): 세일 목록을 할인율 높은 순으로 1장 열어 후보를 담고, 크림 시세와 비교 */
var MALLS = { "무신사": { label: "무신사 신발 세일", url: "https://www.musinsa.com/category/103?gf=A&sortCode=DISCOUNT_RATE" } };
function isMall(s) { return !!MALLS[s]; }
function KIND() { return isMall(SUP()) ? "mall" : "whole"; }
function suppliers() { var d = { "열무": 1, "무우": 1 }; Object.keys(MALLS).forEach(function (k) { d[k] = 1; }); ERP.list("kream_wholesale").forEach(function (x) { if (x.supplier) d[x.supplier] = 1; }); return Object.keys(d).filter(function (x) { return (KIND() === "mall") === isMall(x); }); }
var MALL_BRANDS = "나이키,조던,아디다스,뉴발란스,아식스,살로몬,오니츠카타이거,컨버스,반스,푸마,호카,메종 마르지엘라,커먼프로젝트,어그,닥터마틴,알렉산더 맥퀸,발렌시아가,오프화이트";
function mallMin() { return S.SET.kream_mall_min == null ? 30 : num(S.SET.kream_mall_min); }
function mallMax() { return S.SET.kream_mall_max == null ? 30 : num(S.SET.kream_mall_max); }
function mallBrandsStr() { return S.SET.kream_mall_brands == null ? MALL_BRANDS : String(S.SET.kream_mall_brands); }
function mallBrands() { return mallBrandsStr().split(/[,\n]/).map(function (s) { return s.trim(); }).filter(Boolean); }
function mallVat() { return S.SET.kream_mall_vat_deduct == null ? true : !!S.SET.kream_mall_vat_deduct; }   /* 기본: 국내 매입이라 매입세액 공제됨 (대표님 확인 2026-11-10) */
/* 크림 보관판매 보관료: 월 3,000원 (대표님 확인 2026-11-10) × 예상 보관 개월 — 매입가에 더해 계산 */
function storMonths() { return S.SET.kream_storage_months == null ? 1 : num(S.SET.kream_storage_months); }
function storFee() { return 3000 * Math.max(0, storMonths() - 1); }   /* 창고 이용료 3,000원/건, 첫 30일 무료 (크림 정책) */
var DECISIONS = ["검토", "매입", "보류", "제외"];
/* 크림 판매자 등급 수수료 (크림 FAQ, 2026.3.2 적용 · 대표님 제공): 기본 2,500원(프리미엄 20,000원) + 등급 %, 모두 VAT 별도, VAT 포함 최대 30만원 */
var KREAM_LEVELS = { 1: [0.06, 0.03], 2: [0.0585, 0.029], 3: [0.057, 0.028], 4: [0.056, 0.027], 5: [0.055, 0.026] };
function klevel() { return num(S.SET.kream_level) || 1; }
function rate() { return S.SET.kream_level ? KREAM_LEVELS[klevel()][0] : S.SET.kream_fee_rate == null ? 0.06 : Number(S.SET.kream_fee_rate); }
function premRate() { return KREAM_LEVELS[klevel()][1]; }
function cap() { return S.SET.kream_fee_cap == null ? 300000 : num(S.SET.kream_fee_cap); }
function base() { return S.SET.kream_fee_base == null ? 2500 : num(S.SET.kream_fee_base); }
/* 크림 프리미엄 카테고리(샤넬·에르메스 가방, 롤렉스 등 시계): 기본 20,000원 + 3% */
function premium(it) { var t = ((it.brand || "") + " " + (it.name || "")).toUpperCase(); return (/CHANEL|샤넬|HERMES|HERMÈS|에르메스/.test(t) && /백|BAG|토트|숄더|클러치|버킨|켈리|플랩/.test(t)) || /ROLEX|롤렉스|AUDEMARS|오데마|PATEK|파텍|VACHERON|바쉐론/.test(t); }
/* 국내몰 실제 매입가 = 목록 세일가 × (1−등급할인) × (1−쿠폰) × (1−카드 청구할인·적립) — 대표님 등급·카드에 맞춰 설정칸에서 입력 */
function mallDisc(k) { return num(S.SET["kream_mall_" + k]) / 100; }
/* 카드표: 한 줄에 '카드명, 할인·적립 %, 월 한도(원, 0=무제한), 이번 달 이미 쓴 혜택(원)' */
function mallCards() { return String(S.SET.kream_mall_cards || "").split("\n").map(function (l) { var a = l.split(","); return { name: (a[0] || "").trim(), pct: num(a[1]) / 100, limit: num(a[2]), used: num(a[3]) }; }).filter(function (c) { return c.name && c.pct > 0; }); }
var CARD = {};   /* 상품 id → {name, save} : 화면 그릴 때마다 남은 한도 안에서 다시 배정 */
function preCard(it) { return Math.round(num(it.wholesalePrice) * (1 - mallDisc("grade")) * (1 - mallDisc("coupon"))); }
function assignCards(list) {
  CARD = {}; var cards = mallCards(); if (!cards.length) return;
  var left = cards.map(function (c) { return c.limit ? Math.max(0, c.limit - c.used) : Infinity; });
  /* 크림 기준가 대비 마진이 좋은 상품부터 카드 혜택을 배정 */
  list.filter(function (it) { return isMall(it.supplier) && it.decision !== "제외"; }).map(function (it) { var b = preCard(it); return { it: it, b: b, m: num(it.kreamPrice) ? num(it.kreamPrice) / b : 0 }; })
    .sort(function (x, y) { return y.m - x.m; }).forEach(function (x) {
      var best = -1, save = 0; cards.forEach(function (c, i) { var s = Math.min(x.b * c.pct, left[i]); if (s > save) { save = s; best = i; } });
      if (best >= 0) { left[best] -= save; CARD[x.it.id] = { name: cards[best].name, save: Math.round(save) }; }
    });
}
function cost(it) { var w = num(it.wholesalePrice); if (!isMall(it.supplier)) return w; var b = preCard(it); if (mallCards().length) return b - ((CARD[it.id] || {}).save || 0); return Math.round(b * (1 - mallDisc("card"))); }
function calc(it) { var p = premium(it), wh = cost(it); if (isMall(it.supplier) && !mallVat()) wh = wh * 1.1; wh = num(wh) + storFee();   /* kream()은 매입가÷1.1을 빼므로 ×1.1 = 매입가 전액을 원가로 */
  var c = C.kream(it.kreamPrice, wh, p ? premRate() : rate(), cap(), p ? 20000 : base()); if (!c) return c;
  /* 크림은 거래량이 핵심 (대표님 지시 2026-11-16): 이익률이 좋아도 그 사이즈 한 달 거래가 1건 미만이거나 누적 거래 5건 미만이면 '추천'을 '검토'로 낮춤 */
  var k = (it.extra || {}).kream || {}, sp = speed(k); c.vol = sp ? sp.perMonth : 0; c.tc = k.tradeCount || 0;
  c.volGrade = !sp || sp.perMonth < 1 ? "거의 없음" : sp.perMonth < 3 ? "적음" : sp.perMonth < 10 ? "보통" : "많음";
  if (c.verdict === "추천" && (c.vol < 1 || (c.tc && c.tc < 5))) { c.verdict = "검토"; c.thin = true; }
  return c; }
/* 이익률 8%가 나오는 매입가(협상 목표) */
function tgt(it) { var sell = num(it.kreamPrice); if (!sell) return null; var p = premium(it), r = p ? premRate() : rate(), b = p ? 20000 : base(), fee = Math.min(b + sell * r, (cap() || Infinity) / 1.1), w = 1.1 * (sell / 1.1 * 0.92 - fee * 1.1) - storFee(); return w > 0 ? Math.floor(w / 1000) * 1000 : null; }
/* 예산(MOQ) 안 추천 조합: 이익률 × 거래량 가중(월 3건 미만이면 깎음) 순서로, 한 달 판매량(추천 수량)만큼 담음 */
function pscore(x) { return x.c.rate * Math.min(1, (x.c.vol || 0) / 3 + 0.2); }
function budgetPick(rows, budget) {
  var cand = [], pick = { qty: 0, whole: 0, real: 0, lines: [] };
  rows.forEach(function (it) { var c = calc(it), rq = recQty(it, c); if (rq && c && c.real > 0) cand.push({ it: it, c: c, rq: rq }); });
  cand.sort(function (a, b) { return pscore(b) - pscore(a); }).forEach(function (x) { var price = cost(x.it), n = Math.min(x.rq, Math.floor((budget - pick.whole) / price)); if (n > 0) { pick.qty += n; pick.whole += n * price; pick.real += n * x.c.real; pick.lines.push({ it: x.it, n: n, real: x.c.real, c: x.c }); } });
  return pick;
}
/* 휴대폰용 카드 목록 (900px 이하에서 표 대신 보임) */
function kcards(list, w) {
  return '<div class="kcards">' + list.map(function (it) {
    var c = calc(it), b = KB(it), k = (it.extra || {}).kream || {}, rq = recQty(it, c), on = it.decision === "매입";
    var img = k.img && !/og-image/.test(k.img) ? '<img src="' + esc(String(k.img).split("?")[0] + "?type=m_webp") + '" referrerpolicy="no-referrer" alt="" loading="lazy">' : '<span class="kc-noimg"></span>';
    var warn = b.trade && (b.fast || b.normal) > b.trade * 1.08 ? '<span class="pill p-warn">입찰이 체결가보다 ' + Math.round(((b.fast || b.normal) / b.trade - 1) * 100) + "%↑</span>" : "";
    return '<div class="kc' + (it.decision === "제외" ? " off" : "") + (on ? " on" : "") + '"><div class="kc-top">' +
      (w ? '<label class="kc-ck"><input type="checkbox" data-ck="' + esc(it.id) + '" aria-label="견적서에 넣기"' + (on ? " checked" : "") + "></label>" : "") + img +
      '<div class="kc-name"><b>' + esc(it.brand || "") + "</b> " + esc(it.name || "") + '<small>' + esc(it.sku || "") + " · " + esc(it.size || "F") + " × " + num(it.qty) + "</small></div>" + vpill(c) + "</div>" +
      '<div class="kc-grid"><span>도매가</span><b>' + won(cost(it)) + '</b><span>기준가</span><b>' + (it.kreamPrice ? won(it.kreamPrice) : "–") + "</b>" +
      '<span>보판 / 일반 / 체결</span><b>' + won(b.fast || 0) + " / " + won(b.normal || 0) + " / " + won(b.trade || 0) + "</b>" +
      '<span>개당 이익</span><b class="' + (c && c.real < 0 ? "neg" : "pos") + '">' + (c ? won(c.real) + " (" + pct(c.rate) + ")" : "–") + "</b>" +
      '<span>거래량</span><b>' + (c ? esc(c.volGrade) + (c.vol ? " · 월 " + c.vol + "건" : "") : "–") + '</b><span>추천</span><b>' + (rq || 0) + "개" + (tgt(it) ? " · 8% 목표 " + won(tgt(it)) : "") + "</b></div>" +
      (warn || on ? '<div class="kc-foot">' + warn + (on && w ? '<label>견적 수량 <input type="number" min="1" class="ctl sm" data-ckq="' + esc(it.id) + '" value="' + qqty(it) + '"></label>' : "") + "</div>" : "") + "</div>";
  }).join("") + "</div>";
}
function items() { return ERP.list("kream_wholesale").filter(function (x) { return (x.supplier || "열무") === SUP(); }); }
/* 거래 속도: 최근 체결 5건 날짜로 한 달 거래 수 추정 */
function tdate(s) { s = String(s || ""); var m = s.match(/^(\d{2})\/(\d{2})\/(\d{2})$/); if (m) return new Date(2000 + +m[1], +m[2] - 1, +m[3]); m = s.match(/(\d+)\s*(분|시간|일)\s*전/); if (m) return new Date(Date.now() - +m[1] * (m[2] === "분" ? 6e4 : m[2] === "시간" ? 36e5 : 864e5)); return null; }
function speed(k) { var tr = (k && k.trades) || []; if (!tr.length) return null; var ds = tr.map(function (t) { return tdate(t.date); }).filter(Boolean); if (!ds.length) return null; var old = Math.min.apply(null, ds), real = Math.max(1, (Date.now() - old) / 864e5), days = ds.length >= 8 ? real : Math.max(30, real), n30 = ds.filter(function (d) { return Date.now() - d <= 30 * 864e5; }).length; return { perMonth: Math.round(ds.length * 30 / days * 10) / 10, n30: n30, days: Math.round(days) }; }
function recQty(it, c) { var k = (it.extra || {}).kream, sp = speed(k), q = isMall(it.supplier) ? 99 : num(it.qty); if (k && k.needConfirm && !(it.extra || {}).confirmed) return 0; if (!c || c.verdict === "비추천" || !(k && k.verified)) return 0; if (!sp) return Math.min(q, 1); return Math.min(q, Math.max(1, Math.floor(sp.perMonth))); }   /* 한 달 안에 팔 수 있는 만큼만 */
function listDates() { var d = {}; items().forEach(function (x) { if (x.listDate) d[x.listDate] = 1; }); return Object.keys(d).sort().reverse(); }
/* 하루에 리스트가 여러 장 올 때 시트1·시트2로 나눔 (2026-11-17 대표님 요청)
   새로 올린 사진 묶음은 extra.sheet, 예전 줄은 올린 시각(분 단위) 묶음으로 자동 구분 */
function sheetKey(x) { var e = x.extra || {}; return e.sheet || ("t:" + String(x.createdAt || "").slice(0, 16)); }
function sheetsOf(rows) { var m = {}; rows.forEach(function (x) { var k = sheetKey(x), t = String(x.createdAt || ""); if (!m[k]) m[k] = { key: k, at: t, n: 0, label: "" }; m[k].n++; if (t && t < m[k].at) m[k].at = t; var e = x.extra || {}; if (e.sheetName) m[k].label = e.sheetName; });
  return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return a.at.localeCompare(b.at); }).map(function (o, i) { o.no = i + 1; if (!o.label) o.label = "시트" + (i + 1); return o; }); }
function inSheet(x) { return !v.kSheet || v.kSheet === "*" || sheetKey(x) === v.kSheet; }   /* "*" = 전체 보기 (기본은 시트 하나씩, 대표님 2026-11-18) */
function vpill(c) { if (!c) return '<span class="pill p-mute">크림가 필요</span>'; return c.verdict === "추천" ? '<span class="pill p-good">✓ 추천</span>' : c.verdict === "검토" ? '<span class="pill p-warn">△ 검토</span>' : '<span class="pill p-crit">✕ 비추천</span>'; }

function helperOn() { return document.documentElement.dataset.rownaKream === "1"; }
/* 국내몰 리셀은 전용 확장 ‘로우나 리셀 도우미’만 씀 — 기존 도우미(스마트스토어 속성·크림 도매)와 통로·대기줄·탭이 모두 따로 */
function wholesaleOn() { return document.documentElement.dataset.rownaWholesale === "1"; }
function resellOn() { return document.documentElement.dataset.rownaResell === "1"; }
function kcell(it) {
  var k = (it.extra || {}).kream;
  if (!k) return '<span class="muted">' + (busy[it.id] ? "확인 중…" : "–") + "</span>";
  if (k.error) return '<span class="pill p-crit" title="' + esc(k.error) + '">확인 실패</span>';
  var th = k.img ? '<img src="' + esc(String(k.img).split("?")[0] + "?type=m_webp") + '" referrerpolicy="no-referrer" alt="" loading="lazy" style="width:56px;height:56px;object-fit:cover;border-radius:6px;display:block;margin-bottom:4px">' : "";
  if (k.needConfirm && !(it.extra || {}).confirmed) return th + '<span class="pill p-warn" title="리스트 품번으로는 못 찾아서 상품명으로 찾았어요. 리스트 사진과 같은 상품·색상인지 확인해 주세요">🔍 사진 확인 필요</span><small class="num">크림 ' + esc(k.model || "") + "</small>" + (k.url ? '<small><a href="' + esc(k.url) + '" target="_blank" rel="noopener">크림 상품 보기 ↗</a></small>' : "") + (ERP.canWrite("kream_wholesale") ? '<button class="btn sm" data-kconf="' + esc(it.id) + '">같은 상품 맞음</button> <button class="btn sm" data-kno="' + esc(it.id) + '">아님</button>' : "");
  return th + (k.needConfirm ? '<span class="pill p-good">✅ 사진 확인함</span>' : "") + (k.verified ? (k.exact ? '<span class="pill p-good" title="크림 모델번호 ' + esc(k.model) + '">✅ 품번 일치</span>' : '<span class="pill p-warn" title="크림 모델번호 ' + esc(k.model) + ' (0/O·1/I 등 비슷한 글자 차이)">△ 거의 일치</span>') : '<span class="pill p-crit" title="크림에서 같은 모델번호를 못 찾았어요">⚠ 품번 다름</span>') +
    '<small class="num">' + esc(k.model || "") + "</small>";
}
var busy = {};
function render() {
  var dates = listDates(); if (!v.kList || dates.indexOf(v.kList) === -1) v.kList = dates[0] || "";
  var dayRows = items().filter(function (x) { return x.listDate === v.kList; }), SH = sheetsOf(dayRows);
  if (v.kSheet !== "*" && !SH.some(function (o) { return o.key === v.kSheet; })) v.kSheet = SH.length ? SH[SH.length - 1].key : "";   /* 기본: 가장 최근에 올린 시트 */
  var w = ERP.canWrite("kream_wholesale"), list = dayRows.filter(inSheet);
  var groups = {}, order = [];
  list.forEach(function (x) { var k = x.sku || x.name || x.id; if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(x); });
  var T = { qty: 0, whole: 0, real: 0, recQty: 0, recReal: 0, recWhole: 0, buyQty: 0, buyWhole: 0, buyReal: 0 }, cand = [];
  if (KIND() === "mall") assignCards(list);
  var body = order.map(function (key) {
    var g = groups[key].sort(function (a, b) { return String(a.size).localeCompare(String(b.size), "ko", { numeric: true }); }), f = g[0];
    return g.map(function (it, i) {
      var c = calc(it), q = num(it.qty), tot = c ? c.real * q : 0, k = (it.extra || {}).kream || {}, sp = speed(k), rq = recQty(it, c);
      T.qty += q; T.whole += cost(it) * q; T.real += tot;
      if (rq) { T.recQty += rq; T.recReal += c.real * rq; T.recWhole += cost(it) * rq; cand.push({ it: it, c: c, rq: rq }); }
      if (it.decision === "매입") { var bq = qqty(it); T.buyQty += bq; T.buyWhole += cost(it) * bq; T.buyReal += (c ? c.real : 0) * bq; }
      var flags = (it.extra || {}).ocr || {};
      var prod = i ? "" : '<td class="name" rowspan="' + g.length + '"><b>' + esc(f.brand || "") + "</b> " + esc(f.name || "") + '<small class="num">' + esc(f.sku || "") + (flags.skuUnsure ? ' <span class="pill p-warn" title="사진에서 글자가 흐려 확실하지 않아요">글자 확인</span>' : "") + "</small>" + (f.kreamUrl ? '<small><a href="' + esc(f.kreamUrl) + '" target="_blank" rel="noopener">크림에서 보기 ↗</a></small>' : "") + (((f.extra || {}).mall || {}).url ? '<small><a href="' + esc(f.extra.mall.url) + '" target="_blank" rel="noopener">' + esc(f.supplier) + " " + esc(String(f.extra.mall.disc || "")) + "% 세일 ↗</a></small>" : "") + "</td><td rowspan=\"" + g.length + "\">" + kcell(f) + "</td>";
      var trades = (k.trades || []).slice(0, 5).map(function (t) { return t.date.replace(/^26\//, "") + " " + won(t.price); }).join("<br>");
      return '<tr class="' + (it.decision === "제외" ? "off" : "") + '">' + '<td class="c" style="white-space:nowrap">' + (w ? '<input type="checkbox" data-ck="' + esc(it.id) + '" aria-label="견적서에 넣기"' + (it.decision === "매입" ? " checked" : "") + '>' + (it.decision === "매입" ? ' <input type="number" min="1" class="ctl sm" style="width:52px" data-ckq="' + esc(it.id) + '" value="' + qqty(it) + '" aria-label="견적 수량">' : "") : (it.decision === "매입" ? "✔" : "")) + '</td>' + prod + '<td class="click" data-edit="kream_wholesale:' + esc(it.id) + '" tabindex="0">' + esc(it.size || "F") + '</td><td class="r num">' + q + '</td><td class="r num">' + won(cost(it)) + (isMall(it.supplier) && cost(it) !== num(it.wholesalePrice) ? '<small class="muted">목록 ' + won(it.wholesalePrice) + "</small>" : "") + (CARD[it.id] ? '<small class="muted">' + esc(CARD[it.id].name) + " −" + won(CARD[it.id].save) + "</small>" : "") + '</td>' +
        '<td class="r num">' + (KB(it).fast ? won(KB(it).fast) : "–") + '</td><td class="r num">' + (KB(it).normal ? won(KB(it).normal) : "–") + '</td><td class="r"><small class="num">' + (trades || "–") + '</small>' + (KB(it).trade && (KB(it).fast || KB(it).normal) > KB(it).trade * 1.08 ? '<span class="pill p-warn" title="판매입찰가가 최근 체결가보다 높아요 — 구매자는 체결가 차트를 보고 사서 이 값엔 잘 안 팔림. 계산은 체결가로 했어요">입찰이 체결가보다 ' + Math.round(((KB(it).fast || KB(it).normal) / KB(it).trade - 1) * 100) + "% 높음</span>" : "") + '</td><td class="r num">' + (k.tradeCount != null && k.model ? "전체 " + U.esc(String(k.tradeCount)) + "건" : "–") + (sp ? '<small class="muted">' + (k.sizeRead ? esc(it.size) + " " : "") + "월 " + sp.perMonth + "건 · 30일 " + sp.n30 + "건</small>" + (q > 1 && sp.perMonth ? '<small class="muted">' + q + "개 소진 약 " + (Math.round(q / sp.perMonth * 10) / 10) + "개월</small>" : "") : (k.model && !szFree(it.size) ? '<small class="muted">' + esc(it.size) + " 체결 없음</small>" : "")) + "</td>" +
        '<td class="r kp">' + (w ? '<input class="cell-in num" type="number" inputmode="numeric" aria-label="' + esc((f.brand || "") + " " + (it.size || "") + " 크림 기준가") + '" data-kp="' + esc(it.id) + '" value="' + (it.kreamPrice == null ? "" : Math.round(it.kreamPrice)) + '" placeholder="입력">' : '<span class="num">' + (it.kreamPrice == null ? "–" : won(it.kreamPrice)) + "</span>") + "</td>" +
        '<td class="r num ' + (c && c.real < 0 ? "neg" : "") + '">' + (c ? won(c.real) : "–") + '</td><td class="r num">' + (c ? pct(c.rate) : "–") + '</td><td class="r num">' + (c ? won(c.breakeven) : "–") + (c && tgt(it) ? '<small class="muted">8% 목표 ' + won(tgt(it)) + "</small>" : "") + "</td><td>" + vpill(c) + '</td><td class="r num"><b>' + (rq ? rq + "개" : "–") + "</b></td><td>" +
        (w ? '<select class="ctl sm" data-dec="' + esc(it.id) + '" aria-label="결정">' + DECISIONS.map(function (d) { return "<option" + (d === (it.decision || "검토") ? " selected" : "") + ">" + d + "</option>"; }).join("") + "</select>" : esc(it.decision || "검토")) + "</td></tr>";
    }).join("");
  }).join("");
  /* 예산 안에서 이익률 높은 순으로 추천수량만큼 담기 */
  var budget = num(S.SET.kream_budget) || 10000000, pick = { qty: 0, whole: 0, real: 0, lines: [] };
  cand.sort(function (a, b) { return pscore(b) - pscore(a); }).forEach(function (x) { var price = cost(x.it), n = Math.min(x.rq, Math.floor((budget - pick.whole) / price)); if (n > 0) { pick.qty += n; pick.whole += n * price; pick.real += n * x.c.real; pick.lines.push((x.it.brand || "") + " " + (x.it.name || x.it.sku || "").slice(0, 18) + " ×" + n); } });
  var sups = suppliers();
  var mall = KIND() === "mall";
  var h = '<div class="head"><div><h1>' + (mall ? "크림 리셀 소싱 (국내몰)" : "열무 크림도매") + '</h1><p>' + (mall ? "국내몰 세일 목록을 할인율 높은 순으로 읽어 크림 시세·거래량·이익과 비교해요 · " : "도매 리스트 사진을 올리면 크림 시세·거래량·이익을 자동으로 채워요 · ") + (mall ? (resellOn() ? '<span class="pill p-good">리셀 도우미 켜짐</span>' : '<span class="pill p-crit" title="국내몰은 전용 확장 ‘로우나 리셀 도우미’로만 돌아가요 (기존 도우미는 안 씀)">리셀 도우미 꺼짐</span>') : (helperOn() ? '<span class="pill p-good">사진 읽기 도우미 켜짐</span>' : '<span class="pill p-crit" title="사진 읽기(ChatGPT)는 크롬 확장 ‘로우나 도우미’로 해요">사진 읽기 도우미 꺼짐</span>') + ' ' + (wholesaleOn() ? '<span class="pill p-good">열무 크림도매 도우미 켜짐' + (document.documentElement.dataset.rownaWholesaleV ? ' v' + document.documentElement.dataset.rownaWholesaleV : ' (구버전 — 새로고침 필요)') + '</span>' : '<span class="pill p-crit" title="크림 시세(빠른배송·일반배송·95점 제외)는 전용 확장 ‘로우나 열무 크림도매 도우미’로 읽어요">열무 크림도매 도우미 꺼짐</span>')) + '</p></div><div class="tools">' +
    '<select class="ctl" id="k-kind" aria-label="구분"><option value="whole"' + (mall ? "" : " selected") + '>도매처</option><option value="mall"' + (mall ? " selected" : "") + '>국내몰</option></select>' +
    '<select class="ctl" id="k-sup" aria-label="도매처">' + sups.map(function (x) { return "<option" + (x === SUP() ? " selected" : "") + ">" + esc(x) + "</option>"; }).join("") + (mall ? "" : '<option value="__new">+ 도매처 추가</option>') + "</select>" +
    (dates.length ? '<select class="ctl" id="k-list" aria-label="리스트 날짜">' + dates.map(function (d) { return "<option" + (d === v.kList ? " selected" : "") + ' value="' + d + '">' + d.replace(/-/g, ".") + " 리스트</option>"; }).join("") + "</select>" : "") +
    (w ? (mall ? '<button class="btn pri" data-act="kreammall">🛒 ' + esc(MALLS[SUP()].label) + " 불러오기</button>" : '<button class="btn pri" data-act="kreamphoto">📷 리스트 사진 올리기</button>') + (list.length ? '<button class="btn" data-act="kreamfetch">크림 시세 다시 가져오기</button>' : "") + '<button class="btn" data-act="kreamadd">+ 직접 추가</button>' : "") + (list.length ? '<button class="btn" data-act="kreamexport">엑셀 내보내기</button>' : "") + "</div></div>";
  if (dayRows.length) { var nck = list.filter(function (x) { return x.decision === "매입"; }).length;
    h += '<div class="panel" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><b>📑</b> <button class="btn sm' + (v.kSheet === "*" ? " pri" : "") + '" data-ksh="*">전체 ' + dayRows.length + "</button>" + SH.map(function (o) { return '<button class="btn sm' + (v.kSheet === o.key ? " pri" : "") + '" data-ksh="' + esc(o.key) + '" title="' + esc(o.at.replace("T", " ").slice(0, 16)) + ' 올림">' + esc(o.label) + " " + o.n + "</button>"; }).join("") +
      (w ? '<span style="flex:1"></span><button class="btn sm" data-act="kckall">☑ 전체 체크</button><button class="btn sm" data-act="kcknone"' + (nck ? "" : " disabled") + '>☐ 체크 전체 해제' + (nck ? " (" + nck + ")" : "") + "</button>" + (v.kSheet ? '<button class="btn sm" data-act="kshname">✏ 시트 이름</button>' : "") + '<button class="btn sm" data-act="kdelall" style="color:#e5484d">🗑 ' + (v.kSheet ? "이 시트" : "이 날짜") + " 전체 삭제 (" + list.length + ")</button>" : "") + "</div>"; }
  if (queue().length) h += '<div class="panel"><b>📱 휴대폰에서 올린 리스트 사진 ' + queue().length + '장 대기 중</b> — ' + (helperOn() ? '이 PC에서 지금 읽는 중이에요.' : 'PC1 ERP(로우나 도우미 켜짐)가 켜져 있으면 1~2분 안에 자동으로 읽어서 넣어요.') + '</div>';
  if (!list.length) return h + '<div class="panel empty"><b>' + esc(SUP()) + (mall ? " 후보가 아직 없어요</b>" + (w ? "‘🛒 불러오기’를 누르면 세일 목록 1장을 열어 조건에 맞는 상품만 담고, 크림에서 한 상품씩(10~12초 간격) 확인해요." : "") : ' 도매 리스트가 아직 없어요</b>' + (w ? "‘📷 리스트 사진 올리기’로 도매처가 보낸 사진을 올리면 표를 읽고 크림 시세까지 채워요." : "")) + "</div>" + feeNote(w);
  h += '<div class="tiles">' + ERP.tile("리스트 전체", T.qty + "개", won(T.whole) + "원 · 전부 사면 예상 이익 " + won(T.real) + "원") + ERP.tile("추천 수량만 사면", T.recQty + "개", won(T.recWhole) + "원 → 이익 " + won(T.recReal) + "원", "hl") +
    ERP.tile("예산 " + won(budget) + "원 안에서", pick.qty + "개", won(pick.whole) + "원 → 이익 " + won(pick.real) + "원<br><small>" + esc(pick.lines.join(" · ")) + "</small>") + ERP.tile("매입 결정", T.buyQty + "개", won(T.buyWhole) + "원 · 예상 이익 " + won(T.buyReal) + "원") + "</div>";
  if (!mall) { var qr = qrows(), qn = 0, qw = 0, qreal = 0, qsell = 0, qno = 0, qbad = []; qr.forEach(function (it) { var n = qqty(it), c = calc(it); qn += n; qw += n * cost(it); if (c) { qreal += c.real * n; qsell += num(it.kreamPrice) / 1.1 * n; if (c.real < 0) qbad.push((it.sku || it.name || "") + (it.size && it.size !== "F" ? " " + it.size : "")); } else qno += n; });
    /* 선택한 것만 마진 (2026-11-17 대표님 요청): 이익률 = 크림 판매가(부가세 뺀) 기준, 매입 대비 = 이익 ÷ 매입가(부가세 뺀) */
    var qm = qr.length ? '<span>예상 이익 <b class="' + (qreal < 0 ? "neg" : "") + '">' + won(Math.round(qreal)) + "원</b> · 이익률 <b>" + (qsell ? pct(qreal / qsell) : "–") + "</b> · 매입 대비 <b>" + (qw ? pct(qreal / (qw / 1.1)) : "–") + "</b>" + (qno ? ' <small class="muted">(시세 없는 ' + qno + "개 빼고)</small>" : "") + (qbad.length ? ' <small class="neg">⚠ 손해: ' + esc(qbad.join(", ")) + "</small>" : "") + "</span>" : "";
    h += '<div class="panel" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;position:sticky;top:0;z-index:5"><b>📄 견적서</b><span>' + (qr.length ? "선택 " + qr.length + "줄 · " + qn + "개 · " + won(qw) + "원" : "왼쪽 ‘선택’ 칸에서 살 상품을 체크하세요") + "</span>" + (function () { var fa = ERP.fundAvail ? ERP.fundAvail() : null; if (!fa) return ""; var left = fa.avail - qw; return '<span class="' + (left < 0 ? "neg" : "muted") + '" title="농협 잔액 − 30일 안 나갈 돈 (자금관리 기준, ' + fa.lb.date + ')">💰 지금 써도 되는 돈 ' + won(Math.max(0, Math.round(fa.avail))) + '원' + (qr.length ? ' → 사면 ' + won(Math.round(left)) + '원' : '') + '</span>'; })() + qm + '<button class="btn pri" data-act="kquote"' + (qr.length ? "" : " disabled") + '>견적서 만들기</button><button class="btn pri" data-act="kbconfirm"' + (qr.length ? "" : " disabled") + ' title="체크한 상품을 크림 매입으로 넘겨요">🛒 매입 확정</button>' + (function () { var done = qr.filter(function (x) { return (x.extra || {}).buyDate; }).length; return done ? '<small class="muted">매입 확정 ' + done + "/" + qr.length + "줄 · " + '</small><button class="btn sm" data-act="kbgo">크림 매입 보기 →</button>' : ""; })() + '</div>'; }
  h += kcards(list, w);
  h += '<div class="table-wrap ktable"><table style="min-width:1500px"><thead><tr><th>선택(견적)</th><th>상품</th><th>크림 품번 확인</th><th>사이즈</th><th class="r">수량</th><th class="r">' + (mall ? "실제 매입가" : "도매가") + '</th><th class="r">보판가(빠른)</th><th class="r">일반가</th><th class="r">최근 체결</th><th class="r">누적 거래</th><th class="r">계산 기준가</th><th class="r">개당 실이익</th><th class="r">이익률</th><th class="r">손익분기가</th><th>판단</th><th class="r">추천 수량</th><th>결정</th></tr></thead><tbody>' + body + "</tbody></table></div>";
  h += '<p class="note">계산 기준가 = 최근 체결 5건 중간값과 지금 즉시구매가 중 낮은 값(보수적으로). 추천 수량 = 최근 체결 속도로 한 달 안에 팔 수 있을 만큼(추천은 1.5배). ✅ 품번 일치가 아닌 줄은 크림 링크를 직접 확인해 주세요.</p>';
  return h + (KIND() === "mall" ? "" : tgPanel()) + feeNote(w);
}
function mallNote(w) {
  if (KIND() !== "mall") return "";
  var dis = w ? "" : " disabled", f = function (id, label, val, extra) { return '<div class="fd"><label for="' + id + '">' + label + '</label><input id="' + id + '" ' + (extra || 'type="number" step="0.1"') + ' value="' + esc(String(val)) + '"' + dis + "></div>"; };
  return '<div class="panel"><h2>국내몰 매입 조건</h2><div class="fg narrow">' +
    f("km-grade", "등급 할인 %", num(S.SET.kream_mall_grade)) + f("km-coupon", "쿠폰 할인 % (장바구니·상품 쿠폰)", num(S.SET.kream_mall_coupon)) + f("km-card", "카드 청구할인·적립 %", num(S.SET.kream_mall_card)) +
    f("km-stor", "보관판매 예상 보관 개월 (월 3,000원)", storMonths(), 'type="number"') + f("km-min", "할인율 몇 % 이상만", mallMin(), 'type="number"') + f("km-max", "한 번에 확인할 상품 수", mallMax(), 'type="number"') +
    '<div class="fd"><label for="km-vat">매입 부가세</label><select class="ctl" id="km-vat"' + dis + '><option value="1"' + (mallVat() ? " selected" : "") + '>공제됨 (국내 매입)</option><option value="0"' + (mallVat() ? "" : " selected") + ">공제 안 됨</option></select></div></div>" +
    '<div class="fd"><label for="km-cards">결제 카드표 — 한 줄에 카드명, 무신사 할인·적립 %, 월 한도(원, 0=무제한), 이번 달 이미 받은 혜택(원). 적어 두면 위 ‘카드 %’ 대신 이 표로 상품마다 남은 한도 안에서 가장 많이 깎이는 카드를 자동 배정해요.</label><textarea id="km-cards" class="ctl" rows="6" placeholder="디어쇼퍼, 5, 200000, 0"' + dis + ">" + esc(String(S.SET.kream_mall_cards || "")) + "</textarea></div>" +
    '<div class="fd"><label for="km-brands">이 브랜드만 크림에서 확인 (쉼표로 구분, 비우면 전부)</label><textarea id="km-brands" class="ctl" rows="2"' + dis + ">" + esc(mallBrandsStr()) + "</textarea></div>" +
    '<p class="note">실제 매입가 = 목록 세일가 × (1−등급 할인) × (1−쿠폰) − 카드 혜택(카드표가 있으면 남은 월 한도 안에서 자동 배정, 없으면 카드 % 적용). 쿠폰은 상품마다 적용 여부가 달라 평균값으로 넣어 주세요. 정확한 금액은 무신사 상품 페이지의 회원 최저가로 확인. 매입 부가세 ‘공제 안 됨’이면 매입가 전액을 원가로 계산해요. 크림은 한 상품씩 10~12초 간격으로 열고, 차단·경고 화면이 보이면 바로 멈춰요. 스마트스토어 속성 작업과 도우미를 같이 쓰니 동시에 돌리지 마세요.</p></div>';
}
function feeNote(w) {
  return mallNote(w) + '<div class="panel"><h2>계산 기준</h2><div class="fg narrow"><div class="fd"><label for="k-level">크림 판매자 등급</label><select id="k-level" class="ctl"' + (ERP.isOwner() ? "" : " disabled") + '>' + [1, 2, 3, 4, 5].map(function (l) { return '<option value="' + l + '"' + (l === klevel() ? " selected" : "") + ">Level " + l + " · " + (KREAM_LEVELS[l][0] * 100).toFixed(2).replace(/0$/, "") + "% (프리미엄 " + (KREAM_LEVELS[l][1] * 100).toFixed(1) + "%)</option>"; }).join("") + '</select></div><div class="fd"><label for="k-rate">크림 판매 수수료 % (부가세 별도)</label><input id="k-rate" type="number" step="0.1" value="' + (rate() * 100).toFixed(1) + '"' + (ERP.isOwner() ? "" : " disabled") + '></div><div class="fd"><label for="k-base">크림 기본 수수료(원, 부가세 별도)</label><input id="k-base" type="number" value="' + base() + '"' + (ERP.isOwner() ? "" : " disabled") + '></div><div class="fd"><label for="k-cap">수수료 최대 금액(원, 부가세 포함)</label><input id="k-cap" type="number" value="' + cap() + '"' + (ERP.isOwner() ? "" : " disabled") + '></div><div class="fd"><label for="k-bud">매입 예산(원)</label><input id="k-bud" type="number" value="' + (num(S.SET.kream_budget) || 10000000) + '"></div></div>' +
    '<p class="note">실이익 = 크림 판매가 ÷ 1.1 − 수수료(부가세 포함) − 도매가 ÷ 1.1 (도매 세금계산서 매입세액 공제, 크림 매출 부가세 반영). 판단: 이익률 8% 이상 추천 · 3~8% 검토 · 3% 미만 비추천. 크림 검수센터로 보내는 택배비는 빠져 있어요. 수수료 기준: 크림 FAQ ‘판매자 등급 및 수수료 기준(2026.3.2 적용)’ — Level 1 기본 2,500원 + 6.0%(부가세 별도, 부가세 포함 최대 30만원), 샤넬·에르메스 가방·고급시계는 프리미엄 20,000원 + 3%로 자동 계산. 등급이 오르면 % 칸을 고쳐 주세요.</p></div>';
}
function bind(root) {
  var kl = root.querySelector("#k-list"); if (kl) kl.onchange = function () { v.kList = kl.value; v.kSheet = ""; ERP.render(); };
  root.querySelectorAll("[data-ksh]").forEach(function (b) { b.onclick = function () { v.kSheet = b.dataset.ksh; ERP.render(); }; });
  var kk = root.querySelector("#k-kind"); if (kk) kk.onchange = function () { v.kSup = kk.value === "mall" ? Object.keys(MALLS)[0] : "열무"; v.kList = ""; ERP.render(); };
  [["km-stor", "kream_storage_months"], ["km-grade", "kream_mall_grade"], ["km-coupon", "kream_mall_coupon"], ["km-card", "kream_mall_card"], ["km-min", "kream_mall_min"], ["km-max", "kream_mall_max"]].forEach(function (a) { var el = root.querySelector("#" + a[0]); if (el) el.onchange = async function () { await ERP.saveSetting(a[1], num(el.value)); ERP.render(); }; });
  var kv = root.querySelector("#km-vat"); if (kv) kv.onchange = async function () { await ERP.saveSetting("kream_mall_vat_deduct", kv.value === "1"); ERP.render(); };
  var kcd = root.querySelector("#km-cards"); if (kcd) kcd.onchange = async function () { await ERP.saveSetting("kream_mall_cards", kcd.value.trim()); ERP.render(); };
  var kbr = root.querySelector("#km-brands"); if (kbr) kbr.onchange = async function () { await ERP.saveSetting("kream_mall_brands", kbr.value.trim()); ERP.render(); };
  var ks = root.querySelector("#k-sup"); if (ks) ks.onchange = function () { if (ks.value === "__new") { var n = (prompt("도매처 이름") || "").trim(); if (n) v.kSup = n; } else v.kSup = ks.value; v.kList = ""; ERP.render(); };
  var kb = root.querySelector("#k-base"); if (kb) kb.onchange = function () { ERP.saveSetting("kream_fee_base", num(kb.value)); ERP.render(); };
  var kbu = root.querySelector("#k-bud"); if (kbu) kbu.onchange = function () { ERP.saveSetting("kream_budget", num(kbu.value)); ERP.render(); };
  root.querySelectorAll("[data-kp]").forEach(function (el) { el.onchange = async function () { var it = ERP.DATA.kream_wholesale.get(el.dataset.kp); if (!it) return; var val = el.value === "" ? null : num(el.value); await savePrice(it, val, it.kreamRecent); }; });
  root.querySelectorAll("[data-kconf]").forEach(function (el) { el.onclick = async function () { var it = ERP.DATA.kream_wholesale.get(el.dataset.kconf); if (!it) return; var k = (it.extra || {}).kream || {}; await ERP.save("kream_wholesale", Object.assign({}, it, { sku: k.model || it.sku, kreamUrl: k.url || it.kreamUrl, extra: Object.assign({}, it.extra, { confirmed: true, skuList: it.sku }) })); ERP.render(); }; });
  root.querySelectorAll("[data-kno]").forEach(function (el) { el.onclick = async function () { var it = ERP.DATA.kream_wholesale.get(el.dataset.kno); if (!it) return; var x = Object.assign({}, it.extra); delete x.kream; delete x.kreamBasis; await ERP.save("kream_wholesale", Object.assign({}, it, { kreamPrice: null, kreamRecent: "", kreamUrl: "", extra: x })); ERP.toast("크림 링크를 직접 넣어 주세요 (행 사이즈 칸 클릭 → 크림 링크)."); ERP.render(); }; });
  root.querySelectorAll("[data-ck]").forEach(function (el) { el.onchange = async function () { var it = ERP.DATA.kream_wholesale.get(el.dataset.ck); if (!it) return; var ex = Object.assign({}, it.extra); if (el.checked && !num(ex.buyQty)) ex.buyQty = num(it.qty); await ERP.save("kream_wholesale", Object.assign({}, it, { decision: el.checked ? "매입" : "검토", extra: ex })); ERP.render(); }; });
  root.querySelectorAll("[data-ckq]").forEach(function (el) { el.onchange = async function () { var it = ERP.DATA.kream_wholesale.get(el.dataset.ckq); if (!it) return; await ERP.save("kream_wholesale", Object.assign({}, it, { extra: Object.assign({}, it.extra, { buyQty: Math.max(1, num(el.value)) }) })); ERP.render(); }; });
  root.querySelectorAll("[data-dec]").forEach(function (el) { el.onchange = function () { var it = ERP.DATA.kream_wholesale.get(el.dataset.dec); if (it) ERP.save("kream_wholesale", Object.assign({}, it, { decision: el.value })); }; });
  var klv = root.querySelector("#k-level"); if (klv) klv.onchange = function () { ERP.saveSetting("kream_level", num(klv.value)); ERP.render(); };   /* 이름 klv: 위의 kl(리스트 날짜)과 겹쳐서 날짜를 바꾸면 레벨 값(1)이 들어가던 버그 (2026-11-19) */
  var r = root.querySelector("#k-rate"); if (r) r.onchange = function () { ERP.saveSetting("kream_fee_rate", num(r.value) / 100); ERP.render(); };
  var cp = root.querySelector("#k-cap"); if (cp) cp.onchange = function () { ERP.saveSetting("kream_fee_cap", num(cp.value)); ERP.render(); };
}
async function savePrice(it, price, recent) {
  var saved = await ERP.save("kream_wholesale", Object.assign({}, it, { kreamPrice: price, kreamRecent: recent || "", kreamCheckedAt: new Date().toISOString() }));
  if (saved && price != null) await S.sb.from("kream_price_log").insert({ sku: it.sku || it.name || "", size: it.size || "", kream_url: it.kreamUrl || "", last_trade: price, trades: recent || "", source: "manual" });
  return saved;
}

function open(it, preset) {
  var isNew = !it, fd = ERP.fd, sel = ERP.sel; preset = preset || {};
  it = it || Object.assign({ id: U.uid(), supplier: SUP(), listDate: v.kList || U.today(), brand: "", sku: "", name: "", kreamUrl: "", size: "F", qty: 1, wholesalePrice: "", kreamPrice: "", kreamRecent: "", decision: "검토", memo: "", extra: {} }, preset);
  var f = '<div class="fg">' + fd("리스트 날짜", "listDate", "date", it.listDate) + fd("브랜드", "brand", "text", it.brand) + fd("품번(SKU)", "sku", "text", it.sku) + fd("상품명", "name", "text", it.name, "full") + fd("크림 링크", "kreamUrl", "url", it.kreamUrl, "full") +
    fd("사이즈", "size", "text", it.size) + fd("수량", "qty", "number", it.qty) + fd("도매가 (부가세 포함, 1개)", "wholesalePrice", "number", it.wholesalePrice) + fd("크림 판매가 (1개)", "kreamPrice", "number", it.kreamPrice == null ? "" : it.kreamPrice) +
    fd("최근 체결가 메모", "kreamRecent", "text", it.kreamRecent, "full", ' placeholder="예: 10/19 311,000 · 10/18 309,000"') + sel("결정", "decision", DECISIONS, it.decision || "검토") + fd("메모", "memo", "text", it.memo, "full") + '</div><div class="preview" id="kpv"></div>' +
    (isNew ? "" : '<div class="sect">시세 기록</div><div id="khist" class="note">불러오는 중</div>');
  ERP.openDrawer(isNew ? "도매 상품 추가" : "도매 상품", f, "kream_wholesale", it, isNew);
}
ERP.forms.kream_wholesale = {
  open: open,
  afterOpen: async function (body, it, isNew) {
    var upd = function () { var o = ERP.readForm(body, it), c = calc(o); U.$("kpv").innerHTML = c ? "<div><span>개당 실이익</span><b>" + won(c.real) + "</b></div><div><span>이익률</span><b>" + pct(c.rate) + "</b></div><div><span>손익분기 판매가</span><b>" + won(c.breakeven) + "</b></div><div><span>판단</span><b>" + c.verdict + "</b></div>" : "<div><span>크림 판매가를 넣으면 이익이 계산돼요</span><b>–</b></div>"; };
    body.addEventListener("input", upd); upd();
    if (isNew) return;
    var res = await S.sb.from("kream_price_log").select("*").eq("sku", it.sku || it.name || "").eq("size", it.size || "").order("checked_at", { ascending: false }).limit(30);
    var el = U.$("khist"); if (!el) return;
    if (res.error) { el.textContent = ERP.errMsg(res.error); return; }
    var rows = res.data || [];
    el.innerHTML = rows.length ? '<div class="scroll-x"><table style="min-width:420px"><thead><tr><th>확인 시각</th><th class="r">판매가</th><th class="r">즉시구매가</th><th>메모</th></tr></thead><tbody>' + rows.map(function (r) { return '<tr><td class="num">' + esc(new Date(r.checked_at).toLocaleString("ko-KR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })) + '</td><td class="r num">' + (r.last_trade == null ? "–" : won(r.last_trade)) + '</td><td class="r num">' + (r.lowest_ask == null ? "–" : won(r.lowest_ask)) + '</td><td class="name"><small>' + esc(r.trades || "") + "</small></td></tr>"; }).join("") + "</tbody></table></div>" : "아직 기록이 없어요. 크림 판매가를 고치면 여기에 쌓여요.";
  },
  commit: async function (body, o, st) {
    if (!o.brand && !o.sku && !o.name) throw new Error("브랜드나 품번 중 하나는 입력해 주세요.");
    if (!num(o.wholesalePrice)) throw new Error("도매가를 입력해 주세요.");
    o.supplier = o.supplier || SUP(); o.qty = num(o.qty) || 1; if (o.kreamPrice === "") o.kreamPrice = null;
    var priceChanged = st.isNew ? o.kreamPrice != null : num(o.kreamPrice) !== num(st.rec.kreamPrice);
    if (priceChanged) o.kreamCheckedAt = new Date().toISOString();
    var saved = await ERP.save("kream_wholesale", o); if (!saved) return false;
    if (priceChanged && o.kreamPrice != null) await S.sb.from("kream_price_log").insert({ sku: o.sku || o.name || "", size: o.size || "", kream_url: o.kreamUrl || "", last_trade: o.kreamPrice, trades: o.kreamRecent || "", source: "manual" });
    v.kList = o.listDate; ERP.toast("저장했어요."); return true;
  }
};
/* ---------- 크롬 확장 '로우나 크림 도우미' 연결 ---------- */
var waits = {};
window.addEventListener("message", function (e) { if (e.source !== window || !e.data || (e.data.rownaK !== "res" && e.data.rownaR !== "res" && e.data.rownaW !== "res" && e.data.rownaS !== "res")) return; var f = waits[e.data.id]; if (f) { delete waits[e.data.id]; f(e.data); } });
function ask(type, payload) {
  return new Promise(function (res, rej) {
    if (!helperOn()) { rej(new Error("크롬 확장 ‘로우나 도우미’가 꺼져 있어요. 설치 후 ERP를 새로고침(F5)해 주세요.")); return; }
    var id = U.uid(); waits[id] = function (d) { d.ok ? res(d.data) : rej(new Error(d.error || "실패")); };
    window.postMessage(Object.assign({ rownaK: "req", id: id, type: type }, payload), location.origin);
  });
}
function askW(type, payload) {
  return new Promise(function (res, rej) {
    if (!wholesaleOn()) { rej(new Error("크롬 확장 ‘로우나 열무 크림도매 도우미’가 꺼져 있어요. 설치 후 ERP를 새로고침(F5)해 주세요. (ERP 저장소 tools/kream-wholesale-helper)")); return; }
    var id = U.uid(); waits[id] = function (d) { d.ok ? res(d.data) : rej(new Error(d.error || "실패")); };
    window.postMessage(Object.assign({ rownaW: "req", id: id, type: type }, payload), location.origin);
  });
}
function askR(type, payload) {
  return new Promise(function (res, rej) {
    if (!resellOn()) { rej(new Error("크롬 확장 ‘로우나 리셀 도우미’가 꺼져 있어요. 설치 후 ERP를 새로고침(F5)해 주세요.")); return; }
    var id = U.uid(); waits[id] = function (d) { d.ok ? res(d.data) : rej(new Error(d.error || "실패")); };
    window.postMessage(Object.assign({ rownaR: "req", id: id, type: type }, payload), location.origin);
  });
}
function stockOn() { return document.documentElement.dataset.rownaStock === "1"; }
function askS(type, payload) {
  return new Promise(function (res, rej) {
    if (!stockOn()) { rej(new Error("‘로우나재고 크림 도우미’가 꺼져 있어요.")); return; }
    var id = U.uid(); waits[id] = function (d) { d.ok ? res(d.data) : rej(new Error(d.error || "실패")); };
    window.postMessage(Object.assign({ rownaS: "req", id: id, type: type }, payload), location.origin);
  });
}
/* ---------- 읽는 규칙 (ERP 안에 있어서 고치면 모든 PC에 바로 반영) ---------- */
var OCR_PROMPT = [
  "이 이미지는 한국 명품 도매업체가 보낸 도매 리스트(표)입니다. 표의 상품 줄만 json(JSON)으로 옮기세요.",
  "규칙:",
  "1) 품번(SKU)은 이미지에 보이는 글자를 한 글자씩 그대로 옮기세요. 하이픈·띄어쓰기도 그대로. 0(숫자)과 O(영문), 1과 I, 8과 B가 헷갈리면 skuUnsure를 true로.",
  "2) 도매가는 1개당 금액(원, 숫자만). 합계 금액이 아니라 단가입니다. VAT 포함 여부는 vatIncluded에.",
  "3) 수량은 숫자. 사이즈는 표기 그대로(F, TU, 85, 270 등). 없으면 \"F\".",
  "4) 크림 링크는 이미지에 kream.co.kr/products/숫자 가 '글자로 직접' 적혀 있을 때만 넣으세요. 'KREAM ↗' 같은 버튼 글자만 있으면 kreamUrl은 빈 값입니다(숫자를 지어내지 마세요). 크림 링크(kream.co.kr/products/숫자)가 보이면 kreamUrl에 https://kream.co.kr/products/숫자 형태로. 숫자가 흐리면 kreamUrlUnsure를 true로.",
  "5) 합계·안내사항 줄은 넣지 마세요. 추측해서 없는 값을 만들지 마세요.",
  "6) 한 상품 칸 안에 사이즈가 여러 개 적혀 있으면(예: L 2개, XL 3개, 합계 5) 사이즈마다 items 한 줄씩 따로 넣고, 도매가는 같은 단가를 넣으세요. 사이즈 칸의 '합계' 숫자는 넣지 마세요.",
  "7) 품번이 '11046-AB-SAB/11046-00A02'처럼 / 로 두 개 적혀 있으면 그대로 옮기세요. 크림 링크가 있으면 링크가 우선입니다.",
  "8) 표 제목이 'OO 도매 리스트'면 supplier에 OO(예: 무우, 열무)를(로고에 업체명이 있으면 그 이름), 거래 조건에 '테이크올'이 있으면 takeAll을 true로, 날짜(예: 2026.10.27)가 보이면 listDate에 2026-10-27 형식으로.",
  "출력 형식: {\"supplier\":\"\",\"listDate\":\"\",\"takeAll\":false,\"vatIncluded\":true,\"items\":[{\"brand\":\"\",\"sku\":\"\",\"skuUnsure\":false,\"name\":\"\",\"size\":\"F\",\"qty\":1,\"wholesalePrice\":0,\"kreamUrl\":\"\",\"kreamUrlUnsure\":false}]}"
].join("\n");
async function ocrList(dataUrl) {
  var r = await ask("ai", { body: { response_format: { type: "json_object" }, messages: [{ role: "user", content: [{ type: "text", text: OCR_PROMPT }, { type: "image_url", image_url: { url: dataUrl, detail: "high" } }] }] } });
  return JSON.parse(r.content || "{}");
}
var BLOCK_RE = /비정상적인 (접근|요청)|접근이 (차단|제한)|Access Denied|자동입력 방지|보안 문자|too many requests|잠시 후 다시 시도/i;
async function pageSafe(opt, chan) { var p = await (chan === "R" ? askR : chan === "W" ? askW : chan === "S" ? askS : ask)("page", opt); if (BLOCK_RE.test(String((p && p.text) || "").slice(0, 3000))) throw new Error("차단·경고 화면이 보여서 멈췄어요 (" + String(opt.url).split("?")[0] + ")"); return p; }
function knorm(s) { return String(s || "").toUpperCase().replace(/[\s\-_.\/]/g, ""); }
function kloose(s) { return knorm(s).replace(/O/g, "0").replace(/[IL]/g, "1").replace(/B/g, "8").replace(/S/g, "5").replace(/Z/g, "2"); }
function kdist(a, b) { var d = [], i, j; for (i = 0; i <= a.length; i++) { d[i] = [i]; } for (j = 1; j <= b.length; j++) d[0][j] = j; for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; }
function ksame(a, b) { if (!a || !b) return 0; if (knorm(a) === knorm(b)) return 2; if (kloose(a) === kloose(b)) return 1; return 0; }
/* 사이즈 비교: "7" = "UK 7", "F"·"ONE SIZE" = 전체 */
function szn(x) { return String(x || "").toUpperCase().replace(/\s/g, ""); }
function szFree(x) { return !x || /^(F|FREE|TU|OS|ONESIZE|UNI|UNIQUE|U|UNISIZE)$/.test(szn(x)); }
function szSame(a, b) { a = szn(a); b = szn(b); if (szFree(a) || szFree(b)) return szFree(a) && szFree(b) || szFree(a); var na = a.replace(/^[A-Z]+/, "").replace(/W$/, ""), nb = b.replace(/^[A-Z]+/, "").replace(/W$/, ""); return a === b || (/^\d/.test(na) && na === nb); }   /* "EU 40"="40", "US 8W"="8" (2026-11-17) */
/* 크림 ?size= 는 크림 옵션 이름 그대로("EU 40", "US 8W")여야 걸러짐 → 페이지에서 본 옵션 이름으로 바꿈 */
function kSizeLabel(k, sz) { var labs = []; ["asks", "bids", "trades"].forEach(function (f) { (k[f] || []).forEach(function (x) { if (x.size && labs.indexOf(x.size) < 0) labs.push(x.size); }); }); var hit = labs.filter(function (l) { return szSame(sz, l); })[0]; if (hit) return hit; var m = labs.map(function (l) { return String(l).match(/^(EU|US|UK|KR|JP)\s+\d+(?:\.5)?(W)?$/); }).filter(Boolean)[0]; if (m && /^\d+(\.5)?W?$/i.test(String(sz).trim())) return m[1] + " " + String(sz).trim().replace(/W$/i, "") + (m[2] || ""); return sz; }   /* "UK7"="7" 은 같게, "XXL"≠"L" (2026-11-13 수정) */
function parseProduct(p) {
  var t = p.text || "", m = p.meta || {}, model = ((t.match(/모델번호\s*\n*\s*([^\n]+)/) || [])[1] || "").trim();
  var trades = [], i = t.indexOf("거래일"), j = t.indexOf("거래 내역 더보기");
  if (i >= 0) { var seg = t.slice(i + 3, j > i ? j : i + 1500), re = /([^\n]+)\n([\d,]+)원\n([^\n]+)/g, mm; while ((mm = re.exec(seg)) && trades.length < 10) trades.push({ size: mm[1].trim(), price: Number(mm[2].replace(/,/g, "")), date: mm[3].trim() }); }
  var tc = t.match(/\n거래\s+([\d,.]+)(만)?\s*\n/) || [];
  /* 95점(하자) 가격 — 계산에 절대 안 씀 (대표님 지시 2026-11-09) */
  var p95 = [], a95 = t.indexOf("95점 동일 상품"), b95 = t.indexOf("95점 동일 상품 더보기");
  if (a95 >= 0) (t.slice(a95, b95 > a95 ? b95 : a95 + 600).match(/[\d,]{5,}원/g) || []).forEach(function (x) { p95.push(Number(x.replace(/[^\d]/g, ""))); });
  /* 판매 입찰 목록(리셀 도우미가 숨은 탭에서 읽어 줌): 빠른배송·사업자(아이콘 있음) / 일반배송 — 95점 가격과 같은 빠른배송 1건은 95점 상품이라 뺌 */
  var asks = [], g = p.kream && p.kream.groups, left95 = p95.slice();
  if (g && g[1]) g[1].forEach(function (a) { var k95 = a.fast ? left95.indexOf(a.price) : -1; if (k95 >= 0) { left95.splice(k95, 1); return; } asks.push({ size: a.opt, price: a.price, fast: !!a.fast }); });
  var res = { url: String(p.url || "").split("?")[0], productId: (String(p.url || "").match(/products\/(\d+)/) || [])[1] || "", name: String(p.title || "").replace(/\s*정품 안심 거래\s*\|\s*KREAM\s*$/, "").trim(), nameEn: m["og:title"] || "", brand: m["product:brand"] || "",
    img: m["og:image"] || "", model: model, price: Number(m["product:price:amount"]) || null, availability: m["product:availability"] || "", p95: p95, asks: asks, asksRead: !!(g && g[1]), tradeCount: tc[1] ? Math.round(Number(tc[1].replace(/,/g, "")) * (tc[2] ? 10000 : 1)) : 0, trades: trades, loggedIn: /로그아웃/.test(t.slice(0, 400)) };
  /* 열무 크림도매 도우미: 거래 내역 창 전체 목록 + 95점 목록(사이즈별). 95점과 사이즈·가격이 같은 빠른배송 판매입찰은 1건씩 뺌 */
  var fu = p.kream && p.kream.full;
  if (fu) {
    var x95 = (p.kream.p95 || []).map(function (q) { return { s: q.opt, price: q.price }; }), all95 = x95.map(function (q) { return q.price; });
    res.p95 = all95; res.asks = []; res.asksRead = true; res.full = true;
    fu.asks.forEach(function (a) { var j = -1; x95.forEach(function (q, n) { if (j < 0 && q.price === a.price && (!q.s || szSame(q.s, a.opt) || szFree(a.opt))) j = n; }); if (j >= 0 && a.fast) { x95.splice(j, 1); return; } res.asks.push({ size: a.opt, price: a.price, fast: a.fast }); });
    res.bids = fu.bids.map(function (b) { return { size: b.opt, price: b.price }; });
    res.trades = fu.trades.filter(function (x) { return all95.indexOf(x.price) < 0; }).map(function (x) { return { size: x.opt, price: x.price, date: x.tail, fast: x.fast }; });
  } else if (p.kream && p.kream.step) res.readNote = p.kream.step;
  return res;
}
function parseSearch(p) {
  if (/검색 결과가 없습니다/.test(p.text || "")) return [];
  var seen = {}, out = []; (p.links || []).forEach(function (a) { var id = (String(a.href).match(/kream\.co\.kr\/products\/(\d+)/) || [])[1]; if (id && !seen[id]) { seen[id] = 1; out.push({ id: id, text: a.text }); } });
  return out.slice(0, 6);
}
async function kreamLookup(sku, url, chan, name, sz) {
  sku = String(sku || "").trim(); var tried = [], best = null, hit = null, seen = {};
  async function check(pid, via) {
    if (!pid || tried.indexOf(pid) >= 0) return null; tried.push(pid);
    var d = parseProduct(await pageSafe({ url: "https://kream.co.kr/products/" + pid + (sz ? "?size=" + encodeURIComponent(sz) : ""), waitFor: "모델번호|발매가", minLen: 300, fast: true }, chan));
    d.via = via; d.match = ksame(d.model, sku); seen[pid] = d; if (!best || d.match > best.match) best = d; return d.match ? d : null;
  }
  async function search(q, via) { var c = parseSearch(await pageSafe({ url: "https://kream.co.kr/search?keyword=" + encodeURIComponent(q), waitFor: "관심|검색 결과가 없습니다", minLen: 200 }, chan)).slice(0, 3); for (var k = 0; k < c.length && !hit; k++) hit = await check(c[k].id, via); }
  var id = (String(url || "").match(/products\/(\d+)/) || [])[1];
  if (id) hit = await check(id, "리스트 링크");
  if (!hit && sku) await search(sku, "품번 검색");
  if (!hit && sku.split(/[\s\-]/).length > 1) await search(sku.split(/[\s\-]/).slice(0, 2).join("-"), "품번 앞부분 검색");
  /* 사진 글자 오인식(1YGV9Y↔1VG9Y, FACCG↔FACQC 등): 리스트에 붙은 크림 링크 상품의 모델번호와 3글자 이내로만 다르면 같은 상품으로 보고 품번을 크림 것으로 고침 */
  if (!hit && best && best.via === "리스트 링크" && best.model && kdist(knorm(best.model), knorm(sku)) <= 3) { hit = best; hit.ocrFixed = best.model; }
  /* 리스트 품번이 사람 실수로 틀렸을 때: 상품명으로 크림 검색 → 첫 후보를 '사진 확인 필요'로 표시 (대표님이 사진 대조 후 확정해야 추천 수량이 나옴) */
  if (!hit && name) {
    var nm = String(name).replace(/\s*-\s*\d{2}(FW|SS)\s*$/i, "").replace(/[^\w가-힣 .]/g, " ").replace(/\s+/g, " ").trim().split(" ").filter(function (w, i, a) { return a.indexOf(w) === i; }).slice(0, 6).join(" ");
    var c2 = parseSearch(await pageSafe({ url: "https://kream.co.kr/search?keyword=" + encodeURIComponent(nm), waitFor: "관심|검색 결과가 없습니다", minLen: 200 }, chan)).slice(0, 3);
    for (var q = 0; q < c2.length && !hit; q++) { var d2 = await check(c2[q].id, "상품명 검색"); if (d2) hit = d2; }
    if (!hit && c2.length) { var nb = seen[c2[0].id]; if (nb) { hit = nb; hit.needConfirm = true; hit.cands = c2; } }
  }
  var r = hit || best || {}; r.verified = !!hit; r.exact = !!(hit && hit.match === 2); r.tried = tried; r.checkedAt = new Date().toISOString(); return r;
}
ERP.helperAsk = ask; ERP.helperOn = helperOn;   /* 소싱 메뉴(메투 카페)에서도 같이 씀 */
function shrink(file) {   /* 사진을 긴 변 2000px JPEG로 줄여서 보냄 (글자는 충분히 읽힘) */
  return new Promise(function (res, rej) {
    var img = new Image(), url = URL.createObjectURL(file);
    img.onload = function () { var k = Math.min(1, 2000 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", 0.92)); };
    img.onerror = function () { rej(new Error("사진을 열 수 없어요: " + file.name)); }; img.src = url;
  });
}
function median(a) { a = a.slice().sort(function (x, y) { return x - y; }); var n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; }
function sizeTrades(k, size) { var tr = k.trades || [], s = String(size || "").toUpperCase(); if (!s || /^(F|FREE|TU|OS|ONE ?SIZE)$/.test(s)) return tr; return tr.filter(function (t) { return szSame(size, t.size); }); }   /* 다른 사이즈 거래는 절대 안 빌려 씀 */
/* 계산 기준가: 빠른배송·사업자 최저 판매입찰가, 없으면 일반배송 — 95점·즉시구매가 대표값은 안 씀 */
function basisPrices(k, size) {
  var all = k.asks || [], free = szFree(size);
  var a = free ? all : all.filter(function (x) { return szSame(size, x.size); });
  function mn(f) { var v = a.filter(f).map(function (x) { return x.price; }); return v.length ? Math.min.apply(null, v) : null; }
  var bs = (k.bids || []).filter(function (x) { return free || szSame(size, x.size); }).map(function (x) { return x.price; });
  return { fast: mn(function (x) { return x.fast; }), normal: mn(function (x) { return !x.fast; }), bid: bs.length ? Math.max.apply(null, bs) : null };
}
async function fetchKream(rows, opt) {
  var bySku = {}, keys = [];
  rows.forEach(function (it) { var key = (it.sku || it.name || it.id) + "|" + (it.kreamUrl || ""); if (!bySku[key]) { bySku[key] = []; keys.push(key); } bySku[key].push(it); });
  /* 속도: 켜져 있는 크림 도우미(열무·재고·리셀)를 같이 써서 여러 상품을 동시에 확인 (각 도우미는 자기 탭 1개씩, 2026-11-16) */
  var chans = opt && opt.chans ? opt.chans : [opt && opt.chan];   /* 동시 확인은 크림 오류 페이지가 떠서 끔 (2026-11-16) */
  var next = 0, stopAll = false;
  async function one(i, ch) {
    if (i && opt && opt.gap) { var sec = opt.gap[0] + Math.random() * (opt.gap[1] - opt.gap[0]); ERP.toast("차단 방지로 " + Math.round(sec) + "초 쉬는 중 · 다음 " + (i + 1) + "/" + keys.length); await new Promise(function (r) { setTimeout(r, sec * 1000); }); }
    var g = bySku[keys[i]], f = g[0]; g.forEach(function (it) { busy[it.id] = 1; }); ERP.render();
    ERP.toast("크림 확인 중 " + (i + 1) + "/" + keys.length + " · " + (f.brand || "") + " " + (f.sku || ""));
    if (opt && opt.onProgress) try { opt.onProgress(i + 1, keys.length, (f.brand || "") + " " + (f.sku || "")); } catch (e) {}
    var k; try { if (ERP.extDead.on) throw new Error("확장이 새로고침됐어요. ERP 페이지를 새로고침(F5)해 주세요."); k = await kreamLookup(f.sku, f.kreamUrl, ch, ((f.brand || "") + " " + (f.name || "")).trim(), (g.filter(function (x) { return !szFree(x.size); })[0] || {}).size); } catch (e) { k = { error: e.message }; if (/멈췄|멈춤|꺼져/.test(e.message)) { g.forEach(function (it) { delete busy[it.id]; }); ERP.toast("⚠ " + e.message); stopAll = true; return; } }
    /* 사이즈별로 크림 페이지(?size=XL)를 따로 열어 그 사이즈의 판매입찰·체결·구매입찰만 읽음 (2026-11-13 대표님 지시) */
    if (k && !k.error && k.verified && k.url) {
      k.bySize = {}; var szs = []; g.forEach(function (it) { if (!szFree(it.size) && szs.indexOf(it.size) < 0) szs.push(it.size); });
      for (var si = 0; si < szs.length; si++) {
        var sz = szs[si];
        var lab = kSizeLabel(k, sz);
        if (si === 0 && lab === sz) {   /* 첫 사이즈는 품번 확인 때 이미 ?size= 페이지로 읽었음 → 다시 안 엶 (속도). 크림 옵션 이름이 다르면(EU 40 등) 다시 엶 */
          k.bySize[sz] = { asks: (k.asks || []).filter(function (a) { return szSame(sz, a.size); }), bids: (k.bids || []).filter(function (b) { return szSame(sz, b.size); }), trades: (k.trades || []).filter(function (t) { return szSame(sz, t.size); }), p95: k.p95 || [], sizeRead: true };
          continue;
        }
        try {
          ERP.toast("사이즈별 시세 읽는 중 · " + (f.sku || "") + " " + sz);
          await new Promise(function (r) { setTimeout(r, 2000 + Math.random() * 1500); });
          var sp = await pageSafe({ url: String(k.url).split("?")[0] + "?size=" + encodeURIComponent(lab), waitFor: "모델번호|발매가", minLen: 300, fast: true }, ch);
          if (!(sp.kream && sp.kream.full) && sp.kg && sp.kg.length) { sp.kream = sp.kream || {}; sp.kream.groups = sp.kg; }
          var pr = parseProduct(sp), kg = sp.kg || [];
          var trs = (pr.trades || []).filter(function (t) { return szSame(sz, t.size); });
          if (!trs.length && kg[0]) trs = kg[0].filter(function (t) { return szSame(sz, t.opt) && pr.p95.indexOf(t.price) < 0; }).map(function (t) { return { size: t.opt, price: t.price, date: "" }; });
          var bds = pr.bids ? pr.bids : (kg[2] || []).map(function (b) { return { size: b.opt, price: b.price }; });
          k.bySize[sz] = { asks: (pr.asks || []).filter(function (a) { return szSame(sz, a.size); }), bids: bds.filter(function (b) { return szSame(sz, b.size); }), trades: trs, p95: pr.p95 || [], sizeRead: true };
        } catch (e) { k.bySize[sz] = { err: e.message }; if (/멈췄|멈춤|꺼져|차단/.test(e.message)) { ERP.toast("⚠ " + e.message); break; } }
      }
    }
    var out = [], logs = [];
    g.forEach(function (it) {
      delete busy[it.id];
      var bs = k && k.bySize && k.bySize[it.size], kk = bs && bs.sizeRead ? Object.assign({}, k, bs, { bySize: undefined }) : k;
      var o = Object.assign({}, it, { extra: Object.assign({}, it.extra || {}, { kream: kk }) });
      if (k && !k.error && k.verified) {
        /* 95점 시세 교란 제거 (대표님 지시 2026-11-16): 95점 판매가와 ±0.5%(최소 5천원) 안의 체결은 95점 거래로 보고 뺌.
           보판(빠른배송) 기준이면 빠른배송 체결만으로 중간값(3건 이상일 때) — 일반배송 체결은 더 싸서 섞으면 낮아짐 */
        var x95 = kk.p95 || [], near95 = function (p) { return x95.some(function (q) { return Math.abs(p - q) <= Math.max(5000, q * 0.005); }); };
        var ba = basisPrices(kk, it.size), ref, trAll = sizeTrades(kk, it.size).filter(function (t) { return !near95(t.price); });
        var trF = trAll.filter(function (t) { return t.fast; }), trUse = ba.fast && trF.length >= 3 ? trF : trAll;
        var tr = trUse.map(function (t) { return t.price; }), md = median(tr.slice(0, 5));
        if (ba.fast || ba.normal) { var askP = ba.fast || ba.normal; ref = md && md < askP ? md : askP;   /* 최근 체결가가 판매입찰보다 낮으면 체결가로 계산 — 구매자는 차트(체결가)를 보고 사기 때문 (대표님 지시 2026-11-14) */
          o.extra.kreamBasis = { fast: ba.fast, normal: ba.normal, bid: ba.bid, trade: md, ask: askP, by: ref === md && md < askP ? "최근 체결가(판매입찰보다 낮음)" : ba.fast ? "빠른배송·사업자" : "일반배송", full: !!k.full }; }
        else { var mp = !szFree(it.size) ? null : k.price && x95.indexOf(k.price) < 0 ? k.price : null; ref = md && mp ? Math.min(md, mp) : (md || mp); o.extra.kreamBasis = { by: "최근 체결가(빠른·일반 판매가 못 읽음" + (k.asksRead ? "" : " — 리셀 도우미 필요") + ")" }; }
        o.kreamPrice = ref || null; o.kreamUrl = k.url || o.kreamUrl;
        if (k.ocrFixed) { o.extra.skuOcr = o.sku; o.sku = k.ocrFixed; }
        o.kreamRecent = (ba.fast || ba.normal ? "빠른 " + (ba.fast ? Number(ba.fast).toLocaleString() : "-") + " · 일반 " + (ba.normal ? Number(ba.normal).toLocaleString() : "-") + " · 바로판매 " + (ba.bid ? Number(ba.bid).toLocaleString() : "-") + (k.p95 && k.p95.length ? " · 95점 제외 " + k.p95.length + "건" : "") + " | " : "") + trUse.slice(0, 5).map(function (t) { return t.date + " " + Number(t.price).toLocaleString(); }).join(" · ");
        o.kreamCheckedAt = new Date().toISOString();
        if (!o.name && k.name) o.name = k.name;
        logs.push({ sku: it.sku || it.name || "", size: it.size || "", kream_url: o.kreamUrl || "", last_trade: md, lowest_ask: o.kreamPrice, trades: o.kreamRecent, source: "helper" });
      }
      out.push(o);
    });
    var rowsDb = out.map(function (o) { return ERP.toRow("kream_wholesale", o); });
    try { await ERP.saveBatch("kream_wholesale", rowsDb); rowsDb.forEach(function (r) { ERP.applyRow("kream_wholesale", r); }); if (logs.length) await S.sb.from("kream_price_log").insert(logs); } catch (e) { ERP.toast(ERP.errMsg(e)); }
  }
  async function worker(ch) { while (!stopAll && next < keys.length) { var i = next++; try { await one(i, ch); } catch (e) { ERP.toast("⚠ " + e.message); } } }
  await Promise.all(chans.slice(0, Math.max(1, Math.min(chans.length, keys.length))).map(worker));
  ERP.render(); ERP.toast("크림 확인을 마쳤어요.");
}
ERP.kreamFetch = fetchKream;
ERP.acts.kreamfetch = function () { var list = items().filter(function (x) { return x.listDate === v.kList; }); if (!list.length) return; if (!isMall(SUP()) && !wholesaleOn()) { ERP.toast("‘로우나 열무 크림도매 도우미’ 확장을 설치해야 빠른배송·일반배송·95점을 나눠 읽어요 (ERP 저장소 tools/kream-wholesale-helper)."); return; } fetchKream(list, isMall(SUP()) ? { gap: [10, 12], chan: "R" } : { chan: "W" }); };
/* 사진 → 표 읽기(ChatGPT, '로우나 도우미') → 도매 리스트 저장 → 크림 시세. pics = [{data: dataURL, name}] */
async function importPhotos(pics, sup, day, opt) {
  opt = opt || {}; var made = [], meta = { takeAll: false, supplier: "" };
  for (var i = 0; i < pics.length; i++) {
    ERP.toast("사진 읽는 중 " + (i + 1) + "/" + pics.length + " (20~60초)");
    try {
      var r = await ocrList(pics[i].data), vat = r.vatIncluded !== false; if (r.takeAll) meta.takeAll = true; if (r.supplier) meta.supplier = String(r.supplier).trim();
      /* 도매처: 열무(밀라노크리처) · 수고개(하이엔드부티크). 리스트 제목이 '무우'·밀라노크리처면 열무, 하이엔드부티크면 수고개 (대표님 2026-11-16) */
      var SUP_ALIAS = { "무우": "열무", "밀라노크리처": "열무", "밀라노크리처 주식회사": "열무", "하이엔드부티크": "수고개" };
      var sp0 = sup === "auto" ? (String(r.supplier || "").trim() || "열무") : sup, sp = SUP_ALIAS[sp0] || sp0;
      (r.items || []).forEach(function (x) {
        var price = num(x.wholesalePrice); if (!price || !(x.sku || x.name)) return;
        made.push({ id: U.uid(), supplier: sp, listDate: day, brand: String(x.brand || "").trim(), sku: String(x.sku || "").trim(), name: String(x.name || "").trim(), kreamUrl: x.kreamUrlUnsure ? "" : String(x.kreamUrl || "").trim(), size: String(x.size || "F").trim() || "F", qty: num(x.qty) || 1, wholesalePrice: vat ? price : Math.round(price * 1.1), kreamPrice: null, kreamRecent: "", decision: "검토", memo: (vat ? "" : "사진 도매가 VAT 별도 → ×1.1 반영 · ") + "사진: " + pics[i].name, extra: { ocr: { skuUnsure: !!x.skuUnsure, urlUnsure: !!x.kreamUrlUnsure, rawUrl: x.kreamUrl || "", file: pics[i].name } } });
      });
    } catch (e) { ERP.toast("⚠ " + pics[i].name + ": " + e.message); }
  }
  /* 같은 사진을 두 번 올려도 중복 안 들어가게: 같은 공급처·날짜에 (크림링크 또는 품번)·사이즈·도매가가 같으면 건너뜀 */
  var dkey = function (o) { return [o.kreamUrl || String(o.sku).toUpperCase().replace(/[^A-Z0-9]/g, ""), String(o.size).toUpperCase(), num(o.wholesalePrice)].join("|"); };
  var had = {}; ERP.list("kream_wholesale").forEach(function (x) { if (x.listDate === day) had[(x.supplier || "열무") + "|" + dkey(x)] = x; });
  var before = made.length, dups = []; made = made.filter(function (o) { var k = o.supplier + "|" + dkey(o); if (had[k]) { if (had[k].id) dups.push(had[k]); return false; } had[k] = 1; return true; });
  if (before && !made.length) { ERP.toast("이미 올린 리스트예요 (" + before + "줄 모두 중복이라 안 넣었어요)."); return opt.wait ? { rows: dups, dup: true, meta: meta } : 0; }
  if (before > made.length) ERP.toast((before - made.length) + "줄은 이미 있어서 뺐어요.");
  if (!made.length) { ERP.toast("사진에서 상품 줄을 찾지 못했어요."); return opt.wait ? { rows: [], meta: meta } : 0; }
  var skNew = "s:" + Date.now(); made.forEach(function (o) { o.extra = Object.assign({}, o.extra, { sheet: skNew }); });   /* 한 번에 올린 사진 묶음 = 시트 하나 */
  var rowsDb = made.map(function (o) { return ERP.toRow("kream_wholesale", o); });
  try { await ERP.saveBatch("kream_wholesale", rowsDb); rowsDb.forEach(function (r) { ERP.applyRow("kream_wholesale", r); }); } catch (e) { ERP.toast(ERP.errMsg(e)); return opt.wait ? { rows: [], meta: meta, err: ERP.errMsg(e) } : 0; }
  v.kSup = made[0].supplier; v.kList = day; v.kSheet = skNew; ERP.render(); ERP.toast(made.length + "줄을 넣었어요. 이제 크림에서 한 상품씩 확인해요 (상품당 10~30초).");
  if (opt.wait) { if (wholesaleOn()) await fetchKream(made, { chan: "W", onProgress: opt.onProgress }); return { rows: made, meta: meta }; }
  /* 2026-11-18 대표님: 도매 리스트 계산 결과는 텔레그램으로 안 보냄 (봇에 직접 보낸 사진만 답장) */
  if (wholesaleOn()) fetchKream(made, { chan: "W" }); else ERP.toast("크림 시세는 ‘로우나 열무 크림도매 도우미’를 켠 뒤 [크림 시세 다시 가져오기]로 채워 주세요.");
  return made.length;
}
function fileToData(f) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(f); }); }
/* 휴대폰(도우미 없음): 사진을 저장소에 올려 두면 PC1 ERP(도우미 켜짐)가 1분 안에 알아서 읽어서 넣음 (대표님 지시 2026-11-12) */
var QKEY = "kream_photo_queue";
function queue() { return Array.isArray(S.SET[QKEY]) ? S.SET[QKEY] : []; }
async function queuePhotos(files, sup, day) {
  var Q = queue().slice(), n = 0;
  for (var i = 0; i < files.length; i++) {
    ERP.toast("사진 올리는 중 " + (i + 1) + "/" + files.length);
    try {
      var data = await shrink(files[i]), blob = await (await fetch(data)).blob(), path = "kream-queue/" + day + "/" + U.uid() + ".jpg";
      var up = await S.sb.storage.from("evidence").upload(path, blob, { contentType: "image/jpeg", upsert: false }); if (up.error) throw up.error;
      Q.push({ path: path, name: files[i].name, sup: sup, day: day, at: new Date().toISOString() }); n++;
    } catch (e) { ERP.toast("⚠ " + files[i].name + ": " + ERP.errMsg(e)); }
  }
  if (n) { await ERP.saveSetting(QKEY, Q); ERP.render(); ERP.toast("사진 " + n + "장을 올렸어요. PC1 ERP가 켜져 있으면 1~2분 안에 읽어서 리스트에 넣어요."); }
}
var qBusy = false;
async function drainQueue() {
  if (qBusy || !helperOn()) return; var Q = queue(); if (!Q.length) return;
  qBusy = true;
  try {
    var by = {};
    Q.forEach(function (q) { var k = q.sup + "|" + q.day; (by[k] = by[k] || []).push(q); });
    for (var k in by) {
      var pics = [];
      for (var i = 0; i < by[k].length; i++) { var d = await S.sb.storage.from("evidence").download(by[k][i].path); if (d.error) continue; pics.push({ data: await fileToData(d.data), name: by[k][i].name + " (휴대폰)" }); }
      if (pics.length) await importPhotos(pics, by[k][0].sup, by[k][0].day);
      var done = by[k].map(function (q) { return q.path; });
      await ERP.saveSetting(QKEY, queue().filter(function (q) { return done.indexOf(q.path) < 0; }));
      await S.sb.storage.from("evidence").remove(done);
    }
  } finally { qBusy = false; }
}
setInterval(function () { try { if (S.SET && queue().length) drainQueue(); } catch (e) {} }, 15 * 1000);   /* 휴대폰 사진 15초마다 확인 (속도) */
ERP.acts.kreamphoto = function () {
  var inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*"; inp.multiple = true;
  inp.onchange = async function () {
    var files = Array.prototype.slice.call(inp.files || []); if (!files.length) return;
    var day = U.today(), sup = SUP();
    if (!helperOn()) { await queuePhotos(files, sup, day); return; }
    var pics = []; for (var i = 0; i < files.length; i++) { try { pics.push({ data: await shrink(files[i]), name: files[i].name }); } catch (e) { ERP.toast("⚠ " + e.message); } }
    await importPhotos(pics, sup, day);
  };
  inp.click();
};
/* ---------- 국내몰 세일 목록 → 후보 ---------- */
function mallSku(name) {
  var t = String(name || "").trim(), m = t.match(/\/\s*([A-Za-z0-9][A-Za-z0-9\-]*\d[A-Za-z0-9\-]*)\s*$/) || t.match(/[_(]\s*([A-Za-z0-9\-]*\d[A-Za-z0-9\-_]{3,})\s*\)?\s*$/) || t.match(/\b([A-Za-z]{1,4}\d{2,}[A-Za-z0-9\-]{2,})\s*$/);
  return m && m[1].replace(/[^0-9]/g, "").length >= 2 ? m[1].trim() : "";
}
function parseMusinsa(p) {
  var ids = {}, out = [], L = String(p.text || "").split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
  (p.links || []).forEach(function (a) { var id = (String(a.href || "").match(/musinsa\.com\/products\/(\d+)/) || [])[1], t = String(a.text || "").trim(); if (id && t && !ids[t]) ids[t] = id; });
  for (var i = 2; i < L.length - 1; i++) {
    var d = L[i].match(/^(\d{1,2})%$/), pr = (L[i + 1].match(/^([\d,]+)원$/) || [])[1]; if (!d || !pr) continue;
    var name = L[i - 1], id = ids[name] || "";
    out.push({ brand: L[i - 2], name: name, disc: +d[1], price: Number(pr.replace(/,/g, "")), id: id, url: id ? "https://www.musinsa.com/products/" + id : "" });
  }
  return out;
}
var mallRunning = false;
ERP.acts.kreammall = async function () {
  if (!resellOn()) { ERP.toast("크롬 확장 ‘로우나 리셀 도우미’가 꺼져 있어요. 설치 후 새로고침(F5)해 주세요."); return; }
  if (mallRunning) { ERP.toast("이미 진행 중이에요."); return; }
  var sup = SUP(), M = MALLS[sup]; if (!M) return; mallRunning = true;
  try {
    ERP.toast(M.label + " 목록 여는 중…");
    var all = parseMusinsa(await pageSafe({ url: M.url, waitFor: "할인율순", minLen: 1000, tries: 15 }, "R"));
    if (!all.length) { ERP.toast("⚠ 목록에서 상품을 읽지 못했어요 (화면 구조가 바뀌었을 수 있어요)."); return; }
    var day = U.today(), have = {}, brands = mallBrands(), skip = { disc: 0, brand: 0, sku: 0, dup: 0 }, made = [];
    ERP.list("kream_wholesale").forEach(function (x) { var m = (x.extra || {}).mall; if (m && m.id && x.supplier === sup && x.listDate === day) have[m.id] = 1; });
    all.forEach(function (x) {
      if (made.length >= mallMax()) return;
      if (x.disc < mallMin()) { skip.disc++; return; }
      var t = (x.brand + " " + x.name).toUpperCase();
      if (brands.length && !brands.some(function (b) { return t.indexOf(b.toUpperCase()) >= 0; })) { skip.brand++; return; }
      var sku = mallSku(x.name); if (!sku) { skip.sku++; return; }
      if (x.id && have[x.id]) { skip.dup++; return; }
      made.push({ id: U.uid(), supplier: sup, listDate: day, brand: x.brand, sku: sku, name: x.name, kreamUrl: "", size: "F", qty: 1, wholesalePrice: x.price, kreamPrice: null, kreamRecent: "", decision: "검토",
        memo: sup + " " + x.disc + "% 세일 · 목록가 " + x.price.toLocaleString("ko-KR") + "원 · 정가 약 " + Math.round(x.price / (1 - x.disc / 100) / 100) * 100 + "원",
        extra: { mall: { site: sup, id: x.id, url: x.url, disc: x.disc, price: x.price, at: new Date().toISOString() } } });
    });
    var why = "목록 " + all.length + "개 중 " + made.length + "개 확인 (할인율 미달 " + skip.disc + " · 브랜드 제외 " + skip.brand + " · 품번 없음 " + skip.sku + " · 오늘 이미 담음 " + skip.dup + ")";
    if (!made.length) { ERP.toast(why); return; }
    var rowsDb = made.map(function (o) { return ERP.toRow("kream_wholesale", o); });
    await ERP.saveBatch("kream_wholesale", rowsDb); rowsDb.forEach(function (r) { ERP.applyRow("kream_wholesale", r); });
    v.kList = day; ERP.render(); ERP.toast(why);
    await fetchKream(made, { gap: [10, 12], chan: "R" });
  } catch (e) { ERP.toast("⚠ " + e.message); }
  finally { mallRunning = false; }
};
ERP.acts.kreamadd = function () { open(null, v.kSheet && v.kSheet !== "*" ? { extra: { sheet: v.kSheet } } : undefined); };
function shownRows() { return items().filter(function (x) { return x.listDate === v.kList && inSheet(x); }); }
ERP.acts.kckall = async function () { var L = shownRows().filter(function (x) { return x.decision !== "매입" && x.decision !== "제외"; }); for (var i = 0; i < L.length; i++) { var it = L[i], ex = Object.assign({}, it.extra); if (!num(ex.buyQty)) ex.buyQty = num(it.qty); await ERP.save("kream_wholesale", Object.assign({}, it, { decision: "매입", extra: ex })); } ERP.toast(L.length + "줄 체크했어요 (‘제외’ 줄은 빼고)"); ERP.render(); };
ERP.acts.kcknone = async function () { var L = shownRows().filter(function (x) { return x.decision === "매입"; }); for (var i = 0; i < L.length; i++) await ERP.save("kream_wholesale", Object.assign({}, L[i], { decision: "검토" })); ERP.toast(L.length + "줄 체크를 풀었어요"); ERP.render(); };
ERP.acts.kshname = async function () { var L = shownRows(); if (!L.length) return; var cur = (L[0].extra || {}).sheetName || ""; var n = prompt("시트 이름 (예: 오전 리스트, 무우 2차)", cur); if (n == null) return; n = n.trim(); for (var i = 0; i < L.length; i++) { var ex = Object.assign({}, L[i].extra, { sheet: sheetKey(L[i]) }); if (n) ex.sheetName = n; else delete ex.sheetName; await ERP.save("kream_wholesale", Object.assign({}, L[i], { extra: ex })); } ERP.render(); };
ERP.acts.kdelall = async function () { var L = shownRows(); if (!L.length) return; var buy = L.filter(function (x) { return x.decision === "매입" && ((x.extra || {}).buyStage || (x.extra || {}).stockCode); }).length;
  if (!confirm((v.kSheet && v.kSheet !== "*" ? "이 시트" : v.kList + " 리스트") + " " + L.length + "줄을 모두 지울까요?" + (buy ? "\n⚠ 그중 " + buy + "줄은 ‘크림도매 매입’에서 진행 중이에요." : "") + "\n지우면 되돌릴 수 없어요.")) return;
  var n = 0; for (var i = 0; i < L.length; i++) if (await ERP.remove("kream_wholesale", L[i].id)) n++; v.kSheet = ""; ERP.toast(n + "줄을 지웠어요"); ERP.render(); };
ERP.acts.kreamnewlist = function () { v.kList = U.today(); open(null, { listDate: U.today() }); };
ERP.kreamRowsX = function (list) { return list.map(function (it) { var c = calc(it); return { "공급처": it.supplier, "리스트": it.listDate, "브랜드": it.brand, "품번": it.sku, "상품명": it.name, "사이즈": it.size, "수량": num(it.qty), "도매가": num(it.wholesalePrice), "크림판매가": it.kreamPrice == null ? "" : num(it.kreamPrice), "개당실이익": c ? Math.round(c.real) : "", "이익률": c ? Math.round(c.rate * 1000) / 10 + "%" : "", "합계이익": c ? Math.round(c.real * num(it.qty)) : "", "손익분기가": c ? Math.round(c.breakeven) : "", "판단": c ? c.verdict : "", "추천수량": recQty(it, c), "크림품번확인": ((it.extra || {}).kream || {}).verified ? (((it.extra || {}).kream || {}).model || "") : "미확인", "크림즉시구매가": ((it.extra || {}).kream || {}).price || "", "누적거래": ((it.extra || {}).kream || {}).tradeCount || "", "결정": it.decision, "최근체결": it.kreamRecent || "", "크림링크": it.kreamUrl || "" }; }); };
ERP.acts.kreamexport = function () { ERP.downloadBlob("크림도매_" + SUP() + "_" + v.kList + ".xlsx", ERP.xlsxBlob([{ name: SUP() + " 도매", rows: ERP.kreamRowsX(items().filter(function (x) { return x.listDate === v.kList; })) }])); };

/* 가져오기 파일: {format:'rowna-erp-kream-v1', items:[...snake_case...], price_log:[...]} */
ERP.importers = ERP.importers || {};
ERP.importers["rowna-erp-kream-v1"] = async function (data, say) {
  say("크림 도매 리스트 저장 중"); await ERP.saveBatch("kream_wholesale", data.items || []);
  if (data.price_log && data.price_log.length) { var r = await S.sb.from("kream_price_log").insert(data.price_log); if (r.error) throw r.error; }
  return { kind: "크림 도매 리스트", summary: (data.supplier || "") + " " + (data.list_date || "") + " · 상품 " + (data.items || []).length + "줄, 시세 기록 " + ((data.price_log || []).length) + "건" };
};
/* ===================== 텔레그램 자동계산 봇 (대표님 지시 2026-11-13) =====================
   흐름: 텔레그램 봇에 리스트 사진(또는 이미지 파일) 전송 → PC1 ERP가 5초마다 확인 → 사진 읽기(로우나 도우미)
        → 크림 사이즈별 시세(열무 크림도매 도우미) → 계산 → 진행 상황·결과를 같은 대화방에 답장
   보안: 봇 토큰은 이 PC 브라우저에만 저장(서버·드라이브에 안 올림). 처음 /start 보낸 대화방 1곳만 응답, 나머지는 무시.
   한 PC에서만 켜기(두 PC가 같이 켜면 메시지를 나눠 가져가요). */
var TGK = { tok: "rowna_tg_token", chat: "rowna_tg_chat", off: "rowna_tg_off", on: "rowna_tg_on", log: "rowna_tg_log" };
var TG = { busy: false, lastPoll: 0, err: "", jobs: [] };
function lsg(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
function lss(k, v) { try { if (v === "" || v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
ERP.kreamCalc = function (it) { return calc(it); }; ERP.tgOn = function () { return tgOn(); };
function tgOn() { return !!(lsg(TGK.tok) && lsg(TGK.on) === "1"); }
function tgLog(t) { var a = []; try { a = JSON.parse(lsg(TGK.log) || "[]"); } catch (e) {} a.unshift({ at: new Date().toISOString(), t: String(t).slice(0, 300) }); lss(TGK.log, JSON.stringify(a.slice(0, 40))); }
async function tgApi(m, body) {
  /* JSON 헤더를 쓰면 브라우저 사전요청(CORS)에 막혀서, 폼 형식으로 보냄 */
  var fd = new URLSearchParams(); Object.keys(body || {}).forEach(function (k) { var x = body[k]; if (x != null) fd.append(k, typeof x === "object" ? JSON.stringify(x) : String(x)); });
  var r = await fetch("https://api.telegram.org/bot" + lsg(TGK.tok) + "/" + m, { method: "POST", body: fd });
  var j = await r.json(); if (!j.ok) throw new Error("텔레그램: " + (j.description || r.status)); return j.result;
}
function th(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
ERP.tgSend = function (t, x) { return tgSend(t, x); };
function tgSend(text, extra) { if (!lsg(TGK.chat)) return Promise.resolve(null); return tgApi("sendMessage", Object.assign({ chat_id: lsg(TGK.chat), text: text, parse_mode: "HTML", disable_web_page_preview: true }, extra || {})).catch(function (e) { tgLog("보내기 실패 " + e.message); return null; }); }
function tgEdit(msg, text) { if (!msg) return tgSend(text); return tgApi("editMessageText", { chat_id: lsg(TGK.chat), message_id: msg.message_id, text: text, parse_mode: "HTML", disable_web_page_preview: true }).catch(function () { return null; }); }
async function tgPhoto(fid) {
  var f = await tgApi("getFile", { file_id: fid });
  var url = "https://api.telegram.org/file/bot" + lsg(TGK.tok) + "/" + f.file_path, b;
  try { var r = await fetch(url); if (!r.ok) throw new Error("사진 내려받기 실패 " + r.status); b = await r.blob(); }
  catch (e) {   /* 브라우저에선 텔레그램 파일 서버가 막힘 → 열무 크림도매 도우미(1.3.0+)가 대신 받음 */
    var du = await askW("fetchimg", { url: url }); b = await (await fetch(du)).blob(); }
  return await shrink(new File([b], "tg.jpg", { type: b.type || "image/jpeg" }));
}
var w0 = function (n) { return n == null || isNaN(n) ? "–" : Math.round(n).toLocaleString("ko-KR"); };
/* 결과 메시지: 상품별 판단 + 리스트 전체(테이크올) 판단 */
function tgReport(rows, meta, sec) {
  rows = rows.map(function (r) { return ERP.DATA.kream_wholesale.get(r.id) || r; });
  var L = [], T = { q: 0, w: 0, ask: 0, trd: 0, rq: 0, rqReal: 0, miss: 0, conf: 0 };
  rows.forEach(function (it) {
    var c = calc(it), q = num(it.qty), k = (it.extra || {}).kream || {}, b = KB(it), sp = speed(k), rq = recQty(it, c);
    var ct = b.trade ? calc(Object.assign({}, it, { kreamPrice: b.trade })) : null;
    var useT = ct && c && ct.real < c.real ? ct : c;   /* 보수적으로: 체결가 기준이 더 낮으면 그걸로 합계 */
    T.q += q; T.w += cost(it) * q; if (c) T.ask += c.real * q; if (useT) T.trd += useT.real * q; if (rq) { T.rq += rq; T.rqReal += (useT || c).real * rq; }
    var head = (c ? (c.verdict === "추천" ? "✅" : c.verdict === "검토" ? "🟡" : "❌") : "❓") + " <b>" + th((it.brand || "") + " " + (it.sku || "")) + "</b> " + th(it.size || "F") + " ×" + q;
    var body = [];
    if (k.needConfirm && !(it.extra || {}).confirmed) { T.conf++; body.push("🔍 리스트 품번으로 못 찾아 상품명으로 찾음 → 크림 " + th(k.model) + " 사진 확인 필요"); }
    if (!c) { T.miss++; body.push(k.error ? "크림 확인 실패: " + th(k.error) : !k.verified ? "크림에서 같은 품번을 못 찾음" : th(it.size) + " 판매입찰 없음"); }
    else {
      body.push("도매 " + w0(cost(it)) + " → 보판 " + w0(b.fast) + " / 일반 " + w0(b.normal) + (b.trade ? " · 체결 " + w0(b.trade) : ""));
      body.push("기준 " + w0(it.kreamPrice) + "(" + th(b.by || "") + ") → 개당 <b>" + (c.real >= 0 ? "+" : "") + w0(c.real) + "</b> (" + (c.rate * 100).toFixed(1) + "%)");
      body.push("거래량 <b>" + th(c.volGrade) + "</b>" + (c.tc ? " (누적 " + c.tc + "건)" : "") + (c.thin ? " ⚠ 거래가 적어 이익률과 상관없이 소량만" : ""));
      body.push((sp ? (k.sizeRead ? th(it.size) + " " : "") + "월 " + sp.perMonth + "건" + (q > 1 && sp.perMonth ? " · " + q + "개 소진 " + (Math.round(q / sp.perMonth * 10) / 10) + "개월" : "") : "최근 체결 없음") + " · 추천 " + (rq || 0) + "개" + (tgt(it) ? " · 8% 목표가 " + w0(tgt(it)) : ""));
      if (b.trade && (b.fast || b.normal) > b.trade * 1.08) body.push("⚠ 판매입찰이 최근 체결가보다 " + Math.round(((b.fast || b.normal) / b.trade - 1) * 100) + "% 높음 → 체결가로 계산 (이 가격엔 잘 안 팔림)");
    }
    L.push(head + "\n   " + body.join("\n   "));
  });
  var sup = (rows[0] && rows[0].supplier) || meta.supplier || "", day = (rows[0] && rows[0].listDate) || U.today();
  var all = "📦 리스트 전체 " + T.q + "개 · 도매 " + w0(T.w) + "원\n💰 전부 사면 예상 이익 <b>" + w0(T.trd) + "원</b> (보수적·체결가 기준)" + (Math.round(T.ask) !== Math.round(T.trd) ? " / 보판가 기준 " + w0(T.ask) + "원" : "");
  var verdict = T.miss ? "❓ 시세 못 찾은 상품 " + T.miss + "개 — 확인 후 판단" : T.trd > 0 && T.trd / T.w >= 0.08 ? "👉 <b>테이크올 추천</b> (전체 이익률 " + (T.trd / T.w * 100).toFixed(1) + "%)" : T.trd > 0 ? "👉 <b>테이크올 검토</b> (전체 이익률 " + (T.trd / T.w * 100).toFixed(1) + "% — 얇음, 단가 협상 권장)" : "👉 <b>테이크올 비추천</b> (전체 손실 예상)";
  if (!meta.takeAll) verdict += "\n🛒 골라 사면: 추천 " + T.rq + "개 · 예상 이익 " + w0(T.rqReal) + "원";
  var bud = num(S.SET.kream_budget) || 5000000, bp = budgetPick(rows, bud);
  if (bp.qty) verdict += "\n\n💼 <b>예산 " + w0(bud) + "원 추천 조합</b> (거래량 우선)\n" + bp.lines.map(function (l) { return " • " + th((l.it.brand || "") + " " + (l.it.name || l.it.sku || "").slice(0, 22) + " " + (l.it.size && !szFree(l.it.size) ? l.it.size : "")) + " ×" + l.n + " = " + w0(cost(l.it) * l.n) + " → +" + w0(l.real * l.n) + " (" + th(l.c.volGrade) + ")"; }).join("\n") + "\n 합계 " + w0(bp.whole) + "원 → 예상 이익 <b>" + w0(bp.real) + "원</b>";
  if (T.conf) verdict += "\n🔍 사진 확인 필요 " + T.conf + "건 (ERP에서 [같은 상품 맞음] 눌러야 확정)";
  return "🧾 <b>" + th(sup) + " " + th(day) + "</b>" + (meta.takeAll ? " · 테이크올 조건" : "") + "\n\n" + L.join("\n\n") + "\n\n" + all + "\n" + verdict + "\n\n⏱ " + Math.round(sec) + "초 · <a href=\"" + location.origin + location.pathname + "#kream-yeolmu\">ERP에서 보기</a>";
}
function tgNotifyRows(rows, meta) { if (!tgOn() || !rows || !rows.length) return; tgSend(tgReport(rows, meta || {}, 0).replace(/\n\n⏱ 0초 · /, "\n\n")); }
async function tgJob(msgs) {
  var t0 = Date.now(), cap = msgs.map(function (m) { return m.caption || ""; }).join(" ").trim();
  var sup = (cap.match(/(?:공급처|업체)\s*[:：]?\s*([^\s,]+)/) || [])[1] || (suppliers().filter(function (s) { return cap.indexOf(s) >= 0; })[0]) || "auto";
  var pm = await tgSend("📥 리스트 사진 " + msgs.length + "장 받았어요 · 읽는 중… (20~60초)");
  if (!helperOn()) { await tgEdit(pm, "⚠ PC1 ERP에서 ‘로우나 도우미’(사진 읽기)가 꺼져 있어요. 크롬 확장을 켜 주세요."); return; }
  if (!wholesaleOn()) await tgSend("⚠ ‘열무 크림도매 도우미’가 꺼져 있어 크림 시세는 못 읽어요. 사진만 ERP에 넣을게요.");
  var pics = [];
  for (var i = 0; i < msgs.length; i++) {
    var m = msgs[i], fid = m.photo ? m.photo[m.photo.length - 1].file_id : m.document && /^image\//.test(m.document.mime_type || "") ? m.document.file_id : null;
    if (!fid) continue;
    try { pics.push({ data: await tgPhoto(fid), name: "텔레그램 " + (i + 1) }); } catch (e) { await tgSend("⚠ " + th(e.message)); }
  }
  if (!pics.length) { await tgEdit(pm, "⚠ 사진을 못 받았어요."); return; }
  var res = await importPhotos(pics, sup, U.today(), { wait: true, onProgress: function (n, tot, label) { tgEdit(pm, "🔎 크림 확인 중 " + n + "/" + tot + " · " + th(label)); } });
  if (!res.rows.length) { await tgEdit(pm, "⚠ 사진에서 상품 줄을 못 찾았어요" + (res.err ? " (" + th(res.err) + ")" : "") + ". 표가 잘 보이게 다시 보내 주세요."); return; }
  if (res.dup) { var miss = res.rows.filter(function (r) { return r.kreamPrice == null; }); if (miss.length && wholesaleOn()) await fetchKream(miss, { chan: "W" }); }
  /* 결과는 한 번만: '읽는 중' 메시지는 지우고 결과만 새로 보냄(알림 1번) — 대표님 2026-11-19 */
  if (pm && pm.message_id) await tgApi("deleteMessage", { chat_id: lsg(TGK.chat), message_id: pm.message_id }).catch(function () {});
  await tgSend((res.dup ? "♻ 이미 받은 리스트라 지난 계산이에요.\n\n" : "") + tgReport(res.rows, res.meta || {}, (Date.now() - t0) / 1000));
  tgLog("처리 " + res.rows.length + "줄 " + Math.round((Date.now() - t0) / 1000) + "초");
}
async function tgText(m) {
  var t = String(m.text || "").trim();
  if (/^\/start/.test(t)) { await tgSend("🤖 로우나 크림 계산봇이에요.\n도매 리스트 <b>사진(여러 장 가능)</b>을 보내면 크림 사이즈별 시세·거래량으로 계산해서 답장해요.\n캡션에 공급처를 적으면(예: 수고개) 그 이름으로 저장해요.\n\n/오늘 /정산 /잔액 /보판 /last /status · /help"); return; }
  if (/^\/status/.test(t)) { await tgSend("상태: 사진 읽기 도우미 " + (helperOn() ? "✅" : "❌") + " · 열무 크림도매 도우미 " + (wholesaleOn() ? "✅" : "❌") + " · 대기 " + TG.jobs.length + "건" + (TG.err ? "\n최근 오류: " + th(TG.err) : "")); return; }
  if (/^\/오늘|^\/today/i.test(t)) {
    var today = U.today(), yd = U.shiftDay ? U.shiftDay(today, -1) : today, yAgg = ERP.aggregate(function (d) { return d === yd; }), tAgg = ERP.aggregate(function (d) { return d === today; });
    await tgSend("☀ <b>오늘·어제 요약</b>\n어제: " + yAgg.n + "건 · " + won(yAgg.rev) + "원\n오늘: " + tAgg.n + "건 · " + won(tAgg.rev) + "원\n이번 달 매출: " + won(ERP.aggregate(function (d) { return U.ym(d) === today.slice(0, 7); }).rev) + "원");
    return;
  }
  if (/^\/정산|^\/settle/i.test(t)) {
    var byP = {}; ERP.list("sales").forEach(function (s) { if (ERP.excluded(s)) return; var d = ERP.derive(s); if (d.st === "확정") return; var p = s.platformId || "-"; byP[p] = (byP[p] || 0) + d.settled; });
    var L = Object.keys(byP).map(function (p) { return [ERP.platName(p), byP[p]]; }).sort(function (a, b) { return b[1] - a[1]; });
    var tot = L.reduce(function (a, x) { return a + x[1]; }, 0);
    await tgSend("💎 <b>정산 미확정 (들어올 돈)</b>\n합계: " + won(tot) + "원\n\n" + L.slice(0, 10).map(function (x) { return "· " + x[0] + ": " + won(x[1]); }).join("\n"));
    return;
  }
  if (/^\/잔액|^\/balance/i.test(t)) {
    var bt = (S.SET.bank_tx || {}).rows || [], last = bt.filter(function (x) { return x.bal != null; })[0];
    var cp = S.SET.card_plan || {}, ym = U.today().slice(0, 7), cardM = 0, fixM = 0;
    (cp.items || []).forEach(function (it) { var A = num(it.amount), N = Math.max(1, num(it.months) || 1), per = Math.floor(A / N), ks = []; for (var i = 0; i < N; i++) ks.push(""); var first = it.first || ""; if (!first) { var dd = (it.date || U.today()).slice(0, 7); var y = +dd.slice(0, 4), m = +dd.slice(5, 7); m++; if (m > 12) { m = 1; y++; } first = y + "-" + ("0" + m).slice(-2); } /* find ym in schedule */ for (var i2 = 0; i2 < N; i2++) { var y2 = +first.slice(0, 4), m2 = +first.slice(5, 7) - 1 + i2; y2 += Math.floor(m2 / 12); m2 = ((m2 % 12) + 12) % 12; var mk = y2 + "-" + ("0" + (m2 + 1)).slice(-2); if (mk === ym) cardM += per + (i2 === 0 ? A - per * N : 0); } });
    (cp.fixed || []).forEach(function (f) { if (f.until && f.until < ym) return; fixM += num(f.amount); });
    await tgSend("🏦 <b>잔액 · 이번 달 나갈 돈</b>\n통장: " + (last ? won(last.bal) + "원 (" + last.date + ")" : "데이터 없음") + "\n카드 할부: " + won(cardM) + "원\n고정 지출: " + won(fixM) + "원\n합계: " + won(cardM + fixM) + "원" + (last ? "\n잔액 − 나갈 돈: " + won(last.bal - cardM - fixM) + "원" : ""));
    return;
  }
  if (/^\/보판|^\/bopan/i.test(t)) {
    var ks = (S.SET.kream_sync || {}).items || {}, due = Object.values(ks).filter(function (it) { return it.st === "발송요청"; });
    function hL(x) { var m = String(x || "").match(/(\d+):(\d{2}):(\d{2})/); return m ? +m[1] + (+m[2]) / 60 : null; }
    due.sort(function (a, b) { return (hL(a["남은 시간"]) || 999) - (hL(b["남은 시간"]) || 999); });
    var g = {}; due.forEach(function (it) { var k = it.model + " " + (it["사이즈"] || ""); g[k] = g[k] || { n: 0, h: hL(it["남은 시간"]) }; g[k].n++; });
    var lines = Object.keys(g).map(function (k) { return "· " + k + " ×" + g[k].n + (g[k].h != null ? " <b>" + Math.round(g[k].h) + "h</b>" : ""); });
    await tgSend("📦 <b>크림 보판 발송요청</b> " + due.length + "건\n" + (lines.length ? lines.slice(0, 15).join("\n") : "없어요"));
    return;
  }
  if (/^\/help|^\/명령|^\/commands/i.test(t)) { await tgSend("🤖 명령어\n/오늘 — 오늘·어제 매출\n/정산 — 쇼핑몰별 정산 미확정\n/잔액 — 통장 잔액·이번 달 나갈 돈\n/보판 — 크림 보판 발송 기한\n/last — 마지막 도매 리스트\n/status — 도우미 상태"); return; }
  if (/^\/last/.test(t)) { var ds = ERP.list("kream_wholesale").map(function (x) { return x.listDate + "|" + (x.supplier || "열무"); }).sort().reverse()[0]; if (!ds) { await tgSend("리스트가 없어요."); return; } var p = ds.split("|"); await tgSend(tgReport(ERP.list("kream_wholesale").filter(function (x) { return x.listDate === p[0] && (x.supplier || "열무") === p[1]; }), {}, 0)); return; }
  await tgSend("사진을 보내 주세요. (/status · /last)");
}
async function tgPoll() {
  if (TG.busy || !tgOn()) return; TG.busy = true;
  try {
    var ups = await tgApi("getUpdates", { offset: Number(lsg(TGK.off) || 0), timeout: 0, allowed_updates: ["message"] }); TG.lastPoll = Date.now(); TG.err = "";
    var groups = {}, order = [];
    for (var i = 0; i < ups.length; i++) {
      var u = ups[i], m = u.message; lss(TGK.off, String(u.update_id + 1)); if (!m) continue;
      var cid = String(m.chat && m.chat.id);
      if (!lsg(TGK.chat)) { if (/^\/start/.test(m.text || "")) { lss(TGK.chat, cid); tgLog("대화방 연결 " + cid); } else continue; }
      if (cid !== lsg(TGK.chat)) { tgLog("다른 대화방 무시 " + cid); continue; }
      if (m.photo || (m.document && /^image\//.test(m.document.mime_type || ""))) { var gk = m.media_group_id || ("m" + m.message_id); if (!groups[gk]) { groups[gk] = []; order.push(gk); } groups[gk].push(m); }
      else if (m.text) await tgText(m);
    }
    order.forEach(function (gk) { TG.jobs.push(groups[gk]); });
  } catch (e) { TG.err = e.message; } finally { TG.busy = false; }
  tgRun();
}
async function tgRun() {   /* 리스트는 한 번에 하나씩(크림 차단 방지) */
  if (TG.running || !TG.jobs.length) return; TG.running = true;
  try { while (TG.jobs.length) { var j = TG.jobs.shift(); try { await tgJob(j); } catch (e) { TG.err = e.message; tgLog("오류 " + e.message); await tgSend("⚠ 처리 중 오류: " + th(e.message)); } } } finally { TG.running = false; }
}
/* 같은 PC에 ERP 탭이 여러 개면 한 탭만 봇을 처리 (중복 계산 방지) */
var TG_TAB = Math.random().toString(36).slice(2);
function tgLead() { var now = Date.now(), cur = {}; try { cur = JSON.parse(lsg("rowna_tg_lock") || "{}"); } catch (e) {} if (!cur.id || cur.id === TG_TAB || now - (cur.t || 0) > 15000) { lss("rowna_tg_lock", JSON.stringify({ id: TG_TAB, t: now })); return true; } return false; }
setInterval(function () { try { if (S.SET && tgOn() && (TG.running || tgLead())) { if (TG.running) lss("rowna_tg_lock", JSON.stringify({ id: TG_TAB, t: Date.now() })); tgPoll(); } } catch (e) {} }, 5000);
ERP.tgReport = tgReport;
/* 안전장치: 사진은 읽혔는데 크림 시세가 안 채워진 줄(최근 2일)이 있으면 1분마다 자동으로 다시 확인 (PC1·열무 도우미 켜진 곳만) */
var autoBusy = false;
setInterval(async function () {
  try {
    if (autoBusy || !S.SET || !wholesaleOn() || qBusy || TG.running) return;
    var lo = U.shiftDay ? U.shiftDay(U.today(), -1) : U.today();
    var rows = ERP.list("kream_wholesale").filter(function (x) { return !isMall(x.supplier) && (x.listDate || "") >= lo && x.kreamPrice == null && (!(x.extra || {}).kream || (ERP.extDead.re.test(((x.extra || {}).kream || {}).error || "") && !ERP.extDead.retried[x.id])) && !busy[x.id] && Date.now() - new Date(x.createdAt || 0) > 90 * 1000; });
    if (!rows.length) return;
    rows.forEach(function (x) { ERP.extDead.retried[x.id] = 1; }); autoBusy = true; await fetchKream(rows, { chan: "W" });
  } catch (e) {} finally { autoBusy = false; }
}, 60 * 1000);
/* 크림 매입(매입 확정 상품)만 하루 2번(09시·21시) 시세 자동 확인 — 대표님 2026-11-18: "내가 매입한 상품만 시세 확인"
   팔린 것(판매일 있음)은 뺌. 여러 PC에서 ERP를 켜 놔도 한 번만 돌도록 마지막 시각을 app_settings(kb_price_auto)에 기록 */
function kbSlot() { var n = new Date(), s = new Date(n); s.setMinutes(0, 0, 0); if (n.getHours() >= 21) s.setHours(21); else if (n.getHours() >= 9) s.setHours(9); else { s.setDate(s.getDate() - 1); s.setHours(21); } return s.getTime(); }
setInterval(async function () {
  try {
    if (autoBusy || !S.SET || !wholesaleOn() || qBusy || TG.running) return;
    var st = S.SET.kb_price_auto || {}; if ((st.last || 0) >= kbSlot()) return;
    var rows = ERP.list("kream_wholesale").filter(function (x) { var e = x.extra || {}; return x.decision === "매입" && e.buyDate && !e.soldDate && !busy[x.id]; });
    st = { last: Date.now(), n: rows.length }; await S.sb.from("app_settings").upsert({ key: "kb_price_auto", value: st }); S.SET.kb_price_auto = st;
    if (!rows.length) return;
    autoBusy = true; ERP.toast("크림 매입 " + rows.length + "줄 시세 자동 확인 (09·21시)"); await fetchKream(rows, { chan: "W" });
  } catch (e) {} finally { autoBusy = false; }
}, 5 * 60 * 1000);
function tgPanel() {
  var on = tgOn(), has = !!lsg(TGK.tok), log = []; try { log = JSON.parse(lsg(TGK.log) || "[]"); } catch (e) {}
  return '<div class="panel"><h2>🤖 텔레그램 자동계산 봇 <small class="muted">(이 PC에서만 · PC1 권장)</small></h2>' +
    '<p>' + (on ? '<span class="pill p-good">켜짐</span> ' : '<span class="pill p-mute">꺼짐</span> ') + (lsg(TGK.chat) ? '대화방 연결됨' : (has ? '봇에게 <b>/start</b>를 보내면 연결돼요' : '')) + (TG.lastPoll ? ' · 마지막 확인 ' + new Date(TG.lastPoll).toLocaleTimeString("ko-KR") : "") + (TG.err ? ' · <span class="neg">' + esc(TG.err) + "</span>" : "") + "</p>" +
    '<div class="fg narrow"><div class="fd"><label for="tg-tok">봇 토큰 (BotFather에서 받은 값 · 이 PC에만 저장)</label><input id="tg-tok" type="password" autocomplete="off" placeholder="' + (has ? "저장됨 — 바꿀 때만 입력" : "123456:ABC…") + '"></div></div>' +
    '<div class="tools"><button class="btn pri" data-act="tgsave">저장하고 켜기</button> <button class="btn" data-act="tgoff">' + (on ? "끄기" : "켜기") + '</button> <button class="btn" data-act="tgtest">테스트 메시지</button> <button class="btn" data-act="tgreset">연결 초기화</button></div>' +
    (log.length ? '<details><summary>최근 기록</summary><small>' + log.slice(0, 10).map(function (x) { return esc(x.at.slice(5, 16).replace("T", " ") + " " + x.t); }).join("<br>") + "</small></details>" : "") + "</div>";
}
ERP.acts.tgsave = async function () { var v2 = (document.getElementById("tg-tok") || {}).value || ""; v2 = v2.trim(); if (v2) lss(TGK.tok, v2); if (!lsg(TGK.tok)) { ERP.toast("토큰을 넣어 주세요."); return; } try { var me = await tgApi("getMe"); await tgApi("deleteWebhook", {}); lss(TGK.on, "1"); ERP.toast("@" + me.username + " 연결됨. 텔레그램에서 봇에게 /start 를 보내세요."); } catch (e) { ERP.toast("⚠ " + e.message); } ERP.render(); };
ERP.acts.tgoff = function () { lss(TGK.on, tgOn() ? "" : "1"); ERP.render(); };
ERP.acts.tgtest = async function () { if (!lsg(TGK.chat)) { ERP.toast("먼저 봇에게 /start 를 보내 주세요."); return; } await tgSend("✅ ERP 연결 테스트 — " + new Date().toLocaleString("ko-KR")); ERP.toast("보냈어요."); };
ERP.acts.tgreset = function () { lss(TGK.chat, ""); lss(TGK.off, ""); ERP.toast("대화방 연결을 지웠어요. 봇에게 /start 를 다시 보내세요."); ERP.render(); };
/* ===================== 견적서(주문 요청서) — 체크한 상품으로 바로 만들기 (대표님 지시 2026-11-16) =====================
   열무·무우가 보내는 '도매 리스트' 양식과 같은 모양(브랜드·이미지·품번·제품명·크림 링크·사이즈·수량·도매가·합계·안내사항).
   내보내기: 이미지(카톡 공유/저장) · PDF(인쇄) · 카톡 텍스트 복사 */
function qset() { var all = S.SET.kream_quote || {}, sp = (all.sup || {})[SUP()] || {};
  var me = Object.assign({ biz: "미라클럭스", ceo: "신소희", bizno: "845-03-02227", email: "", addr: "", phone: "" }, all.me || {});
  return { title: all.title || "견적서", me: me, supInfo: sp.info || SUP() }; }
function meLine(me) { return [me.biz, me.ceo ? "대표 " + me.ceo : "", me.bizno ? "사업자번호 : " + me.bizno : "", me.phone ? "연락처 : " + me.phone : "", me.email ? "이메일 : " + me.email : ""].filter(Boolean).join(" · ") + (me.addr ? '<br><span style="padding-left:56px">주소 : ' + esc(me.addr) + "</span>" : ""); }
function qrows() { return ERP.list("kream_wholesale").filter(function (x) { return (x.supplier || "열무") === SUP() && x.listDate === v.kList && x.decision === "매입" && inSheet(x); }); }
function qqty(it) { var b = num((it.extra || {}).buyQty); return b > 0 ? b : num(it.qty); }
function qhtml(rows, q, sup, day) {
  var T = { n: 0, w: 0 }, groups = {}, order = [];
  rows.forEach(function (it) { var k = (it.sku || "") + "|" + (it.brand || ""); if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(it); });
  var tr = order.map(function (key, gi) {
    var g = groups[key], f = g[0], k = (f.extra || {}).kream || {}, img = k.img && !/og-image/.test(k.img) ? "https://wsrv.nl/?url=" + encodeURIComponent(String(k.img).split("?")[0] + "?type=m") + "&w=160&h=160&fit=contain&bg=white&output=png" : "";   /* 크림 이미지는 외부 사이트에서 막혀서 이미지 중계(wsrv.nl)로 표시 → 이미지 저장에도 들어감 */
    var qsum = g.reduce(function (s, it) { return s + qqty(it); }, 0), price = cost(f), sum = g.reduce(function (s, it) { return s + qqty(it) * cost(it); }, 0);
    T.n += qsum; T.w += sum;
    var sizes = g.map(function (it) { return '<div>' + esc(it.size || "F") + "</div>"; }).join("") + (g.length > 1 ? '<div class="qs">합계</div>' : "");
    var qtys = g.map(function (it) { return "<div>" + qqty(it) + "</div>"; }).join("") + (g.length > 1 ? '<div class="qs"><b>' + qsum + "</b></div>" : "");
    return '<tr' + (gi % 2 ? ' class="alt"' : "") + '><td class="qk"></td><td class="qb">' + esc(f.brand || "") + '</td><td class="qi">' + (img ? '<img src="' + esc(img) + '" crossorigin="anonymous" alt="">' : "") + '</td><td class="qn"><b>' + esc(f.sku || "") + "</b><div>" + esc(f.name || "") + "</div>" + (k.url || f.kreamUrl ? '<a href="' + esc(k.url || f.kreamUrl) + '">링크 : ' + esc(String(k.url || f.kreamUrl).replace(/^https?:\/\//, "")) + "</a>" : "") + '</td><td class="qc">' + sizes + '</td><td class="qc">' + qtys + '</td><td class="qr">' + won(price) + '</td><td class="qr"><b>' + won(sum) + "</b></td></tr>";
  }).join("");
  return '<div class="qdoc"><style>.qdoc,.qdoc *{color:#111;text-shadow:none}.qdoc{background:#fff;width:1000px;padding:36px 32px;font-family:Pretendard,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}.qdoc .qh{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #111;padding-bottom:10px;margin-bottom:16px}.qdoc h1{font-size:30px;margin:0;border-left:5px solid #2f6fde;padding-left:12px}.qdoc .qk{width:40px}.qdoc .qp{font-size:14px;color:#333!important;margin:4px 0}.qdoc .qp b{color:#111}.qdoc .qm{text-align:right;color:#888!important;font-size:13px;letter-spacing:.1em}.qdoc .qm b{display:block;color:#666;font-size:15px;letter-spacing:0;font-weight:400}.qdoc .qto{font-size:14px;color:#333;margin:0 0 12px}.qdoc table{width:100%;border-collapse:collapse;font-size:14px}.qdoc thead th{background:#1d2433;color:#fff!important;padding:12px 8px;font-weight:600;text-align:center}.qdoc td{background:#fff}.qdoc td{padding:14px 8px;border-bottom:1px solid #e5e7eb;vertical-align:middle}.qdoc tr.alt td{background:#f8f9fb}.qdoc .qb{font-weight:600;text-align:center;width:130px}.qdoc .qi{width:76px;text-align:center}.qdoc .qi img{width:60px;height:60px;object-fit:contain;border:1px solid #e5e7eb;border-radius:8px;background:#fff}.qdoc .qn{text-align:center}.qdoc .qn b{font-size:16px}.qdoc .qn div{color:#555!important;font-size:13px;margin:3px 0}.qdoc .qn a{color:#2f6fde!important;font-size:12px}.qdoc .qc{text-align:center;width:70px}.qdoc .qc div{line-height:1.7}.qdoc .qs{color:#999!important;font-size:12px}.qdoc .qr{text-align:right;width:120px;font-variant-numeric:tabular-nums}.qdoc tfoot td{background:#f1f3f6;font-weight:700;font-size:16px;border-top:2px solid #111}.qdoc .qmemo{margin-top:20px;border:1px solid #e5e7eb;border-radius:12px;padding:16px 20px;font-size:14px;line-height:1.8;white-space:pre-wrap}.qdoc .qmemo b{display:block;font-size:16px;margin-bottom:4px}</style>' +
    '<div class="qh"><h1>' + esc(q.title) + '</h1><div class="qm">' + (/명세/.test(q.title) ? "STATEMENT" : "QUOTATION") + '<b>' + esc(day.replace(/-/g, ".")) + "</b></div></div>" +
    '<p class="qp"><b>공급처</b> : ' + esc(q.supInfo) + '</p><p class="qp" style="margin-bottom:14px"><b>수신자</b> : ' + meLine({ biz: esc(q.me.biz), ceo: esc(q.me.ceo), bizno: esc(q.me.bizno), phone: esc(q.me.phone), email: esc(q.me.email), addr: q.me.addr }) + "</p>" +
    '<table><thead><tr><th>분류</th><th>브랜드</th><th>이미지</th><th>SKU</th><th>사이즈</th><th>수량</th><th>도매가 (VAT 포함)</th><th>합계</th></tr></thead><tbody>' + tr + '</tbody><tfoot><tr><td colspan="5" style="text-align:center">합계</td><td style="text-align:center">' + T.n + '</td><td></td><td style="text-align:right">' + won(T.w) + "</td></tr></tfoot></table>" +
    "" + "</div>";
}
function qtext(rows) { return rows.map(function (it) { return (it.sku || "") + (szFree(it.size) ? "" : " / " + it.size) + " / " + qqty(it); }).join("\n"); }
async function h2c() { if (window.html2canvas) return window.html2canvas; await new Promise(function (ok, no) { var s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"; s.onload = ok; s.onerror = function () { no(new Error("이미지 도구를 못 불러왔어요")); }; document.head.appendChild(s); }); return window.html2canvas; }
async function qpng(node) { var h = await h2c(); var z = node.style.zoom; node.style.zoom = "1"; var wrap = node.parentNode, wz = wrap && wrap.style.zoom; if (wrap) wrap.style.zoom = "1"; try { var c = await h(node, { scale: 2, useCORS: true, backgroundColor: "#ffffff", logging: false }); } finally { node.style.zoom = z; if (wrap) wrap.style.zoom = wz; } return await new Promise(function (r) { c.toBlob(r, "image/png"); }); }
ERP.acts.kquote = function () {
  var rows = qrows(); if (!rows.length) { ERP.toast("왼쪽 ‘선택’ 칸에서 살 상품을 먼저 체크해 주세요."); return; }
  var q = qset(), sup = SUP(), day = U.today();
  var form = '<div class="fg narrow"><div class="fd"><label for="q-title">제목</label><input id="q-title" class="ctl" list="q-titles" value="' + esc(q.title) + '"><datalist id="q-titles"><option>견적서</option><option>거래명세서</option><option>발주서</option></datalist></div><div class="fd"><label for="q-sup">공급처 (' + esc(sup) + ' 정보 · 이 도매처에 저장)</label><input id="q-sup" class="ctl" value="' + esc(q.supInfo) + '"></div></div>' +
    '<details' + (q.me.email && q.me.addr ? "" : " open") + '><summary><b>내 정보 (수신자)</b> — 한 번 넣으면 저장돼요</summary><div class="fg narrow">' + [["biz", "상호"], ["ceo", "대표자"], ["bizno", "사업자번호"], ["phone", "연락처"], ["email", "이메일"], ["addr", "주소"]].map(function (f) { return '<div class="fd"><label for="q-me-' + f[0] + '">' + f[1] + '</label><input id="q-me-' + f[0] + '" class="ctl" value="' + esc(q.me[f[0]] || "") + '"></div>'; }).join("") + "</div></details>" +
    '<p class="note">수량은 각 줄의 ‘선택’ 옆 숫자로 바꿀 수 있어요. 바꾼 뒤 [미리보기 새로고침].</p>' +
    '<div class="tools"><button class="btn pri" id="q-share">📤 카톡용 이미지 복사</button> <button class="btn" id="q-png">🖼 이미지 저장</button> <button class="btn" id="q-print">🖨 PDF·인쇄</button> <button class="btn" id="q-txt">📋 카톡 텍스트 복사</button> <button class="btn" id="q-re">미리보기 새로고침</button></div>' +
    '<div id="q-prev" style="overflow:auto;border:1px solid var(--line,#ddd);border-radius:8px;margin-top:8px;max-height:70vh"></div>';
  var body = ERP.openDrawer(esc(sup) + " 견적서 · " + rows.length + "줄", form, "kream_wholesale", null, false);
  var drawEl = body.closest(".drawer"); if (drawEl) { drawEl.style.width = "min(1120px,100vw)"; drawEl.style.maxWidth = "100vw"; var ft = drawEl.querySelector("footer"); if (ft) ft.style.display = "none"; }
  var val = function (id) { return body.querySelector("#" + id).value; };
  var cur = function () { var me = {}; ["biz", "ceo", "bizno", "phone", "email", "addr"].forEach(function (k) { me[k] = val("q-me-" + k).trim(); }); return { title: val("q-title").trim() || "견적서", me: me, supInfo: val("q-sup").trim() }; };
  var draw = function () { body.querySelector("#q-prev").innerHTML = qhtml(qrows(), cur(), sup, day); };
  var keep = function () { var nq = cur(), all = Object.assign({}, S.SET.kream_quote || {}); if (JSON.stringify(nq) === JSON.stringify(qset())) return; all.title = nq.title; all.me = nq.me; all.sup = Object.assign({}, all.sup || {}); all.sup[sup] = Object.assign({}, all.sup[sup] || {}, { info: nq.supInfo }); ERP.saveSetting("kream_quote", all); };
  draw(); body.querySelectorAll("input,textarea").forEach(function (el) { el.oninput = draw; });
  body.querySelector("#q-re").onclick = draw;
  var fname = function () { return sup + "_" + (val("q-title").trim() || "견적서") + "_" + day + ".png"; };
  body.querySelector("#q-png").onclick = async function () { keep(); try { var b = await qpng(body.querySelector(".qdoc")); var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = fname(); a.click(); } catch (e) { ERP.toast("⚠ " + e.message); } };
  /* 카톡 보내기: PC는 클립보드에 이미지 복사 → 카톡 대화창에 Ctrl+V. (윈도우 공유창으로 빠지던 문제 수정 2026-11-17)
     이미지 만드는 데 시간이 걸려도 복사 권한이 끊기지 않게 클릭 즉시 ClipboardItem에 '만드는 중인 이미지'를 넘김 */
  body.querySelector("#q-share").onclick = async function () { keep(); var mob = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent), node = body.querySelector(".qdoc");
    try {
      if (!mob && navigator.clipboard && window.ClipboardItem) { ERP.toast("이미지 만드는 중…"); await navigator.clipboard.write([new ClipboardItem({ "image/png": qpng(node) })]); ERP.toast("✔ 견적서 이미지를 복사했어요. 카톡 대화창 클릭 → Ctrl+V → Enter"); return; }
      var b = await qpng(node), file = new File([b], fname(), { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: fname() }); return; }
      var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = fname(); a.click(); ERP.toast("복사가 안 돼서 이미지 파일로 저장했어요. 카톡에 파일을 끌어다 놓으세요.");
    } catch (e) { if (e.name === "AbortError") return; try { var b2 = await qpng(node), a2 = document.createElement("a"); a2.href = URL.createObjectURL(b2); a2.download = fname(); a2.click(); ERP.toast("⚠ 복사 실패(" + e.message + ") → 이미지 파일로 저장했어요. 카톡에 끌어다 놓으세요."); } catch (e2) { ERP.toast("⚠ " + e2.message); } } };
  body.querySelector("#q-print").onclick = function () { keep(); var w = window.open("", "_blank"); if (!w) { ERP.toast("팝업이 막혔어요."); return; } w.document.write('<!doctype html><meta charset="utf-8"><title>' + esc(fname().replace(".png", "")) + '</title><style>@page{size:A4;margin:10mm}body{margin:0}.qdoc{width:auto!important}</style>' + qhtml(qrows(), cur(), sup, day)); w.document.close(); setTimeout(function () { w.print(); }, 600); };
  body.querySelector("#q-txt").onclick = async function () { keep(); try { await navigator.clipboard.writeText(qtext(qrows())); ERP.toast("복사했어요. 카톡에 붙여넣으세요."); } catch (e) { ERP.toast("⚠ 복사 실패"); } };
};
/* ---------- 크림 매입 (견적서에서 체크 → [매입 확정]한 상품) — 2026-11-17 대표님 요청 ----------
   날짜 칸이 곧 단계: 입금일 → 입고일 → 보판신청일 → 창고입고일 → 판매일
   입금일 = 우리 '매입'에 자동 기록 (대표님: 매입 시점은 입금날) · 입고일 = 재고 등록 · 창고입고일 = 재고 위치 KREAM */
var KB_STEPS = [["payDate", "입금"], ["inDate", "입고"], ["boDate", "보판신청"], ["whDate", "창고입고"], ["soldDate", "판매"]];
var OLD_STAGE = { "입금완료": "payDate", "입고": "inDate", "보판신청": "boDate", "창고입고": "whDate", "판매완료": "soldDate" };
function kbEx(it) { return it.extra || {}; }
function kbDay(it) { return kbEx(it).buyDate || it.listDate || ""; }
function kbStage(it) { var e = kbEx(it), s = "매입확정"; KB_STEPS.forEach(function (st) { if (e[st[0]]) s = st[1]; }); if (s === "매입확정" && e.buyStage && OLD_STAGE[e.buyStage]) s = e.buyStage.replace("완료", "").replace("판매", "판매"); return s; }
function kbIdx(it) { var e = kbEx(it), i = -1; KB_STEPS.forEach(function (st, j) { if (e[st[0]]) i = j; }); return i; }
function buyRows() { return ERP.list("kream_wholesale").filter(function (x) { return x.decision === "매입" && kbEx(x).buyDate; }); }
function setEx(it, patch) { return ERP.save("kream_wholesale", Object.assign({}, it, { extra: Object.assign({}, it.extra, patch) })); }
ERP.kbSetEx = setEx; ERP.kbSetDate = function (it, f, val) { return setDate(it, f, val); };   /* 크림 보판 현황(kreamsync.js)에서 씀 */
function supName(sp) { return sp === "열무" ? "밀라노크리처(열무)" : sp === "수고개" ? "하이엔드부티크(수고개)" : (sp || "열무"); }
function daysSince(d) { return d ? Math.floor((new Date(U.today()) - new Date(d)) / 86400000) : null; }
function md(d) { return d ? d.slice(5).replace("-", "/") : ""; }
function renderBuy() {
  var w = ERP.canWrite("kream_wholesale"), all = buyRows();
  var days = {}; all.forEach(function (it) { var k = kbDay(it) + "|" + (it.supplier || "열무"); (days[k] = days[k] || []).push(it); });
  var keys = Object.keys(days).sort().reverse(); if (v.kbDay && !days[v.kbDay]) v.kbDay = ""; if (!v.kbDay && keys.length) v.kbDay = keys[0];
  var cards = keys.map(function (k) { var g = days[k], n = 0, wsum = 0, est = 0, cnt = [0, 0, 0, 0, 0]; g.forEach(function (it) { var q = qqty(it), c = calc(it), i = kbIdx(it); n += q; wsum += q * cost(it); est += (c ? c.real : 0) * q; for (var j = 0; j <= i; j++) cnt[j] += q; });
    var bar = KB_STEPS.map(function (st, j) { var pc = n ? Math.round(cnt[j] / n * 100) : 0; return '<div style="display:flex;align-items:center;gap:4px;font-size:11px"><span style="width:44px">' + st[1] + '</span><span style="flex:1;height:6px;background:rgba(127,127,127,.2);border-radius:3px;overflow:hidden"><span style="display:block;height:100%;width:' + pc + '%;background:' + (j === 4 ? "#30a46c" : "#3e8ef7") + '"></span></span><span class="num" style="width:38px;text-align:right">' + cnt[j] + "/" + n + "</span></div>"; }).join("");
    var kk = k.split("|"); return '<button class="panel" data-kbday="' + esc(k) + '" style="text-align:left;cursor:pointer;min-width:230px;flex:0 0 auto;' + (k === v.kbDay ? "outline:2px solid #3e8ef7" : "") + '"><b>' + md(kk[0]) + " · " + esc(kk[1]) + '</b><br><small>' + n + "개 · " + won(wsum) + '원 · 예상 <span class="' + (est < 0 ? "neg" : "") + '">' + won(Math.round(est)) + "원</span></small>" + bar + "</button>"; }).join("");
  var g = (days[v.kbDay] || []).slice().sort(function (a, b) { return String(a.sku).localeCompare(String(b.sku)) || String(a.size).localeCompare(String(b.size), "ko", { numeric: true }); });
  var T = { q: 0, w: 0, now: 0, est: 0 };
  var rows = g.map(function (it) {
    var q = qqty(it), c = calc(it), e = kbEx(it), k = e.kream || {}, ba = e.kreamBasis || {}, now = c ? c.real : null, est = e.buyEst != null ? e.buyEst : null;
    T.q += q; T.w += cost(it) * q; T.now += (now || 0) * q; T.est += (est != null ? est : (now || 0)) * q;
    var th = k.img && !/og-image/.test(k.img) ? '<img src="' + esc(String(k.img).split("?")[0] + "?type=m_webp") + '" referrerpolicy="no-referrer" alt="" loading="lazy" style="width:40px;height:40px;object-fit:cover;border-radius:6px">' : "";
    var dcell = function (f) { var val = e[f] || ""; return '<td class="c" style="white-space:nowrap">' + (w ? '<input type="date" class="ctl sm" style="width:118px" data-kbd="' + esc(it.id) + "|" + f + '" value="' + esc(val) + '">' + (val ? "" : ' <button class="btn sm" data-kbt="' + esc(it.id) + "|" + f + '" title="오늘 날짜 넣기">오늘</button>') : md(val)) + "</td>"; };
    var dd = daysSince(e.whDate), dday = e.whDate && !e.soldDate ? '<small class="' + (dd >= 25 ? "neg" : "muted") + '">창고 ' + dd + "일째" + (dd >= 30 ? " · 보관료 붙는 중" : dd >= 25 ? " · 곧 보관료" : "") + "</small>" : "";
    var px = '<td class="r num"><b>' + (it.kreamPrice ? won(it.kreamPrice) : "–") + "</b>" + '<small class="muted">' + (ba.fast ? "보판 " + won(ba.fast) + " · " : "") + (ba.normal ? "일반 " + won(ba.normal) + " · " : "") + (ba.trade ? "체결 " + won(ba.trade) : "") + "</small>" + (it.updatedAt ? '<small class="muted">' + esc(String(it.updatedAt).slice(5, 16).replace("T", " ")) + " 기준</small>" : "") + "</td>";
    var diff = now != null && est != null ? now - est : null;
    var pr = '<td class="r num">' + (now != null ? '<b class="' + (now < 0 ? "neg" : "") + '">' + won(Math.round(now)) + "</b><small>" + pct(c.rate) + "</small>" : "–") + (diff != null && Math.abs(diff) >= 1000 ? '<small class="' + (diff < 0 ? "neg" : "") + '">' + (diff > 0 ? "▲ " : "▼ ") + won(Math.abs(Math.round(diff))) + " (매입 때 " + won(Math.round(est)) + ")</small>" : "") + "</td>";
    return "<tr" + (e.soldDate ? ' class="off"' : "") + ">" + (w ? '<td class="c"><input type="checkbox" data-kbck="' + esc(it.id) + '"' + (v.kbSel && v.kbSel[it.id] ? " checked" : "") + "></td>" : "") + '<td class="c">' + th + "</td><td><b>" + esc(it.brand || "") + "</b> " + esc(it.name || "") + '<br><small class="muted">' + esc(it.sku || "") + " · " + esc(it.size || "F") + "</small>" + (e.stockCode ? '<br><small class="muted">재고 ' + esc(e.stockCode) + (e.stockLoc ? " · " + esc(e.stockLoc) : "") + "</small>" : "") + (e.purchaseIds && e.purchaseIds.length ? '<br><small class="muted">매입 기록 ' + e.purchaseIds.length + "건</small>" : "") + dday + "</td>" +
      '<td class="r num">' + (w ? '<input type="number" min="1" class="ctl sm" style="width:52px" data-kbq="' + esc(it.id) + '" value="' + q + '">' : q) + '</td><td class="r num">' + won(cost(it)) + '<small class="muted">합 ' + won(cost(it) * q) + "</small></td>" +
      '<td class="c"><span class="pill ' + (e.soldDate ? "p-good" : kbIdx(it) >= 3 ? "p-acc" : "") + '">' + kbStage(it) + "</span>" + (e.boQueue && !e.boDate ? '<br><small class="muted">📦 보판 대기</small>' : "") + "</td>" + KB_STEPS.map(function (st) { return dcell(st[0]); }).join("") + px + pr + (w ? '<td class="c"><button class="btn sm" data-kbx="' + esc(it.id) + '" title="크림 매입에서 빼기 (열무 크림도매 체크는 그대로)">빼기</button></td>' : "") + "</tr>";
  }).join("");
  var kk = (v.kbDay || "|").split("|");
  return '<div class="head"><div><h1>크림 매입</h1><p>‘열무 크림도매’에서 체크하고 <b>🛒 매입 확정</b>을 누른 상품이 매입일별로 모여요. 날짜 칸을 채우면 단계가 바뀌어요 — <b>입금일</b>을 넣으면 ‘매입’에 자동 기록, <b>입고일</b>이면 재고 등록, <b>창고입고일</b>이면 재고 위치가 KREAM으로 바뀌어요.</p></div><div class="tools"><button class="btn" data-act="kbback">← 열무 크림도매</button></div></div>' +
    kbQueuePanel(w) + (keys.length ? '<div style="display:flex;gap:10px;overflow-x:auto;padding-bottom:6px">' + cards + "</div>" : '<div class="panel empty"><b>아직 매입 확정한 상품이 없어요</b>‘열무 크림도매’에서 살 상품을 체크하고 위쪽 <b>🛒 매입 확정</b>을 누르세요.</div>') +
    (g.length ? '<div class="panel"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>' + md(kk[0]) + " " + esc(kk[1]) + "</b><span>" + T.q + "개 · 매입 " + won(T.w) + "원 · 지금 시세로 이익 <b class=\"" + (T.now < 0 ? "neg" : "") + '">' + won(Math.round(T.now)) + "원</b>" + (Math.abs(T.now - T.est) >= 1000 ? ' <small class="' + (T.now < T.est ? "neg" : "") + '">(매입 때 예상 ' + won(Math.round(T.est)) + "원)</small>" : "") + '</span><span style="flex:1"></span>' + (w ? '<button class="btn sm" data-act="kbrefresh">🔄 이 날짜 시세 새로고침</button>' : "") + "</div>" +
      (w ? '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0;padding:8px;border:1px dashed rgba(127,127,127,.4);border-radius:8px"><b>📅 한 번에 등록</b><input type="date" class="ctl sm" id="kb-bd" value="' + U.today() + '">' + KB_STEPS.map(function (st) { return '<label style="white-space:nowrap"><input type="checkbox" data-kbf="' + st[0] + '"' + (v.kbF && v.kbF[st[0]] ? " checked" : "") + "> " + st[1] + "일</label>"; }).join(" ") + '<button class="btn sm pri" data-act="kbbulk">적용</button><button class="btn sm" data-act="kbqueue" title="크림스캐너로 넘길 보판 대기 목록에 넣어요">📦 보판 신청 대기</button><small class="muted">표에서 체크한 상품만 · 체크 없으면 이 날짜 전체(보판신청일 빈 것)</small></div>' : "") +
      '<div class="tbl-wrap"><table class="tbl"><thead><tr>' + (w ? '<th class="c"><input type="checkbox" id="kb-ckall" title="전체 선택"></th>' : "") + '<th></th><th>상품</th><th class="r">수량</th><th class="r">매입가</th><th>단계</th>' + KB_STEPS.map(function (st) { return "<th>" + st[1] + "일</th>"; }).join("") + '<th class="r">크림 시세</th><th class="r">지금 팔면 개당</th>' + (w ? "<th></th>" : "") + "</tr></thead><tbody>" + rows + "</tbody></table></div></div>" : "");
}
async function toStock(it, loc) {
  if (!ERP.stockAdd) { ERP.toast("재고 모듈이 아직 안 불러와졌어요. 새로고침 후 다시 해 주세요"); return; }
  var q = qqty(it), r = await ERP.stockAdd({ brand: it.brand, name: it.name, model: it.sku, opt: it.size && it.size !== "F" ? it.size : "", qty: q, price: cost(it), vendor: supName(it.supplier), date: kbEx(it).inDate || U.today(), loc: loc, src: "kream_wholesale:" + it.id, photo: (kbEx(it).kream || {}).img || "" });
  await setEx(it, { stockCode: r.code, stockLots: r.lots, stockLoc: loc || "" });
  ERP.toast("재고에 넣었어요 → " + r.code + " (" + q + "개" + (loc ? " · " + loc : "") + ")");
}
async function toPurchases(it, day) {
  if (!ERP.canWrite("purchases")) { ERP.toast("‘매입’에 쓸 권한이 없어요"); return; }
  var e = kbEx(it); if (e.purchaseIds && e.purchaseIds.length) { for (var i = 0; i < e.purchaseIds.length; i++) { var p = ERP.DATA.purchases.get(e.purchaseIds[i]); if (p && p.date !== day) await ERP.save("purchases", Object.assign({}, p, { date: day })); } return; }
  var q = qqty(it), rows = [], ids = [];
  for (var j = 0; j < q; j++) { var id = U.uid(); ids.push(id); rows.push(ERP.toRow("purchases", { id: id, date: day, vendor: supName(it.supplier), brand: it.brand || "", itemCode: it.sku || "", option: it.size && it.size !== "F" ? it.size : "", serialNo: "", category: "", qty: 1, unitCost: cost(it), cardId: "", effectiveUnitCost: "", status: "in_stock", soldSaleId: "", buyer: "신소희", rexOrderNo: "", rexStatus: "", source: "kream_wholesale", memo: "크림도매 " + (it.listDate || "") + " · " + (it.name || ""), extra: { buyType: "business", kreamWholesaleId: it.id } })); }
  await ERP.saveBatch("purchases", rows); rows.forEach(function (r) { ERP.applyRow("purchases", r); });
  await setEx(ERP.DATA.kream_wholesale.get(it.id) || it, { purchaseIds: ids }); ERP.toast("‘매입’에 " + q + "건 기록했어요 (" + day + ")");
}
async function untoPurchases(it) { var e = kbEx(it); if (!e.purchaseIds || !e.purchaseIds.length) return; for (var i = 0; i < e.purchaseIds.length; i++) await ERP.remove("purchases", e.purchaseIds[i]); await setEx(ERP.DATA.kream_wholesale.get(it.id) || it, { purchaseIds: [] }); ERP.toast("입금일을 지워서 ‘매입’ 기록 " + e.purchaseIds.length + "건을 뺐어요"); }
async function setDate(it, f, val) {
  var patch = {}; patch[f] = val || ""; await setEx(it, patch);
  var nit = ERP.DATA.kream_wholesale.get(it.id) || it, e = kbEx(nit);
  try {
    if (f === "payDate") { if (val) await toPurchases(nit, val); else await untoPurchases(nit); }
    if (f === "inDate" && val && !e.stockCode) await toStock(nit, e.whDate ? "KREAM" : "");
    if (f === "whDate" && val) { if (!e.stockCode) await toStock(nit, "KREAM"); else if (e.stockLoc !== "KREAM") { await ERP.stockSetLoc(e.stockCode, e.stockLots || [], "KREAM"); await setEx(nit, { stockLoc: "KREAM" }); ERP.toast(e.stockCode + " 위치 → KREAM"); } }
  } catch (er) { ERP.toast("⚠ " + er.message); }
}
function bindBuy(root) {
  root.querySelectorAll("[data-kbday]").forEach(function (b) { b.onclick = function () { v.kbDay = b.dataset.kbday; ERP.render(); }; });
  root.querySelectorAll("[data-kbq]").forEach(function (el) { el.onchange = async function () { var it = ERP.DATA.kream_wholesale.get(el.dataset.kbq); if (!it) return; await setEx(it, { buyQty: Math.max(1, num(el.value)) }); ERP.render(); }; });
  root.querySelectorAll("[data-kbd]").forEach(function (el) { el.onchange = async function () { var a = el.dataset.kbd.split("|"), it = ERP.DATA.kream_wholesale.get(a[0]); if (!it) return; await setDate(it, a[1], el.value); ERP.render(); }; });
  root.querySelectorAll("[data-kbt]").forEach(function (b) { b.onclick = async function () { var a = b.dataset.kbt.split("|"), it = ERP.DATA.kream_wholesale.get(a[0]); if (!it) return; b.disabled = true; await setDate(it, a[1], U.today()); ERP.render(); }; });
  root.querySelectorAll("[data-kbck]").forEach(function (el) { el.onchange = function () { v.kbSel = v.kbSel || {}; if (el.checked) v.kbSel[el.dataset.kbck] = 1; else delete v.kbSel[el.dataset.kbck]; }; });
  var ca = root.querySelector("#kb-ckall"); if (ca) ca.onchange = function () { v.kbSel = {}; root.querySelectorAll("[data-kbck]").forEach(function (el) { el.checked = ca.checked; if (ca.checked) v.kbSel[el.dataset.kbck] = 1; }); };
  root.querySelectorAll("[data-kbf]").forEach(function (el) { el.onchange = function () { v.kbF = v.kbF || {}; if (el.checked) v.kbF[el.dataset.kbf] = 1; else delete v.kbF[el.dataset.kbf]; }; });
  root.querySelectorAll("[data-kbx]").forEach(function (b) { b.onclick = async function () { var it = ERP.DATA.kream_wholesale.get(b.dataset.kbx); if (!it) return; var e = kbEx(it); if ((e.purchaseIds && e.purchaseIds.length) || e.stockCode) { if (!confirm("이 상품은 이미 ‘매입’ 기록이나 재고 등록이 돼 있어요. 크림 매입 목록에서만 빼고, 매입·재고 기록은 그대로 둘까요?")) return; } await setEx(it, { buyDate: "" }); ERP.render(); }; });
}
ERP.acts.kbbulk = async function () {
  var day = (document.getElementById("kb-bd") || {}).value || U.today(), F = KB_STEPS.map(function (st) { return st[0]; }).filter(function (f) { return v.kbF && v.kbF[f]; });
  if (!F.length) { ERP.toast("입금일·입고일 등 넣을 칸을 하나 이상 체크하세요"); return; }
  var G = buyRows().filter(function (x) { return kbDay(x) + "|" + (x.supplier || "열무") === v.kbDay; }), sel = v.kbSel || {}, L = G.filter(function (x) { return sel[x.id]; }); if (!L.length) L = G;
  if (!L.length) return; ERP.toast(L.length + "개 상품에 " + F.map(function (f) { return KB_STEPS.find(function (st) { return st[0] === f; })[1]; }).join("·") + "일 " + day + " 넣는 중");
  for (var i = 0; i < L.length; i++) for (var k = 0; k < F.length; k++) { var it = ERP.DATA.kream_wholesale.get(L[i].id) || L[i]; if (kbEx(it)[F[k]] === day) continue; await setDate(it, F[k], day); }
  v.kbSel = {}; ERP.toast("✔ " + L.length + "개 상품 날짜 등록 끝"); ERP.render(); };
/* ---------- 보판 대기 → 크림스캐너 (2026-11-17) ----------
   ERP에서 [📦 보판 신청 대기] → 대기 목록 → [크림스캐너용 파일 받기](다운로드 폴더) → PC의 C:\kream\보판넘기기.cmd 가 크림스캐너 목록(kreamscanner.db)에 넣음 */
function kbQueued() { return buyRows().filter(function (x) { var e = kbEx(x); return e.boQueue && !e.boDate; }); }
function kbOpt(it) { var e = kbEx(it); if (szFree(it.size)) return "ONE SIZE"; return kSizeLabel(e.kream || {}, it.size); }
function kbQueuePanel(w) { var Q = kbQueued(); if (!Q.length) return ""; var n = 0; Q.forEach(function (x) { n += qqty(x); });
  return '<div class="panel"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>📦 보판 대기 ' + Q.length + "줄 · " + n + '개</b><span class="muted">' + Q.map(function (x) { return esc((x.sku || "") + " " + kbOpt(x) + " ×" + qqty(x)); }).join(" · ") + '</span><span style="flex:1"></span>' + (w ? '<button class="btn sm pri" data-act="kbqfile">⬇ 크림스캐너용 파일 받기</button><button class="btn sm" data-act="kbqdone">✔ 넣었어요 → 보판신청일 오늘</button><button class="btn sm" data-act="kbqclear">대기 취소</button>' : "") + '</div><small class="muted">파일을 받은 뒤 크림스캐너를 끄고 C:\\kream\\보판넘기기.cmd 를 실행 → 크림스캐너를 다시 켜면 목록에 떠 있어요 → [실행]</small></div>'; }
ERP.acts.kbqueue = async function () { var G = buyRows().filter(function (x) { return kbDay(x) + "|" + (x.supplier || "열무") === v.kbDay && !kbEx(x).boDate; }), sel = v.kbSel || {}, L = G.filter(function (x) { return sel[x.id]; }); if (!L.length) L = G; if (!L.length) { ERP.toast("보판 대기에 넣을 상품이 없어요"); return; }
  var noUrl = L.filter(function (x) { return !(String(x.kreamUrl || "").match(/products\/(\d+)/)); }); if (noUrl.length) { ERP.toast("⚠ 크림 링크가 없는 상품 " + noUrl.length + "줄은 뺐어요: " + noUrl.map(function (x) { return x.sku; }).join(", ")); L = L.filter(function (x) { return noUrl.indexOf(x) < 0; }); }
  for (var i = 0; i < L.length; i++) await setEx(L[i], { boQueue: new Date().toISOString() }); v.kbSel = {}; ERP.toast(L.length + "줄을 보판 대기에 넣었어요"); ERP.render(); };
ERP.acts.kbqclear = async function () { var Q = kbQueued(); if (!Q.length || !confirm("보판 대기 " + Q.length + "줄을 취소할까요?")) return; for (var i = 0; i < Q.length; i++) await setEx(Q[i], { boQueue: "" }); ERP.render(); };
ERP.acts.kbqdone = async function () { var Q = kbQueued(); if (!Q.length) return; if (!confirm("크림스캐너에 넣은 " + Q.length + "줄의 보판신청일을 오늘로 넣을까요?")) return; for (var i = 0; i < Q.length; i++) { await setDate(Q[i], "boDate", U.today()); } ERP.toast("보판신청일 넣었어요"); ERP.render(); };
ERP.acts.kbqfile = function () { var Q = kbQueued(); if (!Q.length) return;
  var rows = Q.map(function (x) { var e = kbEx(x), k = e.kream || {}, pid = (String(x.kreamUrl || "").match(/products\/(\d+)/) || [])[1]; return { wid: x.id, id: pid, url: "https://kream.co.kr/products/" + pid, img: k.img || "", brand: x.brand || "", subject: k.name || x.name || "", option: kbOpt(x), size: x.size || "", modelcode: k.model || x.sku || "", quantity: qqty(x) }; });
  var blob = new Blob([JSON.stringify({ made: new Date().toISOString(), rows: rows }, null, 1)], { type: "application/json" }), a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "bopan_queue_" + U.today().replace(/-/g, "") + "_" + new Date().toTimeString().slice(0, 5).replace(":", "") + ".json"; a.click();
  ERP.toast("다운로드 폴더에 저장했어요 → 크림스캐너 끄고 C:\\kream\\보판넘기기.cmd 실행"); };
/* 통장 화면에서 크림 매입 묶음(매입일|도매처)의 입금일을 한 번에 넣음 */
ERP.kbPayGroup = async function (key, day) { var L = buyRows().filter(function (x) { return kbDay(x) + "|" + (x.supplier || "열무") === key && !kbEx(x).payDate; }); for (var i = 0; i < L.length; i++) await setDate(L[i], "payDate", day); ERP.toast("크림 매입 " + L.length + "줄 입금일 " + day); return L.length; };
ERP.acts.kbback = function () { ERP.go("kream-yeolmu"); };
ERP.acts.kbgo = function () { ERP.go("kream-buy"); };
ERP.acts.kbrefresh = async function () { var L = buyRows().filter(function (x) { return kbDay(x) + "|" + (x.supplier || "열무") === v.kbDay; }); if (!L.length) return; ERP.toast("크림 시세 " + L.length + "줄 다시 읽는 중 (한 상품씩)"); try { await fetchKream(L, { chan: "W" }); } catch (e) { ERP.toast("⚠ " + e.message); } ERP.render(); };
/* 열무 크림도매 → [매입 확정]: 체크한 줄에 매입일·매입 때 예상 이익을 찍고 크림 매입으로 */
ERP.acts.kbconfirm = async function () { var L = qrows(); if (!L.length) { ERP.toast("살 상품을 먼저 체크하세요"); return; } var day = U.today(), n = 0;
  for (var i = 0; i < L.length; i++) { var it = L[i], e = kbEx(it); if (e.buyDate) continue; var c = calc(it); await setEx(it, { buyDate: day, buyEst: c ? Math.round(c.real) : null, buyQty: qqty(it) }); n++; }
  ERP.toast(n ? n + "줄 매입 확정 → 크림 매입으로 넘겼어요" : "이미 매입 확정된 줄이에요"); v.kbDay = day + "|" + (L[0].supplier || "열무"); ERP.go("kream-buy"); };
ERP.page({ id: "kream-buy", title: "크림 매입", wide: true, roles: ["owner", "accountant", "staff", "ai"], render: renderBuy, bind: bindBuy });
ERP.page({ id: "kream-yeolmu", title: "열무 크림도매", roles: ["owner", "accountant", "staff", "ai"], render: render, bind: bind });
})();
