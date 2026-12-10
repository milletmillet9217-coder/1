/* 카드 이용내역(표)와 카드 승인 문자를 읽는 순수 계산 파일.
   화면·네트워크·저장소를 쓰지 않는다. window.LedgerCardParse 로 열려 있고, Node 에서는 module.exports 로 쓴다. */
(function () {
  'use strict';

  // ───────── 공통 도구 ─────────
  const DAY = 86400000;
  const pad = (n) => (n < 10 ? '0' : '') + n;
  const fmt = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);

  function daysIn(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function validYMD(y, m, d) {
    return y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);
  }
  function clean(s, max) {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return max ? s.slice(0, max) : s;
  }
  function todayParts(opts) {
    const t = opts && typeof opts.today === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(opts.today);
    if (t) return { y: +t[1], m: +t[2], d: +t[3] };
    const n = new Date();
    return { y: n.getFullYear(), m: n.getMonth() + 1, d: n.getDate() };
  }
  function todayStr(opts) { const t = todayParts(opts); return fmt(t.y, t.m, t.d); }

  // 연도 없는 날짜: 올해, 단 오늘보다 31일 넘게 미래면 작년
  function inferYear(m, d, today) {
    let y = today.y;
    if (!validYMD(y, m, d)) { y -= 1; if (!validYMD(y, m, d)) return null; }
    const diff = Date.UTC(y, m - 1, d) - Date.UTC(today.y, today.m - 1, today.d);
    if (diff > 31 * DAY) {
      y -= 1;
      if (!validYMD(y, m, d)) return null;
    }
    return y;
  }

  function validTime(h, mi) { return h >= 0 && h < 24 && mi >= 0 && mi < 60 ? pad(h) + ':' + pad(mi) : ''; }

  function timeFrom(rest) {
    rest = String(rest || '');
    const m = /(\d{1,2}):(\d{2})/.exec(rest);
    if (m) {
      let h = +m[1];
      if (/오후|PM/i.test(rest) && h < 12) h += 12;
      if (/오전|AM/i.test(rest) && h === 12) h = 0;
      return validTime(h, +m[2]);
    }
    const t = /^\s*(\d{2})(\d{2})(\d{2})?\s*$/.exec(rest);
    if (t) return validTime(+t[1], +t[2]);
    return '';
  }

  // ───────── 날짜 읽기 ─────────
  function ymdResult(y, m, d, time) {
    if (!validYMD(y, m, d)) return null;
    return { date: fmt(y, m, d), time: time || '' };
  }

  function parseDateString(s, today) {
    s = s.trim();
    if (!s) return null;
    let m;
    if (/^\d{5}(\.\d+)?$/.test(s)) return parseDateTime(Number(s), today);
    // 20261209 / 20261209123011
    if ((m = /^(\d{4})(\d{2})(\d{2})(?:(\d{2})(\d{2})(\d{2})?)?$/.exec(s))) {
      return ymdResult(+m[1], +m[2], +m[3], m[4] ? validTime(+m[4], +m[5]) : '');
    }
    // 2026.12.09 / 2026-12-09 / 2026/12/09 / 2026년 12월 9일
    if ((m = /^(\d{4})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})\s*일?/.exec(s))) {
      return ymdResult(+m[1], +m[2], +m[3], timeFrom(s.slice(m[0].length)));
    }
    // 26.12.09
    if ((m = /^(\d{2})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})(?!\d)/.exec(s))) {
      return ymdResult(2000 + +m[1], +m[2], +m[3], timeFrom(s.slice(m[0].length)));
    }
    // 12월 9일
    if ((m = /^(\d{1,2})\s*월\s*(\d{1,2})\s*일?/.exec(s))) {
      const y = inferYear(+m[1], +m[2], today);
      return y ? ymdResult(y, +m[1], +m[2], timeFrom(s.slice(m[0].length))) : null;
    }
    // 12/09, 12.09 (연도 없음)
    if ((m = /^(\d{1,2})\s*[.\-\/]\s*(\d{1,2})(?![\d])(?![.\-\/]\d)/.exec(s))) {
      const mo = +m[1], d = +m[2];
      if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
      const y = inferYear(mo, d, today);
      return y ? ymdResult(y, mo, d, timeFrom(s.slice(m[0].length))) : null;
    }
    return null;
  }

  function parseDateTime(v, today) {
    if (v == null || v === '') return null;
    if (v instanceof Date) {
      if (isNaN(v.getTime())) return null;
      const h = v.getHours(), mi = v.getMinutes();
      return ymdResult(v.getFullYear(), v.getMonth() + 1, v.getDate(), h || mi ? pad(h) + ':' + pad(mi) : '');
    }
    if (typeof v === 'number') {
      if (!isFinite(v)) return null;
      if (Number.isInteger(v) && v >= 19000101 && v <= 21001231) {
        const s = String(v);
        return ymdResult(+s.slice(0, 4), +s.slice(4, 6), +s.slice(6, 8), '');
      }
      if (v >= 20000 && v < 80000) {
        const days = Math.floor(v);
        const dt = new Date(Date.UTC(1899, 11, 30) + days * DAY); // 엑셀 기준일
        const frac = v - days;
        let time = '';
        if (frac > 0.00001) {
          const sec = Math.round(frac * 86400);
          time = validTime(Math.floor(sec / 3600) % 24, Math.floor((sec % 3600) / 60));
        }
        return ymdResult(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(), time);
      }
      return null;
    }
    return parseDateString(String(v), today);
  }

  function parseTimeCell(v) {
    if (v == null || v === '') return '';
    if (v instanceof Date) { return isNaN(v.getTime()) ? '' : validTime(v.getHours(), v.getMinutes()); }
    if (typeof v === 'number') {
      if (v > 0 && v < 1) { const sec = Math.round(v * 86400); return validTime(Math.floor(sec / 3600) % 24, Math.floor((sec % 3600) / 60)); }
      return '';
    }
    return timeFrom(String(v));
  }

  // ───────── 금액 읽기 ─────────
  function parseAmount(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? (Math.round(v) || 0) : null;
    let s = String(v).trim();
    if (!s) return null;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/^[-−–▲△]/.test(s) || /-\s*$/.test(s)) neg = true;
    const m = s.replace(/,/g, '').match(/\d+(?:\.\d+)?/);
    if (!m) return null;
    const n = Math.round(parseFloat(m[0]));
    if (!n) return 0;
    return neg ? -n : n;
  }

  // ───────── 가맹점 키 ─────────
  const STOP_BRANCH = /(백화점|편의점|전문점|대리점|판매점|직영점|제과점|양품점|문구점|총판점|서점)$/;

  function merchantKey(item) {
    try {
      let s = String(item == null ? '' : item).toLowerCase();
      s = s.replace(/\(주\)|㈜|주식회사|\(유\)|\(사\)|\(합\)/g, ' ');
      const toks = s.split(/\s+/).filter(Boolean);
      for (let n = 0; n < 3 && toks.length >= 2; n++) {
        const last = toks[toks.length - 1];
        if (/^\d+$/.test(last) || (/^[가-힣a-z0-9]+(지점|점)$/.test(last) && !STOP_BRANCH.test(last))) toks.pop();
        else break;
      }
      s = toks.join('').replace(/[^\p{L}\p{N}]/gu, '');
      // 끝에 붙은 긴 숫자(매장 번호 등)만 뗀다. 'GS25', '이마트24'처럼 이름의 일부인 짧은 숫자는 그대로 둔다.
      const dropDigits = (x) => { const y = x.replace(/\d{4,}$/, ''); return y.length >= 2 ? y : x; };
      s = dropDigits(s);
      let t = s.replace(/[가-힣]{2}지점$/, '');
      if (t === s && !STOP_BRANCH.test(s)) t = s.replace(/[가-힣]{2}점$/, '');
      if (t.length >= 2) s = t;
      return dropDigits(s);
    } catch (e) { return ''; }
  }

  // ───────── 카드사 / 은행 이름 ─────────
  const ISSUERS = [
    { re: /카카오\s*뱅크/, card: '카카오뱅크', bank: '카카오뱅크' },
    { re: /토스\s*뱅크|토스/, card: '토스뱅크', bank: '토스뱅크' },
    { re: /케이\s*뱅크/, card: '케이뱅크', bank: '케이뱅크' },
    { re: /신한/, card: '신한카드', bank: '신한은행' },
    { re: /삼성/, card: '삼성카드', bank: '삼성카드' },
    { re: /현대/, card: '현대카드', bank: '현대카드' },
    { re: /(?<![A-Za-z])KB(?![A-Za-z])|국민/i, card: 'KB국민카드', bank: 'KB국민은행' },
    { re: /롯데/, card: '롯데카드', bank: '롯데카드' },
    { re: /우리/, card: '우리카드', bank: '우리은행' },
    { re: /하나/, card: '하나카드', bank: '하나은행' },
    { re: /(?<![A-Za-z])NH(?![A-Za-z])|농협/i, card: 'NH농협카드', bank: 'NH농협은행' },
    { re: /(?<![A-Za-z])BC(?![A-Za-z])|비씨/i, card: 'BC카드', bank: 'BC카드' },
    { re: /(?<![A-Za-z])IBK(?![A-Za-z])|기업은행/i, card: 'IBK기업은행', bank: 'IBK기업은행' },
    { re: /씨티/, card: '씨티카드', bank: '씨티은행' },
    { re: /새마을/, card: '새마을금고', bank: '새마을금고' },
    { re: /우체국/, card: '우체국', bank: '우체국' },
    { re: /수협/, card: '수협은행', bank: '수협은행' },
    { re: /광주\s*(은행|카드)/, card: '광주은행', bank: '광주은행' },
    { re: /전북\s*(은행|카드)/, card: '전북은행', bank: '전북은행' },
    { re: /제주\s*(은행|카드)/, card: '제주은행', bank: '제주은행' },
    { re: /부산\s*(은행|카드)/, card: '부산은행', bank: '부산은행' },
    { re: /경남\s*(은행|카드)/, card: '경남은행', bank: '경남은행' },
    { re: /대구\s*(은행|카드)|(?<![A-Za-z])iM\s*(뱅크|카드|은행)/i, card: 'iM뱅크', bank: 'iM뱅크' }
  ];

  // 글에서 가장 앞에 나오는 카드사/은행 이름
  function detectIssuer(text, type) {
    text = String(text || '');
    let best = null, bestIdx = Infinity;
    for (const it of ISSUERS) {
      const m = it.re.exec(text);
      if (m && m.index < bestIdx) { best = it; bestIdx = m.index; }
    }
    return best ? (type === 'bank' ? best.bank : best.card) : '';
  }

  // ───────── 표 머리글 ─────────
  const SYN = {
    date: ['이용일자', '이용일', '이용일시', '거래일', '거래일자', '거래일시', '승인일자', '승인일', '승인일시', '매출일자', '매출일', '사용일', '날짜', '일자', '결제일', '결제일자'],
    time: ['이용시간', '승인시간', '거래시간', '시간'],
    amount: ['이용금액', '승인금액', '매출금액', '사용금액', '거래금액', '국내이용금액', '결제금액', '금액', '원금'],
    out: ['출금', '출금액', '출금금액', '찾으신금액', '지급', '지급액'],
    in: ['입금', '입금액', '입금금액', '맡기신금액'],
    item: ['가맹점명', '가맹점', '이용가맹점', '이용하신곳', '이용하신가맹점', '사용처', '이용처', '이용내역', '거래내용', '기재내용', '적요', '내용', '상호', '상호명'],
    cancel: ['취소', '취소여부', '취소구분', '상태', '승인구분', '매출구분', '거래구분', '결제상태', '승인상태'],
    card: ['이용카드', '카드명', '카드구분', '카드번호', '카드'],
    installment: ['할부', '할부개월', '할부개월수', '이용구분']
  };
  const FIELD_ORDER = ['date', 'time', 'amount', 'out', 'in', 'item', 'cancel', 'card', 'installment'];
  const BAD_AMOUNT = /잔액|수수료|포인트|할인|적립|잔고|이자|한도|환율|예정/;
  const NOT_ITEM = /번호|코드|사업자|업종|주소|전화|구분|일자|일시|금액|시간/;
  const GENERIC_ITEM = /^(체크카드|신용카드|카드|이체|타행이체|자동이체|CD|ATM|인터넷|모바일|전자금융|오픈뱅킹|펌뱅킹|폰뱅킹|대체|타행|현금|입금|출금|체크|결제|카드결제|CD출금|CD입금|타행환|당행이체|전자금융이체)$/i;
  const TOTAL_RE = /^(총?합계|소계|총계|누계|총이용금액|총사용금액|총결제금액|합계금액|이하여백|이월금액?)/;

  function headNorm(v) {
    if (typeof v !== 'string') return '';
    let s = v.replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/\s+/g, '').toLowerCase();
    if (!s) s = v.replace(/\s+/g, '').toLowerCase();
    return s;
  }

  function fieldScore(field, norm) {
    if (!norm) return Infinity;
    const list = SYN[field];
    let idx = list.indexOf(norm);
    if (idx >= 0) {
      if (field === 'item' && NOT_ITEM.test(norm) && norm !== '이용내역') return Infinity;
      return idx;
    }
    if (field === 'amount' || field === 'out' || field === 'in') { if (BAD_AMOUNT.test(norm)) return Infinity; }
    if (field === 'item' && NOT_ITEM.test(norm)) return Infinity;
    for (let i = 0; i < list.length; i++) {
      if (list[i].length >= 3 && norm.indexOf(list[i]) >= 0) return 100 + i;
    }
    return Infinity;
  }

  function matchHeader(row) {
    const norms = row.map(headNorm);
    const cols = { date: -1, time: -1, item: -1, amount: -1, out: -1, in: -1, cancel: -1, card: -1, installment: -1 };
    const claimed = new Set();
    for (const f of FIELD_ORDER) {
      let best = Infinity, bi = -1;
      for (let i = 0; i < norms.length; i++) {
        if (claimed.has(i)) continue;
        const sc = fieldScore(f, norms[i]);
        if (sc < best) { best = sc; bi = i; }
      }
      if (bi >= 0) { cols[f] = bi; claimed.add(bi); }
    }
    // 내용 열이 여러 개일 수 있다(적요 + 내용)
    const itemCols = cols.item >= 0 ? [cols.item] : [];
    const extra = [];
    for (let i = 0; i < norms.length; i++) {
      if (claimed.has(i)) continue;
      const sc = fieldScore('item', norms[i]);
      if (sc < Infinity) extra.push({ i, sc });
    }
    extra.sort((a, b) => a.sc - b.sc || a.i - b.i);
    extra.forEach((e) => itemCols.push(e.i));
    const hasAmt = cols.amount >= 0 || cols.out >= 0 || cols.in >= 0;
    const ok = cols.date >= 0 && cols.item >= 0 && hasAmt;
    let score = (cols.date >= 0 ? 1 : 0) + (cols.item >= 0 ? 1 : 0) + (hasAmt ? 1 : 0);
    score += 0.1 * ['time', 'cancel', 'card', 'installment'].filter((k) => cols[k] >= 0).length;
    return { cols, itemCols, ok, score };
  }

  function emptyCols() {
    return { date: -1, time: -1, item: -1, amount: -1, out: -1, in: -1, cancel: -1, card: -1, installment: -1 };
  }

  const isBlank = (v) => v == null || (typeof v === 'string' && !v.trim());
  const isEmptyRow = (row) => row.every(isBlank);
  function cellText(v) {
    if (v == null) return '';
    if (v instanceof Date) return '';
    return String(v).replace(/\s+/g, ' ').trim();
  }

  const CANCEL_RE = /취소/;
  const NOT_CANCEL_RE = /(미|비|안)\s*취소|취소\s*(없|아님|불가|X)/;
  function textSaysCancel(t) { return CANCEL_RE.test(t) && !NOT_CANCEL_RE.test(t); }

  // 취소와 원래 결제를 짝지어 뺀다
  function netCancels(entries) {
    const used = new Set();
    const approvals = entries.filter((e) => !e.cancel);
    const pairs = []; // {approval, cancel}
    const lone = [];
    for (const c of entries) {
      if (!c.cancel) continue;
      let best = null;
      for (const a of approvals) {
        if (used.has(a)) continue;
        if (a.key !== c.key || a.row.amount !== c.row.amount) continue;
        if (a.row.date > c.row.date) continue;
        if (!best || (a.row.date + ' ' + a.row.time) > (best.row.date + ' ' + best.row.time)) best = a;
      }
      if (best) { used.add(best); pairs.push({ approval: best, cancel: c }); }
      else lone.push(c);
    }
    return { used, pairs, lone };
  }

  // ───────── 표 읽기 ─────────
  function parseTable(aoa, opts) {
    opts = opts || {};
    const res = { ok: false, reason: '', issuer: '', type: 'card', headerRow: -1, columns: emptyCols(), rows: [], skipped: [] };
    try {
      if (!Array.isArray(aoa) || !aoa.length) { res.reason = '파일에 내용이 없어요. 카드사에서 받은 이용내역 파일이 맞는지 확인해 주세요.'; return res; }
      const today = todayParts(opts);
      // 머리글 줄 찾기
      let best = null, bestRow = -1;
      const lim = Math.min(40, aoa.length);
      for (let r = 0; r < lim; r++) {
        const row = aoa[r];
        if (!Array.isArray(row)) continue;
        const h = matchHeader(row);
        if (h.ok && (!best || h.score > best.score)) { best = h; bestRow = r; }
      }
      if (!best) { res.reason = '날짜·가맹점·금액 열을 찾지 못했어요. 카드사에서 받은 이용내역 파일이 맞는지 확인해 주세요.'; return res; }

      const c = best.cols;
      const type = ((c.out >= 0 || c.in >= 0) && (c.amount < 0 || (c.out >= 0 && c.in >= 0))) ? 'bank' : 'card';
      res.ok = true; res.type = type; res.headerRow = bestRow; res.columns = c;

      // 카드사 / 은행
      const above = [];
      for (let r = 0; r < bestRow; r++) if (Array.isArray(aoa[r])) above.push(aoa[r].map(cellText).join(' '));
      const headTxt = aoa[bestRow].map(cellText).join(' ');
      res.issuer = detectIssuer(above.join(' \n '), type) || detectIssuer(headTxt, type) || detectIssuer(opts.fileName || '', type);

      const entries = [];
      let order = 0;
      const skip = (line, reason) => res.skipped.push({ line, reason });
      const headerNorms = aoa[bestRow].map(headNorm);
      const width = Math.max.apply(null, Object.keys(c).map((k) => c[k]).concat(best.itemCols)) + 1;

      for (let i = bestRow + 1; i < aoa.length; i++) {
        const row = aoa[i];
        const line = i + 1;
        if (!Array.isArray(row) || isEmptyRow(row)) continue;
        // 중간에 반복된 머리글
        const dn = headNorm(row[c.date]);
        if (dn && headerNorms[c.date] && dn === headerNorms[c.date] && typeof row[c.date] === 'string') { skip(line, '머리글 줄 반복'); continue; }

        const dt = parseDateTime(row[c.date], today);
        const texts = row.map(cellText);
        while (texts.length < width) texts.push(''); // 짧은 줄 채우기
        if (!dt) {
          if (texts.some((t) => t && t.length <= 14 && TOTAL_RE.test(t.replace(/\s+/g, '')))) skip(line, '합계 줄');
          else skip(line, '날짜를 읽지 못함');
          continue;
        }
        // 날짜는 있지만 가맹점 칸이 합계 표시인 경우
        if (c.item >= 0 && TOTAL_RE.test(texts[c.item].replace(/\s+/g, '')) && texts[c.item].length <= 14) { skip(line, '합계 줄'); continue; }

        // 가맹점/내용
        let item = '';
        {
          const cand = best.itemCols.map((ci) => texts[ci]).filter((t) => t);
          item = cand.find((t) => !GENERIC_ITEM.test(t)) || cand[0] || '';
        }
        const raw = clean(texts.filter(Boolean).join(' | '), 200);
        let time = dt.time;
        if (c.time >= 0) { const tt = parseTimeCell(row[c.time]); if (tt) time = tt; }

        let kind = '지출', amount = 0, cancel = false;
        if (type === 'bank') {
          const o = c.out >= 0 ? parseAmount(row[c.out]) : null;
          const n = c.in >= 0 ? parseAmount(row[c.in]) : null;
          if (o && o > 0) { kind = '지출'; amount = o; }
          else if (n && n > 0) { kind = '수입'; amount = n; }
          else { skip(line, '금액이 없음'); continue; }
        } else {
          const a = parseAmount(row[c.amount]);
          if (!a) { skip(line, '금액이 없음'); continue; }
          amount = Math.abs(a);
          cancel = a < 0;
          if (c.cancel >= 0) {
            const ct = texts[c.cancel];
            if (textSaysCancel(ct)) cancel = true;
            else if (/^(취소|취소여부)$/.test(headerNorms[c.cancel]) && /^(y|yes|o|예|true|1)$/i.test(ct)) cancel = true;
          }
          if (textSaysCancel(item)) cancel = true;
        }
        if (!item) { skip(line, '가맹점 이름을 찾지 못함'); continue; }
        const keySrc = item.replace(/\(?\s*(승인|매출|전체|부분)?\s*취소\s*\)?/g, ' ');
        const row2 = { date: dt.date, time, kind, item: clean(item, 60), amount, issuer: res.issuer, line, raw };
        entries.push({ row: row2, cancel, key: merchantKey(keySrc), idx: order++, line });
      }

      const net = netCancels(entries);
      const removed = new Set();
      net.pairs.forEach((p) => {
        removed.add(p.approval); removed.add(p.cancel);
        skip(p.approval.line, '취소된 결제'); skip(p.cancel.line, '취소된 결제');
      });
      net.lone.forEach((e) => { removed.add(e); skip(e.line, '취소 내역 (원래 결제를 찾지 못함)'); });
      res.rows = entries.filter((e) => !removed.has(e))
        .sort((a, b) => (a.row.date < b.row.date ? -1 : a.row.date > b.row.date ? 1 : a.idx - b.idx))
        .map((e) => e.row);
      res.skipped.sort((a, b) => a.line - b.line);

      if (!res.issuer && c.card >= 0) {
        for (let i = bestRow + 1; i < Math.min(aoa.length, bestRow + 30) && !res.issuer; i++) {
          if (Array.isArray(aoa[i])) res.issuer = detectIssuer(cellText(aoa[i][c.card]), type);
        }
        if (res.issuer) res.rows.forEach((r) => { r.issuer = res.issuer; });
      }
      return res;
    } catch (e) {
      res.ok = false;
      res.reason = '파일을 읽는 중 문제가 생겼어요. 카드사에서 받은 이용내역 파일이 맞는지 확인해 주세요.';
      res.rows = []; res.skipped = [];
      return res;
    }
  }

  // ───────── 문자 읽기 ─────────
  const MARKER_RE = /^\s*(\[(Web발신|국외발신|국제발신|웹발신)\]|\(광고\))/i;
  const ISSUER_START_RE = /^\s*\[?\s*(?:카카오\s*뱅크|토스\s*뱅크|케이\s*뱅크|(?:신한|삼성|현대|KB\s*국민|KB|국민|롯데|우리|하나|NH\s*농협|NH|농협|BC|비씨|IBK\s*기업|IBK|씨티|새마을|우체국|수협|광주|전북|제주|부산|경남|대구|iM)\s*(?:체크|신용|카드|은행|뱅크))/i;
  const ISSUER_TOKEN_RE = /\[?\s*(?:카카오\s*뱅크|토스\s*뱅크|케이\s*뱅크|(?:신한|삼성|현대|KB\s*국민|KB|국민|롯데|우리|하나|NH\s*농협|NH|농협|BC|비씨|IBK\s*기업|IBK|씨티|새마을|우체국|수협|광주|전북|제주|부산|경남|대구|iM)\s*(?:(?:체크|신용)\s*(?:카드)?|카드|은행|뱅크))\s*\]?/i;
  const EXCL_WORD = '(누적|잔액|잔여한도|잔여|한도|잔고|포인트|적립|가용)(?:금액|한도|액)?';
  const EXCL_AMT_G = new RegExp(EXCL_WORD + '\\s*[:：]?\\s*[\\d,]+(?:\\.\\d+)?\\s*원?', 'g');
  const EXCL_PREFIX = new RegExp(EXCL_WORD + '\\s*[:：]?\\s*$');

  function splitMessages(text) {
    const lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    const msgs = [];
    let cur = [];
    const flush = () => { if (cur.length) { msgs.push(cur); cur = []; } };
    const hasContent = () => cur.some((l) => l.replace(MARKER_RE, '').trim());
    for (const line of lines) {
      const t = line.trim();
      if (!t) { flush(); continue; }
      if (MARKER_RE.test(t)) { flush(); cur.push(t); continue; }
      if (hasContent() && (ISSUER_START_RE.test(t) || /^(입금|출금)\s*[\d,]+\s*원/.test(t))) flush();
      cur.push(t);
    }
    flush();
    return msgs;
  }

  function findAmount(text) {
    const re = /([\d,]+(?:\.\d+)?)\s*원/g;
    let m;
    while ((m = re.exec(text))) {
      const prefix = text.slice(Math.max(0, m.index - 12), m.index);
      if (EXCL_PREFIX.test(prefix)) continue;
      const n = parseAmount(m[1]);
      if (n && n > 0) return n;
    }
    // 원 글자가 없는 경우: 콤마가 있는 숫자, 또는 일시불/할부 바로 앞 숫자
    const re2 = /(\d{1,3}(?:,\d{3})+|\d+(?=\s*\(?\s*(?:일시불|\d{1,2}\s*개월|할부)))/g;
    while ((m = re2.exec(text))) {
      const prefix = text.slice(Math.max(0, m.index - 12), m.index);
      if (EXCL_PREFIX.test(prefix)) continue;
      const n = parseAmount(m[1]);
      if (n && n > 0) return n;
    }
    return 0;
  }

  // 문자 속 날짜·시간: {date, time} | 'bad' | null
  function findDateTime(text, today) {
    let m;
    if ((m = /(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/.exec(text))) {
      return ymdResult(+m[1], +m[2], +m[3], m[4] ? validTime(+m[4], +m[5]) : '') || 'bad';
    }
    if ((m = /(?<![\d,])(\d{1,2})[\/.](\d{1,2})\s+(\d{1,2}):(\d{2})/.exec(text)) ||
        (m = /(?<![\d,])(\d{1,2})월\s*(\d{1,2})일\s*(\d{1,2}):(\d{2})/.exec(text))) {
      const y = inferYear(+m[1], +m[2], today);
      return (y && ymdResult(y, +m[1], +m[2], validTime(+m[3], +m[4]))) || 'bad';
    }
    if ((m = /(?<![\d,.])(\d{1,2})\/(\d{1,2})(?![\d,\/])/.exec(text)) || (m = /(\d{1,2})월\s*(\d{1,2})일/.exec(text))) {
      const y = inferYear(+m[1], +m[2], today);
      const tm = /(\d{1,2}):(\d{2})/.exec(text);
      return (y && ymdResult(y, +m[1], +m[2], tm ? validTime(+tm[1], +tm[2]) : '')) || 'bad';
    }
    return null;
  }

  function stripToItem(text) {
    let s = ' ' + text + ' ';
    s = s.replace(/\[(Web발신|국외발신|국제발신|웹발신)\]/gi, ' ').replace(/\(광고\)/g, ' ');
    s = s.replace(EXCL_AMT_G, ' ');
    s = s.replace(/[\d,]+(?:\.\d+)?\s*원/g, ' ');
    s = s.replace(/\d{4}[-.\/]\d{1,2}[-.\/]\d{1,2}/g, ' ');
    s = s.replace(/\d{1,2}\s*월\s*\d{1,2}\s*일/g, ' ');
    s = s.replace(/(?<![\d,])\d{1,2}[\/.]\d{1,2}(?=\s+\d{1,2}:\d{2})/g, ' ');
    s = s.replace(/(?<![\d,.])\d{1,2}\/\d{1,2}(?![\d,\/])/g, ' ');
    s = s.replace(/\d{1,2}:\d{2}(?::\d{2})?/g, ' ');
    s = s.replace(ISSUER_TOKEN_RE, '\u0001');
    s = s.replace(/\u0001\s*\(?\s*[\d*Xx]{3,6}\s*\)?/, ' ').replace(/\u0001/g, ' ');
    const masks = [];
    s = s.replace(/(?<![가-힣A-Za-z0-9])[가-힣A-Za-z]\*+[가-힣A-Za-z]*님?/g, (mm) => { masks.push(mm); return ' '; });
    s = s.replace(/(?<![가-힣])[가-힣]{2,4}님(?![가-힣])/, ' ');
    s = s.replace(/(?<![가-힣A-Za-z])(승인취소|승인|취소|결제|출금|입금|사용|이용|일시불|\d{1,2}\s*개월\s*할부|\d{1,2}\s*개월|할부|체크카드|신용카드|해외승인|해외)/g, ' ');
    s = s.replace(/(?<![가-힣A-Za-z])(누적|잔액|잔여한도|잔여|한도|잔고)(?![가-힣])/g, ' ');
    s = s.replace(/(?<![가-힣A-Za-z0-9])[\d*]*\*[\d*]*(?![가-힣A-Za-z0-9])/g, ' ');
    s = s.replace(/\(\s*\)|\[\s*\]/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    s = s.replace(/^[\s,.:;·\-_\/\\)\]]+|[\s,.:;·\-_\/\\(\[]+$/g, '').trim();
    return { item: s, masks };
  }

  function parseMessages(text, opts) {
    opts = opts || {};
    const out = { rows: [], skipped: [] };
    try {
      const today = todayParts(opts);
      const msgs = splitMessages(text);
      const entries = [];
      let idx = 0;
      for (const lines of msgs) {
        idx++;
        const body = lines.join(' ').replace(/\s+/g, ' ').trim();
        const brief = clean(body, 200);
        const nope = (reason) => out.skipped.push({ text: brief, reason });
        const plain = body.replace(/\[(Web발신|국외발신|국제발신|웹발신)\]/gi, ' ').replace(/\s+/g, ' ').trim();
        if (!plain) continue;

        const strong = /인증\s*번호|\(광고\)|수신\s*거부|명세서|결제\s*예정|청구|OTP|이벤트/i.test(body);
        const cue = /승인|결제|출금|입금|사용|이용|체크카드/.test(plain);
        if (strong || !cue) { nope('카드 승인 문자가 아님'); continue; }

        const won = /[\d,]+(?:\.\d+)?\s*원/.test(plain);
        if ((/해외/.test(plain) || /(?<![A-Za-z])(USD|EUR|JPY|CNY|GBP|HKD|AUD|CAD|SGD|THB|VND|TWD)(?![A-Za-z])/.test(plain)) && !won) {
          nope('해외 결제는 원화 금액을 알 수 없어요'); continue;
        }

        const amount = findAmount(plain);
        if (!amount) { nope('금액을 찾지 못함'); continue; }

        let date = todayStr(opts), time = '';
        const dt = findDateTime(plain, today);
        if (dt === 'bad') { nope('날짜를 읽지 못함'); continue; }
        if (dt) { date = dt.date; time = dt.time; }

        const cancel = /취소/.test(plain);
        const income = /입금/.test(plain) && !/출금|승인|결제|사용/.test(plain.replace(/입금\s*(계좌|자)/g, ''));
        const kind = income ? '수입' : '지출';

        const st = stripToItem(plain);
        let item = st.item;
        if (!item && income) {
          const m2 = st.masks.filter((x) => !/님$/.test(x));
          if (m2.length) item = m2[m2.length - 1];
        }
        if (!item) { nope('가맹점 이름을 찾지 못함'); continue; }

        const issuer = detectIssuer(plain.slice(0, 30), income || /출금/.test(plain) ? 'bank' : 'card');
        const row = { date, time, kind, item: clean(item, 60), amount, issuer, line: idx, raw: brief };
        entries.push({ row, cancel, key: merchantKey(item.replace(/\(?\s*취소\s*\)?/g, ' ')), text: brief });
      }

      const net = netCancels(entries);
      const removed = new Set();
      net.pairs.forEach((p) => {
        removed.add(p.approval); removed.add(p.cancel);
        out.skipped.push({ text: p.approval.text, reason: '취소된 결제' });
        out.skipped.push({ text: p.cancel.text, reason: '취소된 결제' });
      });
      net.lone.forEach((e) => { removed.add(e); out.skipped.push({ text: e.text, reason: '취소 내역 (원래 결제를 찾지 못함)' }); });
      out.rows = entries.filter((e) => !removed.has(e)).map((e) => e.row);
      return out;
    } catch (e) {
      return out;
    }
  }

  // ───────── 카테고리 추측 ─────────
  const KW = [
    [['스타벅스', '투썸', '이디야', '메가커피', '컴포즈', '카페', '커피', '할리스', '빽다방'], ['카페', '식비', '외식']],
    [['이마트', '홈플러스', '롯데마트', '코스트코', '하나로마트', '마트', '슈퍼'], ['식비', '장보기', '생활']],
    [['배달의민족', '요기요', '쿠팡이츠', '맥도날드', '버거킹', '김밥', '식당', '치킨', '피자', '파리바게뜨', '뚜레쥬르'], ['식비', '외식']],
    [['GS25', 'CU', '세븐일레븐', '이마트24', '편의점'], ['식비', '편의점', '생활']],
    [['택시', '카카오T', '지하철', '버스', '티머니', '코레일', 'KTX', 'SRT', '주유', '주유소', 'SK에너지', 'GS칼텍스', 'S-OIL', '현대오일뱅크', '하이패스', '주차'], ['교통', '차량', '교통비']],
    [['쿠팡', '네이버페이', '11번가', 'G마켓', '옥션', 'SSG', '다이소', '올리브영'], ['생활', '쇼핑', '생활용품']],
    [['하이마트', '전자랜드', '삼성스토어', '삼성디지털프라자', 'LG베스트샵', '애플스토어', '이케아'], ['가전', '생활', '쇼핑']],
    [['맘스터치', '롯데리아', '써브웨이', '서브웨이', '본죽', '김밥천국', '교촌', 'BBQ', 'BHC', '도미노', '배스킨라빈스', '던킨'], ['식비', '외식']],
    [['병원', '의원', '약국', '치과', '한의원'], ['의료', '건강', '병원']],
    [['SKT', 'KT', 'LGU+', '통신', '알뜰폰'], ['통신', '통신비']],
    [['CGV', '롯데시네마', '메가박스', '넷플릭스', '유튜브', '멜론', '스포티파이', '왓챠', '티빙', '디즈니'], ['문화', '여가', '구독', '취미']],
    [['학원', '교육', '교보문고', 'YES24', '알라딘', '서점'], ['교육', '도서', '문화']],
    [['보험', '생명', '화재', '손해보험'], ['보험']],
    [['관리비', '전기요금', '한국전력', '도시가스', '수도'], ['공과금', '주거', '관리비']],
    [['월세', '임대'], ['주거', '월세']],
    [['급여', '월급', '상여'], ['급여', '월급'], '수입'],
    [['이자'], ['이자', '금융'], '수입']
  ];
  const kwNorm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const KW_LIST = [];
  KW.forEach((e) => e[0].forEach((k) => KW_LIST.push({ kw: kwNorm(k), cats: e[1], kind: e[2] || '지출' })));
  KW_LIST.sort((a, b) => b.kw.length - a.kw.length);

  function containsKw(norm, kw) {
    if (!/^[a-z]{1,3}$/.test(kw)) return norm.indexOf(kw) >= 0;
    let i = norm.indexOf(kw);
    while (i >= 0) {
      const before = norm[i - 1], after = norm[i + kw.length];
      if (!(before && /[a-z]/.test(before)) && !(after && /[a-z]/.test(after))) return true;
      i = norm.indexOf(kw, i + 1);
    }
    return false;
  }

  // 가장 많이, 같으면 가장 최근 것
  function pickMostFrequent(hits) {
    const cnt = {};
    hits.forEach((h, i) => {
      const e = cnt[h.category] || (cnt[h.category] = { n: 0, last: -1 });
      e.n++; e.last = i;
    });
    let best = null;
    Object.keys(cnt).forEach((k) => {
      if (!best || cnt[k].n > cnt[best].n || (cnt[k].n === cnt[best].n && cnt[k].last > cnt[best].last)) best = k;
    });
    return best;
  }

  function guessCategory(item, ctx) {
    const none = { category: '', source: 'none' };
    try {
      ctx = ctx || {};
      const text = String(item == null ? '' : item).trim();
      if (!text) return none;
      const key = merchantKey(text);
      const kind = ctx.kind;
      // 1) 사용자가 가르친 것
      if (ctx.learned && key && Object.prototype.hasOwnProperty.call(ctx.learned, key) && ctx.learned[key]) {
        return { category: String(ctx.learned[key]), source: 'learned' };
      }
      // 2) 같은 이름의 지난 기록
      const hist = Array.isArray(ctx.history) ? ctx.history.filter((h) => h && h.category && (!kind || !h.kind || h.kind === kind)) : [];
      const same = hist.filter((h) => String(h.item == null ? '' : h.item).trim() === text);
      if (same.length) return { category: pickMostFrequent(same), source: 'history' };
      // 3) 비슷한 이름
      if (key) {
        let sim = hist.filter((h) => merchantKey(h.item) === key);
        if (!sim.length) {
          sim = hist.filter((h) => {
            const k2 = merchantKey(h.item);
            if (!k2) return false;
            const [s, l] = k2.length <= key.length ? [k2, key] : [key, k2];
            return s.length >= 3 && l.indexOf(s) >= 0;
          });
        }
        if (sim.length) return { category: pickMostFrequent(sim), source: 'similar' };
      }
      // 4) 낱말표
      const norm = kwNorm(text);
      for (const e of KW_LIST) {
        if (kind && e.kind !== kind) continue;
        if (!containsKw(norm, e.kw)) continue;
        const cats = Array.isArray(ctx.categories) ? ctx.categories : [];
        for (const cand of e.cats) {
          const hit = cats.find((c) => typeof c === 'string' && c.toLowerCase() === cand.toLowerCase());
          if (hit) return { category: hit, source: 'keyword' };
        }
        return { category: e.cats[0], source: 'keyword' };
      }
      return none;
    } catch (e) { return none; }
  }

  const api = { parseTable, parseMessages, guessCategory, merchantKey };
  if (typeof window !== 'undefined') window.LedgerCardParse = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
