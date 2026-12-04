// Relais Cloudflare Worker pour l'onglet « 💬 Questions » : garde la clé Gemini secrète (variable GEMINI_KEY du Worker).
// Le site envoie { system, messages:[{role:'user'|'assistant', content}] } et reçoit { text } ou { error }.
const ORIGINS = ['https://mickaelplumard-design.github.io', 'http://localhost:8080', 'http://localhost:8081'];
const MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const cors = { 'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0], 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST' || !ORIGINS.includes(origin)) return json({ error: 'Accès refusé' }, 403);
    let body; try { body = await req.json(); } catch (e) { return json({ error: 'Requête invalide' }, 400); }
    const msgs = (body.messages || []).slice(-20).map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content || '').slice(0, 8000) }] }));
    if (!msgs.length) return json({ error: 'Question vide' }, 400);
    let r, d;
    for (const model of MODELS) { // modèle suivant si le précédent est saturé ou en erreur
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: String(body.system || '').slice(0, 4000) }] }, contents: msgs, generationConfig: { maxOutputTokens: 2000 } }),
      });
      d = await r.json().catch(() => ({}));
      if (r.ok) break;
    }
    // Gemini saturé ou en erreur : on se rabat sur ChatGPT si la clé CHATGPT_Key existe (payant à l'usage).
    if (!r.ok && env.CHATGPT_Key) {
      const o = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.CHATGPT_Key },
        body: JSON.stringify({ model: 'gpt-5-mini', max_completion_tokens: 4000, messages: [{ role: 'system', content: String(body.system || '').slice(0, 4000) }, ...msgs.map((m) => ({ role: m.role === 'model' ? 'assistant' : 'user', content: m.parts[0].text }))] }),
      });
      const od = await o.json().catch(() => ({}));
      if (o.ok) return json({ text: (od.choices && od.choices[0] && od.choices[0].message && od.choices[0].message.content) || '(pas de réponse)' });
      return json({ error: 'Gemini : ' + ((d.error && d.error.message) || r.status) + ' / ChatGPT : ' + ((od.error && od.error.message) || o.status) }, 502);
    }
    if (!r.ok) return json({ error: (d.error && d.error.message) || 'Erreur Gemini ' + r.status }, r.status === 429 ? 429 : 502);
    const text = ((d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || []).map((p) => p.text || '').join('');
    return json({ text: text || '(pas de réponse)' });
  },
};
