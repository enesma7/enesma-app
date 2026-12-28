/* Email-campaign rules shared by the demo server, the tests, and Apps Script.
   No network. Dates are YYYY-MM-DD in America/Los_Angeles. */
(function (root) {
  'use strict';
  var FLOATS = {
    easter: 'Easter',
    mothers: "Mother's Day",
    memorial: 'Memorial Day',
    fathers: "Father's Day",
    labor: 'Labor Day',
    thanksgiving: 'Thanksgiving'
  };

  function pad(n) { n = String(n); return n.length < 2 ? '0' + n : n; }
  function ymd(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }
  function parts(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }
  function weekday(y, m, d) { return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay(); }
  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0, 12)).getUTCDate(); }
  function addDays(s, n) {
    var p = parts(s); if (!p) return '';
    var dt = new Date(Date.UTC(p.y, p.m - 1, p.d + (n || 0), 12));
    return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  function addMonths(s, n) {
    var p = parts(s); if (!p) return '';
    var m0 = p.m - 1 + (n || 0);
    var y = p.y + Math.floor(m0 / 12);
    var m = (m0 % 12 + 12) % 12 + 1;
    return ymd(y, m, Math.min(p.d, daysInMonth(y, m)));
  }
  function todayPT(now) {
    try { return new Date(now == null ? Date.now() : now).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }); }
    catch (e) { return new Date(now == null ? Date.now() : now).toISOString().slice(0, 10); }
  }
  function nthWeekday(y, month, dow, n) {
    var first = weekday(y, month, 1);
    var day = 1 + ((dow - first + 7) % 7) + (n - 1) * 7;
    return ymd(y, month, day);
  }
  function lastWeekday(y, month, dow) {
    var last = daysInMonth(y, month);
    var day = last - ((weekday(y, month, last) - dow + 7) % 7);
    return ymd(y, month, day);
  }
  /* Anonymous Gregorian computus. Easter 2026 is April 5. */
  function easter(y) {
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    var f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    var h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    var l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    var month = Math.floor((h + l - 7 * m + 114) / 31);
    var day = ((h + l - 7 * m + 114) % 31) + 1;
    return ymd(y, month, day);
  }
  function floatDate(key, y) {
    if (key === 'easter') return easter(y);
    if (key === 'mothers') return nthWeekday(y, 5, 0, 2);
    if (key === 'memorial') return lastWeekday(y, 5, 1);
    if (key === 'fathers') return nthWeekday(y, 6, 0, 3);
    if (key === 'labor') return nthWeekday(y, 9, 1, 1);
    if (key === 'thanksgiving') return nthWeekday(y, 11, 4, 4);
    return '';
  }
  function clampDay(y, m, d) { return ymd(y, m, Math.min(Math.max(d || 1, 1), daysInMonth(y, m))); }
  function occurrenceInYear(step, y) {
    if (!step) return '';
    if (step.whenKind === 'float') return floatDate(step.floatKey, y);
    if (step.whenKind === 'once') return parts(step.onceDate) ? step.onceDate : '';
    if (!step.month || !step.day) return '';
    return clampDay(y, step.month, step.day);
  }
  /* Next date of a yearly step on or after `today`. */
  function nextYearly(step, today) {
    var p = parts(today); if (!p || !step) return '';
    var a = occurrenceInYear(step, p.y);
    if (step.whenKind === 'once') return a && a >= today ? a : '';
    if (a && a >= today) return a;
    return occurrenceInYear(step, p.y + 1);
  }
  function nextFixed(month, day, today) { return nextYearly({ whenKind: 'fixed', month: month, day: day }, today); }
  function nextMonthly(day, today) {
    var p = parts(today); if (!p) return '';
    var here = clampDay(p.y, p.m, day);
    if (here >= today) return here;
    var n = addMonths(ymd(p.y, p.m, 1), 1);
    var q = parts(n);
    return clampDay(q.y, q.m, day);
  }
  function dripDate(step, enrolledYmd, prevSentYmd) {
    var days = Math.max(0, parseInt(step && step.delayDays, 10) || 0);
    if (step && step.anchor === 'previous') return prevSentYmd ? addDays(prevSentYmd, days) : '';
    return enrolledYmd ? addDays(enrolledYmd, days) : '';
  }
  /* A send is due when its date is today or yesterday (one-day grace) and not before enrollment. */
  function inWindow(due, today, enrolled) {
    if (!due || !today || due > today) return false;
    if (enrolled && due < enrolled) return false;
    return due >= addDays(today, -1);
  }

  function normLang(v) {
    var s = String(v == null ? '' : v).trim().toLowerCase();
    if (s === 'es' || s === 'spanish' || s === 'español' || s === 'espanol' || s === 'spa') return 'es';
    return 'en';
  }
  function langLabel(v) { return normLang(v) === 'es' ? 'Spanish' : 'English'; }
  function readLang(src) {
    if (!src) return '';
    if (src.language != null && String(src.language).trim()) return normLang(src.language);
    if (src.primaryLanguage != null && String(src.primaryLanguage).trim()) return normLang(src.primaryLanguage);
    if (src.preferredLanguage != null && String(src.preferredLanguage).trim()) return normLang(src.preferredLanguage);
    if (src.lang != null && String(src.lang).trim()) return normLang(src.lang);
    return '';
  }
  function holidayKey(lang) { return normLang(lang) === 'es' ? 'holidays_es' : 'holidays_en'; }
  function isHolidayKey(k) { return k === 'holidays_en' || k === 'holidays_es'; }

  function stepCopy(step, lang) {
    step = step || {};
    if (normLang(lang) === 'es' && String(step.subjectEs || '').trim()) return { subject: step.subjectEs, body: step.bodyEs || step.body || '' };
    return { subject: step.subject || '', body: step.body || '' };
  }

  /* Holiday pair only. Other campaigns are synced by the caller from the explicit id list.
     backfill: add the matching Holidays campaign when that contact has no row yet.
     isNew / langChanged without an explicit list: move the contact onto the matching Holidays campaign.
     explicit list: trust the checkboxes. A language change that still carries only the old Holidays id is switched. */
  function planHolidays(opts) {
    opts = opts || {};
    var lang = normLang(opts.lang);
    var wantKey = holidayKey(lang);
    var camps = opts.campaigns || [];
    var want = null, other = null, i;
    for (i = 0; i < camps.length; i++) {
      var c = camps[i];
      if (!c || c.deleted || c.status === 'paused' || c.scope === 'template') continue;
      if (c.templateKey === wantKey) want = c;
      else if (isHolidayKey(c.templateKey)) other = c;
    }
    var rows = opts.rows || [];
    function rowFor(c) {
      if (!c) return null;
      for (var j = 0; j < rows.length; j++) if (rows[j].campaignId === c.id) return rows[j];
      return null;
    }
    var activate = [], stop = [];
    function on(c) { if (c && activate.indexOf(c.id) < 0) activate.push(c.id); }
    function off(c) { if (c && stop.indexOf(c.id) < 0) stop.push(c.id); }
    if (opts.backfill) {
      if (want && !rowFor(want)) on(want);
      return { activate: activate, stop: stop };
    }
    if (!opts.explicit) {
      if ((opts.isNew || opts.langChanged) && want) { on(want); off(other); }
      return { activate: activate, stop: stop };
    }
    var ids = opts.campaignIds || [];
    var wantOn = !!(want && ids.indexOf(want.id) >= 0);
    var otherOn = !!(other && ids.indexOf(other.id) >= 0);
    if (opts.langChanged && otherOn && !wantOn) { wantOn = true; otherOn = false; }
    if (want) { if (wantOn) on(want); else off(want); }
    if (other) { if (otherOn) on(other); else off(other); }
    return { activate: activate, stop: stop };
  }

  function fixed(month, day, subject, body, imageUrl, imageAlt) {
    return { whenKind: 'fixed', month: month, day: day, floatKey: '', onceDate: '', delayDays: 0, anchor: 'enroll', dayOfMonth: 1, subject: subject, body: body, subjectEs: '', bodyEs: '', imageUrl: imageUrl || '', imageAlt: imageAlt || '' };
  }
  function floated(key, subject, body) {
    return { whenKind: 'float', month: 0, day: 0, floatKey: key, onceDate: '', delayDays: 0, anchor: 'enroll', dayOfMonth: 1, subject: subject, body: body, subjectEs: '', bodyEs: '', imageUrl: '', imageAlt: '' };
  }
  function drip(days, anchor, subject, body) {
    return { whenKind: '', month: 0, day: 0, floatKey: '', onceDate: '', delayDays: days, anchor: anchor, dayOfMonth: 1, subject: subject, body: body, subjectEs: '', bodyEs: '', imageUrl: '', imageAlt: '' };
  }
  function monthly(day, subject, body) {
    return { whenKind: '', month: 0, day: 0, floatKey: '', onceDate: '', delayDays: 0, anchor: 'enroll', dayOfMonth: day, subject: subject, body: body, subjectEs: '', bodyEs: '', imageUrl: '', imageAlt: '' };
  }
  function httpsUrl(v) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return '';
    if (!/^https:\/\/[^\s]+$/i.test(s) || /["'<>]/.test(s)) return null;
    return s;
  }
  var SEND_CAP = 40;
  function hi(name, line) { return 'Hi {{first_name}},\n\n' + line + '\n\n' + name + '\n{{agent_name}}\nENESMA Realty'; }
  function hola(name, line) { return 'Hola {{first_name}}:\n\n' + line + '\n\n' + name + '\n{{agent_name}}\nENESMA Realty'; }

  /* The only seeded campaigns. Holidays auto-enrolls by primary language. The other six are manual. */
  var CATALOG = [
    { key: 'holidays_en', name: 'Holidays (English)', type: 'holiday', lang: 'en', autoNew: true, requireApproval: true, stopOnReply: false, stopOnClosed: false, steps: [
      fixed(1, 1, 'Happy New Year, {{first_name}}', 'Hi {{first_name}},\n\nWishing you and your loved ones an amazing New Year!\n\nI hope 2027 brings you lots of happiness, health, and wonderful new memories.', 'https://lh3.googleusercontent.com/d/1LUyx7TIwJTx5mnfOHNIwx675AOZVSpRD', 'Happy New Year'),
      fixed(2, 14, 'Happy Valentine’s Day, {{first_name}}', hi('Happy Valentine’s Day', 'Hope your day is a good one. When you want a second opinion on the market, just reply to this note.')),
      floated('easter', 'Happy Easter, {{first_name}}', hi('Happy Easter', 'Wishing you a peaceful Easter. I am glad to be your real estate resource whenever a question comes up.')),
      floated('mothers', 'Happy Mother’s Day, {{first_name}}', hi('Happy Mother’s Day', 'Sending a warm note today. If you are thinking about a home for your family, I would love to help.')),
      floated('memorial', 'Honoring Memorial Day, {{first_name}}', hi('Memorial Day', 'Thinking of you this Memorial Day weekend. If you want a quiet look at homes or home values, I can put that together.')),
      floated('fathers', 'Happy Father’s Day, {{first_name}}', hi('Happy Father’s Day', 'Hope the day treats you well. Reply any time if you want to talk about buying, selling, or what your home is worth.')),
      fixed(7, 4, 'Happy Fourth of July, {{first_name}}', hi('Happy Fourth', 'Wishing you a safe and fun Fourth of July. I am here when you want a clear read on the local market.')),
      floated('labor', 'Happy Labor Day, {{first_name}}', hi('Happy Labor Day', 'Hope you get a real break this weekend. If fall is when you want to move, we can start with a simple plan.')),
      floated('thanksgiving', 'Happy Thanksgiving, {{first_name}}', hi('Happy Thanksgiving', 'Thank you for trusting me with your real estate questions. I am grateful to be a resource for you.')),
      fixed(12, 25, 'Merry Christmas, {{first_name}}', 'Hi {{first_name}},\n\nWishing you and your loved ones an amazing Christmas!\n\nI hope your day is filled with joy, warmth, and time with the people you love.', 'https://lh3.googleusercontent.com/d/1nR4vMNrZHQ5KVV0r5jX32SzkchIh1zk9', 'Merry Christmas')
    ] },
    { key: 'holidays_es', name: 'Holidays (Spanish)', type: 'holiday', lang: 'es', autoNew: true, requireApproval: true, stopOnReply: false, stopOnClosed: false, steps: [
      fixed(1, 1, 'Feliz Año Nuevo, {{first_name}}', 'Hola {{first_name}},\n\n¡Te deseo un Año Nuevo increíble a ti y a tus seres queridos!\n\nEspero que 2027 te traiga mucha alegría, salud y nuevos momentos inolvidables.', 'https://lh3.googleusercontent.com/d/1LUyx7TIwJTx5mnfOHNIwx675AOZVSpRD', 'Feliz Año Nuevo'),
      fixed(2, 14, 'Feliz Día de San Valentín, {{first_name}}', hola('Feliz Día de San Valentín', 'Espero que pase un día muy agradable. Si quiere una opinión del mercado, solo responda a esta nota.')),
      floated('easter', 'Felices Pascuas, {{first_name}}', hola('Felices Pascuas', 'Le deseo una Pascua en paz. Cuento con usted para cualquier pregunta de bienes raíces.')),
      floated('mothers', 'Feliz Día de las Madres, {{first_name}}', hola('Feliz Día de las Madres', 'Un saludo cariñoso en este día. Si busca un hogar para su familia, con gusto le oriento.')),
      floated('memorial', 'Feliz Día de los Caídos, {{first_name}}', hola('Día de los Caídos', 'Le saludo en este fin de semana. Si quiere ver casas o saber cuánto vale su hogar, lo preparo con calma.')),
      floated('fathers', 'Feliz Día del Padre, {{first_name}}', hola('Feliz Día del Padre', 'Espero que pase un buen día. Responda cuando quiera hablar de comprar, vender o el valor de su casa.')),
      fixed(7, 4, 'Feliz 4 de julio, {{first_name}}', hola('Feliz 4 de julio', 'Le deseo un 4 de julio seguro y alegre. Estoy para darle una lectura clara del mercado local.')),
      floated('labor', 'Feliz Día del Trabajo, {{first_name}}', hola('Feliz Día del Trabajo', 'Espero que descanse de verdad este fin de semana. Si el otoño es su momento para mudarse, armamos un plan sencillo.')),
      floated('thanksgiving', 'Feliz Día de Acción de Gracias, {{first_name}}', hola('Feliz Día de Acción de Gracias', 'Gracias por confiar en mí para sus preguntas de bienes raíces. Me alegra ser un recurso para usted.')),
      fixed(12, 25, 'Feliz Navidad, {{first_name}}', 'Hola {{first_name}},\n\n¡Te deseo una Navidad increíble a ti y a tus seres queridos!\n\nEspero que tu día esté lleno de alegría, paz y momentos con las personas que más quieres.', 'https://lh3.googleusercontent.com/d/1nR4vMNrZHQ5KVV0r5jX32SzkchIh1zk9', 'Feliz Navidad')
    ] },
    { key: 'open_houses_en', name: 'Open Houses (English)', type: 'drip', lang: 'en', autoNew: false, requireApproval: false, stopOnReply: false, stopOnClosed: false, steps: [
      drip(0, 'enroll', 'Open houses near you, {{first_name}}', hi('Open houses', 'I host open houses and would like you to have the details first. Reply with the areas you care about and I will send the next ones that fit.')),
      drip(3, 'previous', 'A quick open-house reminder, {{first_name}}', hi('Reminder', 'A short reminder that I am still lining up open houses. Tell me the day that works and I will save you a spot.')),
      drip(4, 'previous', 'After the open house, {{first_name}}', hi('Following up', 'Thank you for keeping an eye on open houses with me. If one of the homes stood out, reply and I will send the details and what is nearby.'))
    ] },
    { key: 'open_houses_es', name: 'Open Houses (Spanish)', type: 'drip', lang: 'es', autoNew: false, requireApproval: false, stopOnReply: false, stopOnClosed: false, steps: [
      drip(0, 'enroll', 'Open houses cerca de usted, {{first_name}}', hola('Open houses', 'Voy a tener open houses y quiero que usted tenga los datos primero. Respóndame qué zonas le interesan y le mando los que encajan.')),
      drip(3, 'previous', 'Un recordatorio de open house, {{first_name}}', hola('Recordatorio', 'Le recuerdo que sigo organizando open houses. Dígame qué día le queda bien y le guardo un lugar.')),
      drip(4, 'previous', 'Después del open house, {{first_name}}', hola('Seguimiento', 'Gracias por seguir los open houses conmigo. Si alguna casa le gustó, responda y le mando los detalles y lo que hay cerca.'))
    ] },
    { key: 'nurture_buyer_en', name: 'Nurturing Buyer (English)', type: 'recurring', lang: 'en', autoNew: false, requireApproval: false, stopOnReply: false, stopOnClosed: false, steps: [
      monthly(1, 'Your buyer update, {{first_name}}', hi('This month for buyers', 'Here is a short update for buyers: new listings, what is sitting, and where prices are moving. Reply with your areas and price range and I will send a tighter list.'))
    ] },
    { key: 'nurture_buyer_es', name: 'Nurturing Buyer (Spanish)', type: 'recurring', lang: 'es', autoNew: false, requireApproval: false, stopOnReply: false, stopOnClosed: false, steps: [
      monthly(1, 'Su actualización para compradores, {{first_name}}', hola('Este mes para compradores', 'Una nota breve para compradores: casas nuevas, lo que sigue en el mercado y hacia dónde van los precios. Respóndame sus zonas y presupuesto y le mando una lista más precisa.'))
    ] },
    { key: 'nurture_seller_en', name: 'Nurturing Seller (English)', type: 'recurring', lang: 'en', autoNew: false, requireApproval: false, stopOnReply: false, stopOnClosed: false, steps: [
      monthly(1, 'Your seller update, {{first_name}}', hi('This month for sellers', 'Here is a short update for sellers: recent sales near you and what buyers are asking for. Reply if you want a current value for your home.'))
    ] },
    { key: 'nurture_seller_es', name: 'Nurturing Seller (Spanish)', type: 'recurring', lang: 'es', autoNew: false, requireApproval: false, stopOnReply: false, stopOnClosed: false, steps: [
      monthly(1, 'Su actualización para vendedores, {{first_name}}', hola('Este mes para vendedores', 'Una nota breve para vendedores: ventas recientes cerca de usted y lo que piden los compradores. Responda si quiere un valor actual de su casa.'))
    ] }
  ];

  function catalog() { return CATALOG; }
  function findDef(key) {
    for (var i = 0; i < CATALOG.length; i++) if (CATALOG[i].key === key) return CATALOG[i];
    return null;
  }

  root.TCCampLogic = {
    FLOATS: FLOATS, pad: pad, ymd: ymd, parts: parts, addDays: addDays, addMonths: addMonths, todayPT: todayPT,
    easter: easter, floatDate: floatDate, occurrenceInYear: occurrenceInYear, nextYearly: nextYearly, nextFixed: nextFixed,
    nextMonthly: nextMonthly, dripDate: dripDate, inWindow: inWindow, normLang: normLang, langLabel: langLabel, readLang: readLang,
    holidayKey: holidayKey, isHolidayKey: isHolidayKey, stepCopy: stepCopy, planHolidays: planHolidays, catalog: catalog, findDef: findDef, httpsUrl: httpsUrl, SEND_CAP: SEND_CAP
  };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
