'use strict';

/**
 * Translations live in public/i18n/<code>.json (one file per language). The browser app and the
 * server read the same files. This module loads them once at start-up and offers small helpers.
 * Nothing is written to disk and no user input is involved.
 */

const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'public', 'i18n');
const DEFAULT_LANG = 'de';
const DATA = {};
fs.readdirSync(DIR).forEach((f) => {
  if (!/^[a-z]{2}\.json$/.test(f)) return;
  DATA[f.slice(0, 2)] = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
});
const LANGS = Object.keys(DATA);

function normalizeLang(x) {
  return typeof x === 'string' && Object.prototype.hasOwnProperty.call(DATA, x) ? x : DEFAULT_LANG;
}
const get = (lang) => DATA[normalizeLang(lang)];

/** "Hello {name}" + { name: 'x' } -> "Hello x" */
function fmt(tpl, params) {
  return String(tpl).replace(/\{(\w+)\}/g, (m, k) => (params && Object.prototype.hasOwnProperty.call(params, k) ? String(params[k]) : m));
}

const RULES = {};
/** Picks the right plural form ({ one, few, many, other ... }) for a count in this language. */
function plural(lang, forms, n) {
  const code = normalizeLang(lang);
  if (!RULES[code]) RULES[code] = new Intl.PluralRules(code);
  const cat = RULES[code].select(n);
  return forms[cat] !== undefined ? forms[cat] : forms.other;
}

function num(n, lang) {
  return String(n).replace('.', get(lang).meta.decimal);
}

function applyPattern(pattern, y, m, d) {
  return pattern.replace('YYYY', y).replace('MM', m).replace('DD', d);
}
function fmtDate(iso, lang) {
  const [y, m, d] = iso.split('-');
  return applyPattern(get(lang).meta.date, y, m, d);
}
function shortDate(iso, lang) {
  const [y, m, d] = iso.split('-');
  return applyPattern(get(lang).meta.short, y, m, d);
}

// Lower-cased text of a food in ALL languages, so a free-text allergy or dislike typed in any
// language still matches (used only for matching, never shown).
function allNames(section, id, extra) {
  return (LANGS.map((l) => {
    const e = DATA[l].food[section][id];
    return typeof e === 'string' ? e : e && e.name;
  }).join(' ') + ' ' + (extra || '')).toLowerCase();
}

module.exports = { LANGS, DEFAULT_LANG, normalizeLang, get, fmt, plural, num, fmtDate, shortDate, allNames };
