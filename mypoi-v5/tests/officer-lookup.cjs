const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'MyPOI.html'), 'utf8');
const lookup = html.match(/  let officerTimer;[\s\S]*?(?=  \$\('raw'\)\.addEventListener\('keydown')/);
assert.ok(lookup, 'MyPOI should register the officer lookup before the PNR keyboard handler');

function setup() {
  let onInput;
  let timer;
  const requests = [];
  const officer = {
    value: '',
    title: '',
    addEventListener(event, listener) {
      assert.equal(event, 'input');
      onInput = listener;
    },
    removeAttribute(name) {
      assert.equal(name, 'title');
      this.title = '';
    }
  };
  const suggestions = {
    names: [],
    replaceChildren(...options) {
      this.names = options.map(option => option.value);
    }
  };
  vm.runInNewContext(lookup[0], {
    INTERNAL: {users: 'http://cms.example.invalid/services/api/lookups/getusers'},
    $: id => ({tdOfficer: officer, officerList: suggestions})[id],
    value: () => officer.value.trim(),
    URL,
    Option: class {
      constructor(text, value) {
        assert.equal(text, value);
        this.value = value;
      }
    },
    clearTimeout: () => { timer = undefined; },
    setTimeout: callback => { timer = callback; },
    fetchText: address => new Promise((resolve, reject) => {
      requests.push({
        url: new URL(address),
        respond: data => resolve(JSON.stringify(data)),
        reject
      });
    })
  });

  return {
    officer,
    suggestions,
    requests,
    type(text) {
      officer.value = text;
      onInput();
    },
    startSearch() {
      const callback = timer;
      timer = undefined;
      return callback?.();
    }
  };
}

test('sends the latest typed term and reads the CMS user ID-to-name map', async () => {
  const ui = setup();
  ui.type('A');
  ui.type('  A & B  ');
  const search = ui.startSearch();
  assert.equal(ui.requests.length, 1);
  const request = ui.requests[0];
  assert.equal(request.url.pathname, '/services/api/lookups/getusers');
  assert.deepEqual([...request.url.searchParams], [['term', 'A & B']]);
  request.respond({101: 'Alex Example', 102: 'Bailey Example', 103: 'Alex Example', 104: ''});
  await search;
  assert.deepEqual(ui.suggestions.names, ['Alex Example', 'Bailey Example']);
});

test('ignores stale requests and clears suggestions when the input is cleared', async () => {
  const ui = setup();
  ui.type('A');
  const first = ui.startSearch();
  ui.type('B');
  const second = ui.startSearch();
  ui.requests[1].respond({data: [{DisplayName: 'Bailey Example'}]});
  await second;
  ui.requests[0].respond({101: 'Alex Example'});
  await first;
  assert.deepEqual(ui.suggestions.names, ['Bailey Example']);

  ui.type('C');
  const pending = ui.startSearch();
  ui.type('  ');
  ui.requests[2].reject(Error('Unavailable'));
  await pending;
  assert.equal(ui.startSearch(), undefined);
  assert.deepEqual(ui.suggestions.names, []);
  assert.equal(ui.officer.title, '');
});

test('preserves manual entry after a failure and retries on the next input', async () => {
  const ui = setup();
  ui.type('Morgan');
  const failed = ui.startSearch();
  ui.requests[0].reject(Error('Unavailable'));
  await failed;
  assert.equal(ui.officer.value, 'Morgan');
  assert.match(ui.officer.title, /type the name manually/);

  ui.type('M');
  const retry = ui.startSearch();
  ui.requests[1].respond([{Name: 'Morgan Example'}]);
  await retry;
  assert.equal(ui.officer.title, '');
  assert.deepEqual(ui.suggestions.names, ['Morgan Example']);
});
