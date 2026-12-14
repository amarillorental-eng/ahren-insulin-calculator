'use strict';

/*
 * Mealtime dose math for Ahren's sliding-scale sheet.
 *
 * Food: units = carbs / gramsPerUnit, rounded to the nearest 0.5
 * (half-unit pen). Halfway values round up (75 g at 100 g/unit → 1.0).
 *
 * Correction, with the sheet defaults (goal 150, 200 mg/dL per unit):
 *   0 when BG < 200
 *   0.5 * floor((BG - 100) / 100) when BG >= 200
 * which is the table 200–299 = 0.5, 300–399 = 1.0, …, 1300–1399 = 6.0.
 *
 * Those defaults are the same as half-unit bands whose width is
 * mg/dL-per-unit / 2, starting at goal + (mg/dL-per-unit / 4).
 * Changing Parent settings shifts that same pattern.
 */

var DEFAULTS = {
  gramsPerUnit: 100,
  mgdlPerUnit: 200,
  goal: 150
};

var BG_MIN = 20;
var BG_MAX = 600;
var LOW_BELOW = 70;

function roundToNearestHalf(value) {
  if (!Number.isFinite(value)) return NaN;
  return Math.round(value * 2 + 1e-9) / 2;
}

function formatDose(value) {
  if (!Number.isFinite(value)) return '';
  return (Math.round(value * 2) / 2).toFixed(1);
}

function formatExact(value) {
  if (!Number.isFinite(value)) return '';
  return String(Math.round(value * 1000) / 1000);
}

function normalizeSettings(raw) {
  var src = raw && typeof raw === 'object' ? raw : {};
  return {
    gramsPerUnit: Number(src.gramsPerUnit != null ? src.gramsPerUnit : DEFAULTS.gramsPerUnit),
    mgdlPerUnit: Number(src.mgdlPerUnit != null ? src.mgdlPerUnit : DEFAULTS.mgdlPerUnit),
    goal: Number(src.goal != null ? src.goal : DEFAULTS.goal)
  };
}

function settingsValid(settings) {
  return Number.isFinite(settings.gramsPerUnit) && settings.gramsPerUnit > 0 &&
    Number.isFinite(settings.mgdlPerUnit) && settings.mgdlPerUnit > 0 &&
    Number.isFinite(settings.goal);
}

function isDefaultSettings(settings) {
  var s = normalizeSettings(settings);
  return s.gramsPerUnit === DEFAULTS.gramsPerUnit &&
    s.mgdlPerUnit === DEFAULTS.mgdlPerUnit &&
    s.goal === DEFAULTS.goal;
}

function parseNum(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (typeof value !== 'string') return NaN;
  var s = value.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
  return Number(s);
}

function meterToken(value) {
  if (typeof value !== 'string') return null;
  var token = value.trim().toUpperCase();
  if (token === 'LO' || token === 'HI') return token;
  return null;
}

function foodDose(carbs, gramsPerUnit) {
  var ratio = gramsPerUnit == null ? DEFAULTS.gramsPerUnit : Number(gramsPerUnit);
  var amount = typeof carbs === 'number' ? carbs : parseNum(String(carbs));
  var exact = amount / ratio;
  return {
    exact: exact,
    units: roundToNearestHalf(exact)
  };
}

function correctionDose(bg, settings) {
  var s = normalizeSettings(settings);
  var reading = typeof bg === 'number' ? bg : parseNum(String(bg));
  var halfBand = s.mgdlPerUnit / 2;
  if (!(halfBand > 0) || !Number.isFinite(reading)) return NaN;
  var threshold = s.goal + halfBand / 2;
  var offset = s.goal - halfBand / 2;
  if (reading < threshold) return 0;
  return 0.5 * Math.floor((reading - offset) / halfBand + 1e-9);
}

function typedCarbs(value) {
  var n = parseNum(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

function blankDose(status, extra) {
  return {
    status: status,
    bg: extra.bg != null ? extra.bg : null,
    carbs: extra.carbs != null ? extra.carbs : null,
    meter: extra.meter || null,
    foodExact: null,
    food: null,
    correction: null,
    total: null,
    notes: [],
    settings: extra.settings
  };
}

function calculate(input) {
  var source = input || {};
  var settings = normalizeSettings(source.settings);
  if (!settingsValid(settings)) {
    return blankDose('invalid', { settings: settings });
  }

  var carbsTyped = typedCarbs(source.carbs);
  var meter = meterToken(source.bg);
  if (meter === 'LO') {
    return blankDose('low', { meter: 'LO', carbs: carbsTyped, settings: settings });
  }
  if (meter === 'HI') {
    return blankDose('out_of_range', { meter: 'HI', carbs: carbsTyped, settings: settings });
  }

  var bg = parseNum(source.bg);
  if (!Number.isFinite(bg)) return blankDose('invalid', { carbs: carbsTyped, settings: settings });

  if (bg < BG_MIN || bg > BG_MAX) {
    return blankDose('out_of_range', { bg: bg, carbs: carbsTyped, settings: settings });
  }
  if (bg < LOW_BELOW) {
    return blankDose('low', { bg: bg, carbs: carbsTyped, settings: settings });
  }

  var carbs = parseNum(source.carbs);
  if (!Number.isFinite(carbs) || carbs < 0) {
    return blankDose('invalid', { bg: bg, settings: settings });
  }

  var food = foodDose(carbs, settings.gramsPerUnit);
  var correction = correctionDose(bg, settings);
  var notes = [];
  if (bg < 100) notes.push('caution');
  if (bg > 300) notes.push('ketones');

  return {
    status: 'ok',
    bg: bg,
    carbs: carbs,
    meter: null,
    foodExact: food.exact,
    food: food.units,
    correction: correction,
    total: roundToNearestHalf(food.units + correction),
    notes: notes,
    settings: settings
  };
}

var api = {
  DEFAULTS: DEFAULTS,
  BG_MIN: BG_MIN,
  BG_MAX: BG_MAX,
  LOW_BELOW: LOW_BELOW,
  roundToNearestHalf: roundToNearestHalf,
  formatDose: formatDose,
  formatExact: formatExact,
  normalizeSettings: normalizeSettings,
  settingsValid: settingsValid,
  isDefaultSettings: isDefaultSettings,
  parseNum: parseNum,
  foodDose: foodDose,
  correctionDose: correctionDose,
  calculate: calculate
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
}
if (typeof window !== 'undefined') {
  window.AhrenDosing = api;
}
