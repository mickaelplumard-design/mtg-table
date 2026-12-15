// Onglet « 💬 Questions » : questions de règles (ou autre) à l'IA Gemini de Google, gratuite pour les joueurs.
// La clé Gemini reste secrète dans un relais Cloudflare Worker (voir relais/gemini-worker.js) : RELAY = son adresse.
(function () {
  const MT = (window.MT = window.MT || {});
  const HIST_LS = 'mt.askHist';
  const RELAY = 'https://mtg-questions.mickael-plumard.workers.dev';
  const SYSTEM = `Tu es un arbitre et expert de Magic: The Gathering qui répond à des joueurs francophones pendant une partie entre amis (souvent du Commander).
Réponds en français, de façon claire et assez courte (quelques phrases ou une petite liste), en citant les noms de cartes en français quand tu les connais, avec le nom anglais entre parenthèses si utile.
Le bloc <etat_de_la_partie> est fourni par le moteur du jeu : utilise-le en priorité (tour, joueurs, champ de bataille, combat, pile, journal récent, textes Oracle, extraits officiels). Ne devine jamais les cartes face cachée ni les mains adverses : elles ne sont pas fournies.
Pour une question de règles, donne la réponse d'abord, puis l'explication ; appuie-toi sur les textes Oracle et les extraits de Comprehensive Rules fournis et cite le numéro de règle exact quand c'est utile.
Si une information manque dans le contexte ou si le texte exact d'une carte n'est pas fourni, dis-le et explique les cas possibles sans inventer.
Tu peux aussi répondre à des questions sans rapport avec Magic.`;

  let busy = false, ctxFn = null, el = null;
  const hist = () => { try { return JSON.parse(localStorage.getItem(HIST_LS) || '[]'); } catch (e) { return []; } };
  const saveHist = (h) => localStorage.setItem(HIST_LS, JSON.stringify(h.slice(-40)));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // Mise en forme minimale : **gras**, listes, paragraphes
  const fmt = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^\s*[-•*] (.+)$/gm, '• $1').replace(/\n/g, '<br>');

  function render() {
    if (!el) return;
    if (!RELAY) { el.innerHTML = '<p class="muted ask-hint">Les questions à l’IA ne sont pas encore activées sur ce site.</p>'; return; }
    const h = hist();
    el.innerHTML = `<div id="askMsgs">${h.length ? h.map((m) => `<div class="ask-m ${m.role}">${m.role === 'user' ? esc(m.content).replace(/\n/g, '<br>') : fmt(m.content)}</div>`).join('') : '<div class="muted ask-hint">Pose une question de règles à l’IA (Gemini, gratuit). Exemples : « Wall of Glare peut-il bloquer deux créatures ? », « Le piétinement passe-t-il avec le contact mortel ? »</div>'}</div>
      <form id="askForm"><textarea id="askQ" rows="2" placeholder="Ta question… (Entrée pour envoyer)"></textarea>
      <div class="ask-bar"><label class="muted"><input type="checkbox" id="askCtx" ${localStorage.getItem('mt.askCtx') !== '0' ? 'checked' : ''}> Joindre l'état de la partie</label>
      <span class="grow"></span><button type="button" id="askClear" class="ghost small" title="Effacer la conversation">🗑</button>
      <button type="submit" class="primary small" id="askSend">Envoyer</button></div></form>`;
    const box = el.querySelector('#askMsgs'); box.scrollTop = box.scrollHeight;
  }

  async function send(q) {
    if (busy || !q.trim() || !RELAY) return;
    busy = true;
    const h = hist(); h.push({ role: 'user', content: q.trim() }); saveHist(h); render();
    const box = el.querySelector('#askMsgs');
    const out = document.createElement('div'); out.className = 'ask-m assistant pending'; out.textContent = '…'; box.appendChild(out); box.scrollTop = box.scrollHeight;
    const sendBtn = el.querySelector('#askSend'); if (sendBtn) sendBtn.disabled = true;
    try {
      const withCtx = el.querySelector('#askCtx') && el.querySelector('#askCtx').checked;
      let ctx = ''; if (withCtx && ctxFn) { try { ctx = ctxFn(q.trim()) || ''; } catch (e) { ctx = ''; } }
      const msgs = h.slice(-20).map((m) => ({ role: m.role, content: m.content }));
      if (ctx) msgs[msgs.length - 1] = { role: 'user', content: `${q.trim()}\n\n<etat_de_la_partie>\n${ctx}\n</etat_de_la_partie>` };
      const r = await fetch(RELAY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ system: SYSTEM, messages: msgs }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(d.error || 'erreur ' + r.status), { status: r.status });
      const h2 = hist(); h2.push({ role: 'assistant', content: d.text || '(pas de réponse)' }); saveHist(h2);
    } catch (e) {
      const why = e && e.status === 429 ? 'Limite gratuite atteinte pour le moment, réessaie dans une minute.' : 'Erreur : ' + ((e && e.message) || e);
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
        if (e.target.id === 'askClear') { saveHist([]); render(); }
      });
      el.addEventListener('change', (e) => { if (e.target.id === 'askCtx') localStorage.setItem('mt.askCtx', e.target.checked ? '1' : '0'); });
      el.addEventListener('submit', (e) => { e.preventDefault(); const ta = el.querySelector('#askQ'); send(ta.value); });
      el.addEventListener('keydown', (e) => { if (e.target.id === 'askQ' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(e.target.value); } });
      render();
    },
    render,
  };
})();
