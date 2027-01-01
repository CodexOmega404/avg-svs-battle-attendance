/* The page's languages. English is in the code itself: T`Saved: ${x}` shows that text, or its translation from lang/<code>.json,
   where the key is the English text with {0}, {1} for the parts that change. A missing translation shows the English.
   K`...` only marks a text that is translated later, by T(text).
   P(n)`{0} player|{0} players` is a text with a number: one form for 1, one for the rest. {0} is the number, P(n, x) gives {1}. Its translation has the
   forms that the language needs, with | between them: one, two (for 1, and the rest) or, in Arabic, six (0, 1, 2, few, many, other).
   tools/check_languages.js finds every T, K and P, and what the Sheet can answer. */
(function () {
  'use strict';
  let words = {};
  let code = 'en';
  let spoken = 'en'; // the language that `words` holds: another one than `code` while that one is still loading
  const LOCALES = { en: 'en-US', zh: 'zh-CN', pt: 'pt-BR', ar: 'ar-u-nu-latn-ca-gregory', ru: 'ru-RU' };
  const KINDS = ['zero', 'one', 'two', 'few', 'many', 'other'];
  const loaded = {};
  const fill = (text, parts) => text.replace(/\{(\d)\}/g, (all, i) => parts[i]);
  function T(text, ...parts) {
    const key = Array.isArray(text) ? text.reduce((all, piece, i) => `${all}{${i - 1}}${piece}`) : text;
    return fill(words[key] || key, parts);
  }
  const K = strings => strings[0];
  const P = (n, ...parts) => ([key]) => {
    const forms = (words[key] || key).split('|');
    const kind = new Intl.PluralRules(words[key] ? spoken : 'en').select(n);
    const pick = forms.length === KINDS.length ? forms[KINDS.indexOf(kind)]
      : forms.length === 3 ? forms[kind === 'one' ? 0 : kind === 'few' ? 1 : 2]
      : kind === 'one' ? forms[0] : forms[forms.length - 1];
    return fill(pick, [n, ...parts]);
  };
  /* A date such as 2027-01-02, as people write it: Jan 2, 2027 */
  const dated = text => text.replace(/\b20\d\d-\d\d-\d\d\b(?!T)/g, d => { const at = new Date(`${d}T12:00:00Z`); return isNaN(at) ? d : at.toLocaleDateString(LOCALES[code] || code, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); });
  /* What the Sheet answers is English. Texts with changing parts are recognized by the words around them. */
  function say(said) {
    const text = dated(String(said)).replace(/\bMaster Admin\b/g, 'Super Admin'); // a script from before 34.11.0 still says Master Admin
    if (words[text]) return words[text];
    for (const key of Object.keys(words)) {
      const around = key.split(/\{\d\}/);
      if (around.length < 2 || key.includes('|') || around.join('').length < 12) continue;
      const hit = text.match(new RegExp(`^${around.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`));
      if (hit) return fill(words[key], hit.slice(1).map(t => words[t] || t));
    }
    return text;
  }
  /* Runs something with the English texts, for what is copied: the state's Google Sheet is in English */
  function english(job) {
    const now = [words, code];
    words = {};
    code = 'en';
    try { return job(); } finally { [words, code] = now; }
  }
  /* False when another language was chosen meanwhile */
  async function use(next) {
    code = next;
    if (next !== 'en' && !loaded[next]) {
      try {
        const res = await fetch(`lang/${next}.json?v=${document.documentElement.dataset.words}`);
        if (!res.ok) throw new Error(res.status);
        loaded[next] = await res.json();
      } catch (e) { console.error(e); }
    }
    if (code !== next) return false;
    words = loaded[next] || {};
    spoken = next;
    return true;
  }
  window.I18N = { T, K, P, say, dated, english, use, locale: () => LOCALES[code] || code };
}());
