/* AI 채팅: 로그인한 사람이 자기 가계부에 대해 묻는 창.
   - 로그인했을 때만 보인다. 로그아웃하거나 체험 모드면 숨기고 대화도 지운다.
   - "AI 상담 이용권(1,000원)"을 토스페이먼츠로 결제하고, 서버가 승인을 마친 사람에게만 채팅이 열린다.
   - 질문은 서버 함수(/api/chat)로 보낸다. Gemini 키와 토스 시크릿 키는 서버에만 있다.
   - 순위·금액 표는 서버가 계산해 준 값을 그대로 그린다. */
(function () {
  const L = window.Ledger;
  const root = document.getElementById('chatRoot');
  if (!L || !root) return;

  // 토스페이먼츠 결제위젯 "클라이언트 키" (화면에 있어도 되는 값).
  // 토스 공식 문서의 결제위젯 v2 코드 샘플(javascript-node.zip → checkout.html)에 들어 있는 문서용 테스트 키다.
  const TOSS_CLIENT_KEY = 'test_gck_docs_Ovk5rk1EwkEbP0W43n07xlzm';
  const PRICE = 1000;
  const PRODUCT = 'AI 상담 이용권';
  const RETURN_KEY = 'ledger.payReturn';

  const EXAMPLES = ['이번 달 얼마 썼어?', '지난달 카테고리별 지출 순위 알려 줘', '올해 가장 많이 쓴 항목은?'];
  let userId = null;
  let busy = false;
  let paid = false;
  let widgets = null;       // 토스 결제위젯 (한 번 그리면 다시 쓴다)
  let widgetsFor = null;    // 어떤 사용자로 그렸는지

  /* ---------- 결제하고 돌아왔는지: 주소(?pay=...)를 읽어 기억해 두고, 주소는 바로 깨끗이 지운다 ---------- */
  (function captureReturn() {
    const q = new URLSearchParams(location.search);
    const pay = q.get('pay');
    if (pay !== 'success' && pay !== 'fail') return;
    const info = pay === 'success'
      ? { type: 'success', paymentKey: q.get('paymentKey') || '', orderId: q.get('orderId') || '', amount: q.get('amount') || '' }
      : { type: 'fail', code: q.get('code') || '', message: q.get('message') || '' };
    try { sessionStorage.setItem(RETURN_KEY, JSON.stringify(info)); } catch { /* 저장 못 해도 진행 */ }
    history.replaceState(null, '', location.pathname);
  })();

  root.innerHTML = `
    <button id="chatFab" class="chat-fab" type="button" aria-expanded="false" aria-controls="chatPanel">
      <span aria-hidden="true">✦</span> AI에게 묻기<span id="chatLockMark" class="chat-lock-mark" hidden> · 🔒</span>
    </button>
    <section id="chatPanel" class="chat-panel" aria-label="AI 채팅" hidden>
      <header class="chat-head">
        <div>
          <strong>AI에게 묻기</strong>
          <span class="chat-sub" id="chatSub">내 가계부 기록(최근 12개월)으로 답해요</span>
        </div>
        <button id="chatClose" class="chat-x" type="button" aria-label="채팅창 닫기">×</button>
      </header>
      <div id="chatPay" class="chat-pay" hidden>
        <div class="chat-pay-head">
          <span class="chat-pay-lock" aria-hidden="true">🔒</span>
          <div>
            <strong>${PRODUCT} ${PRICE.toLocaleString('ko-KR')}원</strong>
            <p>결제가 승인되면 AI 채팅이 열려요. 지금은 <b>테스트 결제</b>라 실제로 돈이 나가지 않아요.</p>
          </div>
        </div>
        <p id="chatPayMsg" class="chat-pay-msg" role="status" hidden></p>
        <div id="chatPayWidget" hidden>
          <div id="tossMethods"></div>
          <div id="tossAgreement"></div>
        </div>
        <button id="chatPayBtn" class="btn block" type="button">결제 수단 고르기</button>
      </div>
      <div id="chatLog" class="chat-log" aria-live="polite"></div>
      <form id="chatForm" class="chat-form" autocomplete="off">
        <input id="chatInput" type="text" maxlength="300" placeholder="예: 이번 달 식비 얼마야?" aria-label="질문" />
        <button id="chatSend" class="btn" type="submit">보내기</button>
      </form>
    </section>`;

  const $ = (id) => document.getElementById(id);
  const fab = $('chatFab');
  const panel = $('chatPanel');
  const log = $('chatLog');
  const input = $('chatInput');
  const sendBtn = $('chatSend');
  const payBox = $('chatPay');
  const payMsg = $('chatPayMsg');
  const payBtn = $('chatPayBtn');
  const payWidget = $('chatPayWidget');

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text; // 글자는 항상 textContent 로 넣는다(태그로 해석되지 않게)
    return n;
  };
  const scrollDown = () => { log.scrollTop = log.scrollHeight; };

  /* ---------- 잠금 / 열림 ---------- */
  function setPaid(v) {
    paid = !!v;
    payBox.hidden = paid;
    log.hidden = !paid;
    $('chatForm').hidden = !paid;
    $('chatLockMark').hidden = paid;
    $('chatSub').textContent = paid ? '내 가계부 기록(최근 12개월)으로 답해요' : '이용권을 결제하면 열려요';
  }
  function showPayMsg(text, kind) {
    payMsg.hidden = !text;
    payMsg.textContent = text || '';
    payMsg.className = 'chat-pay-msg' + (kind ? ' ' + kind : '');
  }

  async function authFetch(path, opts = {}) {
    const token = await L.auth.token();
    if (!token) throw new Error('로그인이 필요해요. 다시 로그인해 주세요.');
    return fetch(path, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + token } });
  }

  async function refreshPaid() {
    const asker = userId;
    try {
      const res = await authFetch('/api/pay-status');
      const data = await res.json().catch(() => ({}));
      if (asker === userId) setPaid(res.ok && data.paid === true);
    } catch {
      if (asker === userId) setPaid(false);
    }
  }

  /* ---------- 토스 결제위젯 ---------- */
  function loadTossSdk() {
    if (window.TossPayments) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://js.tosspayments.com/v2/standard';
      s.onload = resolve;
      s.onerror = () => reject(new Error('결제 화면을 불러오지 못했어요. 새로고침해 주세요.'));
      document.head.appendChild(s);
    });
  }

  async function openWidget() {
    payBtn.disabled = true;
    showPayMsg('');
    try {
      await loadTossSdk();
      if (!widgets || widgetsFor !== userId) {
        $('tossMethods').textContent = '';
        $('tossAgreement').textContent = '';
        const tossPayments = window.TossPayments(TOSS_CLIENT_KEY);
        widgets = tossPayments.widgets({ customerKey: userId }); // 구매자 구분값: 추측하기 어려운 사용자 ID
        await widgets.setAmount({ currency: 'KRW', value: PRICE });
        await Promise.all([
          widgets.renderPaymentMethods({ selector: '#tossMethods', variantKey: 'DEFAULT' }),
          widgets.renderAgreement({ selector: '#tossAgreement', variantKey: 'AGREEMENT' }),
        ]);
        widgetsFor = userId;
      }
      payWidget.hidden = false;
      payBtn.textContent = `${PRICE.toLocaleString('ko-KR')}원 결제하기`;
      payBtn.dataset.step = 'pay';
    } catch (e) {
      showPayMsg((e && e.message) || '결제 화면을 불러오지 못했어요.', 'err');
    } finally {
      payBtn.disabled = false;
    }
  }

  function newOrderId() {
    const rand = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
    return `chat-${userId}-${rand}`; // 서버가 "이 사람의 주문"인지 확인할 수 있게 사용자 ID를 넣는다
  }

  async function requestPay() {
    payBtn.disabled = true;
    showPayMsg('');
    try {
      await widgets.requestPayment({
        orderId: newOrderId(),
        orderName: PRODUCT,
        successUrl: location.origin + '/?pay=success',
        failUrl: location.origin + '/?pay=fail',
      });
    } catch (e) {
      // 결제창을 닫거나(USER_CANCEL) 요청이 실패하면 이 자리로 온다 → 잠금 유지
      const cancel = e && (e.code === 'USER_CANCEL' || e.code === 'PAY_PROCESS_CANCELED');
      showPayMsg(cancel ? '결제를 취소했어요. 채팅은 잠긴 채로 있어요.' : `결제를 마치지 못했어요: ${(e && e.message) || '알 수 없는 이유'}`, 'err');
    } finally {
      payBtn.disabled = false;
    }
  }

  payBtn.addEventListener('click', () => (payBtn.dataset.step === 'pay' ? requestPay() : openWidget()));

  /* ---------- 결제하고 돌아왔을 때 ---------- */
  async function handleReturn() {
    let info = null;
    try { info = JSON.parse(sessionStorage.getItem(RETURN_KEY) || 'null'); } catch { info = null; }
    if (!info) return;
    try { sessionStorage.removeItem(RETURN_KEY); } catch { /* 무시 */ }
    setOpen(true);

    if (info.type === 'fail') {
      setPaid(false);
      const canceled = info.code === 'PAY_PROCESS_CANCELED' || info.code === 'USER_CANCEL';
      showPayMsg(canceled
        ? `결제를 취소했어요. 채팅은 잠긴 채로 있어요. (${info.message || '사용자가 결제를 취소했어요'})`
        : `결제에 실패했어요. 채팅은 잠긴 채로 있어요. 이유: ${info.message || '알 수 없음'}${info.code ? ` (${info.code})` : ''}`, 'err');
      return;
    }

    // 성공 페이지로 돌아옴 → 서버가 금액 확인 후 토스에 승인 요청
    setPaid(false);
    showPayMsg('결제를 확인하고 있어요…');
    payBtn.disabled = true;
    try {
      const res = await authFetch('/api/pay-confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentKey: info.paymentKey, orderId: info.orderId, amount: Number(info.amount) }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        showPayMsg('');
        setPaid(true);
        welcome('결제가 승인됐어요. 이제 가계부 기록에 대해 물어보세요.');
        L.toast('AI 상담 이용권 결제가 승인됐어요');
      } else {
        showPayMsg(`결제를 승인하지 못해서 채팅은 잠긴 채로 있어요. 이유: ${data.message || '알 수 없음'}${data.code ? ` (${data.code})` : ''}`, 'err');
      }
    } catch (e) {
      showPayMsg(`결제를 확인하지 못했어요: ${(e && e.message) || '연결 오류'}`, 'err');
    } finally {
      payBtn.disabled = false;
    }
  }

  /* ---------- 채팅 ---------- */
  function welcome(firstLine) {
    log.textContent = '';
    const box = el('div', 'chat-msg ai');
    box.appendChild(el('p', '', firstLine || '가계부 기록에 대해 물어보세요. 합계와 순위는 기록으로 직접 계산한 표로 보여 드려요.'));
    const chips = el('div', 'chat-chips');
    EXAMPLES.forEach((q) => {
      const b = el('button', 'chat-chip', q);
      b.type = 'button';
      b.addEventListener('click', () => ask(q));
      chips.appendChild(b);
    });
    box.appendChild(chips);
    log.appendChild(box);
  }

  function tableNode(t) {
    const wrap = el('div', 'chat-table');
    wrap.appendChild(el('div', 'chat-table-title', t.title));
    if (t.note) wrap.appendChild(el('div', 'chat-table-note', t.note));
    const scroller = el('div', 'chat-table-scroll');
    const table = el('table');
    const numeric = new Set(t.numeric || []);
    const head = el('tr');
    (t.columns || []).forEach((c, i) => { const th = el('th', numeric.has(i) ? 'num' : '', c); th.scope = 'col'; head.appendChild(th); });
    const thead = el('thead');
    thead.appendChild(head);
    table.appendChild(thead);
    const tbody = el('tbody');
    (t.rows || []).forEach((r) => {
      const tr = el('tr');
      r.forEach((c, i) => tr.appendChild(el('td', numeric.has(i) ? 'num' : '', c)));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    scroller.appendChild(table);
    wrap.appendChild(scroller);
    return wrap;
  }

  function addAnswer(data) {
    const box = el('div', 'chat-msg ai');
    box.appendChild(el('p', '', data.answer || ''));
    (data.tables || []).forEach((t) => box.appendChild(tableNode(t)));
    (data.notes || []).forEach((n) => box.appendChild(el('p', 'chat-note', n)));
    log.appendChild(box);
  }

  async function ask(text) {
    const question = String(text || '').replace(/\s+/g, ' ').trim();
    if (!question || busy || !paid) return;
    busy = true;
    sendBtn.disabled = true;
    const asker = userId;
    log.appendChild(el('div', 'chat-msg me', question));
    const wait = el('div', 'chat-msg ai wait', '기록을 계산하고 있어요…');
    log.appendChild(wait);
    scrollDown();
    input.value = '';
    try {
      const res = await authFetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      let data = null;
      try { data = await res.json(); } catch { /* 아래에서 안내 */ }
      if (asker !== userId) return; // 기다리는 사이 로그아웃했으면 답을 보여 주지 않는다
      if (res.status === 402) { setPaid(false); throw new Error((data && data.message) || '이용권을 결제하면 채팅이 열려요.'); }
      if (!res.ok || !data) throw new Error((data && data.message) || 'AI 채팅에 연결하지 못했어요. 잠시 뒤에 다시 시도해 주세요.');
      wait.remove();
      addAnswer(data);
    } catch (e) {
      if (asker === userId) {
        wait.className = 'chat-msg ai err';
        wait.textContent = (e && e.message) || '답을 가져오지 못했어요.';
        if (!paid) showPayMsg((e && e.message) || '', 'err');
      }
    } finally {
      busy = false;
      sendBtn.disabled = false;
      scrollDown();
    }
  }

  function setOpen(open) {
    panel.hidden = !open;
    fab.setAttribute('aria-expanded', String(open));
    fab.hidden = open;
    if (open) { if (paid) input.focus(); scrollDown(); }
  }

  fab.addEventListener('click', () => setOpen(true));
  $('chatClose').addEventListener('click', () => { setOpen(false); fab.focus(); });
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setOpen(false); fab.focus(); } });
  $('chatForm').addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });

  // 로그인하면 보이고(이용권 확인), 로그아웃하면 숨기고 대화·결제 화면을 지운다
  L.on('auth', async (user) => {
    const id = user ? user.id : null;
    if (id === userId) return;
    userId = id;
    setOpen(false);
    welcome();
    setPaid(false);
    showPayMsg('');
    payWidget.hidden = true;
    payBtn.textContent = '결제 수단 고르기';
    delete payBtn.dataset.step;
    root.hidden = !id;
    if (!id) return;
    if (sessionStorage.getItem(RETURN_KEY)) await handleReturn();
    else await refreshPaid();
  });
})();
