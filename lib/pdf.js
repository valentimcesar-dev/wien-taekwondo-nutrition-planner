'use strict';

const PDFDocument = require('pdfkit');
const I18N = require('./i18n');
const { CLUB_NAME } = require('./config');

const DARK = '#1f2937';
const ACCENT = '#b91c1c';
const LIGHT = '#f3f4f6';
const MID = '#6b7280';
const M = 40; // page margin
const DOMAIN = 'wientaekwondo.com';
const FONT_DIR = require('path').join(__dirname, 'fonts');
const LOGO_PATH = require('path').join(__dirname, 'wtc-logo-pdf.jpg');

function seasonOf(isoDate) {
  const m = Number(isoDate.slice(5, 7));
  if (m === 12 || m <= 2) return 'winter';
  if (m <= 5) return 'spring';
  if (m <= 8) return 'summer';
  return 'autumn';
}

const fmtDate = (iso, lang) => I18N.fmtDate(iso, lang);
const shortDate = (iso, lang) => I18N.shortDate(iso, lang);
function weekdayIndex(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
function addDaysIso(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function generatePdf(result, out, todayIso) {
  const v = result.input;
  const lang = v.lang;
  const t = I18N.get(lang).pdf;
  const num = (n) => I18N.num(n, lang);
  const daysText = (n) => (n === 0 ? t.inDays0 : I18N.fmt(I18N.plural(lang, t.inDays, n), { n }));
  const doc = new PDFDocument({
    size: 'A4',
    margin: M,
    info: { Title: `${CLUB_NAME} – ${t.title}`, Author: CLUB_NAME, Creator: CLUB_NAME },
  });
  // Liberation Sans (Arial-compatible, SIL Open Font License): covers Latin, Greek and Cyrillic, so every EU language renders
  doc.registerFont('Sans', require('path').join(FONT_DIR, 'LiberationSans-Regular.ttf'));
  doc.registerFont('Sans-Bold', require('path').join(FONT_DIR, 'LiberationSans-Bold.ttf'));
  doc.registerFont('Sans-Italic', require('path').join(FONT_DIR, 'LiberationSans-Italic.ttf'));
  doc.pipe(out);

  const W = () => doc.page.width - 2 * M;
  const bottom = () => doc.page.height - M - 20;
  // Every page is explicitly A4
  const newPage = (layout) => doc.addPage({ size: 'A4', layout: layout || 'portrait', margin: M });
  let pageNo = 1;
  const footer = () => {
    const sx = doc.x, sy = doc.y, mb = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // allow drawing inside the bottom margin without starting a new page
    doc.font('Sans').fontSize(8).fillColor(MID)
      .text(`${DOMAIN}  ·  ${t.pageWord} ${pageNo}`, M, doc.page.height - 30, { width: doc.page.width - 2 * M, align: 'right', lineBreak: false });
    doc.page.margins.bottom = mb;
    doc.x = sx; doc.y = sy;
  };
  doc.on('pageAdded', () => { pageNo += 1; footer(); });
  const ensure = (h) => {
    if (doc.y + h > bottom()) newPage(doc.page.width > doc.page.height ? 'landscape' : 'portrait');
  };
  const heading = (txt, size = 13) => {
    ensure(40);
    doc.moveDown(0.6);
    doc.font('Sans-Bold').fontSize(size).fillColor(DARK).text(txt, M, doc.y, { width: W() });
    doc.moveDown(0.3);
  };
  const body = (txt, opts = {}) => {
    doc.font('Sans').fontSize(opts.size || 9.5).fillColor(opts.color || DARK).text(txt, M, doc.y, { width: W(), ...opts.extra });
  };
  const bullets = (arr, size = 9.5) => {
    doc.font('Sans').fontSize(size).fillColor(DARK);
    for (const b of arr) {
      const h = doc.heightOfString(b, { width: W() - 14 });
      ensure(h + 4);
      const y = doc.y;
      doc.text('•', M, y, { width: 10 });
      doc.text(b, M + 14, y, { width: W() - 14 });
      doc.moveDown(0.15);
    }
  };
  const banner = () => {
    doc.rect(0, 0, doc.page.width, 64).fill(DARK);
    doc.rect(0, 64, doc.page.width, 4).fill(ACCENT);
    doc.image(LOGO_PATH, M, 6, { height: 54 });
    doc.font('Sans-Bold').fontSize(18).fillColor('#ffffff').text(CLUB_NAME, M + 66, 16, { width: doc.page.width - 2 * M - 66 });
    doc.font('Sans').fontSize(10).fillColor('#e5e7eb').text(t.subtitle, M + 66, 40, { width: doc.page.width - 2 * M - 66 });
    doc.font('Sans-Bold').fontSize(10).fillColor('#ffffff').text(DOMAIN, M, 40, { width: doc.page.width - 2 * M, align: 'right', link: `https://${DOMAIN}` });
    doc.y = 84;
  };

  /* ---------- Page 1: summary + how it works ---------- */
  banner();
  footer();
  doc.font('Sans-Bold').fontSize(20).fillColor(DARK).text(t.title, M, doc.y, { width: W() });
  doc.moveDown(0.5);

  const a = result.assessment;
  const allergyNames = v.allergens.map((k) => I18N.get(lang).food.allergens[k]).concat(v.otherAllergy);
  const rows = [
    [t.competition, `${fmtDate(v.date, lang)} (${daysText(a.daysLeft)})`],
    [t.weightToday, `${num(v.currentKg)} kg`],
    [t.targetWeight, `${num(v.targetKg)} kg`],
    [t.diet, t.dietNames[v.diet] + (v.ageGroup === 'teen' ? `, ${t.teenLabel}` : `, ${t.adult}`)],
    [t.allergies, allergyNames.length ? allergyNames.join(', ') : t.none],
  ];
  const tr = a.training;
  const trainingTxt = tr.categories.filter((c) => c.hours > 0)
    .map((c) => `${t.trainingCats[c.key]}: ${num(c.hours)} ${t.hoursShort} (${t.effortShort} ${c.rpe}/10)`).join('; ');
  rows.push([t.trainingRow, trainingTxt || t.none]);
  rows.push([t.loadRow, t.tiers[tr.tier]]);
  if (tr.tier !== 'none') rows.push([t.trainingDaysRow, String(v.trainingDays)]);
  rows.push([t.weighInRow, t.weighIn[v.weighIn]]);
  if (v.cycle) rows.push([t.cycleRow, I18N.fmt(I18N.plural(lang, t.cycleRowText, v.cycle.length), { date: fmtDate(v.cycle.lastStart, lang), len: v.cycle.length })]);
  if (a.lossKg > 0) rows.push([t.rateRow, (tr.extraWeeklyPct > 0 ? I18N.fmt(t.rateExtra, { max: num(a.weekly.maxKg), base: num(a.weekly.baseKg) }) : I18N.fmt(t.rate, { max: num(a.weekly.maxKg) }))]);
  if (v.lactose) rows.push([t.lactose, '–']);
  rows.push([t.dislikes, v.dislikes.length ? v.dislikes.join(', ') : t.none]);

  const boxTop = doc.y;
  const labelW = 150;
  let rowY = boxTop + 8;
  // Row height = taller of label and value, so long labels in some languages wrap without overlapping
  const rowHeights = rows.map(([label, val]) => {
    doc.font('Sans').fontSize(9.5);
    const hv = doc.heightOfString(val, { width: W() - labelW - 20 });
    doc.font('Sans-Bold').fontSize(9.5);
    const hl = doc.heightOfString(label, { width: labelW - 8 });
    return Math.max(14, Math.max(hv, hl) + 4);
  });
  const boxH = rowHeights.reduce((s, h) => s + h, 0) + 16;
  doc.roundedRect(M, boxTop, W(), boxH, 6).fill(LIGHT);
  rows.forEach(([label, val], i) => {
    doc.font('Sans-Bold').fontSize(9.5).fillColor(MID).text(label, M + 10, rowY, { width: labelW - 8 });
    doc.font('Sans').fontSize(9.5).fillColor(DARK).text(val, M + 10 + labelW, rowY, { width: W() - labelW - 20 });
    rowY += rowHeights[i];
  });
  doc.y = boxTop + boxH + 6;

  (result.warnings || []).forEach((w) => {
    doc.font('Sans-Bold').fontSize(9.5);
    const h = doc.heightOfString(w.text, { width: W() - 20 }) + 14;
    ensure(h + 6);
    const wy = doc.y + 4;
    doc.roundedRect(M, wy, W(), h, 5).fill('#fef3c7');
    doc.font('Sans-Bold').fontSize(9.5).fillColor('#92400e').text(w.text, M + 10, wy + 7, { width: W() - 20 });
    doc.y = wy + h + 2;
  });

  heading(t.howTitle);
  bullets(t.how);

  if (tr.tier !== 'none') {
    heading(t.trainingTitle);
    bullets(t.trainingTexts[tr.tier]);
    if (a.lossKg > 0 && tr.extraWeeklyPct > 0) { doc.moveDown(0.2); body(t.trainingPace); }
    doc.moveDown(0.3);
    body(t.trainingWarn, { color: MID, size: 8.5 });
  }

  if (v.sex === 'female') {
    heading(t.cycleTitle);
    bullets(t.cycleGeneral);
    if (v.cycle) { doc.moveDown(0.2); bullets(t.cycleActive); }
  }

  heading(t.notRecommendedTitle);
  body(t.notRecommended);

  if (v.ageGroup === 'teen') {
    heading(t.teenTitle);
    body(t.teen);
  }

  heading(t.seasonTitle);
  body(t.season[seasonOf(todayIso)]);
  body(t.seasonNote, { color: MID, size: 8.5 });

  if (result.plan.limitedChoice) {
    doc.moveDown(0.5);
    body(t.limited, { color: MID, size: 8.5 });
  }

  /* ---------- Daily plan (example day) ---------- */
  newPage('portrait');
  doc.font('Sans-Bold').fontSize(16).fillColor(DARK).text(t.dayPlan, M, M, { width: W() });
  doc.moveDown(0.5);
  const day1 = result.plan.days[0];
  result.plan.slots.forEach((slot) => {
    const dish = day1[slot.key];
    const itemsH = dish ? dish.items.length * 13 + 14 + (dish.allergens.length ? 14 : 0) : 30;
    ensure(26 + itemsH);
    const y = doc.y;
    doc.rect(M, y, W(), 18).fill(DARK);
    doc.font('Sans-Bold').fontSize(10).fillColor('#ffffff').text(slot.label, M + 8, y + 4, { width: W() - 16 });
    doc.y = y + 24;
    if (!dish) {
      body(t.missing, { color: MID });
    } else {
      doc.font('Sans-Bold').fontSize(10.5).fillColor(ACCENT).text(dish.name, M, doc.y, { width: W() });
      doc.moveDown(0.2);
      dish.items.forEach((it) => {
        const yy = doc.y;
        doc.font('Sans').fontSize(9.5).fillColor(DARK).text('•', M + 4, yy, { width: 10 });
        doc.text(`${it.amount}  ${it.name}`, M + 18, yy, { width: W() - 18 });
      });
      if (dish.allergens.length) {
        doc.moveDown(0.15);
        doc.font('Sans-Italic').fontSize(8.5).fillColor(MID).text(`${t.contains} ${dish.allergens.join(', ')}`, M + 4, doc.y, { width: W() - 4 });
      }
    }
    doc.moveDown(0.8);
  });

  /* ---------- Weekly plans (landscape): one page per week until the competition ---------- */
  const weeksList = result.plan.weeks;
  const dayW = 80;
  const nSlots = result.plan.slots.length;
  let colW = 0;
  const pad = 5;
  const cell = (txt, x, yy, w, h, opts) => {
    if (opts.fill) doc.rect(x, yy, w, h).fill(opts.fill);
    doc.rect(x, yy, w, h).lineWidth(0.5).strokeColor('#d1d5db').stroke();
    doc.font(opts.bold ? 'Sans-Bold' : 'Sans').fontSize(opts.size || 8.5).fillColor(opts.color || DARK).text(txt, x + pad, yy + pad, { width: w - 2 * pad });
  };
  const rowH = (texts, bold) => {
    doc.font(bold ? 'Sans-Bold' : 'Sans').fontSize(8.5);
    return Math.max(...texts.map((tx) => doc.heightOfString(tx, { width: colW - 2 * pad }))) + 2 * pad;
  };
  const shortLabels = result.plan.slots.map((s) => t.slotsShort[s.key]);
  weeksList.forEach((wk, wi) => {
    newPage('landscape');
    colW = (W() - dayW) / nSlots; // measured on the landscape page
    doc.font('Sans-Bold').fontSize(15).fillColor(DARK)
      .text(I18N.fmt(t.weekTitle, { k: wi + 1, n: weeksList.length, from: fmtDate(wk.start, lang), to: fmtDate(wk.end, lang) }), M, M, { width: W() });
    let y = doc.y + 8;
    const headH = rowH(shortLabels, true);
    cell('', M, y, dayW, headH, { fill: DARK });
    shortLabels.forEach((sl, i) => cell(sl, M + dayW + i * colW, y, colW, headH, { fill: DARK, bold: true, color: '#ffffff' }));
    y += headH;
    wk.days.forEach((d, di) => {
      const cd = wk.cycleDays ? wk.cycleDays[di] : null;
      const cycleLines = cd ? [cd.period ? t.cyclePeriodShort : null, cd.water ? t.cycleWaterShort : null].filter(Boolean) : [];
      const texts = result.plan.slots.map((sl) => {
        if (!d[sl.key]) return sl.key === 'training' ? t.restCell : '–';
        return d[sl.key].name + (cd && cd.period && d[sl.key].iron ? ' (Fe)' : '');
      });
      const date = addDaysIso(wk.start, di);
      const mark = (wk.trainingDays ? `\n${wk.trainingDays[di] ? t.trainShort : t.restShort}` : '') + cycleLines.map((l) => `\n${l}`).join('');
      const dayText = `${I18N.get(lang).weekdays[weekdayIndex(date)]} ${shortDate(date, lang)}${mark}`;
      doc.font('Sans-Bold').fontSize(8.5);
      const dayH = doc.heightOfString(dayText, { width: dayW - 2 * pad }) + 2 * pad;
      const minH = wk.trainingDays ? 32 : 0;
      const h = Math.max(rowH(texts, false), dayH, minH);
      const fill = di % 2 ? '#ffffff' : LIGHT;
      cell(dayText, M, y, dayW, h, { fill, bold: true });
      texts.forEach((tx, i) => cell(tx, M + dayW + i * colW, y, colW, h, { fill }));
      y += h;
    });
    doc.y = y + 10;
  });

  /* ---------- Weekly checkpoints ---------- */
  if (result.checkpoints && result.checkpoints.length) {
    heading(t.checkTitle, 12);
    body(t.checkIntro, { size: 9 });
    doc.moveDown(0.4);
    const cw = [140, 120, 120];
    const rowsC = [t.checkCols].concat(result.checkpoints.map((c) => [fmtDate(c.date, lang), `${num(c.plannedKg)} kg`, `${num(c.notBelowKg)} kg`]));
    rowsC.forEach((r, i) => {
      ensure(18);
      const ry = doc.y;
      let rx = M;
      r.forEach((txt, j) => {
        cell(txt, rx, ry, cw[j], 16, i === 0 ? { fill: DARK, bold: true, color: '#ffffff' } : { fill: i % 2 ? '#ffffff' : LIGHT });
        rx += cw[j];
      });
      doc.y = ry + 16;
    });
  }

  /* ---------- Countdown (portrait A4) ---------- */
  newPage('portrait');
  if (a.fightWeek) {
    doc.moveDown(0.5);
    body(result.warnings.find((w) => w.code === 'taper') ? result.warnings.find((w) => w.code === 'taper').text : '', { size: 9 });
  }
  if (result.countdown && result.countdown.length) {
    heading(t.countTitle, 14);
    body(t.countIntro, { size: 9.5 });
    doc.moveDown(0.4);
    result.countdown.forEach((c) => {
      const txt = t.countTexts[c.key];
      const hh = doc.heightOfString(txt, { width: W() - 16 }) + 30;
      ensure(hh + 6);
      const cy = doc.y;
      doc.rect(M, cy, W(), 18).fill(DARK);
      doc.font('Sans-Bold').fontSize(10).fillColor('#ffffff').text(`${fmtDate(c.date, lang)} – ${t.countNames[c.key]}`, M + 8, cy + 4, { width: W() - 16 });
      doc.font('Sans').fontSize(9.5).fillColor(DARK).text(txt, M + 8, cy + 24, { width: W() - 16 });
      doc.y = cy + hh + 4;
    });
  }

  /* ---------- Notes ---------- */
  heading(t.importantTitle, 12);
  bullets(t.important, 9);

  doc.end();
}

module.exports = { generatePdf };
