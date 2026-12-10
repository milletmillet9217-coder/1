/* AI 채팅: 로그인한 사람이 자기 가계부에 대해 묻는 창.
   - 로그인했을 때만 보인다. 로그아웃하거나 체험 모드면 숨기고 대화도 지운다.
   - 질문은 서버 함수(/api/chat)로 보낸다. Gemini 키는 서버에만 있고 이 파일에는 없다.
   - 순위·금액 표는 서버가 계산해 준 값을 그대로 그린다. */
(function () {
  const L = window.Ledger;
  const root = document.getElementById('chatRoot');
  if (!L || !root) return;

  const EXAMPLES = ['이번 달 얼마 썼어?', '지난달 카테고리별 지출 순위 알려 줘', '올해 가장 많이 쓴 항목은?'];
  let userId = null;
  let busy = false;

  root.innerHTML = `
    <button id="chatFab" class="chat-fab" type="button" aria-expanded="false" aria-controls="chatPanel">
      <span aria-hidden="true">✦</span> AI에게 묻기
    </button>
    <section id="chatPanel" class="chat-panel" aria-label="AI 채팅" hidden>
      <header class="chat-head">
        <div>
          <strong>AI에게 묻기</strong>
          <span class="chat-sub">내 가계부 기록(최근 12개월)으로 답해요</span>
        </div>
        <button id="chatClose" class="chat-x" type="button" aria-label="채팅창 닫기">×</button>
      </header>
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

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text; // 글자는 항상 textContent 로 넣는다(태그로 해석되지 않게)
    return n;
  };
  const scrollDown = () => { log.scrollTop = log.scrollHeight; };

  function welcome() {
    log.textContent = '';
    const box = el('div', 'chat-msg ai');
    box.appendChild(el('p', '', '가계부 기록에 대해 물어보세요. 합계와 순위는 기록으로 직접 계산한 표로 보여 드려요.'));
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
    if (!question || busy) return;
    busy = true;
    sendBtn.disabled = true;
    const asker = userId;
    log.appendChild(el('div', 'chat-msg me', question));
    const wait = el('div', 'chat-msg ai wait', '기록을 계산하고 있어요…');
    log.appendChild(wait);
    scrollDown();
    input.value = '';
    try {
      const token = await L.auth.token();
      if (!token) throw new Error('로그인이 필요해요. 다시 로그인해 주세요.');
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ question }),
      });
      let data = null;
      try { data = await res.json(); } catch { /* 아래에서 안내 */ }
      if (asker !== userId) return; // 기다리는 사이 로그아웃했으면 답을 보여 주지 않는다
      if (!res.ok || !data) throw new Error((data && data.message) || 'AI 채팅에 연결하지 못했어요. 잠시 뒤에 다시 시도해 주세요.');
      wait.remove();
      addAnswer(data);
    } catch (e) {
      if (asker === userId) {
        wait.className = 'chat-msg ai err';
        wait.textContent = (e && e.message) || '답을 가져오지 못했어요.';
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
    if (open) { input.focus(); scrollDown(); }
  }

  fab.addEventListener('click', () => setOpen(true));
  $('chatClose').addEventListener('click', () => { setOpen(false); fab.focus(); });
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setOpen(false); fab.focus(); } });
  $('chatForm').addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });

  // 로그인하면 보이고, 로그아웃하면 숨기고 대화를 지운다
  L.on('auth', (user) => {
    const id = user ? user.id : null;
    if (id === userId) return;
    userId = id;
    setOpen(false);
    welcome();
    root.hidden = !id;
  });
})();
