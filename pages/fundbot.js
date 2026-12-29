/* 자금 봇 (2026-12-29 대표님 요청) — 로우나명품(미라클럭스) 농협 기준 자금 알림을 카카오톡 '나에게 보내기'로
   1) 아침 9시 자금 보고  2) 위험 알림(7일 안 잔액 부족·지출 몰리는 달)  3) 지금 써도 되는 돈(열무 크림도매에도 표시)
   4) 농협 거래내역 자동 분류(bank.js) + 3일 넘게 안 올리면 알림  5) 월말 정리
   설정: app_settings.fund_bot = { kakao:{ rest, redirect, at, atExp, rt, rtExp, connectedAt }, sent:{ morning, month }, minBal }
   계산은 bank.js 의 ERP.fund(나갈 돈 일정·통장 잔액)를 씀. 사장님(owner) 화면에서만 보내고 설정 가능. */
(function () {
"use strict";
var ERP = window.ERP, U = ERP.U, S = ERP.S, esc = U.esc, won = U.won, num = U.num, KEY = "fund_bot";
var ERP_URL = "https://rowna-lux.github.io/rowna-erp/";
function B() { var d = S.SET && S.SET[KEY]; if (!d || typeof d !== "object") d = {}; d.kakao = d.kakao || {}; d.sent = d.sent || {}; if (d.minBal == null) d.minBal = 3000000; return d; }
async function saveB(d) { var r = await S.sb.from("app_settings").upsert({ key: KEY, value: d }); if (r.error) { ERP.toast(ERP.errMsg(r.error)); return false; } S.SET[KEY] = d; return true; }
function F() { return ERP.fund || null; }
function addDays(day, k) { var d = new Date(day + "T00:00:00"); d.setDate(d.getDate() + k); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
function daysBetween(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }
function man(x) { x = Math.round(x); var a = Math.abs(x); return (x < 0 ? "−" : "") + (a >= 10000 ? (Math.round(a / 1000) / 10).toLocaleString("ko-KR") + "만" : a.toLocaleString("ko-KR")) + "원"; }

/* ---------- 계산 ---------- */
function status() {
  var f = F(); if (!f) return null;
  var today = U.today(), cp = f.CP(), lb = f.lastBal(), tl = f.timeline(cp, 70);
  var d7 = addDays(today, 7), d30 = addDays(today, 30);
  var todayOut = tl.filter(function (x) { return x.date === today; });
  var wk = tl.filter(function (x) { return x.date >= today && x.date <= d7; });
  var mo = tl.filter(function (x) { return x.date >= today && x.date <= d30; });
  var sum = function (L) { return L.reduce(function (a, x) { return a + num(x.amt); }, 0); };
  /* 들어올 돈: 정산 확정 안 된 매출(최근 30일) — 날짜는 모르니 따로 표시만, 잔액 계산에는 안 넣음(보수적) */
  var since = addDays(today, -30), unsettled = 0, uN = 0;
  ERP.list("sales").forEach(function (s) { if (ERP.excluded(s) || (s.date || "") < since || s.settleStatus === "확정") return; var dv = ERP.derive(s); unsettled += num(dv.settled); uN++; });
  var ks = (S.SET.kream_sync || {}).items || {}, kWait = Object.keys(ks).filter(function (k) { return /판매완료|판매대기/.test(ks[k].st || ""); }).length;
  var bal = lb ? num(lb.bal) : null, stale = lb ? daysBetween(lb.date, today) : null;
  var bal7 = bal == null ? null : bal - sum(wk), avail = bal == null ? null : bal - sum(mo);
  /* 지출 몰리는 달: 다음 3개월 중 월 합계가 이번 달 평균보다 1.5배 넘거나 300만 넘는 달 (1달 전부터 알림) */
  var now = today.slice(0, 7), spikes = [];
  for (var k = 1; k <= 3; k++) { var ym = f.addM(now, k), p = f.monthPlan(ym), base = f.monthPlan(now).total || 1; if (p.total >= 3000000 && (p.total >= base * 1.5 || k === 1)) spikes.push({ ym: ym, total: p.total, soon: daysBetween(today, ym + "-01") <= 31 }); }
  return { today: today, lb: lb, bal: bal, stale: stale, todayOut: todayOut, wk: wk, wkSum: sum(wk), moSum: sum(mo), bal7: bal7, avail: avail, unsettled: unsettled, uN: uN, kWait: kWait, spikes: spikes, minBal: B().minBal };
}
ERP.fundAvail = function () { var s = status(); return s && s.avail != null ? s : null; };

/* ---------- 메시지 ---------- */
function morningText(s) {
  var L = ["☀️ 로우나 자금 보고 " + s.today.slice(5).replace("-", "/")];
  if (s.bal == null) L.push("⚠ 농협 거래내역이 없어 잔액을 몰라요 — ERP 자금관리에 올려 주세요");
  else L.push("농협 잔액 " + man(s.bal) + " (" + s.lb.date.slice(5).replace("-", "/") + " 기준" + (s.stale >= 3 ? " ⚠ " + s.stale + "일 지남" : "") + ")");
  L.push("오늘 나갈 돈 " + (s.todayOut.length ? man(s.todayOut.reduce(function (a, x) { return a + num(x.amt); }, 0)) + " · " + s.todayOut.map(function (x) { return x.memo.replace(/^고정 · /, ""); }).join(", ") : "없음"));
  L.push("7일 안 나갈 돈 " + man(s.wkSum) + " (" + s.wk.length + "건)");
  if (s.bal7 != null) L.push("7일 뒤 예상 잔액 " + man(s.bal7) + (s.bal7 < 0 ? " 🚨 부족" : s.bal7 < s.minBal ? " ⚠ " + man(s.minBal) + " 미만" : ""));
  if (s.avail != null) L.push("지금 써도 되는 돈 " + man(Math.max(0, s.avail)) + " (잔액 − 30일 지출 " + man(s.moSum) + ")");
  L.push("들어올 돈(정산 미확정 " + s.uN + "건) " + man(s.unsettled) + (s.kWait ? " · 크림 정산 대기 " + s.kWait + "건" : "") + " — 잔액 계산엔 안 넣음");
  s.spikes.filter(function (x) { return x.soon; }).forEach(function (x) { L.push("⚠ " + x.ym.slice(5) + "월 나갈 돈 " + man(x.total) + " — 미리 준비"); });
  if (s.stale != null && s.stale >= 3) L.push("👉 농협 거래내역 올려 주세요 (마지막 " + s.lb.date.slice(5).replace("-", "/") + ")");
  return L.join("\n");
}
function monthText(ym) {
  var f = F(), rows = f.D().rows.filter(function (r) { return r.date.slice(0, 7) === ym; }), tin = 0, tout = 0; rows.forEach(function (r) { tin += num(r.in); tout += num(r.out); });
  var sales = 0, sn = 0, pur = 0; ERP.list("sales").forEach(function (s) { if (ERP.excluded(s) || (s.date || "").slice(0, 7) !== ym) return; sales += num(ERP.derive(s).settled); sn++; });
  ERP.list("purchases").forEach(function (p) { if (p.status === "cancelled" || (p.date || "").slice(0, 7) !== ym) return; pur += num(p.effectiveUnitCost) || num(p.unitCost); });
  var lb = f.lastBal(), nx = f.monthPlan(f.addM(ym, 1));
  return ["📊 로우나 " + ym.slice(5) + "월 자금 정리", "농협 들어온 돈 " + man(tin) + " · 나간 돈 " + man(tout) + " · 차이 " + man(tin - tout) + " (거래 " + rows.length + "건)",
    "ERP 매출(정산 기준) " + man(sales) + " " + sn + "건 · 매입 " + man(pur), lb ? "월말 잔액 " + man(lb.bal) + " (" + lb.date.slice(5).replace("-", "/") + " 기준)" : "잔액 모름 — 농협 거래내역 필요",
    "다음 달 나갈 돈(할부+고정) " + man(nx.total)].join("\n");
}
/* 카카오 기본 텍스트 템플릿은 200자까지라 줄 단위로 나눠 보냄 */
function chunks(t) { var out = [], cur = ""; t.split("\n").forEach(function (ln) { if ((cur + "\n" + ln).length > 190 && cur) { out.push(cur); cur = ln; } else cur = cur ? cur + "\n" + ln : ln; }); if (cur) out.push(cur); return out; }

/* ---------- 카카오 '나에게 보내기' ---------- */
function redirectUri() { return location.origin + location.pathname; }
async function tokenReq(params) {
  var body = new URLSearchParams(params).toString();
  var r = await fetch("https://kauth.kakao.com/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" }, body: body });
  var j = await r.json().catch(function () { return {}; }); if (!r.ok || j.error) throw new Error("카카오 토큰 " + (j.error_description || j.error || r.status)); return j;
}
function keep(k, j) { var now = Date.now(); k.at = j.access_token; k.atExp = now + (num(j.expires_in) || 21599) * 1000 - 60000; if (j.refresh_token) { k.rt = j.refresh_token; k.rtExp = now + (num(j.refresh_token_expires_in) || 5183999) * 1000; } }
async function accessToken() {
  var d = B(), k = d.kakao; if (!k.rest || !k.rt) throw new Error("카카오 연결이 안 돼 있어요");
  if (k.at && Date.now() < k.atExp) return k.at;
  var j = await tokenReq({ grant_type: "refresh_token", client_id: k.rest, refresh_token: k.rt }); keep(k, j); await saveB(d); return k.at;
}
async function kakaoSend(text) {
  var at = await accessToken(), parts = chunks(text);
  for (var i = 0; i < parts.length; i++) {
    var tpl = { object_type: "text", text: parts[i] + (parts.length > 1 ? "\n(" + (i + 1) + "/" + parts.length + ")" : ""), link: { web_url: ERP_URL, mobile_web_url: ERP_URL }, button_title: "ERP 열기" };
    var r = await fetch("https://kapi.kakao.com/v2/api/talk/memo/default/send", { method: "POST", headers: { "Authorization": "Bearer " + at, "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" }, body: "template_object=" + encodeURIComponent(JSON.stringify(tpl)) });
    var j = await r.json().catch(function () { return {}; }); if (!r.ok || j.result_code !== 0) throw new Error("카카오 보내기 실패 " + (j.msg || r.status));
  }
  return parts.length;
}
async function send(text) { var k = B().kakao; if (k.rest && k.rt) return kakaoSend(text); if (ERP.tgSend && ERP.tgOn && ERP.tgOn()) { await ERP.tgSend(text); return 1; } throw new Error("카카오 연결 전이에요 (자금관리 › 자금 봇에서 연결)"); }
ERP.fundBot = { status: status, morningText: morningText, monthText: monthText, send: send };

/* 카카오 로그인 돌아왔을 때 (?code=…&state=fundbot) */
async function handleReturn() {
  var q = new URLSearchParams(location.search); if (q.get("state") !== "fundbot") return;
  var code = q.get("code"), err = q.get("error"); history.replaceState(null, "", location.pathname + location.hash);
  if (err) { ERP.toast("카카오 연결 취소: " + err); return; }
  for (var i = 0; i < 40 && !(S.SET && S.profile); i++) await new Promise(function (r) { setTimeout(r, 500); });
  if (!ERP.isOwner()) { ERP.toast("카카오 연결은 대표 계정에서만 할 수 있어요"); return; }
  try { var d = B(), k = d.kakao, j = await tokenReq({ grant_type: "authorization_code", client_id: k.rest, redirect_uri: k.redirect || redirectUri(), code: code }); keep(k, j); k.connectedAt = new Date().toISOString(); await saveB(d); ERP.toast("✔ 카카오 연결됨 — 시험 메시지를 보내 볼게요"); await kakaoSend("✅ 로우나 ERP 자금 봇 연결 완료\n매일 아침 9시에 자금 보고를 보내 드려요."); }
  catch (e) { ERP.toast("⚠ " + e.message); }
  ERP.render && ERP.render();
}
setTimeout(handleReturn, 800);

/* ---------- 자동 보내기: ERP가 켜져 있고 대표 계정이면 10분마다 확인 ---------- */
async function tick(force) {
  try {
    if (!S.SET || !S.profile || !ERP.isOwner() || !F()) return;
    var d = B(), k = d.kakao; if (!(k.rest && k.rt)) return;
    var today = U.today(), h = new Date().getHours();
    if ((force === "morning") || (h >= 9 && d.sent.morning !== today)) {
      d.sent.morning = today; if (!(await saveB(d))) return;                   /* 먼저 표시해서 다른 탭·PC와 겹쳐 보내지 않게 */
      await send(morningText(status()));
    }
    var last = addDays(today, 1).slice(8) === "01", ym = today.slice(0, 7);
    if ((force === "month") || (last && h >= 20 && d.sent.month !== ym)) { d = B(); d.sent.month = ym; if (!(await saveB(d))) return; await send(monthText(ym)); }
  } catch (e) { ERP.toast("⚠ 자금 봇: " + e.message); var d2 = B(); d2.lastErr = { at: new Date().toISOString(), msg: e.message }; saveB(d2); }
}
setInterval(tick, 10 * 60e3); setTimeout(tick, 15000);

/* ---------- 자금관리 화면 맨 위 패널 ---------- */
ERP.fundBotPanel = function () {
  if (!ERP.isOwner()) return "";
  var d = B(), k = d.kakao, s = status(), on = !!(k.rest && k.rt);
  var pv = s ? esc(morningText(s)).replace(/\n/g, "<br>") : "계산할 자료가 없어요";
  var rtLeft = k.rtExp ? Math.floor((k.rtExp - Date.now()) / 864e5) : null;
  return '<div class="panel"><h2>🤖 자금 봇 (카카오톡 나에게 보내기)</h2>' +
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px"><div>' +
    '<div style="padding:10px;border-radius:8px;background:rgba(127,127,127,.06);font-size:13px;line-height:1.6">' + pv + "</div>" +
    '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px"><button class="btn sm pri" data-act="fbsend"' + (on ? "" : " disabled") + '>지금 아침 보고 보내기</button><button class="btn sm" data-act="fbmonth"' + (on ? "" : " disabled") + ">이번 달 정리 보내기</button></div></div><div>" +
    "<b>연결 상태</b> " + (on ? '<span class="pill p-good">연결됨</span>' + (rtLeft != null ? ' <small class="' + (rtLeft < 14 ? "neg" : "muted") + '">재로그인까지 약 ' + rtLeft + "일</small>" : "") : '<span class="pill">연결 전</span>') +
    (d.lastErr ? '<br><small class="neg">마지막 오류 ' + esc(String(d.lastErr.at).slice(5, 16).replace("T", " ")) + ": " + esc(d.lastErr.msg) + "</small>" : "") +
    '<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center"><input class="ctl" id="fb-rest" placeholder="카카오 REST API 키" style="width:260px" value="' + esc(k.rest || "") + '"><button class="btn sm pri" data-act="fbconnect">' + (on ? "다시 연결" : "카카오 연결") + "</button></div>" +
    '<small class="muted">카카오 디벨로퍼스 앱 › 플랫폼(Web)에 <b>' + esc(location.origin) + "</b>, 카카오 로그인 Redirect URI에 <b>" + esc(redirectUri()) + "</b> 등록, 동의항목 ‘카카오톡 메시지 전송’ 켜기</small>" +
    '<div style="margin-top:8px"><label>잔액 경고 기준 <input class="ctl sm" id="fb-min" type="number" style="width:120px" value="' + esc(d.minBal) + '">원</label> <button class="btn sm" data-act="fbmin">저장</button></div>' +
    '<p class="note">매일 9시 이후 ERP가 켜진 대표 계정 화면에서 1번 보내요(겹치지 않게 먼저 표시). 월말 마지막 날 20시 이후 월 정리 1번. 잔액은 농협 거래내역 마지막 잔액 기준 — 3일 넘게 안 올리면 알림에 표시돼요. 정산 미확정 매출은 날짜를 몰라 잔액 계산에 넣지 않아요.</p></div></div></div>';
};
ERP.acts.fbconnect = async function () {
  var rest = ((U.$("fb-rest") || {}).value || "").trim(); if (!rest) { ERP.toast("REST API 키를 넣어 주세요"); return; }
  var d = B(); d.kakao.rest = rest; d.kakao.redirect = redirectUri(); if (!(await saveB(d))) return;
  location.href = "https://kauth.kakao.com/oauth/authorize?" + new URLSearchParams({ client_id: rest, redirect_uri: redirectUri(), response_type: "code", scope: "talk_message", state: "fundbot" }).toString();
};
ERP.acts.fbsend = async function () { try { var n = await send(morningText(status())); ERP.toast("✔ 카카오로 보냈어요 (" + n + "개 메시지)"); } catch (e) { ERP.toast("⚠ " + e.message); } };
ERP.acts.fbmonth = async function () { try { await send(monthText(U.today().slice(0, 7))); ERP.toast("✔ 이번 달 정리 보냈어요"); } catch (e) { ERP.toast("⚠ " + e.message); } };
ERP.acts.fbmin = async function () { var d = B(); d.minBal = num((U.$("fb-min") || {}).value) || 0; if (await saveB(d)) { ERP.toast("저장했어요"); ERP.render(); } };
})();
