// Onglet « 💬 Questions » : poser des questions de règles (ou autre) à Claude.
// Le site est statique : chaque joueur utilise SA clé API Anthropic, gardée seulement dans son navigateur (localStorage).
(function () {
  const MT = (window.MT = window.MT || {});
  const KEY_LS = 'mt.claudeKey', HIST_LS = 'mt.askHist';
  const MODEL = 'claude-opus-5-5';
  const SYSTEM = `Tu es un arbitre et expert de Magic: The Gathering qui répond à des joueurs francophones pendant une partie entre amis (souvent du Commander).
Réponds en français, de façon claire et assez courte (quelques phrases ou une petite liste), en citant les noms de cartes en français quand tu les connais, avec le nom anglais entre parenthèses si utile.
Pour une question de règles, donne la réponse d'abord, puis l'explication ; cite le numéro de règle complète (Comprehensive Rules) quand c'est utile.
Si la réponse dépend du texte exact d'une carte que tu ne connais pas avec certitude, dis-le et explique les cas possibles.
Tu peux aussi répondre à des questions sans rapport avec Magic.`;

  let sdk = null, busy = false, ctxFn = null, el = null;
  const hist = () => { try { return JSON.parse(localStorage.getItem(HIST_LS) || '[]'); } catch (e) { return []; } };
  const saveHist = (h) => localStorage.setItem(HIST_LS, JSON.stringify(h.slice(-40)));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // Mise en forme minimale : **gras**, listes, paragraphes
  const fmt = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^[-•] (.+)$/gm, '• $1').replace(/\n/g, '<br>');

  async function client() {
    if (!sdk) sdk = await import('https://esm.sh/@anthropic-ai/sdk');
    const Anthropic = sdk.default || sdk.Anthropic;
    // Clé personnelle du joueur, utilisée directement depuis son navigateur
    return new Anthropic({ apiKey: localStorage.getItem(KEY_LS), dangerouslyAllowBrowser: true });
  }

  function render() {
    if (!el) return;
    const key = localStorage.getItem(KEY_LS);
    if (!key) {
      el.innerHTML = `<div class="ask-setup">
        <p>Pose tes questions de règles à <b>Claude</b> (l'IA d'Anthropic), pendant la partie.</p>
        <p class="muted">Il faut une clé API Anthropic personnelle (payante à l'usage, quelques centimes par question) :
        crée-la sur <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">platform.claude.com</a>.
        Elle reste uniquement dans ce navigateur, sur cet appareil.</p>
        <input id="askKey" type="password" placeholder="Colle ta clé API ici (sk-ant-…)" autocomplete="off">
        <button type="button" id="askKeySave" class="primary small">Enregistrer</button></div>`;
      return;
    }
    const h = hist();
    el.innerHTML = `<div id="askMsgs">${h.length ? h.map((m) => `<div class="ask-m ${m.role}">${m.role === 'user' ? esc(m.content).replace(/\n/g, '<br>') : fmt(m.content)}</div>`).join('') : '<div class="muted ask-hint">Exemples : « Wall of Glare peut-il bloquer deux créatures ? », « Le piétinement passe-t-il avec le contact mortel ? »</div>'}</div>
      <form id="askForm"><textarea id="askQ" rows="2" placeholder="Ta question… (Entrée pour envoyer)"></textarea>
      <div class="ask-bar"><label class="muted"><input type="checkbox" id="askCtx" ${localStorage.getItem('mt.askCtx') !== '0' ? 'checked' : ''}> Joindre l'état de la partie</label>
      <span class="grow"></span><button type="button" id="askClear" class="ghost small" title="Effacer la conversation">🗑</button>
      <button type="button" id="askForget" class="ghost small" title="Oublier ma clé API sur cet appareil">🔑</button>
      <button type="submit" class="primary small" id="askSend">Envoyer</button></div></form>`;
    const box = el.querySelector('#askMsgs'); box.scrollTop = box.scrollHeight;
  }

  async function send(q) {
    if (busy || !q.trim()) return;
    busy = true;
    const h = hist(); h.push({ role: 'user', content: q.trim() }); saveHist(h); render();
    const box = el.querySelector('#askMsgs');
    const out = document.createElement('div'); out.className = 'ask-m assistant pending'; out.textContent = '…'; box.appendChild(out); box.scrollTop = box.scrollHeight;
    const sendBtn = el.querySelector('#askSend'); if (sendBtn) sendBtn.disabled = true;
    try {
      const c = await client();
      const withCtx = el.querySelector('#askCtx') && el.querySelector('#askCtx').checked;
      const ctx = withCtx && ctxFn ? ctxFn() : '';
      const msgs = h.slice(-20).map((m) => ({ role: m.role, content: m.content }));
      if (ctx) msgs[msgs.length - 1] = { role: 'user', content: `${q.trim()}\n\n<etat_de_la_partie>\n${ctx}\n</etat_de_la_partie>` };
      const stream = c.beta.messages.stream({
        model: MODEL, max_tokens: 16000, system: SYSTEM, messages: msgs,
        output_config: { effort: 'medium' },
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      });
      let txt = '';
      stream.on('text', (d) => { txt += d; out.classList.remove('pending'); out.innerHTML = fmt(txt); box.scrollTop = box.scrollHeight; });
      const msg = await stream.finalMessage();
      if (msg.stop_reason === 'refusal') txt = txt || 'Claude a refusé de répondre à cette question.';
      const h2 = hist(); h2.push({ role: 'assistant', content: txt || '(pas de réponse)' }); saveHist(h2);
    } catch (e) {
      const st = e && e.status;
      const why = st === 401 ? 'Clé API refusée : vérifie-la (bouton 🔑 pour la changer).' : st === 429 ? 'Trop de questions d’un coup, réessaie dans un instant.' : st === 400 && /credit|billing/i.test(e.message || '') ? 'Plus de crédit sur ce compte Anthropic.' : 'Erreur : ' + ((e && e.message) || e);
      const h2 = hist(); h2.pop(); saveHist(h2); // la question sans réponse n'est pas gardée
      render(); const b2 = el.querySelector('#askMsgs'); const er = document.createElement('div'); er.className = 'ask-m err'; er.textContent = why; b2.appendChild(er);
      const ta = el.querySelector('#askQ'); if (ta) ta.value = q;
      busy = false; return;
    }
    busy = false; render(); const ta = el.querySelector('#askQ'); if (ta) ta.focus();
  }

  MT.Ask = {
    // root : conteneur de l'onglet ; getCtx : résumé texte de la partie en cours (ou '')
    init(root, getCtx) {
      el = root; ctxFn = getCtx;
      el.addEventListener('click', (e) => {
        if (e.target.id === 'askKeySave') { const v = (el.querySelector('#askKey').value || '').trim(); if (v) { localStorage.setItem(KEY_LS, v); render(); } }
        else if (e.target.id === 'askForget') { if (confirm('Oublier ta clé API sur cet appareil ?')) { localStorage.removeItem(KEY_LS); render(); } }
        else if (e.target.id === 'askClear') { saveHist([]); render(); }
      });
      el.addEventListener('change', (e) => { if (e.target.id === 'askCtx') localStorage.setItem('mt.askCtx', e.target.checked ? '1' : '0'); });
      el.addEventListener('submit', (e) => { e.preventDefault(); const ta = el.querySelector('#askQ'); send(ta.value); });
      el.addEventListener('keydown', (e) => { if (e.target.id === 'askQ' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(e.target.value); } });
      render();
    },
    render,
  };
})();
