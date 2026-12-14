'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var d = require('./dosing.js');

var failed = 0;
var passed = 0;

function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('ok  ' + name);
  } catch (error) {
    failed += 1;
    console.error('FAIL ' + name);
    console.error('     ' + error.message);
  }
}

check('BG 250 + 75g => 1.0 + 0.5 = 1.5', function () {
  var r = d.calculate({ bg: 250, carbs: 75 });
  assert.strictEqual(r.status, 'ok');
  assert.strictEqual(r.foodExact, 0.75);
  assert.strictEqual(r.food, 1);
  assert.strictEqual(r.correction, 0.5);
  assert.strictEqual(r.total, 1.5);
  assert.strictEqual(d.formatDose(r.food), '1.0');
  assert.strictEqual(d.formatDose(r.correction), '0.5');
  assert.strictEqual(d.formatDose(r.total), '1.5');
});

check('BG 180 + 60g => 0.5', function () {
  var r = d.calculate({ bg: 180, carbs: 60 });
  assert.strictEqual(r.status, 'ok');
  assert.ok(Math.abs(r.foodExact - 0.6) < 1e-9);
  assert.strictEqual(r.food, 0.5);
  assert.strictEqual(r.correction, 0);
  assert.strictEqual(r.total, 0.5);
  assert.deepStrictEqual(r.notes, []);
});

check('BG 450 + 120g => 1.0 + 1.5 = 2.5', function () {
  var r = d.calculate({ bg: 450, carbs: 120 });
  assert.strictEqual(r.status, 'ok');
  assert.ok(Math.abs(r.foodExact - 1.2) < 1e-9);
  assert.strictEqual(r.food, 1);
  assert.strictEqual(r.correction, 1.5);
  assert.strictEqual(r.total, 2.5);
  assert.ok(r.notes.indexOf('ketones') !== -1);
});

check('BG 200 + 0g => 0.5', function () {
  var r = d.calculate({ bg: 200, carbs: 0 });
  assert.strictEqual(r.status, 'ok');
  assert.strictEqual(r.food, 0);
  assert.strictEqual(r.correction, 0.5);
  assert.strictEqual(r.total, 0.5);
});

check('BG 199 => correction 0', function () {
  assert.strictEqual(d.correctionDose(199), 0);
  var r = d.calculate({ bg: 199, carbs: 100 });
  assert.strictEqual(r.correction, 0);
  assert.strictEqual(r.food, 1);
  assert.strictEqual(r.total, 1);
});

check('299 => 0.5', function () {
  assert.strictEqual(d.correctionDose(299), 0.5);
});

check('300 => 1.0', function () {
  assert.strictEqual(d.correctionDose(300), 1);
  assert.strictEqual(d.formatDose(d.correctionDose(300)), '1.0');
});

check('1399 => 6.0', function () {
  assert.strictEqual(d.correctionDose(1399), 6);
  assert.strictEqual(d.formatDose(d.correctionDose(1399)), '6.0');
});

check('700g => 7.0', function () {
  var food = d.foodDose(700);
  assert.strictEqual(food.exact, 7);
  assert.strictEqual(food.units, 7);
  var r = d.calculate({ bg: 150, carbs: 700 });
  assert.strictEqual(r.status, 'ok');
  assert.strictEqual(r.food, 7);
  assert.strictEqual(r.correction, 0);
  assert.strictEqual(r.total, 7);
  assert.strictEqual(d.formatDose(r.total), '7.0');
});

check('BG 65 => low screen, no dose', function () {
  var r = d.calculate({ bg: 65, carbs: 40 });
  assert.strictEqual(r.status, 'low');
  assert.strictEqual(r.food, null);
  assert.strictEqual(r.correction, null);
  assert.strictEqual(r.total, null);
  assert.strictEqual(r.foodExact, null);
});

check('sheet carb table 50 through 700', function () {
  var grams;
  for (grams = 50; grams <= 700; grams += 50) {
    var food = d.foodDose(grams, 100);
    assert.strictEqual(food.exact, grams / 100, String(grams));
    assert.strictEqual(food.units, grams / 100, String(grams));
  }
});

