/* 메뉴: 구매대행 › 일본 구매대행 원가·판매가 (대표님 요청 2026-12-08, 1단계)
   - 상품 넣기: 셀러픽 등에서 받은 엑셀 올리기 또는 직접 입력 (사이트 자동 수집은 안 함 — 라쿠텐 계정 정지 위험)
   - 원가: 엔화 → 원화 + 해외결제수수료 + 배대지 운임(무게표) + 관부가세(미화 150불 초과 시)
   - 판매가: 15% 기준 가격식 + 몰별 배수(사방넷 미니 송신용)
   - 자동 제외: 금지 브랜드 · 금지 단어(아동·식품 등 KC/식품 신고 대상) · 저마진
   저장: app_settings 의 buyagent_items(상품 목록) / buyagent_settings(설정) — 새 테이블 없이 동작 */
(function () {
"use strict";
var ERP = window.ERP, U = ERP.U, S = ERP.S, esc = U.esc, won = U.won, pct = U.pct, num = U.num, v = ERP.view;
v.baF = v.baF || "all"; v.baQ = v.baQ || "";

var DEF = {
  fx_jpy: 9.3,            /* 1엔 = 원 (직접 입력) */
  fx_usd: 1400,           /* 1달러 = 원 (150불 판단용) */
  card_fee: 0.015,        /* 해외결제 수수료 (카드사·니드글로벌 등) */
  forwarder: "배대지 미정",
  ship_table: "0.5:9000\n1:11000\n1.5:13000\n2:15000\n3:19000\n5:27000", /* kg:원 — 대표님 배대지 요금표로 바꾸기 */
  extra_cost: 3000,       /* 건당 부대비용 (포장·국내 택배 등) */
  duty_limit_usd: 150,    /* 미화 150불 초과 시 관부가세 */
  duty: "의류:0.13\n신발:0.13\n가방:0.08\n지갑:0.08\n액세서리:0.08\n시계:0.08\n화장품:0.065\n기타:0.08",
  vat: 0.1,
  margin: 0.15,           /* 기본 마진 */
  base_fee: 0.15,         /* 가격식 기준 수수료 15% */
  round_unit: 100,
  low_margin: 0.05,       /* 이 이익률 미만은 '저마진' 제외 */
  malls: "스마트스토어:1.02\n머스트잇:1.03\n11번가:1.03\n에이블리:1.10",
  ban_brands: "르메르\nLEMAIRE\n톰브라운\nTHOM BROWNE",
  ban_words: "아동\n키즈\n유아\n베이비\nKIDS\nBABY\n식품\n과자\n영양제\n건강식품\n텀블러\n식기\n도시락\n젖병\n보틀"
};
var SOURCES = ["라쿠텐", "아마존재팬", "공홈", "기타"];
var CATS = ["의류", "신발", "가방", "지갑", "액세서리", "시계", "화장품", "기타"];

function cfg() { return Object.assign({}, DEF, S.SET.buyagent_settings || {}); }
function items() { return ((S.SET.buyagent_items || {}).list || []).slice(); }
function lines(s) { return String(s || "").split(/\n|,/).map(function (x) { return x.trim(); }).filter(Boolean); }
function kv(s) { var o = {}; lines(s).forEach(function (l) { var i = l.lastIndexOf(":"); if (i > 0) o[l.slice(0, i).trim()] = num(l.slice(i + 1)); }); return o; }
function shipFee(kg, c) {
  var t = Object.entries(kv(c.ship_table)).map(function (e) { return [num(e[0]), e[1]]; }).sort(function (a, b) { return a[0] - b[0]; });
  if (!t.length || !(kg > 0)) return null;
  for (var i = 0; i < t.length; i++) if (kg <= t[i][0]) return t[i][1];
  return null; /* 표보다 무거우면 계산 안 함 */
}
function roundUp(x, u) { u = u || 100; return Math.ceil(x / u) * u; }

function calc(it, c) {
  c = c || cfg();
  var r = { reasons: [] }, text = ((it.brand || "") + " " + (it.name || "")).toUpperCase().replace(/\s/g, "");
  lines(c.ban_brands).forEach(function (b) { if (text.indexOf(b.toUpperCase().replace(/\s/g, "")) !== -1) r.reasons.push("금지 브랜드(" + b + ")"); });
  lines(c.ban_words).forEach(function (w) { if (text.indexOf(w.toUpperCase().replace(/\s/g, "")) !== -1) r.reasons.push("금지 단어(" + w + ")"); });
  var jpy = num(it.jpy), jship = num(it.jpShip);
  if (!(jpy > 0)) { r.missing = "엔화 가격 없음"; return r; }
  r.goodsWon = (jpy + jship) * num(c.fx_jpy);
  r.cardFee = r.goodsWon * num(c.card_fee);
  r.ship = shipFee(num(it.weight), c);
  if (r.ship == null) { r.missing = num(it.weight) > 0 ? "무게가 운임표 밖" : "무게 없음"; return r; }
  var usd = r.goodsWon / num(c.fx_usd || 1400);
  r.usd = usd;
  r.dutyOn = usd > num(c.duty_limit_usd);
  var dr = kv(c.duty)[it.category] != null ? kv(c.duty)[it.category] : (kv(c.duty)["기타"] || 0.08);
  var dutiable = r.goodsWon + r.ship;            /* 과세가격 근사: 물품가 + 운임 */
  r.duty = r.dutyOn ? dutiable * dr : 0;
  r.vatAmt = r.dutyOn ? (dutiable + r.duty) * num(c.vat) : 0;
  r.cost = r.goodsWon + r.cardFee + r.ship + r.duty + r.vatAmt;
  var m = it.margin == null || it.margin === "" ? num(c.margin) : num(it.margin);
  r.margin = m;
  r.price = roundUp((r.cost + num(c.extra_cost)) * (1 + m) / (1 - num(c.base_fee)), num(c.round_unit));
  r.profit = r.price * (1 - num(c.base_fee)) - r.cost - num(c.extra_cost);
  r.rate = r.price ? r.profit / r.price : 0;
  if (r.rate < num(c.low_margin)) r.reasons.push("저마진");
  r.malls = Object.entries(kv(c.malls)).map(function (e) { return [e[0], roundUp(r.price * e[1], num(c.round_unit))]; });
  return r;
}
function state(it, r) { if (it.status === "제외") return "제외(수동)"; if (r.reasons.length) return "제외"; if (r.missing) return "정보부족"; return "등록대상"; }

function rows() {
  var c = cfg(), q = v.baQ.trim().toLowerCase();
  return items().map(function (it) { var r = calc(it, c); return { it: it, r: r, st: state(it, r) }; }).filter(function (x) {
    if (v.baF === "ok" && x.st !== "등록대상") return false;
    if (v.baF === "ex" && x.st.indexOf("제외") !== 0) return false;
    if (v.baF === "miss" && x.st !== "정보부족") return false;
    if (q && ((x.it.brand || "") + " " + (x.it.name || "") + " " + (x.it.code || "") + " " + (x.it.source || "")).toLowerCase().indexOf(q) === -1) return false;
    return true;
  });
}
async function saveItems(list) { await ERP.saveSetting("buyagent_items", { list: list, at: new Date().toISOString() }); ERP.render(); }
function stPill(st) { return st === "등록대상" ? '<span class="pill p-good">등록대상</span>' : st === "정보부족" ? '<span class="pill p-mute">정보부족</span>' : '<span class="pill p-crit">' + esc(st) + "</span>"; }

function render() {
  var c = cfg(), all = items().map(function (it) { var r = calc(it, c); return state(it, r); }), list = rows(), w = ERP.isOwner();
  var n = { all: all.length, ok: all.filter(function (s) { return s === "등록대상"; }).length, ex: all.filter(function (s) { return s.indexOf("제외") === 0; }).length, miss: all.filter(function (s) { return s === "정보부족"; }).length };
  var h = '<div class="head"><div><h1>일본 구매대행</h1><p>엔화 가격·무게만 넣으면 원가·관부가세·판매가·몰별 가격이 계산돼요 · 환율 1엔=' + num(c.fx_jpy) + '원 · 배대지 ' + esc(c.forwarder) + '</p></div><div class="tools">' +
    (w ? '<button class="btn pri" data-act="baadd">+ 상품 추가</button><label class="btn">엑셀 올리기<input type="file" id="ba-file" accept=".xlsx,.xls,.csv" hidden></label>' : "") +
    '<button class="btn" data-act="batpl">입력 양식 받기</button><button class="btn" data-act="baexport">등록대상 엑셀</button></div></div>';
  h += '<div class="tiles">' + ERP.tile("상품", n.all + "개") + ERP.tile("등록대상", n.ok + "개", "사방넷 미니로 보낼 상품", n.ok ? "hl" : "") + ERP.tile("자동 제외", '<span class="' + (n.ex ? "neg" : "") + '">' + n.ex + "개</span>", "금지 브랜드·단어·저마진") + ERP.tile("정보 부족", n.miss + "개", "엔화 가격·무게 필요") + "</div>";
  h += '<div class="tools filters">' + ERP.chips("data-view", "baF=" + v.baF, [["baF=all", "전체"], ["baF=ok", "등록대상"], ["baF=ex", "제외"], ["baF=miss", "정보부족"]]) + '<input class="ctl search" data-search="baQ" type="search" aria-label="검색" placeholder="브랜드·상품명·품번·매입처" value="' + esc(v.baQ) + '"></div>';
  var body = list.map(function (x) {
    var it = x.it, r = x.r;
    return '<tr class="' + (x.st.indexOf("제외") === 0 ? "row-crit" : "") + '"><td>' + esc(it.source || "") + '</td><td class="name click" data-baedit="' + esc(it.id) + '" tabindex="0"><b>' + esc(it.brand || "") + "</b> " + esc(it.name || "(상품명 없음)") + '<small class="num">' + esc(it.code || "") + " · " + esc(it.category || "") + (it.url ? ' · <a href="' + esc(it.url) + '" target="_blank" rel="noopener">상품 ↗</a>' : "") + "</small></td>" +
      '<td class="r num">¥' + (num(it.jpy) ? num(it.jpy).toLocaleString() : "–") + (num(it.jpShip) ? "<small>+¥" + num(it.jpShip).toLocaleString() + "</small>" : "") + '</td><td class="r num">' + (num(it.weight) ? num(it.weight) + "kg" : "–") + "</td>" +
      '<td class="r num">' + (r.cost != null ? won(r.cost) : "–") + (r.dutyOn ? '<small class="warn-t">관부가세 ' + won(r.duty + r.vatAmt) + "</small>" : r.usd != null ? '<small class="muted">$' + Math.round(r.usd) + "</small>" : "") + "</td>" +
      '<td class="r num strong">' + (r.price != null ? won(r.price) : "–") + '</td><td class="r num ' + (r.profit < 0 ? "neg" : "") + '">' + (r.profit != null ? won(r.profit) + "<small>" + pct(r.rate) + "</small>" : "–") + "</td>" +
      '<td class="num"><small>' + (r.malls || []).map(function (m) { return esc(m[0]) + " " + won(m[1]); }).join("<br>") + "</small></td>" +
      "<td>" + stPill(x.st) + (r.reasons.length ? '<small class="neg">' + esc(r.reasons.join(", ")) + "</small>" : r.missing ? '<small class="muted">' + esc(r.missing) + "</small>" : "") + "</td></tr>";
  }).join("");
  h += list.length ? '<div class="table-wrap"><table style="min-width:1150px"><thead><tr><th>매입처</th><th>상품 (누르면 수정)</th><th class="r">엔화</th><th class="r">무게</th><th class="r">원가</th><th class="r">기준 판매가</th><th class="r">이익</th><th>몰별 판매가</th><th>판정</th></tr></thead><tbody>' + body + "</tbody></table></div>"
    : '<div class="panel empty"><b>' + (items().length ? "조건에 맞는 상품이 없어요" : "구매대행 상품이 아직 없어요") + "</b>" + (items().length ? "" : "‘입력 양식 받기’로 양식을 받아 채운 뒤 ‘엑셀 올리기’ 하거나, ‘+ 상품 추가’로 넣으세요.") + "</div>";
  return h + settingsPanel(c, w);
}
function settingsPanel(c, w) {
  var dis = w ? "" : " disabled";
  var f = function (k, label, isPct) { return '<div class="fd"><label for="bs-' + k + '">' + label + '</label><input id="bs-' + k + '" data-bs="' + k + '" data-pct="' + (isPct ? 1 : "") + '" type="number" step="any" value="' + (isPct ? Math.round(num(c[k]) * 100000) / 1000 : num(c[k])) + '"' + dis + "></div>"; };
  var t = function (k, label, ph) { return '<div class="fd"><label for="bs-' + k + '">' + label + '</label><textarea id="bs-' + k + '" data-bs="' + k + '" data-txt="1" rows="6" placeholder="' + (ph || "") + '"' + dis + ">" + esc(c[k]) + "</textarea></div>"; };
  return '<div class="panel"><h2>구매대행 설정<span class="sub">바꾸면 모든 상품이 바로 다시 계산돼요</span></h2><div class="fg four">' +
    f("fx_jpy", "환율: 1엔 = 원") + f("fx_usd", "환율: 1달러 = 원") + f("card_fee", "해외결제 수수료 %", 1) + f("extra_cost", "건당 부대비용 (원)") +
    f("margin", "기본 마진 %", 1) + f("base_fee", "가격식 기준 수수료 %", 1) + f("low_margin", "저마진 제외 기준 %", 1) + f("duty_limit_usd", "관부가세 기준 (미화 $)") +
    f("vat", "부가세율 %", 1) + f("round_unit", "가격 올림 단위 (원)") + '<div class="fd"><label for="bs-forwarder">배대지 이름</label><input id="bs-forwarder" data-bs="forwarder" data-txt="1" value="' + esc(c.forwarder) + '"' + dis + "></div>" + '<div class="fd"></div>' +
    "</div><div class=\"fg four\">" + t("ship_table", "배대지 운임표 (무게kg:원, 한 줄에 하나)") + t("duty", "카테고리별 관세율 (카테고리:세율)") + t("malls", "몰별 배수 (몰:배수)") + t("ban_brands", "금지 브랜드 (한 줄에 하나)") + "</div>" +
    '<div class="fg">' + t("ban_words", "금지 단어 — 아동(KC)·식품·식품접촉 제품 (한 줄에 하나)") + "</div>" +
    '<p class="note">원가 = (엔화 가격 + 일본 배송비) × 환율 × (1 + 해외결제 수수료) + 배대지 운임 + 관부가세. 관부가세는 물품가가 미화 ' + num(c.duty_limit_usd) + '불을 넘을 때만 (물품가+운임)×관세율, 부가세는 (물품가+운임+관세)×' + pct(c.vat) + ' 로 어림합니다 — 실제 세관 과세가격과 다를 수 있어요. 기준 판매가 = 올림((원가 + 부대비용) × (1 + 마진) ÷ (1 − 기준 수수료)), 몰별 판매가 = 기준 판매가 × 몰 배수. 같은 날 입항하는 여러 주문의 합산과세는 2단계에서 경고합니다.</p></div>';
}

/* 입력창 */
function open(it) {
  var isNew = !it, c = cfg();
  it = it || { id: U.uid(), source: "라쿠텐", url: "", code: "", brand: "", name: "", category: "의류", jpy: "", jpShip: "", weight: "", margin: "", status: "", memo: "" };
  var fd = function (l, k, t, val, cls) { return '<div class="fd ' + (cls || "") + '"><label for="ba-' + k + '">' + l + '</label><input id="ba-' + k + '" name="' + k + '" type="' + t + '" step="any" value="' + esc(val == null ? "" : val) + '"></div>'; };
  var sel = function (l, k, opts, val) { return '<div class="fd"><label for="ba-' + k + '">' + l + '</label><select id="ba-' + k + '" name="' + k + '">' + opts.map(function (o) { return "<option" + (o === val ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + "</select></div>"; };
  var html = '<div class="fg">' + sel("매입처", "source", SOURCES, it.source) + sel("카테고리", "category", CATS, it.category) + fd("브랜드", "brand", "text", it.brand) + fd("품번", "code", "text", it.code) + fd("상품명", "name", "text", it.name, "full") + fd("상품 주소", "url", "url", it.url, "full") +
    '</div><div class="sect">가격</div><div class="fg">' + fd("엔화 가격 (¥, 소비세 포함)", "jpy", "number", it.jpy) + fd("일본 내 배송비 (¥)", "jpShip", "number", it.jpShip) + fd("무게 (kg, 포장 포함)", "weight", "number", it.weight) + fd("마진 % (비우면 기본 " + pct(c.margin) + ")", "marginPct", "number", it.margin === "" || it.margin == null ? "" : Math.round(num(it.margin) * 1000) / 10) +
    sel("수동 판정", "status", ["", "제외"], it.status || "") + fd("메모", "memo", "text", it.memo, "full") + '</div><div class="preview" id="bapv"></div>';
  ERP.openDrawer(isNew ? "구매대행 상품 추가" : "구매대행 상품", html, "buyagent", it, isNew);
}
function fromForm(o) { o.margin = o.marginPct === "" || o.marginPct == null ? "" : num(o.marginPct) / 100; delete o.marginPct; return o; }
ERP.forms.buyagent = {
  open: open,
  afterOpen: function (body, it) {
    var upd = function () { var r = calc(fromForm(ERP.readForm(body, it))), pv = U.$("bapv"); if (!pv) return; pv.innerHTML = r.missing ? "<div><span>" + esc(r.missing) + "</span><b>–</b></div>" : "<div><span>원가</span><b>" + won(r.cost) + "</b></div><div><span>관부가세</span><b>" + (r.dutyOn ? won(r.duty + r.vatAmt) : "없음 ($" + Math.round(r.usd) + ")") + "</b></div><div><span>기준 판매가</span><b>" + won(r.price) + "</b></div><div><span>이익</span><b>" + won(r.profit) + " (" + pct(r.rate) + ")</b></div>" + (r.reasons.length ? '<div><span>제외 사유</span><b class="neg">' + esc(r.reasons.join(", ")) + "</b></div>" : ""); };
    body.addEventListener("input", upd); body.addEventListener("change", upd); upd();
  },
  commit: async function (body, o) { o = fromForm(o); if (!o.name && !o.code) throw new Error("상품명이나 품번을 넣어 주세요."); var list = items().filter(function (x) { return x.id !== o.id; }); list.push(o); await saveItems(list); return true; },
  remove: async function (it) { await saveItems(items().filter(function (x) { return x.id !== it.id; })); return true; }
};

/* 엑셀 */
var COLS = [["매입처", "source"], ["상품주소", "url"], ["품번", "code"], ["브랜드", "brand"], ["상품명", "name"], ["카테고리", "category"], ["엔화가격", "jpy"], ["일본배송비", "jpShip"], ["무게kg", "weight"], ["마진%", "marginPct"], ["메모", "memo"]];
var ALIAS = { source: /매입처|사이트|쇼핑몰/, url: /url|주소|링크/i, code: /품번|모델|코드|jan/i, brand: /브랜드|brand/i, name: /상품명|제목|name|title/i, category: /카테고리|분류/, jpy: /엔화|가격|jpy|price|¥|円/i, jpShip: /일본.*배송|送料/, weight: /무게|중량|kg|weight/i, marginPct: /마진/, memo: /메모|비고/ };
ERP.acts.batpl = function () { var ex = {}; COLS.forEach(function (c) { ex[c[0]] = { source: "라쿠텐", url: "https://item.rakuten.co.jp/...", code: "예) 1A00078", brand: "예) MONCLER", name: "예) 몽클레어 패딩 조끼", category: "의류", jpy: 98000, jpShip: 0, weight: 1.5, marginPct: "", memo: "" }[c[1]]; }); ERP.downloadBlob("구매대행_입력양식.xlsx", ERP.xlsxBlob([{ name: "입력", rows: [ex] }])); };
async function importFile(file) {
  var wb = XLSX.read(await file.arrayBuffer(), { type: "array" }), a = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "", raw: true });
  if (a.length < 2) { ERP.toast("내용이 없어요."); return; }
  var hd = a[0].map(String), map = {};
  Object.keys(ALIAS).forEach(function (k) { var i = hd.findIndex(function (h) { return ALIAS[k].test(h); }); if (i !== -1 && !Object.values(map).includes(i)) map[k] = i; });
  if (map.jpy == null || (map.name == null && map.code == null)) { ERP.toast("엔화 가격과 상품명(또는 품번) 칸을 찾지 못했어요. ‘입력 양식 받기’ 양식을 써 주세요."); return; }
  var list = items(), seen = {}; list.forEach(function (x) { seen[(x.url || "") + "|" + (x.code || "") + "|" + (x.name || "")] = 1; });
  var add = 0, skip = 0;
  a.slice(1).forEach(function (row) {
    var g = function (k) { return map[k] == null ? "" : row[map[k]]; }, o = { id: U.uid(), status: "", margin: "" };
    ["source", "url", "code", "brand", "name", "category", "memo"].forEach(function (k) { o[k] = String(g(k) || "").trim(); });
    o.jpy = num(String(g("jpy")).replace(/[^\d.]/g, "")); o.jpShip = num(String(g("jpShip")).replace(/[^\d.]/g, "")); o.weight = num(g("weight"));
    if (g("marginPct") !== "") o.margin = num(g("marginPct")) / 100;
    if (!o.source) o.source = "기타"; if (CATS.indexOf(o.category) === -1) o.category = "기타";
    if (!o.jpy && !o.name) return;
    var key = (o.url || "") + "|" + (o.code || "") + "|" + (o.name || ""); if (seen[key]) { skip++; return; } seen[key] = 1; list.push(o); add++;
  });
  await saveItems(list); ERP.toast(add + "개 추가" + (skip ? " · 중복 " + skip + "개 건너뜀" : ""));
}
ERP.acts.baadd = function () { open(); };
ERP.acts.baexport = function () {
  var c = cfg(), out = items().map(function (it) { var r = calc(it, c); return { it: it, r: r, st: state(it, r) }; }).filter(function (x) { return x.st === "등록대상"; }).map(function (x) {
    var o = { "매입처": x.it.source, "브랜드": x.it.brand, "품번": x.it.code, "상품명": x.it.name, "카테고리": x.it.category, "엔화가격": num(x.it.jpy), "무게kg": num(x.it.weight), "원가": Math.round(x.r.cost), "관부가세": Math.round(x.r.duty + x.r.vatAmt), "기준판매가": x.r.price, "이익": Math.round(x.r.profit), "이익률": Math.round(x.r.rate * 1000) / 10 + "%" };
    x.r.malls.forEach(function (m) { o[m[0] + " 판매가"] = m[1]; }); o["매입주소"] = x.it.url; return o;
  });
  ERP.downloadBlob("구매대행_등록대상_" + U.today() + ".xlsx", ERP.xlsxBlob([{ name: "등록대상", rows: out }]));
};

function bind(root) {
  var f = root.querySelector("#ba-file"); if (f) f.onchange = function () { if (f.files[0]) importFile(f.files[0]).catch(function (e) { ERP.toast(ERP.errMsg ? ERP.errMsg(e) : String(e)); }); };
  root.querySelectorAll("[data-baedit]").forEach(function (td) { var go = function (e) { if (e && e.target.closest("a")) return; var it = items().find(function (x) { return x.id === td.dataset.baedit; }); if (it) open(it); }; td.addEventListener("click", go); td.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); }); });
  root.querySelectorAll("[data-bs]").forEach(function (el) { el.onchange = function () { var o = Object.assign({}, cfg()); o[el.dataset.bs] = el.dataset.txt ? el.value : el.dataset.pct ? num(el.value) / 100 : num(el.value); ERP.saveSetting("buyagent_settings", o); setTimeout(ERP.render, 50); }; });
}
ERP.buyagentCalc = calc; /* 시험용 */
ERP.page({ id: "buyagent", title: "일본 구매대행", roles: ["owner"], render: render, bind: bind, badge: function () { return ""; } });
})();
