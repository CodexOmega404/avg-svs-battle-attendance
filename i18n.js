/* The page's languages. English is in the code itself: T`Saved: ${x}` shows that text, or its translation from lang/<code>.json,
   where the key is the English text with {0}, {1} for the parts that change. A missing translation shows the English.
   K`...` only marks a text that is translated later, by T(text). tools/check_languages.js finds every T and K. */
(function () {
  'use strict';
  let words = {};
  let code = 'en';
  const LOCALES = { en: 'en-GB', zh: 'zh-CN', pt: 'pt-BR', ar: 'ar-u-nu-latn-ca-gregory' };
  const loaded = {};
  const fill = (text, parts) => text.replace(/\{(\d)\}/g, (all, i) => parts[i]);
  function T(text, ...parts) {
    const key = Array.isArray(text) ? text.reduce((all, piece, i) => `${all}{${i - 1}}${piece}`) : text;
    return fill(words[key] || key, parts);
  }
  const K = strings => strings[0];
  /* What the Sheet answers is English. Texts with a changing part are recognized by the words around it. */
  function say(text) {
    if (words[text]) return words[text];
    for (const key of Object.keys(words)) {
      if (!key.includes('{0}')) continue;
      const [before, after] = key.split('{0}');
      if (before.length > 8 && text.startsWith(before) && text.endsWith(after)) return fill(words[key], [text.slice(before.length, text.length - after.length)]);
    }
    return text;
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
    return true;
  }
  window.I18N = { T, K, say, use, locale: () => LOCALES[code] || code };
}());