check('halfway carbs round half up', function () {
  assert.strictEqual(d.foodDose(25).units, 0.5);
  assert.strictEqual(d.foodDose(75).units, 1);
  assert.strictEqual(d.foodDose(125).units, 1.5);
  assert.strictEqual(d.foodDose(74).units, 0.5);
  assert.strictEqual(d.foodDose(76).units, 1);
});

check('correction table continues past the printed rows', function () {
  var bands = [
    [0, 0],
    [70, 0],
    [100, 0],
    [150, 0],
    [199, 0],
    [200, 0.5],
    [250, 0.5],
    [299, 0.5],
    [300, 1],
    [399, 1],
    [400, 1.5],
    [499, 1.5],
    [500, 2],
    [1299, 5.5],
    [1300, 6],
    [1399, 6],
    [1400, 6.5],
    [1499, 6.5]
  ];
  bands.forEach(function (pair) {
    assert.strictEqual(d.correctionDose(pair[0]), pair[1], 'BG ' + pair[0]);
  });
  var bg;
  for (bg = 0; bg <= 1600; bg += 1) {
    var expected = bg >= 200 ? 0.5 * Math.floor((bg - 100) / 100) : 0;
    assert.strictEqual(d.correctionDose(bg), expected, 'BG ' + bg);
  }
});

check('defaults are the sheet: 100 g, 200 mg/dL, goal 150', function () {
  assert.deepStrictEqual(d.DEFAULTS, { gramsPerUnit: 100, mgdlPerUnit: 200, goal: 150 });
  assert.strictEqual(d.isDefaultSettings(d.DEFAULTS), true);
  var custom = d.calculate({
    bg: 250,
    carbs: 75,
    settings: { gramsPerUnit: 100, mgdlPerUnit: 200, goal: 150 }
  });
  assert.strictEqual(custom.total, 1.5);
});

check('parent settings shift the same pattern', function () {
  var food = d.foodDose(75, 50);
  assert.strictEqual(food.exact, 1.5);
  assert.strictEqual(food.units, 1.5);
  var shifted = { gramsPerUnit: 100, mgdlPerUnit: 200, goal: 120 };
  assert.strictEqual(d.correctionDose(169, shifted), 0);
  assert.strictEqual(d.correctionDose(170, shifted), 0.5);
  assert.strictEqual(d.isDefaultSettings(shifted), false);
});

check('range, caution, ketones, and meter words', function () {
  assert.strictEqual(d.calculate({ bg: 69, carbs: 10 }).status, 'low');
  var seventy = d.calculate({ bg: 70, carbs: 0 });
  assert.strictEqual(seventy.status, 'ok');
  assert.strictEqual(seventy.total, 0);
  assert.ok(seventy.notes.indexOf('caution') !== -1);

  var ninetyNine = d.calculate({ bg: 99, carbs: 0 });
  assert.ok(ninetyNine.notes.indexOf('caution') !== -1);
  var hundred = d.calculate({ bg: 100, carbs: 0 });
  assert.ok(hundred.notes.indexOf('caution') === -1);

  var threeHundred = d.calculate({ bg: 300, carbs: 0 });
  assert.strictEqual(threeHundred.correction, 1);
  assert.ok(threeHundred.notes.indexOf('ketones') === -1);
  var threeOhOne = d.calculate({ bg: 301, carbs: 0 });
  assert.ok(threeOhOne.notes.indexOf('ketones') !== -1);

  assert.strictEqual(d.calculate({ bg: 20, carbs: 10 }).status, 'low');
  assert.strictEqual(d.calculate({ bg: 19, carbs: 10 }).status, 'out_of_range');
  assert.strictEqual(d.calculate({ bg: 19, carbs: 10 }).total, null);
  assert.strictEqual(d.calculate({ bg: 600, carbs: 0 }).status, 'ok');
  assert.strictEqual(d.calculate({ bg: 601, carbs: 0 }).status, 'out_of_range');
  assert.strictEqual(d.calculate({ bg: 601, carbs: 0 }).total, null);
  assert.strictEqual(d.calculate({ bg: 'LO', carbs: 30 }).status, 'low');
  assert.strictEqual(d.calculate({ bg: ' hi ', carbs: 30 }).status, 'out_of_range');
  assert.strictEqual(d.calculate({ bg: '', carbs: 30 }).status, 'invalid');
  assert.strictEqual(d.calculate({ bg: 180, carbs: '' }).status, 'invalid');
  assert.strictEqual(d.calculate({ bg: 180, carbs: -5 }).status, 'invalid');
  assert.strictEqual(d.calculate({ bg: '65', carbs: '40' }).status, 'low');
  assert.strictEqual(d.calculate({ bg: '250', carbs: '75' }).total, 1.5);
});

