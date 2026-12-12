const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'MyPOI.html'), 'utf8');
const lookup = html.match(/  const officerField = \$\('tdOfficer'\);[\s\S]*?(?=  \$\('raw'\)\.addEventListener\('keydown')/);
assert.ok(lookup, 'MyPOI should register the officer lookup before the PNR keyboard handler');

function setup() {
  let timer;
  const requests = [];
  const officer = new EventTarget();
  const attrs = new Map();
  Object.assign(officer, {
    value: '',
    setAttribute: (name, value) => attrs.set(name, value),
    getAttribute: name => attrs.get(name),
    removeAttribute: name => attrs.delete(name)
  });
  const list = new EventTarget();
  Object.assign(list, {
    names: [],
    hidden: true,
    children: [],
    replaceChildren(...options) {
      this.children = options;
      this.names = options.map(option => option.textContent);
      this.firstElementChild = options[0];
      this.lastElementChild = options.at(-1);
      options.forEach((option, index) => {
        option.previousElementSibling = options[index - 1];
        option.nextElementSibling = options[index + 1];
      });
    },
    querySelector(selector) {
      assert.equal(selector, '[aria-selected="true"]');
      return this.children.find(option => option['aria-selected'] === 'true');
    }
  });
  const status = {hidden: true, textContent: ''};
  vm.runInNewContext(lookup[0], {
    INTERNAL: {users: 'http://cms.example.invalid/services/api/lookups/getusers'},
    $: id => ({tdOfficer: officer, officerList: list, officerLookupStatus: status})[id],
    value: () => officer.value.trim(),
    document: {
      createElement: () => ({
        setAttribute(name, value) { this[name] = value; },
        scrollIntoView() {},
        closest(selector) { return selector === '[role="option"]' ? this : null; }
      })
    },
    Event,
    URL,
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
    suggestions: list,
    status,
    requests,
    type(text) {
      officer.value = text;
      officer.dispatchEvent(new Event('input'));
    },
    keydown(key) {
      const event = Object.assign(new Event('keydown', {cancelable:true}), {key});
      return officer.dispatchEvent(event);
    },
    click(option) {
      const event = new Event('click');
      Object.defineProperty(event, 'target', {value: option});
      list.dispatchEvent(event);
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
  assert.equal(ui.suggestions.hidden, false);
  assert.equal(ui.officer.getAttribute('aria-expanded'), 'true');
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
  assert.equal(ui.status.hidden, true);
});

test('preserves manual entry after a failure and retries on the next input', async () => {
  const ui = setup();
  ui.type('Morgan');
  const failed = ui.startSearch();
  ui.requests[0].reject(Error('Unavailable'));
  await failed;
  assert.equal(ui.officer.value, 'Morgan');
  assert.match(ui.status.textContent, /type the name manually/i);

  ui.type('M');
  const retry = ui.startSearch();
  ui.requests[1].respond([{Name: 'Morgan Example'}]);
  await retry;
  assert.equal(ui.status.hidden, true);
  assert.deepEqual(ui.suggestions.names, ['Morgan Example']);
});

test('offers keyboard and pointer selection while preserving the manual field', async () => {
  const ui = setup();
  let changes = 0;
  ui.officer.addEventListener('change', () => changes++);

  async function showOptions() {
    ui.type('a');
    const search = ui.startSearch();
    ui.requests.at(-1).respond({101: 'Alex Example', 102: 'Bailey Example'});
    await search;
  }

  await showOptions();
  assert.equal(ui.keydown('ArrowDown'), false);
  assert.equal(ui.officer.getAttribute('aria-activedescendant'), 'officerOption0');
  assert.equal(ui.keydown('ArrowDown'), false);
  assert.equal(ui.officer.getAttribute('aria-activedescendant'), 'officerOption1');
  assert.equal(ui.keydown('Enter'), false);
  assert.equal(ui.officer.value, 'Bailey Example');
  assert.equal(ui.suggestions.hidden, true);
  assert.equal(ui.officer.getAttribute('aria-activedescendant'), undefined);

  await showOptions();
  ui.click(ui.suggestions.firstElementChild);
  assert.equal(ui.officer.value, 'Alex Example');
  assert.equal(ui.suggestions.hidden, true);
  assert.equal(changes, 2);

  await showOptions();
  assert.equal(ui.keydown('Escape'), false);
  assert.equal(ui.officer.value, 'a');
  assert.equal(ui.suggestions.hidden, true);

  await showOptions();
  ui.officer.dispatchEvent(new Event('blur'));
  assert.equal(ui.suggestions.hidden, true);
});

test('shows a clear message when CMS returns no matches', async () => {
  const ui = setup();
  ui.type('no matching name');
  const search = ui.startSearch();
  ui.requests[0].respond({});
  await search;
  assert.equal(ui.suggestions.hidden, true);
  assert.equal(ui.status.textContent, 'No matching officers.');
});
