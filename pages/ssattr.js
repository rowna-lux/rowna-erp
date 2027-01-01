/* 스마트스토어 상품속성 자동입력 (사방넷 대량등록 상품 전용, 하이엔드 제외)
   - 대상: data/ss_targets.json (스마트스토어 상품엑셀의 판매자상품코드 = 사방넷 자체상품코드, 판매중) — 팔린 상품 먼저
   - 흐름: 수정 화면 열기 → 속성표 읽기 → ChatGPT가 '화면 선택지 중에서만' 고르기(확실하지 않으면 비움) → 체크/선택 → 저장 → 결과 기록
   - 이미 값이 있는 속성은 건드리지 않아요. 도우미(크롬 확장)가 2초에 1번 이하로만 조작해요.
   - 진행 기록은 이 브라우저에 저장되고, 50개마다·끝날 때 기록 파일이 자동으로 내려받아져요. */
(function () {
"use strict";
var ERP = window.ERP, U = ERP.U, esc = U.esc, KEY = "rowna-ssattr-v1";
function st() { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { return {}; } }
function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
var T = null, running = false, stopReq = false, HV2 = false, HV25 = false;   /* HV2: 도우미 2.4 이상 */
var NEWCH = {};   /* 12/4: 커머스API 판매중 목록에서 새로 들어온 상품(기존 ss_targets에 없던 것) */
async function targets() { if (T) return T; var j = await ERP.loadFile("ss_targets"); T = j.rows.map(function (a) { return { ch: a[0], code: a[1], name: a[2], cat: a[3], brand: a[4], sold: a[5] }; });
  try {   /* 12/4 대표님 지시: 최근 올린 상품(맥퀸·몽클레어 등) 먼저 — localStorage 'rowna-ssattr-extra' = {at, rows:[[채널번호, 판매자코드, 상품명, 원상품번호]]} (커머스API 판매중 목록) */
    var X = JSON.parse(localStorage.getItem("rowna-ssattr-extra") || "null");
    if (X && X.rows && X.rows.length) { var have = {}; T.forEach(function (t) { have[String(t.ch)] = t; });
      X.rows.forEach(function (r) { var c = String(r[0]); if (have[c]) { if (r[3] && !have[c].origin) have[c].origin = String(r[3]); return; }
        var nm = String(r[2] || ""), br = (nm.replace(/^\[[^\]]*\]\s*/, "").match(/^[^\s]+/) || [""])[0];
        T.push({ ch: c, code: r[1] || "", name: nm, cat: "", brand: br, sold: 0, origin: r[3] ? String(r[3]) : "" }); NEWCH[c] = 1; }); }
  } catch (e) {}
  return T; }

function clean(x) { return String(x || "").replace(/\s+/g, " ").replace(/\s*추천$/, "").trim(); }   /* 네이버가 붙이는 '추천' 표시는 떼고 봄 */
function parseAttrs(html) {
  var doc = new DOMParser().parseFromString(html, "text/html"), out = [];
  doc.querySelectorAll("#attribute-table tr").forEach(function (tr) {
    var th = tr.querySelector("th[scope=row]"), td = tr.querySelector("td"); if (!th || !td) return;
    var name = clean(th.textContent);
    /* 줄 위치로 바로 찾는 선택자(글자로 찾으면 같은 이름이 화면 다른 곳에도 있을 때 '항목 없음'이 나던 문제) */
    var rowSel = null; try { var tb = tr.parentElement; if (tb && tb.tagName === "TBODY") { var rs = "#attribute-table > tbody > tr:nth-child(" + (Array.prototype.indexOf.call(tb.children, tr) + 1) + ")"; if (doc.querySelector(rs) === tr) rowSel = rs; } } catch (e) {}
    var boxes = td.querySelectorAll("label input[type=checkbox]");
    var optSel = {}; if (rowSel) Array.prototype.forEach.call(boxes, function (b) { var l = b.parentElement, sib = Array.prototype.filter.call(l.parentElement.children, function (x) { return x.tagName === "LABEL"; }), q = rowSel + " label:nth-of-type(" + (sib.indexOf(l) + 1) + ")"; try { if (doc.querySelector(q) === l) optSel[clean(l.textContent)] = q; } catch (e) {} });
    if (boxes.length) { out.push({ name: name, rowSel: rowSel, optSel: optSel, type: "multi", options: Array.prototype.map.call(boxes, function (b) { return clean(b.parentElement.textContent); }), selected: Array.prototype.filter.call(boxes, function (b) { return /ng-not-empty/.test(b.className) || b.hasAttribute("checked"); }).map(function (b) { return clean(b.parentElement.textContent); }) }); return; }
    var opts = td.querySelectorAll(".selectize-dropdown-content .option[data-value]");
    if (opts.length) { var cur = td.querySelector(".selectize-dropdown-content .option.selected") || td.querySelector(".selectize-input .item, .selectize-input .option"), ct = cur ? clean(cur.textContent) : ""; out.push({ name: name, rowSel: rowSel, type: "single", options: Array.prototype.filter.call(opts, function (o) { return o.getAttribute("data-value"); }).map(function (o) { return { id: o.getAttribute("data-value"), text: clean(o.textContent) }; }), selected: ct && ct !== "선택" ? [ct] : [] }); }
  });
  return out;
}
var PROMPT = [
  "네이버 스마트스토어 상품의 '상품속성'을 고릅니다. 각 속성의 선택지 목록에 있는 값만 고르세요(글자 그대로).",
  "목표: 속성을 최대한 많이 채우기(네이버 노출용). 단, 틀린 값은 넣지 마세요.",
  "근거: ① 렉스몬드 상품정보(제품 소재·핏·성별·계절·MD's NOTE·카테고리·실측) ② 상품명·카테고리·브랜드 ③ 이 브랜드/모델에 대한 일반적으로 알려진 사실(예: 패딩→충전재 다운, 스니커즈→끈, 후드티→후드넥, 맨투맨→라운드넥·긴팔).",
  "- 위 근거로 합리적으로 판단되는 속성은 모두 채우세요. 정말 알 수 없는 것만 빼세요(빈 배열).",
  "- 금지: 이미지를 본 것처럼 쓰기(이미지는 없음), 특정 모델 사양을 추측하기, ③은 아이템 종류의 일반 특성 수준까지만.",
  "- 출시·연식: 렉스몬드 제조연월/시즌(예: 24FW→2024년)이 있을 때만. 없으면 빼세요.",
  "- 색상: 상품명·렉스몬드 글자에 색이 있을 때만(BLACK/블랙/NAVY 등). 소재명(브라스·실버925)으로 색을 추측하지 마세요.",
  "- 소재: 여러 소재면 대표 소재 1개(겉감 비율 가장 큰 것). '소재' 칸에는 안감·부자재 넣지 않기.",
  "- 안감·기능·충전재 등 별도 속성 칸: 렉스몬드(혼용률·MD노트·하단 설명)에 언급 있으면 반드시 채우기(예: 안감 소재, 방수·발수·경량·보온). 언급 없으면 빼기.",
  "- 네이버 기준: 무관한 속성이나 과도하게 많은 값은 노출에 불리함(스마트스토어 수정화면 안내). 그래서 속성 칸은 해당되는 것 모두 채우되, 한 칸 안에서는 대표값 1개(꼭 필요할 때만 2개). 단일선택은 1개.",
  "- 색상: 렉스몬드·상품명·품번의 색 정보(예: BLACK, 999=블랙 등 브랜드 색코드가 확실할 때)로.",
  "- 치수 속성(굽높이·기장 등): 렉스몬드 실측 숫자로 구간 선택. 숫자 없으면 일반적인 모델 사양이 확실할 때만.",
  "- 계절: 렉스몬드에 '사계절'이면 '사계절' 선택지가 있을 때만 그것을, 없으면 빼세요. 일부 계절만 골라 넣지 마세요. 렉스몬드에 계절이 없으면 아이템 특성(패딩=겨울, 반팔=여름 등)으로.",
  "- 패턴: 로고·프린트 등이 상품명/설명에 있으면 그것, 언급이 없고 단색 기본 아이템이면 '무지'.",
  "출력은 json으로: {\"pick\":{\"속성이름\":[\"값\"]},\"why\":\"한 줄(근거)\"}"
].join("\n");
/* 렉스몬드: 자체상품코드로 검색 → 1건이면 상품페이지로 바로 감. 추가정보·MD노트·혼용률·실측·상품정보고시의 "제품 주소재"만 잘라서 AI에 줌
   (상품정보고시의 "제조자" 행엔 "(주)렉스몬드 수입/매입"이 그대로 들어있어 11/20부터 그 행은 긁지 않음 — 소재 행만) */
function cut(t, a, b, n) { var i = t.indexOf(a); if (i < 0) return ""; var j = b ? t.indexOf(b, i + a.length) : -1; return t.slice(i, j > i ? Math.min(j, i + n) : i + n).trim(); }
async function rexInfo(code) {
  if (!code) return { found: false, why: "자체상품코드 없음" };
  var d = await ERP.helperAsk("page", { rexGap: 10, url: "https://www.rexmonde.com/products/list?search_keyword=" + encodeURIComponent(code), waitFor: "상품정보고시|검색결과|검색 결과|상품이 없", minLen: 300, tries: 15 });
  var nz = function (x) { return String(x || "").replace(/[\s\-_./]/g, "").toUpperCase(); }, nc = nz(code);
  if (!/products\/view/.test(d.url || "")) {   /* 검색결과 여러 건(색상별 등) → 링크 글자에 품번이 그대로 있는 상품 고르기 */
    var L = (d.links || []).filter(function (l) { return l && /products\/view/.test(l.href || "") && /[?&]no=\d+/.test(l.href); });
    var ex = L.filter(function (l) { var m = String(l.text || "").match(/\(([^()]*)\)/g) || []; return m.some(function (x) { return nz(x.slice(1, -1)) === nc; }); });
    var hit = ex.length ? ex : L.filter(function (l) { return nc && nz(l.text).indexOf(nc) >= 0; });
    var nos = hit.map(function (l) { return l.href.match(/[?&]no=(\d+)/)[1]; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    if (!nos.length) return { found: false, why: L.length ? "검색결과에 같은 품번 없음" : "렉스몬드 검색결과 없음" };
    d = await ERP.helperAsk("page", { rexGap: 10, url: "https://www.rexmonde.com/products/view?no=" + nos[0], waitFor: "상품정보고시", minLen: 300, tries: 15 });
  }
  var t = d.text || "", title = (d.title || "").replace(/\s*\|\s*렉스몬드\s*$/, "");
  if (code && nz(t).indexOf(nc) < 0 && nz(title).indexOf(nc) < 0) return { found: false, why: "렉스몬드 품번 불일치" };
  var info = ["상품: " + title, cut(t, "홈\n", "할인가", 300), cut(t, "추가정보", "상품 옵션", 300), cut(t, "MD’s NOTE", "상품 안내", 600) || cut(t, "MD's NOTE", "상품 안내", 600), cut(t, "제품 주소재", "색상", 200), cut(t, "렉스몬드 실측", "사이즈 선택 TIP", 400), cut(t, "혼용률", null, 400), cut(t, "\n소재", null, 300), cut(t, "상품 안내", null, 500)].filter(Boolean).join("\n");
  return { found: true, url: (d.url || "").split("&")[0], info: info.slice(0, 5000) };
}
async function choose(t, attrs, rex) {
  var todo = attrs.filter(function (a) { return !a.selected.length; }).map(function (a) { return { name: a.name, type: a.type, options: a.type === "single" ? a.options.map(function (o) { return o.text; }) : a.options }; });
  if (!todo.length) return { pick: {}, why: "이미 모두 입력됨" };
  var r = await ERP.helperAsk("ai", { body: { model: AIM, response_format: { type: "json_object" }, messages: [{ role: "user", content: PROMPT + "\n\n상품명: " + t.name + "\n카테고리: " + t.cat + "\n브랜드: " + t.brand + "\n\n[렉스몬드 상품정보]\n" + (rex && rex.found ? rex.info : "(없음 — 상품명만으로 확실한 것만)") + "\n\n속성 목록:\n" + JSON.stringify(todo) }] } });
  if (r.usage) { TOK.i += r.usage.prompt_tokens || 0; TOK.o += r.usage.completion_tokens || 0; }
  var j = JSON.parse(r.content || "{}"), pick = {};
  Object.keys(j.pick || {}).forEach(function (k) { var a = attrs.filter(function (x) { return x.name === k; })[0]; if (!a || a.selected.length) return; var vals = (j.pick[k] || []).filter(function (v) { return a.type === "single" ? a.options.some(function (o) { return o.text === v; }) : a.options.indexOf(v) >= 0; }); if (a.type === "single" || /소재/.test(k)) vals = vals.slice(0, 1); else vals = vals.slice(0, 2); if (vals.length) pick[k] = vals; });
  return { pick: pick, why: j.why || "" };
}
/* ---- 태그: 네이버 태그사전에 '등록됨'인 것만, 빈 자리만 채움(최대 10개) ---- */
var TAGP = [
  "네이버 스마트스토어 '태그'(검색어) 후보를 만듭니다. 고객이 네이버쇼핑에서 실제로 검색할 만한 짧은 검색어 형태로.",
  "예(패딩): 남자패딩, 명품패딩, 남자점퍼, 명품자켓, 명품패딩자켓, 겨울패딩, 남자겨울아우터 / (니트): 남자니트, 명품니트, 남자스웨터.",
  "상품 특징과 다른 태그 금지(예: 하프집업인데 브이넥, 레귤러핏인데 오버핏). 렉스몬드 정보·상품명에 맞는 것만.",
  "규칙: 띄어쓰기 없이, 2~10글자. 브랜드명(한글·영문)·스토어명(로우나)·매입처명(렉스몬드)·품번 금지. 상품과 직접 관련된 것만(성별+아이템, 명품+아이템, 스타일·소재·계절·용도+아이템, 선물용 등).",
  "서로 다른 20개를 중요한 순서로. 출력은 json으로: {\"tags\":[\"...\"]}"
].join("\n");
async function makeTags(t, rex, have) {
  var r = await ERP.helperAsk("ai", { body: { model: AIM, response_format: { type: "json_object" }, messages: [{ role: "user", content: TAGP + "\n\n상품명: " + t.name + "\n카테고리: " + t.cat + "\n브랜드(쓰지 말 것): " + t.brand + (rex && rex.found ? "\n렉스몬드 정보:\n" + rex.info.slice(0, 1200) : "") + (have && have.length ? "\n이미 있는 태그(제외): " + have.join(", ") : "") }] } });
  if (r.usage) { TOK.i += r.usage.prompt_tokens || 0; TOK.o += r.usage.completion_tokens || 0; }
  var j = JSON.parse(r.content || "{}"), b = String(t.brand || "").replace(/\s+/g, ""), seen = {};
  return (j.tags || []).map(function (x) { return String(x).replace(/[#\s]/g, ""); }).filter(function (x) { if (!x || x.length > 15 || seen[x] || (b && x.indexOf(b) >= 0) || /로우나|렉스몬드/.test(x)) return false; seen[x] = 1; return true; });
}
var TAGSEL = "#anchor-tag .input-tag select", CHIPS = "#anchor-tag .choice-tag";
function parseChips(html) { var out = []; String(html || "").replace(/<strong[^>]*>\s*#\s*([^<]+?)\s*<\/strong>/g, function (_, t) { out.push(t.trim()); }); return out; }
function parseTagCheck(text) {
  var m = String(text || "").match(/검색 적용 태그 확인[\s\S]{0,600}?등록됨\s*([\s\S]*?)(태그사전에 등록되어 있지 않습니다|자세한 검색최적화|$)/), out = [];
  if (m) (m[1].match(/#[^#\s]+/g) || []).forEach(function (x) { out.push(x.slice(1)); });
  return out;
}
async function tagProbe(origin, cands, known) {   /* 저장하지 않는 시험: 빈 자리 수만큼 후보를 넣고 [검색에 적용되는 태그 확인] */
  var have = known;
  if (!have) {
    var r = await ERP.helperAsk("act", { url: editUrl(origin), ops: [{ op: "waitText", text: "상품속성", ms: 30000, gap: 0 }, { op: "wait", ms: 800 },
      { op: "click", sel: "#anchor-tag .title-line" }, { op: "wait", ms: 1200 }, { op: "html", sel: CHIPS, max: 20000 }] });
    have = parseChips((r.results[4] || {}).html);
  }
  var slots = 10 - have.length;
  if (slots <= 0 || !cands.length) return { have: have, reg: [] };
  var reg = [], pool = cands.filter(function (x) { return have.indexOf(x) < 0; });
  for (var round = 0; round < 2 && pool.length && reg.length < (round === 0 ? slots : Math.min(5, slots)); round++) {   /* 2번째 확인은 5개도 못 건졌을 때만 */
    var batch = pool.splice(0, slots);
    var q = await ERP.helperAsk("act", { url: editUrl(origin), ops: [{ op: "waitText", text: "상품속성", ms: 30000, gap: 0 }, { op: "wait", ms: 800 },
      { op: "click", sel: "#anchor-tag .title-line" }, { op: "wait", ms: 1200 },
      { op: "selzAdd", sel: TAGSEL, values: batch, max: 10, mode: "create", chips: CHIPS + " .choice-label" }, { op: "click", sel: '[data-nclicks-code="sch.tagcheck"]' }, { op: "wait", ms: 2500 }, { op: "text" }] });
    parseTagCheck((q.results[7] || {}).text).forEach(function (x) { if (batch.indexOf(x) >= 0 && reg.indexOf(x) < 0) reg.push(x); });
  }
  return { have: have, reg: reg.slice(0, slots) };
}
/* 원상품번호를 몰라도: 상품 조회/수정 목록에서 채널상품번호로 검색 → [수정] 클릭 → 수정 화면으로 이동 (주소에서 원상품번호를 알아냄) */
function viaSearchOps(ch) { return [{ op: "waitText", text: "상품목록", ms: 30000, gap: 0 }, { op: "wait", ms: 1500 },
  { op: "fill", sel: 'textarea[ng-model="vm.searchFormData.searchKeyword"]', value: String(ch) }, { op: "click", text: "검색", sel: null }, { op: "wait", ms: 3500 },
  { op: "click", sel: 'button[data-nclicks-code="itg.edit"]', retry: 4, stopOnFail: true },   /* 12/29 대표님 지시: 수정 화면에 못 들어가는 상품은 기다리지 말고 바로 건너뜀(뒤 단계 30초씩 기다리느라 55건에 1시간 반 걸림) → 실패 모음으로 끝에 한 번에 */
  { op: "waitText", text: "상품속성", ms: 30000 }, { op: "waitText", text: "상품속성 선택 테이블", ms: 8000 }, { op: "click", text: "속성 더 입력하기" }, { op: "wait", ms: 1500 }, { op: "html", sel: "#attribute-table", max: 200000 }, { op: "text" },
  { op: "click", sel: "#anchor-tag .title-line" }, { op: "wait", ms: 1200 }, { op: "html", sel: "#anchor-tag", max: 60000 }]; }
async function readViaSearch(ch) {
  var r = await ERP.helperAsk("act", { url: "https://sell.smartstore.naver.com/ncp/#/mg/products/origin-list", visible: true, ops: viaSearchOps(ch) });
  var res = r.results, last = res[11] || {}, url = last.url || "", origin = (url.match(/products\/edit\/(\d+)/) || [])[1];
  if (!origin) throw new Error("목록에서 수정 화면으로 못 들어감 (" + res.map(function (x, i) { return x && !x.ok ? i + ":" + (x.error || "실패") : ""; }).filter(Boolean).join(", ") + ")");
  var th = res[14] && res[14].ok && res[14].html;
  return { origin: origin, attrs: parseAttrs((res[10] || {}).html || ""), text: last.text || "", have: th ? parseChips(th) : null };
}
function editUrl(origin) { return "https://sell.smartstore.naver.com/ncp/#/mg/products/edit/" + origin; }
async function readPage(origin) {
  var r = await ERP.helperAsk("act", { url: editUrl(origin), ops: [{ op: "waitText", text: "상품속성", ms: 30000, gap: 0 }, { op: "waitText", text: "상품속성 선택 테이블", ms: 8000 }, { op: "click", text: "속성 더 입력하기" }, { op: "wait", ms: 1500 }, { op: "html", sel: "#attribute-table", max: 200000 }, { op: "text" },
    { op: "click", sel: "#anchor-tag .title-line" }, { op: "wait", ms: 1200 }, { op: "html", sel: "#anchor-tag", max: 60000 }] });   /* 11/15: 신발·옷 등 속성표가 늦게 그려지는 상품에서 0.8초 만에 읽어 '속성칸 없음'으로 잘못 넘어가던 문제 — 속성표 글자가 보일 때까지(최대 8초) 기다림 */
  var ok = r.results[0] && r.results[0].ok, html = r.results[4] && r.results[4].html || "", text = (r.results[5] && r.results[5].text) || "";   /* 11/16 대표님 지시(빼먹지 말고 세세하게): '속성 더 입력하기'를 눌러 숨은 속성(조임방식·계절·사용대상·스타일 등)까지 읽음 */
  if (!ok) throw new Error(/삭제된 상품/.test(text) ? "삭제된 상품(스마트스토어에서 삭제됨)" : /존재하지|없는 상품/.test(text) ? "수정 화면 없음(번호 확인 필요)" : "상품속성 화면을 못 찾음");   /* 11/28: '화면을 못 찾음' 실패를 직접 열어 보니 '삭제된 상품입니다' — 대상 목록(ss_targets)이 예전 거라 지워진 상품이 섞여 있음 */
  var tagHtml = (r.results[8] && r.results[8].ok && r.results[8].html) || null;   /* 태그 칸을 열어 기존 태그도 같이 읽음(페이지 한 번 덜 엶) */
  return { attrs: html ? parseAttrs(html) : [], text: text, have: tagHtml !== null ? parseChips(tagHtml) : null };
}
/* 스마트에디터 ONE 변환만 따로: 변환 → 등록 → 창 닫힘 → 저장 (상품당 1~2분) */
async function convertOnly(origin) {
  var ops = [{ op: "waitText", text: "상품속성", ms: 30000, gap: 0 }, { op: "wait", ms: 800 },
    { op: "click", text: "으로 변환하기 (1회성)" }, { op: "switchNew", ms: 12000, urlHas: "editor", need: 2 },
    { op: "waitText", text: "등록", ms: 25000, frames: true, need: 3, gap: 6000 }, { op: "click", sel: "button.progress-button", frames: true, need: 4, gap: 2500 },
    { op: "closed", ms: 20000, need: 5 }, { op: "switchBack" }, { op: "wait", ms: 3000 },
    { op: "click", sel: 'label[for="kcYn_TRUE"]' }, { op: "wait", ms: 600 }, { op: "click", text: "KC 안전관리대상 아님" }, { op: "wait", ms: 600 },
    { op: "click", text: "저장하기", need: 6 }, { op: "wait", ms: 5000 }];
  try { var r = await ERP.helperAsk("act", { url: editUrl(origin), ops: ops }); var res = r.results || [];
    return !res[2] || !res[2].ok ? "변환 버튼 없음(이미 변환)" : res[6] && res[6].ok && res[13] && res[13].ok ? "변환 완료" : "변환 실패(" + [3, 4, 5, 6].map(function (i) { return res[i] && !res[i].ok && !res[i].skipped ? i + ":" + (res[i].error || "실패") : ""; }).filter(Boolean).join(",") + ")";
  } catch (e) { return "변환 실패(" + e.message + ")"; }
}
async function writePage(origin, attrs, pick, tags, skipConv) {   /* skipConv: 변환을 따로 이미 했으면 변환 단계(조작 7번·약 20초)를 빼서 빠르게 */
  try { if (localStorage.getItem("rowna-ssattr-notag")) tags = null; } catch (e) {}   /* 12/5 시험용: 태그 없이 속성만 저장되는지 확인 */
  var opt = [];   /* '추천' 표시 유무에 따라 하나만 맞으면 되는 체크들 */
  var ops = [{ op: "waitText", text: "상품속성", ms: 30000, gap: 0 }, { op: "wait", ms: 800 },
    /* 2~7: 상세설명 스마트에디터 ONE 변환 → 뜬 창에서 [등록] (이미 변환된 상품은 버튼이 없어 자동으로 건너뜀) */
    { op: "click", text: "으로 변환하기 (1회성)" }, { op: "switchNew", ms: 12000, urlHas: "editor", need: 2 },
    { op: "waitText", text: "등록", ms: 25000, frames: true, need: 3, gap: 6000 }, { op: "click", sel: "button.progress-button", frames: true, need: 4, gap: 2500 },
    { op: "closed", ms: 20000, need: 5 }, { op: "switchBack" }, { op: "wait", ms: 3000 }];
  if (skipConv) ops.splice(2, 7);
  var C0 = skipConv ? -1 : 2;
  /* 12/5: 태그를 속성보다 먼저 넣음 — 속성 고른 뒤 태그를 넣으면 저장 때 '상품속성 미입력 확인' 창이 떠서 저장이 안 되던 문제(11/27~ 태그 넣은 상품 1,000여 건) */
  var ta = -1;
  if (tags && tags.length && HV25) { opt.push(ops.length); ops.push({ op: "click", sel: "#anchor-tag .title-line" }); opt.push(ops.length); ops.push({ op: "wait", ms: 1200 });
    ta = ops.length; ops.push({ op: "tagAuto", sel: TAGSEL, values: tags, max: 10, chips: CHIPS, check: '[data-nclicks-code="sch.tagcheck"]', ms: 2500 }); opt.push(ops.length); ops.push({ op: "html", sel: CHIPS, max: 20000, tagChips: 1 }); }
  else if (tags && tags.length) { opt.push(ops.length); ops.push({ op: "click", sel: "#anchor-tag .title-line" }); opt.push(ops.length); ops.push({ op: "wait", ms: 1200 }); opt.push(ops.length); ops.push({ op: "selzAdd", sel: TAGSEL, values: tags, max: 10, mode: "create", chips: CHIPS + " .choice-label" }); opt.push(ops.length); ops.push({ op: "html", sel: CHIPS, max: 20000, tagChips: 1 }); }
  opt.push(ops.length); ops.push({ op: "waitText", text: "상품속성 선택 테이블", ms: 8000 });   /* 11/16: 표가 뜨기 전에 펼치기를 눌러 숨은 칸이 안 펼쳐지던 문제(항목 없음) */
  opt.push(ops.length); ops.push({ op: "click", text: "속성 더 입력하기" }); opt.push(ops.length); ops.push({ op: "wait", ms: 1500 });   /* 11/16: 숨은 속성 칸을 펼쳐야 고를 수 있음 */
  var pk = Object.keys(pick); if (pk.length) { opt.push(ops.length); ops.push({ op: "waitText", text: pk[pk.length - 1], ms: 15000 }); }   /* 11/3: 속성표가 늦게 그려지는 상품(신발 등)에서 칸이 생기기 전에 체크해서 '항목 없음'이 나던 문제 — 마지막 속성 이름이 보일 때까지 기다림 */
  Object.keys(pick).forEach(function (k) { var a = attrs.filter(function (x) { return x.name === k; })[0];
    pick[k].forEach(function (v) {
      /* 10/31: 줄 위치 클릭은 화면 줄 순서가 읽을 때와 달라지는 경우(3/7)가 있어 체크박스엔 쓰지 않음(다른 칸을 잘못 누를 위험). 단일선택은 선택지 번호가 칸마다 고유해서 엉뚱한 칸에 들어갈 일이 없으므로 전체 화면에서 번호로 클릭 */
      if (a.type === "single") { var o1 = a.options.filter(function (x) { return x.text === v; })[0]; opt.push(ops.length); ops.push({ op: "click", within: k, sel: ".selectize-input" }); ops.push({ op: "click", sel: '.selectize-dropdown-content .option[data-value="' + o1.id + '"]' }); }
      else if (a.type === "multi") { if (HV2) ops.push({ op: "check", near: k, value: v }); else [v, v + " 추천", v + "추천"].forEach(function (vv) { opt.push(ops.length); ops.push({ op: "check", near: k, value: vv }); }); }   /* 도우미 2.4부터 '값 추천'도 한 번에 찾음 — 조작 1번 */
      else { var o = a.options.filter(function (x) { return x.text === v; })[0]; ops.push({ op: "click", within: k, sel: ".selectize-input" }); ops.push({ op: "click", within: k, sel: '.selectize-dropdown-content .option[data-value="' + o.id + '"]' }); }
    }); });
  opt.push(ops.length); ops.push({ op: "waitText", text: "상품속성 선택 테이블", ms: 8000 });   /* 11/15: 속성을 안 고르는 상품(이미 입력됨)은 0.8초 만에 확인용으로 읽어 '못 찾음'으로 일부 실패가 나던 문제 */
  ops.push({ op: "html", sel: "#attribute-table", max: 200000 });
  /* 12/5: '속성 더 입력하기'가 이제 팝업(상품속성 창)으로 열림 — 팝업 안에서 고른 값은 팝업의 [저장]을 눌러야 상품에 들어감. 이걸 안 눌러서 11/27~ 속성이 하나도 저장 안 되고 '상품속성 미입력 확인' 창이 뜨던 문제 */
  opt.push(ops.length); ops.push({ op: "click", sel: '.modal-footer button[ng-click="vm.func.save()"]' }); opt.push(ops.length); ops.push({ op: "wait", ms: 1500 });
  /* KC인증: 대표님 지시(10/28) — 'KC인증 없음 › KC 안전관리대상 아님'. KC 칸이 없는 카테고리는 건너뜀(선택 항목) */
  /* 처음 뜨는 '안전기준 준수' 안내창은 [확인]으로 닫고, KC인증 없음 › KC 안전관리대상 아님 선택 (대표님 지시 10/29) */
  /* 안내창은 화면만 가리고 클릭(코드)은 막지 않음 — '확인' 글자 클릭은 다른 '…확인' 링크를 누를 위험이 있어 쓰지 않음 */
  opt.push(ops.length); ops.push({ op: "click", sel: 'label[for="kcYn_TRUE"]' });
  opt.push(ops.length); ops.push({ op: "wait", ms: 800 });
  opt.push(ops.length); ops.push({ op: "click", text: "KC 안전관리대상 아님" });
  opt.push(ops.length); ops.push({ op: "wait", ms: 600 });
  ops.push({ op: "click", text: "저장하기" }, { op: "wait", ms: 6000 }, { op: "text" });   /* 12/5: 저장 뒤 '상품수정이 완료' 문구로 성공 판정(아래 saved) */
  var r = await ERP.helperAsk("act", { url: editUrl(origin), ops: ops });
  var res = r.results, before = ops.findIndex(function (o) { return o.op === "html" && o.sel === "#attribute-table"; }), after = parseAttrs((res[before] || {}).html || "");
  var applied = Object.keys(pick).every(function (k) { var a = after.filter(function (x) { return x.name === k; })[0]; return a && pick[k].every(function (v) { return a.selected.indexOf(v) >= 0; }); });
  var t1 = "", t2 = (res[res.length - 1] || {}).text || "";
  var conv = skipConv ? null : !res[2].ok ? "변환 버튼 없음(이미 변환)" : res[6] && res[6].ok ? "변환 완료" : "변환 실패(" + [3, 4, 5, 6].map(function (i) { return res[i] && !res[i].ok && !res[i].skipped ? i + ":" + (res[i].error || "실패") : ""; }).filter(Boolean).join(",") + ")";
  var ti = -1; ops.forEach(function (o, i) { if (o.tagChips) ti = i; });
  var tr = ta >= 0 ? (res[ta] || {}) : null;
  return { tagReg: tr ? (tr.added || []).filter(function (x) { return (tr.reg || []).indexOf(x) >= 0; }) : null, tagInfo: tr ? { checked: tr.checked, removed: (tr.removed || []).length, rmFail: tr.rmFail || [] } : null, tagsNow: ti >= 0 && res[ti] ? parseChips(res[ti].html) : null, dialogs: r.dialogs || [], conv: conv, applied: applied, saved: /상품수정이 완료|수정되었습니다/.test(t2) && !/항목을 입력해 주세요/.test(t2), attrModal: /상품속성 미입력 확인/.test(t2), opsFailed: res.filter(function (x, i) { return x && !x.ok && !x.skipped && (C0 < 0 || i < 2 || i > 8) && opt.indexOf(i) < 0; }).map(function (x) { return x.error; }), saveMsg: ((t1 + "\n" + t2).match(/[^\n]*(수정되었|저장되었|완료되었|오류|실패|입력해 주세요|확인해 주세요)[^\n]*/g) || []).slice(0, 4) };
}
var lastProg = Date.now();
var NOCONV = true;   /* 11/27 대표님 지시: 스마트에디터 변환은 빼고 속성만 — 스토어봇 가격 변경 → 사방넷 상품수정 송신 때 변환이 되돌려짐(속성은 남음). 사방넷 문의 후 다시 켤지 결정 */
var AIM = "gpt-4.1-mini";   /* 11/2 대표님 지시: 비용 최소화 — gpt-4.1(입력 $2·출력 $8 /100만토큰) 대신 mini(입력 $0.40·출력 $1.60), 약 1/5 비용 */
var TOK = { i: 0, o: 0 };   /* 상품마다 쓴 토큰 수(비용 계산용) */
async function loginOk() {   /* 스마트스토어 로그인이 풀렸는지 확인(풀린 채로 돌면 모든 상품이 '실패'로 기록돼 건너뛰어지던 문제) */
  try { var d = await ERP.helperAsk("page", { url: "https://sell.smartstore.naver.com/ncp/#/mg/products/origin-list", minLen: 100, tries: 3 }); return !/accounts\.commerce\.naver\.com|nid\.naver\.com/.test(String(d && d.url || "")); } catch (e) { return true; }
}
function log(s, row) { lastProg = Date.now(); s.log = (s.log || []).concat([row]).slice(-3000); if (row && row.ch && row.v >= 2 && /저장 완료|할 일 없음|건너뜀/.test(row.status || "")) { s.done = s.done || {}; s.done[row.ch] = Math.max(s.done[row.ch] || 0, row.v); } save(s); }   /* 1/1 대표님 지시 "없는 것만": 기록이 3000건에서 잘려도 입력 끝난 상품은 s.done에 남겨 다시 열지 않음 */
function TR(m) { try { localStorage.setItem("rowna-ssattr-trace", new Date().toISOString().slice(11, 19) + " " + m); } catch (e) {} }   /* 12/23: 탭이 얼 때 어디서 멈췄는지 남김(작은 글자 1줄) */
function dl(s, tag) { var rows = (s.log || []).map(function (x) { return [x.at, x.ch, x.origin || "", x.status, x.name, JSON.stringify(x.pick || {}), x.why || "", x.rex || "", x.conv || "", (x.tags || []).join(" "), (x.tagsNow || []).join(" "), (x.err || "") + (x.saveMsg ? " " + x.saveMsg.join(" / ") : "")].map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(","); });
  ERP.downloadBlob("스마트스토어_속성입력기록_" + tag + ".csv", new Blob(["﻿시각,채널상품번호,원상품번호,결과,상품명,넣은속성,AI메모,렉스몬드,에디터변환,추가태그,저장후태그,오류/저장메시지\n" + rows.join("\n")], { type: "text/csv" })); }

async function one(t, s, opts) {
  var origin = (s.map || {})[t.ch] || t.origin; var row = { at: new Date().toISOString(), ch: t.ch, origin: origin, name: t.name };
  TOK = { i: 0, o: 0 };
  var MS = {}, TT = Date.now(); function mk(k) { MS[k] = Math.round((Date.now() - TT) / 1000); TT = Date.now(); }   /* 11/5 단계별 걸린 초 기록 */
  try {
    var p;
    if (origin) p = await readPage(origin);
    else { p = await readViaSearch(t.ch); origin = row.origin = p.origin; s.map = s.map || {}; s.map[t.ch] = origin; save(s); }
    mk("읽기");
    var needConv = !NOCONV && /으로 변환하기/.test(p.text || ""), c = { pick: {}, why: p.attrs.length ? "속성 이미 입력됨" : "속성칸 없음" }, rex = null;
    if (p.attrs.length && p.attrs.some(function (a) { return !a.selected.length; })) {
      rex = await rexInfo(t.code); row.rex = rex.found ? rex.url : "못 찾음(" + rex.why + ")"; mk("렉스");
      c = await choose(t, p.attrs, rex); mk("AI속성");
    }
    row.pick = c.pick; row.why = c.why; row.v = 7; row.an = p.attrs.length; row.ae = p.attrs.filter(function (x) { return !x.selected.length; }).length;   /* 속성 칸 수 / 빈 칸 수(점검용) */
    var tp = { have: p.have || [], reg: [] }, cands = [];
    if (HV25) {   /* 2.5: 태그 확인을 저장 화면에서 같이(페이지 1번 덜 엶) */
      if (!p.have || p.have.length < 10) { try { cands = await makeTags(t, rex, p.have || []); } catch (e) { row.tagErr = e.message; } }
    } else if (p.have && p.have.length >= 3) { tp = { have: p.have, reg: [] }; row.tagSkip = "태그 " + p.have.length + "개 있음(AI 비용 절약)"; }   /* 12/5 대표님 지시(속도 A): 기준 5개 → 3개 */   /* 11/2 비용 최소화: 태그가 이미 5개 이상이면 AI 태그 생성 건너뜀(이미 작업한 상품 재확인 때 비용 0) */
    else { try { cands = await makeTags(t, typeof rex !== "undefined" ? rex : null, []); var NOPROBE = false; try { NOPROBE = !!localStorage.getItem("rowna-ssattr-noprobe"); } catch (e2) {} if (NOPROBE) { var hv = p.have || []; tp = { have: hv, reg: cands.filter(function (x) { return hv.indexOf(x) < 0; }).slice(0, 10 - hv.length) }; row.tagNoProbe = 1; } else tp = await tagProbe(origin, cands, p.have); } catch (e) { row.tagErr = e.message; } }   /* 12/5 속도 B: rowna-ssattr-noprobe 켜면 태그 검색확인용으로 페이지를 따로 여는 단계를 건너뜀(페이지 1~2번 덜 엶) */
    row.tags = tp.reg; row.tagsHad = tp.have.length; mk("태그");
    if (!Object.keys(c.pick).length && !needConv && !(HV25 ? cands.length : tp.reg.length)) { row.status = "할 일 없음(이미 입력·변환됨)"; return row; }
    if (opts.dry) { row.status = "미리보기(저장 안 함)"; return row; }
    var preConv = null;
    if (needConv) { preConv = await convertOnly(origin); mk("변환"); }   /* 스마트에디터 변환은 따로 먼저(같이 하면 4분 넘어 시간 초과) */
    if (preConv && !Object.keys(c.pick).length && !(HV25 ? cands.length : tp.reg.length)) {   /* 11/15 속도: 변환 단계에서 이미 저장까지 하므로, 넣을 속성·태그가 없으면 수정 화면을 한 번 더 열어 저장하지 않음(상품당 약 45초 절약) */
      row.conv = preConv; row.status = preConv === "변환 완료" ? "저장 완료" : preConv.indexOf("변환 버튼 없음") === 0 ? "할 일 없음(이미 입력·변환됨)" : "일부 실패"; if (row.status === "일부 실패") row.err = preConv; return row; }
    try { Object.keys(c.pick || {}).forEach(function (kk) { if (/충전량|스파이크개수/.test(kk)) { delete c.pick[kk]; return; } c.pick[kk] = (c.pick[kk] || []).filter(function (v) { return !/~/.test(v); }); if (!c.pick[kk].length) delete c.pick[kk]; });   /* 12/6: '20L ~ 30L'처럼 범위(~) 선택지는 숫자 입력이 따로 필요해 팝업 저장이 막힘(파타고니아 백팩 '크기') → 범위 값은 건너뜀 */ row.pick = c.pick; } catch (e) {}   /* 12/6: 숫자까지 넣어야 하는 칸(충전량·스파이크개수)을 단위만 고르면 속성 팝업 [저장]이 막혀 속성이 통째로 안 들어가던 문제(17건) → 이 칸은 건너뜀 */
    if (!Object.keys(c.pick).length && !needConv && !(HV25 ? cands.length : tp.reg.length)) { row.status = "할 일 없음(이미 입력·변환됨)"; row.why = (row.why || "") + " [넣을 수 있는 속성 없음: 충전량·범위값만 골라짐]"; return row; }   /* 12/21 대표님 지시: 충전량·범위(~)값만 골라졌을 때 걸러낸 뒤 빈 채로 저장만 누르던 문제 → 저장하지 않고 넘어감 */
    var w = await writePage(origin, p.attrs, c.pick, HV25 ? cands : tp.reg, NOCONV || (!!preConv && preConv === "변환 완료")); if (preConv) w.conv = preConv; if (w.tagReg) { row.tags = w.tagReg; row.tagInfo = w.tagInfo; } row.tagsNow = w.tagsNow; row.saveMsg = w.saveMsg; row.conv = w.conv; if (w.dialogs.length) row.saveMsg = w.dialogs.concat(row.saveMsg || []);
    mk("저장");
    var convBad = needConv && w.conv !== "변환 완료";
    row.status = w.applied && w.saved && !w.opsFailed.length && !convBad ? "저장 완료" : "일부 실패"; if (w.opsFailed.length) row.err = w.opsFailed.join(" / ");   /* 12/5 대표님 확인: 저장 버튼 누른 뒤 '상품수정이 완료' 문구가 떠야만 저장 완료(태그 넣은 상품 1,000여 건이 실제로는 저장 안 됐는데 완료로 기록되던 문제) */
    if (!w.saved) row.err = (row.err ? row.err + " / " : "") + (w.attrModal ? "저장 안 됨: 상품속성 미입력 확인 창" : "저장 안 됨: 완료 문구 없음");
  } catch (e) { row.status = "실패"; row.err = e.message; if (/멈춤|멈췄/.test(e.message)) stopReq = true; }
  row.ms = MS; row.tok = [TOK.i, TOK.o]; row.aim = AIM;
  return row;
}
/* 첫 실행: 시험 상품 1개(발렌티노 크로스백 원상품번호 12652259462) + 상품목록 화면 구조 진단 */
ERP.acts.ssattrtest = async function () {
  if (!(ERP.helperOn && ERP.helperOn())) { ERP.toast("크롬 확장 ‘로우나 도우미’가 꺼져 있어요."); return; }
  var s = st(), all = await targets();
  ERP.toast("시험 2개(메종키츠네 니트·클락스 슬리퍼): 렉스몬드 확인 → 스마트에디터 ONE 변환 → 속성 저장. 약 3~5분, 끝나면 기록 파일이 자동으로 받아져요.");
  var out = [];
  for (var ch of ["12346633813", "11752408632"]) { var t = all.filter(function (x) { return x.ch === ch; })[0]; if (!t) { out.push(ch + ": 대상 목록에 없음"); continue; } var row = await one(t, s, {}); log(s, row); out.push(row.status + (row.conv ? "/" + row.conv : "") + (row.err ? " — " + row.err : "")); ERP.render(); }
  dl(s, "시험2"); ERP.toast("시험 결과: " + out.join(" | ")); ERP.render();
};

/* 전체 실행: 팔린 상품부터 차례로. 이미 처리한 상품은 건너뜀. 50개마다 기록 파일 자동 저장. */
ERP.acts.ssattrrun = async function (btn) {
  if (running) { ERP.toast("이미 진행 중이에요."); return; }
  if (!(ERP.helperOn && ERP.helperOn())) { ERP.toast("크롬 확장 ‘로우나 도우미’가 꺼져 있어요."); return; }
  var lim = Number((btn && btn.dataset && btn.dataset.limit) || 0) || Infinity;
  TR("run:ping"); try { var pg = await ERP.helperAsk("ping", {}); var vv = String(pg && pg.version || "0").split(".").map(Number); HV2 = vv[0] > 2 || (vv[0] === 2 && vv[1] >= 4); HV25 = false;   /* 태그 한 번에(tagAuto): 10/30 저장 멈춤, 11/11 재시험도 태그 단계 '응답 없음(45초)' 4/12건 → 끔 */ } catch (e) { HV2 = false; HV25 = false; }
  running = true; stopReq = false; var s = st(), done = {}; (s.log || []).forEach(function (x) { if (x.v >= 2 && /저장 완료|할 일 없음|건너뜀/.test(x.status)) done[x.ch] = Math.max(done[x.ch] || 0, x.v); });
  s.done = s.done || {}; Object.keys(done).forEach(function (c) { s.done[c] = Math.max(s.done[c] || 0, done[c]); }); Object.keys(s.done).forEach(function (c) { done[c] = Math.max(done[c] || 0, s.done[c]); }); save(s);   /* 1/1: 입력 끝난 상품 기록 합치기 */
  var SHOE = /신발|화$|화>|샌들|슬리퍼|부츠|힐|로퍼|스니커즈|뮬|플랫/;   /* 신발은 굽높이 규칙(v3) 전에 한 것을 한 번 더 봄 */
  var nf = {}; (s.log || []).forEach(function (x) { if (x.status === "실패" || x.status === "일부 실패") nf[x.ch] = (nf[x.ch] || 0) + 1; });   /* 실패·일부 실패 상품은 따로 모아 두고, 전체를 다 한 뒤 한 번에 다시 함(대표님 지시 10/30) */
  TR("run:targets"); var list = (await targets()).filter(function (t) { var d = done[t.ch] || 0; return !(d >= 6) && !nf[t.ch]; }), n = 0, fails = 0; TR("run:filter " + list.length);
  if (btn && btn.dataset && btn.dataset.redo) { list = (await targets()).filter(function (t) { return (done[t.ch] || 0) > 0 && done[t.ch] < 6 && !nf[t.ch]; }); }
  if (btn && btn.dataset && btn.dataset.fails) { list = (await targets()).filter(function (t) { return !((done[t.ch] || 0) >= 6) && nf[t.ch]; }); }   /* 실패 모음 다시 하기 */   /* 예전 기준으로 한 상품의 빈 칸 다시 채우기 */
  if (btn && btn.dataset && btn.dataset.sold) { list = list.filter(function (t) { return t.sold > 0; }); lim = Infinity; }
  var HIGHEND_BRAND = /샤넬|에르메스|루이비통|디올/;   /* 11/19 대표님 지시: 백화점 하이엔드 매입(상품코드 없음·해당 브랜드)은 이번 자동입력 대상에서 빼고, 렉스몬드 상품코드 있는 상품만 먼저 */
  HIGHEND_BRAND = /샤넬|에르메스|루이\s?비통|디올|chanel|herm[eè]s|louis\s?vuitton|dior/i;   /* 11/27: 브랜드 칸이 영문(DIOR)이라 한글만 보던 필터가 디올을 통과시킴 → 영문·상품명까지 확인 */
  var isRex = function (t) { return !!t.code && !HIGHEND_BRAND.test((t.brand || "") + " " + (t.name || "")); };
  list = list.filter(isRex);   /* 11/26 대표님 지시: 상품코드 없음·하이엔드는 아예 제외 */
  try { var SALE = JSON.parse(localStorage.getItem("rowna-ssattr-sale") || "null"); if (SALE && SALE.ch && SALE.ch.length) { var saleSet = {}; SALE.ch.forEach(function (c) { saleSet[String(c)] = 1; }); list = list.filter(function (t) { return saleSet[String(t.ch)]; }); } } catch (e) {}   /* 11/28 대표님 지시: 전체 말고 '판매중' 상품만 — 커머스API로 받은 판매중 채널번호 목록이 있으면 그것만 */
  var SKIP_BRAND = /톰\s?브라운|thom\s?browne/i;   /* 11/28 대표님 지시: 톰브라운은 '상품속성 화면을 못 찾음'만 반복 → 원인 찾을 때까지 빼고, 나중에 한번에 */
  if (false) list = list.filter(function (t) { return !SKIP_BRAND.test((t.brand || "") + " " + (t.name || "")); });   /* 원인 찾음(삭제된 상품) → 톰브라운 다시 포함. 톰브라운 저장 완료 103건 있음 */
  var WIN = /패딩|다운|코트|무스탕|머플러|목도리|니트|스웨터|가디건|카디건|캐시미어|울(?!트)|에코퍼|리얼퍼|퍼 |플리스|후리스|장갑|비니|귀마개|부츠|어그|점퍼|파카|발라클라바/;   /* 11/7 대표님 지시: 겨울 상품 먼저 */
  var isW = function (t) { return WIN.test((t.name || "") + " " + (t.cat || "")); };
  list = list.filter(isW).concat(list.filter(function (t) { return !isW(t); }));
  var mp = s.map || {}, hasO = function (t) { return !!(mp[t.ch] || t.origin); };   /* 11/8: 수정화면 번호를 아는 상품(바로 열림) 먼저, 검색으로 찾아야 하는 상품은 뒤로 */
  list = list.filter(hasO).concat(list.filter(function (t) { return !hasO(t); }));
  var WIN2 = /패딩|다운|코트|무스탕|머플러|목도리|니트|스웨터|가디건|카디건|캐시미어|울(?!트)|에코퍼|리얼퍼|퍼자켓|퍼 자켓|퍼코트|퍼 코트|플리스|후리스|장갑|비니|귀마개|부츠|어그|UGG|점퍼|파카|발라클라바|바람막이|윈드브레이커|아노락|구스다운|구스 다운|덕다운|패딩조끼|숄(?!더)|스카프/i;   /* 슬리퍼·숄더백 오인 방지 */
  var SUM2 = /반팔|반바지|숏츠|쇼츠|샌들|슬리퍼|린넨|수영|비키니|민소매|나시|캐미솔|티셔츠|자켓|재킷|셔츠|블레이저/;
  var FIRST = null; try { var fs = localStorage.getItem("rowna-ssattr-first"); if (fs) FIRST = new RegExp(fs, "i"); } catch (e) {}   /* 12/2 대표님 지시: 아워레가시 먼저 — localStorage 'rowna-ssattr-first'(정규식)에 맞는 브랜드를 맨 앞으로 */
  var tier = function (t) { var x = (t.name || "") + " " + (t.cat || ""); if (FIRST && FIRST.test(x + " " + (t.brand || ""))) return -1; return WIN2.test(x) ? 0 : SUM2.test(x) ? 2 : 1; };   /* 11/28 대표님 지시: 겨울(패딩·바람막이·어그 등) 먼저, 자켓 등 여름은 맨 나중 */
  var seen = function (t) { return mp[t.ch] ? 1 : 0; };   /* 12/22 대표님 지시: 속성 작업 안 된 상품부터 — 기록(최근 3000건)에서 빠진 예전 완료 상품(수정화면 번호를 이미 아는 상품)은 뒤로, 한 번도 안 열어본 상품 먼저 */
  list.sort(function (a, b) { return (!!done[a.ch] - !!done[b.ch]) || (!!NEWCH[b.ch] - !!NEWCH[a.ch]) || (seen(a) - seen(b)) || (NEWCH[a.ch] && NEWCH[b.ch] ? Number(b.ch) - Number(a.ch) : 0) || (tier(a) - tier(b)) || (Number(b.ch) - Number(a.ch)); });   /* 12/4: 새로 올린 상품은 계절 상관없이 최신부터 맨 앞 */   /* 11/26 대표님 지시: 안 한 상품 중 최신 등록(채널상품번호 큰 것)부터 */
  if (false) list = list.filter(function (t) { return !done[t.ch]; }).concat(list.filter(function (t) { return !!done[t.ch]; }));   /* 11/16: 숨은 속성까지 다시 채우기(v6) — 아직 안 한 상품 먼저, 예전에 한 상품은 뒤에서 다시 */
  try {   /* 11/27 대표님 지시: 컴퓨터 2대로 나눠서 — localStorage 'rowna-ssattr-part' = "0/2"(채널번호 짝수) 또는 "1/2"(홀수). 다른 컴퓨터는 기록이 따로라 이렇게 나눠야 중복 안 함 */
    var PART = String(localStorage.getItem("rowna-ssattr-part") || "").match(/^(\d+)\/(\d+)$/);
    if (PART && +PART[2] > 1) { var pk = +PART[1], pn = +PART[2]; list = list.filter(function (t) { return Number(String(t.ch).slice(-6)) % pn === pk; }); }
  } catch (e) {}
  try {   /* 11/27 대표님 지시: 특정 브랜드 먼저(이미 한 상품도 다시 확인). localStorage 'rowna-ssattr-first' = {re:"에르노|herno", since:시각} */
    var FIRST = JSON.parse(localStorage.getItem("rowna-ssattr-first") || "null");
    if (FIRST && FIRST.re && !(btn && btn.dataset && btn.dataset.fails)) {
      var fre = new RegExp(FIRST.re, "i"), again = {}; (s.log || []).forEach(function (x) { if ((x.at || "") > (FIRST.since || "")) again[x.ch] = 1; });
      var pri = (await targets()).filter(function (t) { return isRex(t) && !again[t.ch] && fre.test((t.brand || "") + " " + (t.name || "")); }), ps = {}; pri.forEach(function (t) { ps[t.ch] = 1; });
      pri.sort(function (a, b) { return Number(b.ch) - Number(a.ch); });
      list = pri.concat(list.filter(function (t) { return !ps[t.ch]; }));
    }
  } catch (e) {}
  try {   /* 12/4 대표님 지시: 실패한 상품 다시 먼저 — localStorage 'rowna-ssattr-retry' = {ch:[채널번호...], since:ISO시각}. since 뒤에 저장 완료·할 일 없음이 된 건 빼고 맨 앞으로 */
    var RT = JSON.parse(localStorage.getItem("rowna-ssattr-retry") || "null");
    if (RT && RT.ch && RT.ch.length && !(btn && btn.dataset && btn.dataset.fails)) {
      var okSince = {}; (s.log || []).forEach(function (x) { if ((x.at || "") > (RT.since || "") && /저장 완료|할 일 없음/.test(x.status)) okSince[x.ch] = 1; });
      var triedSince = {}; (s.log || []).forEach(function (x) { if ((x.at || "") > (RT.since || "")) triedSince[x.ch] = (triedSince[x.ch] || 0) + 1; });
      var rset = {}; RT.ch.forEach(function (c) { if (!okSince[String(c)] && (triedSince[String(c)] || 0) < 2) rset[String(c)] = 1; });   /* 다시 해도 2번 실패하면 더 안 함 */
      var rlist = (await targets()).filter(function (t) { return rset[String(t.ch)] && isRex(t); });
      list = rlist.concat(list.filter(function (t) { return !rset[String(t.ch)]; }));
    }
  } catch (e) {}
  if (PART && +PART[2] > 1) list = list.filter(function (t) { return Number(String(t.ch).slice(-6)) % +PART[2] === +PART[1]; });   /* 브랜드 우선 목록에도 같은 나눔 적용 */
  TR("run:list " + list.length); ERP.toast("상품속성 자동입력 시작" + (PART ? " (" + PART[0] + " 담당)" : "") + ": 남은 " + list.length + "개 중 " + (lim === Infinity ? "전부" : lim + "개"));
  for (var i = 0; i < list.length && n < lim && !stopReq && lockMine(); i++) {
    TR("one:start " + list[i].ch); var row = await one(list[i], s, {}); TR("one:end " + list[i].ch + " " + row.status + " " + String(row.err || "").slice(0, 120));
    if (row.status === "실패" && /오류 429|credits|quota/i.test(row.err || "")) { stopReq = true; ERP.toast("⚠ ChatGPT(OpenAI) 크레딧이 떨어져서 멈췄어요. 충전 후 다시 시작해 주세요."); return { n: n, left: list.length - i, stopped: true }; }   /* AI 크레딧 소진은 상품 실패가 아님 — 기록하지 않고 멈춤(10/31 53건 잘못 기록됨) */
    if (row.status === "실패" && /확장이 새로고침/.test(row.err || "")) { ERP.toast("도우미가 다시 켜져서 ERP를 새로고침해요."); setTimeout(function () { location.reload(); }, 1500); return { n: n, left: list.length - i, stopped: true }; }   /* 도우미 재시작은 상품 실패가 아님 — 기록하지 않고 새로고침 */
    if (row.status === "실패" && !/시간 초과/.test(row.err || "") && !(await loginOk())) { ERP.toast("⚠ 스마트스토어 로그인이 풀려서 멈췄어요. 로그인하면 자동으로 이어서 해요."); return { n: n, left: list.length - i, loggedOut: true }; }   /* 로그인 풀림은 실패로 기록하지 않음 */
    log(s, row); n++; TR("log ok"); ERP.render(); TR("render ok");
    fails = row.status === "실패" && !/수정 화면으로 못 들어감/.test(row.err || "") ? fails + (/시간 초과/.test(row.err || "") ? 5 : 1) : row.status === "실패" ? fails : 0;   /* 12/29: '수정 화면 못 들어감'은 로그인 확인(loginOk) 통과한 상품 문제라 연속 실패로 세지 않음 */   /* 시간 초과가 한 번 나면 뒤 상품도 줄줄이 막혀서(기록상 재시작하면 풀림) 바로 1분 쉬고 다시 시작 */
    if (fails >= 5) { ERP.toast("⚠ 5개 연속 실패라 멈췄어요. 기록을 확인해 주세요."); break; }
    if (false && n % 200 === 0) dl(s, new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-"));   /* 기록 파일은 200개마다만(자주 받으면 탭이 멈춤) */
  }
  running = false; if (false && n >= 20) dl(s, "끝_" + new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")); ERP.toast("상품속성 자동입력: " + n + "개 처리했어요."); ERP.render();
  return { n: n, left: list.length - i, failStop: fails >= 5, stopped: stopReq };
};
/* 끝까지 자동: 이전 상품 빈 칸·태그 → 나머지 전체. 연속 실패(로그인 풀림 등)면 1분 쉬고 다시, 최대 30번 */
var autoOn = false, MYID = Math.random().toString(36).slice(2);
function lockOk() {   /* ERP 탭이 여러 개 열려도 한 탭만 돌게 */
  try { var l = JSON.parse(localStorage.getItem("rowna-ssattr-lock") || "null"); return !l || l.id === MYID || Date.now() - l.ts > 120000; } catch (e) { return true; }
}
var TAKE = /[?&]take=1/.test(location.search);   /* ?take=1: 멈춘 옛 탭이 잠금을 쥐고 있을 때 강제로 이 탭이 진행 */
var TOOK = false;   /* 11/27: take=1은 처음 넘겨받을 때만. 넘겨받은 뒤 다른 탭이 더 나중에 넘겨받으면 이 탭이 물러남(탭 2개가 같이 돌며 기록을 덮어쓰던 문제) */
function lockMine() { if (TAKE && !TOOK) return true; try { var l = JSON.parse(localStorage.getItem("rowna-ssattr-lock") || "null"); return !l || l.id === MYID || Date.now() - l.ts > 120000; } catch (e) { return true; } }   /* 11/15: 다른 탭이 잠금을 가져가면 이 탭은 물러남(옛 코드 탭이 계속 돌던 문제) */
function lockBeat() { if (!lockMine()) { stopReq = true; return; } try { localStorage.setItem("rowna-ssattr-lock", JSON.stringify({ id: MYID, ts: Date.now() })); TOOK = true; } catch (e) {} }
ERP.acts.ssattrauto = async function () {
  if (autoOn) { ERP.toast("이미 자동 진행 중이에요."); return; }
  for (var lw = 0; !lockOk() && lw < 10; lw++) await new Promise(function (r) { setTimeout(r, 30000); });   /* 새로고침 직후엔 이전 화면의 표시가 2분간 남아 있어서 기다렸다가 시작 */
  if (!lockOk() && /[?&]take=1/.test(location.search)) { try { localStorage.removeItem("rowna-ssattr-lock"); } catch (e) {} }   /* ?take=1: 다른 탭(옛 코드)에서 잠금을 강제로 넘겨받음 — 새 코드 탭은 잠금을 뺏기면 물러남 */
  if (!lockOk()) { ERP.toast("다른 ERP 탭에서 이미 자동 진행 중이라 이 탭은 쉬어요."); return; }
  lockBeat(); var beat = setInterval(lockBeat, 30000);
  try { if (navigator.locks && !window.__ssKeep) { window.__ssKeep = 1; navigator.locks.request("rowna-ssattr-keepalive", function () { return new Promise(function () {}); }); } } catch (e) {}   /* 크롬이 안 보는 탭을 얼려서(절전) 자동 작업이 멈추던 문제 — 잠금을 쥔 탭은 얼리지 않음 */
  lastProg = Date.now();
  var dog = setInterval(async function () {   /* 감시: 9분 동안 한 상품도 안 끝나면 도우미가 멈춘 것 — 도우미 2.6이면 도우미를 다시 켜고 ERP도 새로고침(사람 손 없이 복구) */
    if (Date.now() - lastProg < 540000) return;
    var last = 0; try { last = Number(localStorage.getItem("rowna-ssattr-dog") || 0); } catch (e) {}
    if (Date.now() - last < 900000) return;   /* 15분에 한 번까지만 */
    try { localStorage.setItem("rowna-ssattr-dog", String(Date.now())); } catch (e) {}
    try { var pg = await Promise.race([ERP.helperAsk("ping", {}), new Promise(function (r) { setTimeout(r, 8000); })]); var vv = String(pg && pg.version || "0").split(".").map(Number);
      if (vv[0] > 2 || (vv[0] === 2 && vv[1] >= 6)) { ERP.toast("도우미가 멈춰서 다시 켜요…"); ERP.helperAsk("reload", {}).catch(function () {}); }
    } catch (e) {}
    setTimeout(function () { location.reload(); }, 20000);
  }, 60000);
  autoOn = true; var tries = 0;
  var stallAlerted = false;   /* 11/23: 로그인 풀림·도우미 끊김을 토스트로만 알리면 대표님이 못 보고 지나감 → 텔레그램으로도 한 번만 보냄(복구되면 다시 알릴 수 있게 리셋) */
  function stallAlert(msg) { if (stallAlerted) return; stallAlerted = true; try { if (ERP.tgOn && ERP.tgOn()) ERP.tgSend("⚠ 속성 자동화 멈춤: " + msg); } catch (e) {} }
  try {
    for (;;) {
      if (!(ERP.helperOn && ERP.helperOn())) { ERP.toast("로우나 도우미 연결을 기다리는 중…"); stallAlert("도우미(크롬 확장) 연결 끊김"); await new Promise(function (r) { setTimeout(r, 60000); }); continue; }
      var redo = null;   /* 11/26 대표님 지시: 예전 상품 다시하기(redo)를 먼저 돌면 최신 상품에 영영 못 감 → 끔, 안 한 최신 상품부터 바로 */
      if (redo && redo.stopped) break;
      if (redo && redo.loggedOut) { stallAlert("스마트스토어 로그인 풀림 — 로그인하면 자동으로 이어서 해요"); await new Promise(function (r) { setTimeout(r, 300000); }); continue; }   /* 5분마다 로그인 확인 후 이어서 */
      if (redo && redo.failStop) { if (++tries > 30) break; ERP.toast("연속 실패라 1분 쉬고 다시 해요(스마트스토어 로그인이 풀렸으면 로그인해 주세요)."); stallAlert("연속 실패(로그인 풀림 추정)"); await new Promise(function (r) { setTimeout(r, 60000); }); continue; }
      if (!lockMine()) { ERP.toast("다른 ERP 탭이 진행 중이라 이 탭은 멈춰요."); break; }   /* 11/28: 잠금을 뺏기면 빈 루프로 계속 돌며 탭이 얼던 문제 */
      var full = await ERP.acts.ssattrrun({ dataset: {} });
      if (full && full.n === 0 && !lockMine()) { ERP.toast("다른 ERP 탭이 진행 중이라 이 탭은 멈춰요."); break; }
      if (full && full.stopped) break;
      if (full && full.loggedOut) { stallAlert("스마트스토어 로그인 풀림 — 로그인하면 자동으로 이어서 해요"); await new Promise(function (r) { setTimeout(r, 300000); }); continue; }   /* 5분마다 로그인 확인 후 이어서 */
      if (full && full.failStop) { if (++tries > 30) break; ERP.toast("연속 실패라 1분 쉬고 다시 해요(스마트스토어 로그인이 풀렸으면 로그인해 주세요)."); stallAlert("연속 실패(로그인 풀림 추정)"); await new Promise(function (r) { setTimeout(r, 60000); }); continue; }
      if (full && full.left <= 0) { ERP.toast("전체 상품 끝 — 실패 모음을 한 번에 다시 해요."); await ERP.acts.ssattrrun({ dataset: { fails: "1" } }); break; }
      stallAlerted = false;   /* 한 사이클 정상 진행 → 다음에 또 멈추면 다시 알림 */
    }
  } finally { autoOn = false; clearInterval(beat); clearInterval(dog); }
};
setTimeout(function () { if (/[?&]auto=1/.test(location.search) && /ss-attr/.test(location.hash)) { var k = 0, iv = setInterval(function () { if ((ERP.helperOn && ERP.helperOn()) || ++k > 60) { clearInterval(iv); ERP.acts.ssattrauto(); } }, 2000); } }, 3000);
ERP.acts.ssattrstop = function () { stopReq = true; ERP.toast("지금 상품까지만 하고 멈춰요."); };
function render() {
  var s = st(), L = s.log || [], cnt = {}; L.forEach(function (x) { cnt[x.status] = (cnt[x.status] || 0) + 1; });
  return '<div class="head"><div><h1>스마트스토어 상품속성</h1><p>사방넷 대량등록 상품(하이엔드 제외) 6,826개의 상품속성을 자동으로 채워요 · 팔린 상품 먼저</p></div><div class="tools"><button class="btn" data-act="ssattrtest">시험 실행</button><button class="btn pri" data-act="ssattrrun" data-sold="1">팔린 상품 181개 실행</button><button class="btn" data-act="ssattrrun">전체 실행</button><button class="btn" data-act="ssattrrun" data-redo="1">이전 상품 빈 칸·태그 채우기</button><button class="btn pri" data-act="ssattrauto">끝까지 자동</button><button class="btn" data-act="ssattrrun" data-fails="1">실패 모음 다시 하기</button><button class="btn" data-act="ssattrstop">멈추기</button></div></div>' +
    '<div class="tiles">' + Object.keys(cnt).map(function (k) { return ERP.tile(esc(k), cnt[k] + "개", ""); }).join("") + "</div>" +
    '<div class="table-wrap"><table><thead><tr><th>시각</th><th>채널번호</th><th>결과</th><th>상품명</th><th>넣은 속성</th><th>메모</th></tr></thead><tbody>' + L.slice(-50).reverse().map(function (x) { return "<tr><td class=num>" + esc((x.at || "").slice(5, 16).replace("T", " ")) + "</td><td class=num>" + esc(x.ch) + "</td><td>" + esc(x.status) + "</td><td class=name>" + esc(x.name) + "</td><td>" + esc(Object.keys(x.pick || {}).map(function (k) { return k + ": " + x.pick[k].join(","); }).join(" · ")) + "</td><td><small>" + esc((x.tags && x.tags.length ? "[태그+" + x.tags.length + ": " + x.tags.join(",") + "] " : "") + (x.conv ? "[" + x.conv + "] " : "") + (x.rex ? "[렉스몬드 " + (/^http/.test(x.rex) ? "확인" : x.rex) + "] " : "") + (x.err || "") + " " + (x.saveMsg || []).slice(0, 1).join(" / ")) + "</small></td></tr>"; }).join("") + "</tbody></table></div>";
}
ERP.page({ id: "ss-attr", title: "스마트스토어 속성", roles: ["owner", "staff", "ai"], render: render, bind: function () {} });
})();