check('in-range totals equal rounded food plus correction', function () {
  var samples = [0, 25, 60, 75, 100, 120, 250, 700];
  var bg;
  for (bg = 70; bg <= 600; bg += 37) {
    samples.forEach(function (grams) {
      var r = d.calculate({ bg: bg, carbs: grams });
      assert.strictEqual(r.status, 'ok');
      assert.strictEqual(r.total, d.roundToNearestHalf(r.food + r.correction));
      assert.strictEqual(r.notes.indexOf('caution') !== -1, bg < 100);
      assert.strictEqual(r.notes.indexOf('ketones') !== -1, bg > 300);
    });
  }
});

check('exact food text trims cleanly', function () {
  assert.strictEqual(d.formatExact(0.75), '0.75');
  assert.strictEqual(d.formatExact(60 / 100), '0.6');
  assert.strictEqual(d.formatExact(120 / 100), '1.2');
  assert.strictEqual(d.formatExact(7), '7');
});

check('pages subpath uses relative urls only', function () {
  function rootRefs(text) {
    var found = [];
    var re = /\b(?:href|src)\s*=\s*["'](\/[^"']*)["']|register\(\s*["'](\/[^"']*)["']/g;
    var match;
    while ((match = re.exec(text))) found.push(match[1] || match[2]);
    return found;
  }
  ['index.html', 'app.js', 'sw.js'].forEach(function (name) {
    var text = fs.readFileSync(path.join(__dirname, name), 'utf8');
    assert.deepStrictEqual(rootRefs(text), [], name + ' has a root-absolute url');
  });
  var manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.webmanifest'), 'utf8'));
  [manifest.id, manifest.start_url, manifest.scope].concat(manifest.icons.map(function (icon) {
    return icon.src;
  })).forEach(function (value) {
    assert.ok(typeof value === 'string' && value.indexOf('/') !== 0, 'manifest path must be relative: ' + value);
  });
  var base = 'https://amarillorental-eng.github.io/ahren-insulin-calculator/manifest.webmanifest';
  assert.strictEqual(new URL(manifest.start_url, base).href, 'https://amarillorental-eng.github.io/ahren-insulin-calculator/index.html');
  assert.strictEqual(new URL(manifest.scope, base).href, 'https://amarillorental-eng.github.io/ahren-insulin-calculator/');
  assert.ok(new URL(manifest.start_url, base).href.indexOf(new URL(manifest.scope, base).href) === 0);
});

check('service worker precache lists real files', function () {
  var sw = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8');
  var block = sw.match(/ASSETS = \[([\s\S]*?)\];/);
  assert.ok(block, 'ASSETS array missing');
  var files = [];
  var match;
  var re = /'([^']+)'/g;
  while ((match = re.exec(block[1]))) files.push(match[1].replace(/^\.\//, ''));
  assert.ok(files.length >= 5);
  files.forEach(function (file) {
    assert.ok(fs.existsSync(path.join(__dirname, file)), 'missing ' + file);
  });
});

if (failed) {
  console.error('\n' + failed + ' failed, ' + passed + ' passed');
  process.exit(1);
}
console.log('\n' + passed + ' passed');
