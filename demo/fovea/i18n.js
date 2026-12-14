/*
 * Fovea interface translations (v1.12).
 *
 * The interface is written in English. Each language is a dictionary from the
 * English text to its translation (i18n-<code>.js files register themselves
 * on FoveaI18n.LOCALES). Text with changing parts uses {name} placeholders:
 * "Transcript saved ({count} lines)". A placeholder that holds words (not a
 * number) is translated too, so "Automatic · " inside a status line follows
 * the language. Anything without a translation stays in English, so a
 * missing entry can never break the interface.
 *
 * Pure functions apart from localizeTree, which walks a DOM tree. Exposes
 * globalThis.FoveaI18n; under Node it is also module.exports.
 */
(function (root) {
  'use strict';

  const LOCALES = (root.FoveaI18n && root.FoveaI18n.LOCALES) || {};
  const SUPPORTED = ['en', 'es', 'fr'];
  const compiled = new Map(); // locale -> [{ regex, names, value }]
  // Placeholders with these names only ever hold a number ("12", "4.5", "1,000").
  const NUMERIC = new Set(['n', 'ms', 'wpm', 'count']);

  /** 'auto' follows the browser's language; otherwise the chosen one (falls back to English). */
  function resolve(preference, browserLanguage) {
    const pick = (code) => {
      const base = String(code || '').toLowerCase().split(/[-_]/)[0];
      return SUPPORTED.includes(base) && (base === 'en' || LOCALES[base]) ? base : '';
    };
    if (preference && preference !== 'auto') return pick(preference) || 'en';
    return pick(browserLanguage) || 'en';
  }

  function escapeRegex(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function patternsFor(locale) {
    if (compiled.has(locale)) return compiled.get(locale);
    const dict = LOCALES[locale] || {};
    const list = [];
    for (const [key, value] of Object.entries(dict)) {
      if (!/\{[a-zA-Z]+\}/.test(key)) continue;
      const names = [];
      const source = key.split(/(\{[a-zA-Z]+\})/).map((part) => {
        const match = /^\{([a-zA-Z]+)\}$/.exec(part);
        if (!match) return escapeRegex(part);
        names.push(match[1]);
        return NUMERIC.has(match[1]) ? '([\\d.,]+)' : '([\\s\\S]*?)';
      }).join('');
      list.push({ regex: new RegExp(`^${source}$`), names, value });
    }
    // Longer keys first, so the most specific pattern wins.
    list.sort((a, b) => b.regex.source.length - a.regex.source.length);
    compiled.set(locale, list);
    return list;
  }

  function fill(template, vars) {
    return String(template).replace(/\{([a-zA-Z]+)\}/g, (whole, name) => (
      vars && Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole
    ));
  }

  /**
   * Translate a fragment, keeping its surrounding spaces and separators. A
   * fragment made of parts joined by " · " is translated part by part.
   */
  function translateFragment(locale, text, depth) {
    const value = String(text);
    if (value.includes(' · ')) return value.split(/( · )/).map((part) => (part === ' · ' ? part : translateFragment(locale, part, depth))).join('');
    const match = /^([\s·,:;()–-]*)([\s\S]*?)([\s·,:;()–-]*)$/.exec(value);
    if (!match || !match[2] || /^[\d\s.,%~+-]+$/.test(match[2])) return value;
    return match[1] + lookup(locale, match[2], depth + 1) + match[3];
  }

  function lookup(locale, text, depth = 0) {
    const dict = LOCALES[locale];
    if (!dict || depth > 3) return text;
    if (Object.prototype.hasOwnProperty.call(dict, text)) return dict[text];
    for (const { regex, names, value } of patternsFor(locale)) {
      const match = regex.exec(text);
      if (!match) continue;
      const vars = {};
      names.forEach((name, i) => { vars[name] = translateFragment(locale, match[i + 1], depth); });
      return fill(value, vars);
    }
    return text;
  }

  /**
   * Translate English text. vars fill {name} placeholders after translation.
   * Returns the English text (with vars filled) when there is no translation.
   */
  function translate(locale, text, vars) {
    const english = String(text === undefined || text === null ? '' : text);
    if (!locale || locale === 'en' || !LOCALES[locale]) return vars ? fill(english, vars) : english;
    const key = english.replace(/\s+/g, ' ').trim();
    if (!key) return english;
    const dict = LOCALES[locale];
    const englishOut = vars ? fill(key, vars) : key;
    const out = vars && Object.prototype.hasOwnProperty.call(dict, key)
      ? fill(dict[key], vars)
      : lookup(locale, englishOut);
    if (out === englishOut) return vars ? fill(english, vars) : english;
    // Keep the original's leading and trailing spaces (text next to a checkbox).
    const lead = /^\s*/.exec(english)[0];
    const trail = /\s*$/.exec(english)[0];
    return lead + out + trail;
  }

  const ATTRIBUTES = ['aria-label', 'title', 'label', 'placeholder', 'aria-valuetext'];

  /** Translate every text node and labelling attribute under root (a shadow root or element). */
  function localizeTree(rootNode, locale) {
    if (!rootNode || !locale || locale === 'en' || !LOCALES[locale]) return 0;
    let changed = 0;
    const doc = rootNode.ownerDocument || rootNode;
    const walker = doc.createTreeWalker(rootNode, 4 /* NodeFilter.SHOW_TEXT */);
    let node = walker.nextNode();
    while (node) {
      const parent = node.parentNode;
      const tag = parent && parent.nodeName ? parent.nodeName.toLowerCase() : '';
      if (tag !== 'style' && tag !== 'script' && /[A-Za-z]{2}/.test(node.nodeValue)) {
        const next = translate(locale, node.nodeValue);
        if (next !== node.nodeValue) { node.nodeValue = next; changed += 1; }
      }
      node = walker.nextNode();
    }
    const elements = rootNode.querySelectorAll ? rootNode.querySelectorAll('*') : [];
    for (const element of elements) {
      for (const name of ATTRIBUTES) {
        const value = element.getAttribute(name);
        if (!value || !/[A-Za-z]{2}/.test(value)) continue;
        const next = translate(locale, value);
        if (next !== value) { element.setAttribute(name, next); changed += 1; }
      }
    }
    return changed;
  }

  const api = { LOCALES, SUPPORTED, resolve, translate, localizeTree };
  root.FoveaI18n = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
