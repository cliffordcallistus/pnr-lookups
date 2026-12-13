const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = { Intl, Date };
vm.runInNewContext(fs.readFileSync(process.argv[2], 'utf8'), context);
const parse = input => context.MyPOIEngine.parse(input, 2026).bookings[0];
const family = "TIF+TEST+JOHNMR:A:1:1'SSR+DOCS:HK:1:EK:::::/P/GB/A111/GB/01JAN90/M/01JAN30/TEST/JOHNMR+::1'SSR+DOCS:HK:1:EK:::::/P/GB/B222/GB/01JAN26/MI/01JAN30/TEST/JANE+::1'TIF+TEST+JANE:IN:2'";
const passport = "SSR+DOCS:HK:1:MH:::::/P/NZL/C333/NZL/02JAN90/M/01JAN30/JOHN PAUL DE TEST/FN:U";
const solo = "TIF+DE TEST:I+JOHN PAUL MR::5'SSR+DOCS:HK:1:MH::::://///02JAN90/M//DETEST/JOHN PAUL'" + passport + "'TVL+131226:2050:141226:1230+KUL+AKL+MH+145:Q'" + passport + "+::5'";
test('6 titles and infant', () => {
  const [adult, infant] = parse(family).passengers;
  assert.equal(adult.details.docNo, 'A111');
  assert.equal(adult.given, 'JOHN');
  assert.equal(infant.details.docNo, 'B222');
});
test('6 ambiguous infant', () => {
  const b = parse(family + "TIF+TEST+JANE:IN:3'");
  assert.ok(b.passengers.every(p => p.details.docNo !== 'B222'));
});
test('7 corroborated FNU', () => {
  const b = parse(solo);
  assert.equal(b.passengers.length, 1);
  assert.equal(b.passengers[0].details.docNo, 'C333');
  assert.equal(b.passengers[0].surname, 'DE TEST');
});
test('7 conflicting date', () => {
  const b = parse(solo.replace('02JAN90', '03JAN90'));
  assert.ok(!b.passengers[0].details.docNo);
});
