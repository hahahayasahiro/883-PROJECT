import { api, esc, heading, $, user, toast, badge, humanLabel } from '/shared.js';

const SUGGESTED_PROMPTS = [
  { label: 'Course prerequisites', text: 'What are the prerequisites for CS202?' },
  { label: 'Lab & room booking', text: 'How do I reserve a lab?' },
  { label: 'Transcript application', text: 'How do I apply for a transcript?' },
  { label: 'AI privacy policy', text: 'How does SmartCampus handle AI privacy?' },
  { label: 'Out-of-scope guardrail test', text: 'Who won the football world cup?' },
];

function formatAnswerWithChips(answer, turnIndex) {
  return esc(answer).replace(
    /\[(K\d+)\]/g,
    (_, id) =>
      `<button type="button" class="cite-chip" data-turn="${turnIndex}" data-source="${id}">[${id}]</button>`
  );
}

export async function render(root) {
  let conversations = await api('/assistant/conversations');
  const key = 'conversation-' + user.id;
  let cid = Number(localStorage.getItem(key)) || conversations[0]?.id || null;
  if (!conversations.some((c) => c.id === cid)) cid = null;
  let history = cid ? await api('/assistant/conversations/' + cid) : [];
  let pendingQuestion = null;

  root.innerHTML =
    heading(
      'LEARNING / 01',
      'Study assistant',
      'Ask about courses, rooms, or campus services — every AI reply is anchored to clickable sources.',
      'Grounded RAG'
    ) +
    `<div class="chat-shell">` +
    `<div class="chat-sidebar">` +
    `<button type="button" id="new-chat">+ New conversation</button>` +
    `<div class="chat-conv-list" id="conv-list"></div>` +
    `</div>` +
    `<div class="chat-main">` +
    `<div class="chat-stream" id="reply"></div>` +
    `<form id="question" class="chat-composer">` +
    `<textarea name="question" minlength="3" maxlength="1200" required placeholder="Ask anything about courses, room rules, or applications… (Press Enter to send)"></textarea>` +
    `<button type="submit">Send ↗</button>` +
    `</form>` +
    `</div>` +
    `</div>`;

  const renderSidebar = () => {
    $('#conv-list').innerHTML =
      conversations
        .map(
          (conv) =>
            `<button type="button" class="chat-conv-item ${conv.id === cid ? 'active' : ''}" data-cid="${conv.id}">` +
            `<span class="chat-conv-title">${esc(conv.title)}</span>` +
            `</button>`
        )
        .join('') || '<p class="muted">No conversations yet.</p>';

    document.querySelectorAll('.chat-conv-item').forEach((btn) => {
      btn.onclick = async () => {
        cid = Number(btn.dataset.cid);
        localStorage.setItem(key, cid);
        history = await api('/assistant/conversations/' + cid);
        renderSidebar();
        renderMessages();
      };
    });
  };

  const renderMessages = () => {
    const stream = $('#reply');
    if (!history.length && !pendingQuestion) {
      stream.innerHTML =
        `<div class="bubble-ai">` +
        `<h3>Ask SmartCampus Assistant</h3>` +
        `<p class="muted">Try a suggested prompt below — click any card to send immediately. Every answer cites retrieved campus policy IDs and refuses unsupported claims.</p>` +
        `<div class="prompt-grid">` +
        SUGGESTED_PROMPTS.map(
          (p) =>
            `<button type="button" class="prompt-card faq" data-question="${esc(p.text)}">` +
            `<strong>${esc(p.label)}</strong><br><span class="muted">${esc(p.text)}</span>` +
            `</button>`
        ).join('') +
        `</div>` +
        `</div>`;
      stream.querySelectorAll('.faq').forEach((btn) => {
        btn.onclick = () => sendQuestion(btn.dataset.question);
      });
      return;
    }

    const turnsHtml = history
      .map(
        (turn, idx) =>
          `<div class="chat-turn">` +
          `<div class="bubble-row user"><div class="bubble-user">${esc(turn.question)}</div></div>` +
          `<div class="bubble-row ai mt-8">` +
          `<div class="bubble-ai">` +
          `<div class="bubble-ai-meta">` +
          `<strong>SmartCampus AI</strong>` +
          badge(turn.mode, null, humanLabel(turn.mode)) +
          `</div>` +
          `<p class="answer">${formatAnswerWithChips(turn.answer, idx)}</p>` +
          (turn.sources || [])
            .map(
              (src) =>
                `<details class="source" id="src-${idx}-${esc(src.id)}">` +
                `<summary>[${esc(src.id)}] ${esc(src.title)}</summary>` +
                `<p>${esc(src.body)}</p>` +
                `</details>`
            )
            .join('') +
          ((turn.links || []).length
            ? `<div class="mt-8">` +
              turn.links
                .map(
                  (link) =>
                    `<a class="service-link" href="#${esc(link.page)}">${esc(link.label)} ↗</a>`
                )
                .join('') +
              `</div>`
            : '') +
          `</div>` +
          `</div>` +
          `</div>`
      )
      .join('');

    const pendingHtml = pendingQuestion
      ? `<div class="chat-turn">` +
        `<div class="bubble-row user"><div class="bubble-user">${esc(pendingQuestion)}</div></div>` +
        `<div class="bubble-row ai mt-8"><div class="bubble-ai thinking-bubble">Searching campus sources and verifying citations…</div></div>` +
        `</div>`
      : '';

    stream.innerHTML = turnsHtml + pendingHtml;

    stream.querySelectorAll('.cite-chip').forEach((chip) => {
      chip.onclick = () => {
        const target = $(`#src-${chip.dataset.turn}-${chip.dataset.source}`);
        if (!target) return;
        target.open = true;
        target.classList.add('highlighted');
        target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        setTimeout(() => target.classList.remove('highlighted'), 1800);
      };
    });

    stream.scrollTop = stream.scrollHeight;
  };

  const sendQuestion = async (rawText) => {
    const text = rawText.trim();
    if (text.length < 3) {
      toast('Please enter at least 3 characters.');
      return;
    }
    const form = $('#question');
    const textarea = form.querySelector('textarea');
    const sendBtn = form.querySelector('button[type="submit"]');
    textarea.value = '';
    textarea.disabled = true;
    sendBtn.disabled = true;
    pendingQuestion = text;
    renderMessages();

    try {
      const result = await api('/assistant', 'POST', {
        question: text,
        conversation_id: cid,
      });
      cid = result.conversation_id;
      localStorage.setItem(key, cid);
      pendingQuestion = null;
      [conversations, history] = await Promise.all([
        api('/assistant/conversations'),
        api('/assistant/conversations/' + cid),
      ]);
      renderSidebar();
      renderMessages();
    } catch (err) {
      pendingQuestion = null;
      renderMessages();
      toast(err.message);
    } finally {
      textarea.disabled = false;
      sendBtn.disabled = false;
      textarea.focus();
    }
  };

  $('#new-chat').onclick = async () => {
    try {
      const created = await api('/assistant/conversations', 'POST');
      cid = created.id;
      localStorage.setItem(key, cid);
      conversations = await api('/assistant/conversations');
      history = [];
      renderSidebar();
      renderMessages();
      $('#question textarea').focus();
    } catch (err) {
      toast(err.message);
    }
  };

  const form = $('#question');
  form.onsubmit = (event) => {
    event.preventDefault();
    sendQuestion(form.querySelector('textarea').value);
  };

  form.querySelector('textarea').onkeydown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendQuestion(event.target.value);
    }
  };

  renderSidebar();
  renderMessages();
}
