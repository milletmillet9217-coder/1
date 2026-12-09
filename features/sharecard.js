// 연말 결산 카드 이미지 (1080x1350 PNG)
(function () {
  'use strict';
  var L = window.Ledger;
  if (!L) return;

  var W = 1080, H = 1350;
  var SERIF = '"Gowun Batang", serif';
  var SANS = '"Pretendard", "Malgun Gothic", sans-serif';
  var GOLD = '#e8c27a';
  var CREAM = '#f7f0e3';
  var MUTED = 'rgba(247,240,227,0.62)';
  var BULBS = ['#ff6b6b', '#ffd166', '#6fe3a5', '#6fb7ff', '#ff9ad5'];

  var LAY = {
    inset: 36, padX: 90,
    contentW: W - 180,
    kickerY: 190, titleY: 292, labelY: 392, heroY: 512, subY: 580,
    chart: { y: 630, h: 300, base: 872, maxBar: 165 },
    tiles: { y: 962, h: 200, gap: 20 },
    incomeY: 1214, closingY: 1262, brandY: 1298
  };

  var slot = null, dialog = null, canvasEl = null, curYear = null, hasStats = false, busy = false;

  /* ---------- helpers ---------- */
  function rng(seed) {
    var a = (seed * 2654435761) >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rr(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function fitText(ctx, text, maxWidth) {
    text = String(text == null ? '' : text);
    if (ctx.measureText(text).width <= maxWidth) return text;
    var chars = Array.from(text);
    var lo = 0, hi = chars.length;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(chars.slice(0, mid).join('').trimEnd() + '…').width <= maxWidth) lo = mid; else hi = mid - 1;
    }
    return chars.slice(0, lo).join('').trimEnd() + '…';
  }

  function spaced(ctx, text, cx, y, gap) {
    var chars = Array.from(text), widths = chars.map(function (c) { return ctx.measureText(c).width; });
    var total = widths.reduce(function (a, b) { return a + b; }, 0) + gap * (chars.length - 1);
    var x = cx - total / 2, prev = ctx.textAlign;
    ctx.textAlign = 'left';
    chars.forEach(function (c, i) { ctx.fillText(c, x, y); x += widths[i] + gap; });
    ctx.textAlign = prev;
  }

  function glow(ctx, cx, cy, r, color) {
    var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  /* ---------- draw functions ---------- */
  function drawBackground(ctx, st) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b1220'); g.addColorStop(0.55, '#131c33'); g.addColorStop(1, '#2a1430');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    glow(ctx, W - 120, 180, 700, 'rgba(200,66,74,0.25)');
    glow(ctx, 0, 760, 760, 'rgba(47,107,79,0.28)');

    var rand = rng(st.year);
    for (var i = 0; i < 90; i++) {
      var x = rand() * W, y = rand() * H, r = 0.8 + rand() * 2.6, a = 0.25 + rand() * 0.6;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(2) + ')'; ctx.fill();
    }

    rr(ctx, LAY.inset, LAY.inset, W - LAY.inset * 2, H - LAY.inset * 2, 36);
    ctx.strokeStyle = 'rgba(232,194,122,0.4)'; ctx.lineWidth = 2; ctx.stroke();
  }

  function drawLights(ctx) {
    var x0 = 70, x1 = W - 70, y0 = 78, sag = 34, n = 14;
    function wy(t) { return y0 + Math.sin(t * Math.PI) * sag; }
    ctx.beginPath();
    for (var s = 0; s <= 60; s++) {
      var t = s / 60, px = x0 + (x1 - x0) * t;
      if (s === 0) ctx.moveTo(px, wy(t)); else ctx.lineTo(px, wy(t));
    }
    ctx.strokeStyle = 'rgba(247,240,227,0.35)'; ctx.lineWidth = 3; ctx.stroke();
    for (var i = 0; i < n; i++) {
      var tt = (i + 0.5) / n, bx = x0 + (x1 - x0) * tt, by = wy(tt);
      var col = BULBS[i % BULBS.length];
      ctx.fillStyle = '#3a3f4f'; rr(ctx, bx - 5, by, 10, 10, 2); ctx.fill();
      ctx.save();
      ctx.shadowColor = col; ctx.shadowBlur = 28;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(bx, by + 24, 11, 15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.ellipse(bx - 3.5, by + 19, 3, 5, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawHero(ctx, st) {
    var cx = W / 2;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = GOLD; ctx.font = '600 26px ' + SANS;
    spaced(ctx, 'YEAR IN REVIEW', cx, LAY.kickerY, 8);

    ctx.fillStyle = '#fff'; ctx.font = '700 88px ' + SERIF;
    ctx.fillText(fitText(ctx, st.year + ' 연말 결산', LAY.contentW), cx, LAY.titleY);

    ctx.fillStyle = MUTED; ctx.font = '500 30px ' + SANS;
    ctx.fillText('올해 쓴 돈', cx, LAY.labelY);

    var txt = L.won(st.total), size = 128, maxW = W - LAY.inset * 2 - 80;
    do { ctx.font = '700 ' + size + 'px ' + SERIF; size -= 4; } while (ctx.measureText(txt).width > maxW && size > 40);
    ctx.save();
    ctx.shadowColor = 'rgba(232,194,122,0.45)'; ctx.shadowBlur = 30;
    var g = ctx.createLinearGradient(0, LAY.heroY - 110, 0, LAY.heroY);
    g.addColorStop(0, '#f6dca2'); g.addColorStop(1, '#d9a94f');
    ctx.fillStyle = g; ctx.fillText(txt, cx, LAY.heroY);
    ctx.restore();

    ctx.fillStyle = CREAM; ctx.font = '500 30px ' + SANS;
    ctx.fillText(fitText(ctx, '월 평균 ' + L.won(st.avg) + ' · ' + st.count + '건 기록', LAY.contentW), cx, LAY.subY);
  }

  function drawChart(ctx, st) {
    var c = LAY.chart, px = LAY.padX, pw = LAY.contentW;
    rr(ctx, px, c.y, pw, c.h, 28);
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fill();
    ctx.strokeStyle = 'rgba(232,194,122,0.18)'; ctx.lineWidth = 1.5; ctx.stroke();

    ctx.textAlign = 'left'; ctx.fillStyle = MUTED; ctx.font = '600 24px ' + SANS;
    ctx.fillText('월별 지출', px + 34, c.y + 50);

    var totals = st.totals, max = Math.max.apply(null, totals.concat([1]));
    var topIdx = st.topMonth - 1, inner = pw - 68, slotW = inner / 12, bw = Math.min(42, slotW - 14);
    ctx.textAlign = 'center';
    for (var i = 0; i < 12; i++) {
      var v = totals[i] || 0, h = v > 0 ? Math.max(8, (v / max) * c.maxBar) : 4;
      var bx = px + 34 + slotW * i + (slotW - bw) / 2, by = c.base - h;
      var g = ctx.createLinearGradient(0, by, 0, c.base);
      if (i === topIdx && v > 0) { g.addColorStop(0, '#f6dca2'); g.addColorStop(1, '#c99a45'); }
      else if (v > 0) { g.addColorStop(0, '#e0626b'); g.addColorStop(1, '#8e2a3a'); }
      else { g.addColorStop(0, 'rgba(255,255,255,0.14)'); g.addColorStop(1, 'rgba(255,255,255,0.14)'); }
      ctx.save();
      if (i === topIdx && v > 0) { ctx.shadowColor = 'rgba(232,194,122,0.5)'; ctx.shadowBlur = 18; }
      rr(ctx, bx, by, bw, h, Math.min(10, bw / 2)); ctx.fillStyle = g; ctx.fill();
      ctx.restore();
      ctx.fillStyle = i === topIdx && v > 0 ? GOLD : MUTED;
      ctx.font = (i === topIdx && v > 0 ? '700 ' : '500 ') + '22px ' + SANS;
      ctx.fillText(String(i + 1), bx + bw / 2, c.base + 32);
    }
  }

  function drawTiles(ctx, st) {
    var t = LAY.tiles, w = (LAY.contentW - t.gap * 2) / 3, pad = 22, maxW = w - pad * 2;
    var d = st.big.date || '';
    var bigSub = L.won(st.big.amount) + ' · ' + Number(d.slice(5, 7)) + '월 ' + Number(d.slice(8, 10)) + '일';
    var tiles = [
      ['가장 많이 쓴 곳', st.topCat, L.won(st.topCatAmt) + ' · ' + st.topCatPct + '%'],
      ['가장 바빴던 달', st.topMonth + '월', L.won(st.topMonthAmt)],
      ['가장 큰 지출', st.big.item, bigSub]
    ];
    ctx.textAlign = 'center';
    tiles.forEach(function (tl, i) {
      var x = LAY.padX + (w + t.gap) * i, cx = x + w / 2;
      rr(ctx, x, t.y, w, t.h, 24);
      ctx.fillStyle = 'rgba(11,18,32,0.62)'; ctx.fill();
      ctx.strokeStyle = 'rgba(232,194,122,0.45)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = GOLD; ctx.font = '600 22px ' + SANS;
      ctx.fillText(fitText(ctx, tl[0], maxW), cx, t.y + 50);
      ctx.fillStyle = '#fff'; ctx.font = '700 40px ' + SERIF;
      ctx.fillText(fitText(ctx, tl[1], maxW), cx, t.y + 118);
      ctx.fillStyle = MUTED; ctx.font = '500 21px ' + SANS;
      ctx.fillText(fitText(ctx, tl[2], maxW), cx, t.y + 162);
    });
  }

  function drawFooter(ctx, st) {
    var cx = W / 2;
    ctx.textAlign = 'center';
    if (st.income > 0 && st.income >= st.total) {
      ctx.fillStyle = '#6fe3a5'; ctx.font = '600 30px ' + SANS;
      ctx.fillText(fitText(ctx, '올해 남긴 돈 ' + L.won(st.income - st.total), LAY.contentW), cx, LAY.incomeY);
    }
    ctx.fillStyle = CREAM; ctx.font = '700 30px ' + SERIF;
    ctx.fillText('꼼꼼했던 한 해, 수고 많았어요', cx, LAY.closingY);
    ctx.fillStyle = MUTED; ctx.font = '500 22px ' + SANS;
    ctx.fillText('🎄 가계부 앱', cx, LAY.brandY);
  }

  async function buildCanvas(st) {
    try { await document.fonts.load('700 64px "Gowun Batang"'); } catch (e) { /* serif fallback */ }
    try { await document.fonts.load('600 32px "Pretendard"'); } catch (e) { /* sans fallback */ }
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    drawBackground(ctx, st);
    drawLights(ctx);
    drawHero(ctx, st);
    drawChart(ctx, st);
    drawTiles(ctx, st);
    drawFooter(ctx, st);
    return cv;
  }

  /* ---------- dialog ---------- */
  function ensureDialog() {
    if (dialog) return;
    dialog = document.createElement('dialog');
    dialog.className = 'share-dialog';
    dialog.setAttribute('aria-label', '연말 결산 카드 미리보기');
    dialog.innerHTML = '<div class="share-body"><div class="share-holder"></div>' +
      '<div class="share-actions"><button type="button" class="btn gold" data-share="save">이미지 저장</button>' +
      '<button type="button" class="btn ghost" data-share="close">닫기</button></div></div>';
    document.body.appendChild(dialog);
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) { dialog.close(); return; }
      var b = e.target.closest && e.target.closest('[data-share]');
      if (!b) return;
      if (b.dataset.share === 'close') dialog.close(); else save();
    });
  }

  function save() {
    if (!canvasEl) return;
    var name = '가계부_' + curYear + '_연말결산.png';
    canvasEl.toBlob(function (blob) {
      if (!blob) { L.toast('이미지를 만들지 못했어요'); return; }
      var url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      L.toast('결산 카드를 저장했어요 🎁');
    }, 'image/png');
  }

  async function open() {
    if (busy) return;
    var st = L.wrapStats(curYear);
    if (!st) return;
    busy = true;
    try {
      canvasEl = await buildCanvas(st);
      ensureDialog();
      canvasEl.className = 'share-preview';
      canvasEl.setAttribute('aria-label', st.year + ' 연말 결산 카드');
      var holder = dialog.querySelector('.share-holder');
      holder.textContent = '';
      holder.appendChild(canvasEl);
      if (!dialog.open) dialog.showModal();
    } catch (e) {
      console.error(e);
      L.toast('결산 카드를 만들지 못했어요');
    } finally { busy = false; }
  }

  /* ---------- slot ---------- */
  function onRender(info) {
    slot = slot || document.getElementById('shareSlot');
    if (!slot) return;
    curYear = info && info.y;
    var has = !!L.wrapStats(curYear);
    if (has === hasStats && (has ? slot.firstChild : !slot.firstChild)) return;
    hasStats = has;
    if (!has) { slot.textContent = ''; return; }
    slot.innerHTML = '<button type="button" class="btn gold" data-share-open>🎁 결산 카드 이미지 만들기</button>';
  }

  function init() {
    slot = document.getElementById('shareSlot');
    if (slot) slot.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('[data-share-open]')) open();
    });
    L.on('render', onRender);
    if (L.state && L.state.y) onRender({ y: L.state.y });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
