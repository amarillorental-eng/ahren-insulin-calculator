'use strict';

(function () {
  var D = window.AhrenDosing;
  var SETTINGS_KEY = 'ahren.insulin.settings.v1';
  var HISTORY_KEY = 'ahren.insulin.history.v1';
  var HISTORY_LIMIT = 30;

  var FOODS = [
    { name: 'Apple', grams: 25 },
    { name: 'Banana', grams: 27 },
    { name: 'Slice of bread', grams: 15 },
    { name: '1 cup milk', grams: 12 },
    { name: '1 cup rice', grams: 45 },
    { name: '1 cup pasta', grams: 43 },
    { name: 'Tortilla', grams: 25 },
    { name: '4 oz juice', grams: 15 }
  ];

  var bgInput = document.getElementById('bg');
  var carbInput = document.getElementById('carbs');
  var resultEl = document.getElementById('result');
  var addedLine = document.getElementById('addedLine');
  var undoBtn = document.getElementById('undoFood');
  var clearCarbsBtn = document.getElementById('clearCarbs');
  var meterNote = document.getElementById('meterNote');
  var adds = [];
  var meterOverride = null;
  var settings = loadSettings();

  function loadSettings() {
    try {
      var raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      var next = D.normalizeSettings(raw);
      if (!D.settingsValid(next)) return D.normalizeSettings(null);
      return next;
    } catch (error) {
      return D.normalizeSettings(null);
    }
  }

  function loadHistory() {
    try {
      var list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (error) {
      return [];
    }
  }

  function saveSettings(next) {
    settings = next;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    renderRules();
  }

  function renderRules() {
    var line = document.getElementById('ruleLine');
    line.textContent = '1 unit per ' + D.formatExact(settings.gramsPerUnit) +
      ' g of carbs. Goal ' + D.formatExact(settings.goal) +
      '. 1 correction unit per ' + D.formatExact(settings.mgdlPerUnit) + ' mg/dL.';
    document.getElementById('customBanner').hidden = D.isDefaultSettings(settings);
  }

  function renderFoods() {
    var box = document.getElementById('chips');
    FOODS.forEach(function (food) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'chip';
      var name = document.createElement('b');
      name.textContent = food.name;
      var grams = document.createElement('small');
      grams.textContent = 'about ' + food.grams + ' g';
      button.appendChild(name);
      button.appendChild(grams);
      button.addEventListener('click', function () {
        addFood(food);
      });
      box.appendChild(button);
    });
  }

  function currentCarbs() {
    var n = D.parseNum(carbInput.value);
    return Number.isFinite(n) ? n : 0;
  }

  function setCarbs(n) {
    carbInput.value = n > 0 ? String(Math.round(n * 1000) / 1000) : '';
    clearCarbsBtn.hidden = carbInput.value === '';
  }

  function renderAdds() {
    undoBtn.hidden = adds.length === 0;
    if (!adds.length) {
      addedLine.hidden = true;
      addedLine.textContent = '';
      return;
    }
    addedLine.hidden = false;
    addedLine.textContent = 'Added (approximate): ' + adds.map(function (item) {
      return item.name + ' ~' + item.grams + ' g';
    }).join(', ');
  }

  function addFood(food) {
    adds.push(food);
    setCarbs(currentCarbs() + food.grams);
    renderAdds();
  }

  function renderMeter() {
    if (!meterOverride) {
      meterNote.hidden = true;
      meterNote.textContent = '';
      return;
    }
    meterNote.hidden = false;
    meterNote.textContent = meterOverride === 'LO'
      ? 'Using meter LO'
      : 'Using meter HI';
  }

  function readingValue() {
    return meterOverride || bgInput.value;
  }

  function clearResult() {
    resultEl.hidden = true;
    resultEl.replaceChildren();
    resultEl.className = 'result';
  }

  function showResult(node) {
    resultEl.hidden = false;
    resultEl.replaceChildren(node);
    resultEl.className = 'result';
    node.scrollIntoView({ block: 'center' });
  }

  function p(className, text) {
    var node = document.createElement('p');
    node.className = className;
    node.textContent = text;
    return node;
  }

  function renderLow(meter) {
    var box = document.createElement('div');
    box.className = 'low';
    var title = document.createElement('h2');
    title.textContent = 'LOW: treat first, do NOT take insulin';
    var list = document.createElement('ol');
    [
      'Eat 15 grams of fast sugar (4 oz juice or 4 glucose tabs).',
      'Recheck in 15 minutes.',
      'Tell a parent.'
    ].forEach(function (text) {
      var item = document.createElement('li');
      item.textContent = text;
      list.appendChild(item);
    });
    box.appendChild(title);
    box.appendChild(list);
    if (meter === 'LO') box.appendChild(p('low-extra', 'The meter says LO.'));
    showResult(box);
  }

  function renderOutOfRange(result) {
    var box = document.createElement('div');
    box.className = 'range';
    var title = document.createElement('h2');
    title.textContent = 'Check with a parent';
    box.appendChild(title);
    if (result.meter === 'HI') {
      box.appendChild(p('', 'The meter says HI, higher than it can read. Do not take insulin from this calculator. Check ketones if your care team told you to, and tell a parent.'));
    } else if (result.bg != null && result.bg < D.BG_MIN) {
      box.appendChild(p('', 'That blood sugar is outside the usual meter range (20–600). Do not take insulin from this calculator.'));
      box.appendChild(p('', 'If the meter really shows a low, treat the low first: 15 grams of fast sugar, recheck in 15 minutes, and tell a parent.'));
    } else {
      box.appendChild(p('', 'That blood sugar is outside the usual meter range (20–600). Do not take insulin from this calculator.'));
    }
    showResult(box);
  }

  function renderInvalid() {
    var box = document.createElement('div');
    box.className = 'invalid';
    var title = document.createElement('h2');
    title.textContent = 'Check the numbers';
    box.appendChild(title);
    box.appendChild(p('', 'Enter the blood sugar and the carbs, using numbers.'));
    showResult(box);
  }

  function foodLine(result) {
    var exact = D.formatExact(result.foodExact);
    var rounded = D.formatDose(result.food);
    if (Math.abs(result.foodExact - result.food) < 0.001) return 'Food ' + rounded;
    return 'Food ' + exact + ', rounded to ' + rounded;
  }

  function renderOk(result) {
    var box = document.createElement('div');
    box.className = 'shot';
    if (result.notes.indexOf('caution') !== -1) {
      box.appendChild(p('note caution', 'Eat first. Check with a parent before dosing.'));
    }
    if (result.notes.indexOf('ketones') !== -1) {
      box.appendChild(p('note ketones', 'Over 300: check ketones the way your care team showed you, and tell a parent.'));
    }
    box.appendChild(p('shot-label', 'Total shot'));
    var num = document.createElement('p');
    num.className = 'total-num';
    num.textContent = D.formatDose(result.total);
    box.appendChild(num);
    box.appendChild(p('units-word', 'units'));
    box.appendChild(p('exact', foodLine(result)));
    box.appendChild(p('part', 'Correction ' + D.formatDose(result.correction)));
    box.appendChild(p('pen', 'Half-unit pen'));
    box.appendChild(p('entered', 'Blood sugar ' + D.formatExact(result.bg) + ' · Carbs ' + D.formatExact(result.carbs) + ' g'));
    showResult(box);
  }

  function remember(result) {
    var entry = {
      t: Date.now(),
      bg: result.meter || result.bg,
      carbs: result.carbs,
      food: result.food,
      correction: result.correction,
      total: result.total,
      kind: result.status,
      gramsPerUnit: settings.gramsPerUnit,
      mgdlPerUnit: settings.mgdlPerUnit,
      goal: settings.goal
    };
    try {
      var list = loadHistory();
      list.unshift(entry);
      if (list.length > HISTORY_LIMIT) list.length = HISTORY_LIMIT;
      localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
    } catch (error) {
      document.getElementById('offlineStatus').textContent = 'Could not save this meal on this phone.';
    }
    renderHistory();
  }

  function calculate() {
    var result = D.calculate({
      bg: readingValue(),
      carbs: carbInput.value,
      settings: settings
    });
    if (result.status === 'invalid') {
      renderInvalid();
      return;
    }
    if (result.status === 'low') renderLow(result.meter);
    else if (result.status === 'out_of_range') renderOutOfRange(result);
    else renderOk(result);
    remember(result);
  }

  function formatWhen(t) {
    try {
      return new Date(t).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
      });
    } catch (error) {
      return '';
    }
  }

  function historyDose(entry) {
    if (entry.kind === 'low') return 'Low — no shot';
    if (entry.kind === 'out_of_range') return 'Check with a parent — no shot';
    if (entry.total == null) return 'No shot';
    return 'Food ' + D.formatDose(entry.food) + ' + correction ' +
      D.formatDose(entry.correction) + ' = ' + D.formatDose(entry.total);
  }

  function renderHistory() {
    var list = loadHistory();
    var ol = document.getElementById('historyList');
    var empty = document.getElementById('historyEmpty');
    var toggle = document.getElementById('historyToggle');
    ol.replaceChildren();
    empty.hidden = list.length !== 0;
    document.getElementById('clearHistory').hidden = list.length === 0;
    toggle.textContent = list.length ? 'History (' + list.length + ')' : 'History';
    list.forEach(function (entry) {
      var li = document.createElement('li');
      var when = document.createElement('div');
      when.className = 'when';
      when.textContent = formatWhen(entry.t);
      var main = document.createElement('div');
      main.className = 'hist-main';
      var bgText = entry.bg == null ? 'BG —' : 'BG ' + entry.bg;
      var carbText = entry.carbs == null ? 'carbs —' : entry.carbs + ' g';
      main.textContent = bgText + ' · ' + carbText;
      var dose = document.createElement('div');
      dose.className = 'hist-dose';
      dose.textContent = historyDose(entry);
      li.appendChild(when);
      li.appendChild(main);
      li.appendChild(dose);
      if (!D.isDefaultSettings({
        gramsPerUnit: entry.gramsPerUnit,
        mgdlPerUnit: entry.mgdlPerUnit,
        goal: entry.goal
      })) {
        li.appendChild(p('when', 'Custom rules'));
      }
      ol.appendChild(li);
    });
  }

  function openSettings() {
    document.getElementById('gramsPerUnit').value = String(settings.gramsPerUnit);
    document.getElementById('mgdlPerUnit').value = String(settings.mgdlPerUnit);
    document.getElementById('goal').value = String(settings.goal);
    document.getElementById('settingsError').hidden = true;
    var panel = document.getElementById('settingsPanel');
    panel.hidden = false;
    panel.scrollIntoView({ block: 'nearest' });
  }

  function readSetting(id) {
    return document.getElementById(id).value;
  }

  function settingsFromForm() {
    return D.normalizeSettings({
      gramsPerUnit: readSetting('gramsPerUnit'),
      mgdlPerUnit: readSetting('mgdlPerUnit'),
      goal: readSetting('goal')
    });
  }

  function settingsInRange(next) {
    if (!D.settingsValid(next)) return 'Use numbers bigger than 0.';
    if (next.gramsPerUnit < 1 || next.gramsPerUnit > 500) return 'Grams per unit should be from 1 to 500.';
    if (next.mgdlPerUnit < 10 || next.mgdlPerUnit > 1000) return 'mg/dL per unit should be from 10 to 1000.';
    if (next.goal < 40 || next.goal > 400) return 'Goal should be from 40 to 400.';
    return '';
  }

  function showSettingsError(message) {
    var el = document.getElementById('settingsError');
    el.hidden = false;
    el.textContent = message;
  }

  function wireSettings() {
    document.getElementById('parentLink').addEventListener('click', function () {
      var ok = window.confirm('Parent settings change the dose rules. Open them only if the care team said to change the sheet.');
      if (ok) openSettings();
    });

    var hold;
    var title = document.getElementById('title');
    function startHold() {
      window.clearTimeout(hold);
      hold = window.setTimeout(openSettings, 700);
    }
    function endHold() {
      window.clearTimeout(hold);
    }
    title.addEventListener('pointerdown', startHold);
    title.addEventListener('pointerup', endHold);
    title.addEventListener('pointerleave', endHold);
    title.addEventListener('pointercancel', endHold);
    title.addEventListener('contextmenu', function (event) {
      event.preventDefault();
      openSettings();
    });

    document.getElementById('closeSettings').addEventListener('click', function () {
      document.getElementById('settingsPanel').hidden = true;
    });

    document.getElementById('saveSettings').addEventListener('click', function () {
      var next = settingsFromForm();
      var message = settingsInRange(next);
      if (message) {
        showSettingsError(message);
        return;
      }
      saveSettings(next);
      document.getElementById('settingsPanel').hidden = true;
      if (!resultEl.hidden) calculate();
    });

    document.getElementById('resetSettings').addEventListener('click', function () {
      saveSettings(D.normalizeSettings(null));
      openSettings();
      if (!resultEl.hidden) calculate();
    });
  }

  function wireHistory() {
    var panel = document.getElementById('historyPanel');
    var toggle = document.getElementById('historyToggle');
    toggle.addEventListener('click', function () {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
    });
    document.getElementById('clearHistory').addEventListener('click', function () {
      if (!window.confirm('Erase the saved meals?')) return;
      localStorage.removeItem(HISTORY_KEY);
      renderHistory();
    });
  }

  function wireInputs() {
    document.getElementById('calcBtn').addEventListener('click', calculate);
    [bgInput, carbInput].forEach(function (input) {
      input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          calculate();
        }
      });
    });
    bgInput.addEventListener('input', function () {
      meterOverride = null;
      renderMeter();
    });
    carbInput.addEventListener('input', function () {
      clearCarbsBtn.hidden = carbInput.value.trim() === '';
    });
    document.getElementById('meterLo').addEventListener('click', function () {
      meterOverride = 'LO';
      bgInput.value = '';
      renderMeter();
    });
    document.getElementById('meterHi').addEventListener('click', function () {
      meterOverride = 'HI';
      bgInput.value = '';
      renderMeter();
    });
    undoBtn.addEventListener('click', function () {
      var last = adds.pop();
      if (!last) return;
      setCarbs(Math.max(0, currentCarbs() - last.grams));
      renderAdds();
    });
    clearCarbsBtn.addEventListener('click', function () {
      adds = [];
      carbInput.value = '';
      clearCarbsBtn.hidden = true;
      renderAdds();
    });
  }

  function registerWorker() {
    var status = document.getElementById('offlineStatus');
    if (!('serviceWorker' in navigator)) {
      status.textContent = 'This browser will not save the page for offline use.';
      return;
    }
    navigator.serviceWorker.register('./sw.js').then(function () {
      return navigator.serviceWorker.ready;
    }).then(function () {
      status.textContent = 'Saved for offline use.';
    }).catch(function () {
      status.textContent = 'Offline save did not start. Open this page online once.';
    });
  }

  renderFoods();
  renderRules();
  renderHistory();
  wireInputs();
  wireHistory();
  wireSettings();
  registerWorker();
})();
