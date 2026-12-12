
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const os=require('node:os');
const candidate=path.resolve(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'mypoi-edge-'));
const profile=path.join(temp,'profile');
const edge=spawn(process.env.MYPOI_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<160;i++){const value=await fn();if(value)return value;await sleep(100);}throw Error('Timed out');}
const sample="TIF+TESTER:I+ALICE MS:A:1'TIF+OTHER:I+BOB:A:2'SSR+DOCS:HK:1:NZ:::::/P/NZL/TEST0001/NZL/12JAN90/F/12JAN30/TESTER/ALICE+::1'RCI+NZ:DEMO01'TVL+161126:1800:171126:0900+SIN+AKL+NZ+281:Y'";
const case3 = require('./case-3.cjs');

const release = require('../engine-latest.json');
const pointer = '/mypoi-v5/mypoi-v5/engine-latest.json';
const revisions = new Map();
const files = {}, browserTraffic = [];
let activePointer, brokenAsset;
const bundle=process.env.MYPOI_TEST_BUNDLE || require('../engine-latest.json').engine;
const currentVersion=bundle.slice('pnr-engine-'.length,-'.js'.length);
const {createHash}=require('node:crypto');
const http=require('node:http');
const candidatePath=path.join(temp,'latest-mypoi-browser-demo.html');
const auFixture = {
  to:'primary@example.invalid',
  cc:'copy@example.invalid',
  subject:'Request for information',
  intro:'We would appreciate a fictional visa check:',
  purpose:'This information is requested for the fictional AU test.',
};
const testAuEmail = process.env.MYPOI_TEST_AU_CONFIG ? JSON.parse(fs.readFileSync(process.env.MYPOI_TEST_AU_CONFIG,'utf8')) : auFixture;
const html = fs.readFileSync(process.env.MYPOI_TEST_HTML || path.join(candidate,'MyPOI.html'),'utf8');
fs.writeFileSync(candidatePath,html.replace('const auEmail = null;',()=> 'const auEmail = '+JSON.stringify(auFixture)+';'));
const assetNames=Object.keys(release.hashes).filter(name=>name!==release.engine);
for(const name of assetNames) files[name]=fs.readFileSync(path.join(candidate,name));
const fictionalNotes = 'Fictional note line 1\n\nFictional note line 3\n';
files['poi-notes.txt'] = Buffer.from(fictionalNotes);
files['inter-cont.txt']=Buffer.from('SIN,NZ,Air New Zealand,sample@example.invalid,copy@example.invalid\nHKG,NZ,Air New Zealand,hkg@example.invalid\nALO, HKG, alo@example.invalid; regional@example.invalid\nHKG,HX,Sample Transit Airline,hx@example.invalid\nKIX,JL,Sample Origin Airline,kix@example.invalid');
const server=http.createServer((req,res)=>{
  browserTraffic.push(req.url);
  res.setHeader('Access-Control-Allow-Origin','*');
  const [, commit, directory, asset] = req.url.split('/');
  let item = req.url === pointer ? activePointer :
    directory === 'mypoi-v5' && revisions.get(commit)?.[asset];
  if (brokenAsset?.name === asset && directory === 'mypoi-v5') item = brokenAsset.bytes;
  res.statusCode=item?200:404;res.end(item);
});
const buildPointer=(commit,version,probe)=>{
  const engine='pnr-engine-'+version+'.js';
  const revision={...files,[engine]:fs.readFileSync(path.join(candidate,bundle))};
  if(probe){
    const url='http://127.0.0.1:'+server.address().port+'/probe';
    revision[engine]=Buffer.concat([revision[engine],Buffer.from(
      '\nlet probeResult; fetch('+JSON.stringify(url)+').then(()=>{probeResult="network unexpectedly available";},()=>{probeResult="probe: fetch blocked";});\n'+
      'const oldParse=globalThis.MyPOIEngine.parse; globalThis.MyPOIEngine.parse=(...args)=>{const p=oldParse(...args);p.warnings.push(probeResult||"probe pending",typeof document === "undefined" && typeof navigator.clipboard === "undefined" ? "probe: DOM and clipboard unavailable":"probe: unexpected access"); return p;};'
    )]);
  }
  revisions.set(commit,revision);
  return JSON.stringify({...release,commit,version,engine,
    hashes:Object.fromEntries([engine,...assetNames].map(name=>[name,createHash('sha384').update(revision[name]).digest('base64')]))});
};

async function main(){
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const nextVersion=currentVersion.replace(/\d+$/, patch => String(Number(patch) + 1));
const initial = buildPointer(release.commit,currentVersion,false);
const alternateCommit = 'b'.repeat(40);
const alternate = buildPointer(alternateCommit,nextVersion,true);
activePointer = initial;
const port=await until(()=>{try{return fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0];}catch{return null;}});
const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
const socket=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j;});
let id=0;const pending=new Map(), requests=[];
socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Network.requestWillBeSent')requests.push(m.params.request);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}};
const cmd=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params}));});
const ev=async expression=>{const r=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
await cmd('Page.enable');await cmd('Network.enable');
await cmd('Network.setBlockedURLs', {urls:['*://raw.githubusercontent.com/*', '*://cmsiboc/*']});
await cmd('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
  const actual=window.fetch.bind(window);
  window.copied=[];window.formatted=[];window.releaseAttempts=[];
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied.push(text),write:async ([item])=>{const plain=await (await item.getType('text/plain')).text();const html=await (await item.getType('text/html')).text();window.formatted.push({plain,html});window.copied.push(plain);}}});
  window.fetch=(url,options)=>{
    if(url.includes('/getusers'))return Promise.resolve(new Response(JSON.stringify([{Name:'Sam Example'}])));
    if(url.includes('/api/ports'))return Promise.resolve(new Response(JSON.stringify([{Code:'SIN',Name:'Singapore'},{Code:'AKL',Name:'Auckland'}])));
    const root='https://raw.githubusercontent.com/x994910/pnr-lookups';
    if(url.startsWith(root+'/')){
      const releasePath=url.slice(root.length);
      window.releaseAttempts.push(releasePath);
      if(/\/mypoi-v[34](?:\/|-|$)/.test(releasePath)) throw Error('v3 and v4 are blocked in this fixture');
      return actual('http://127.0.0.1:'+${server.address().port}+releasePath,options);
    }
    throw Error('Unexpected external browser request');
  };
})();`});

function assertEmailLineBreaks(html){
  assert.doesNotMatch(html, /margin:\s*0\s+0\s+\d+pt/);
  assert.match(html, /<p style="margin:0">Kia Ora,<\/p><p style="margin:0"><br><\/p><p style="margin:0">ATTENTION:/);
  assert.match(html, /<\/table><p style="margin:0"><br><\/p>/);
}

await cmd('Page.navigate',{url:pathToFileURL(candidatePath).href});
const loaded = version => until(()=>ev("document.getElementById('engineStatus')?.textContent === "+JSON.stringify("Engine "+version)));
try { await loaded(currentVersion); } catch (error) { throw Error(await ev("document.getElementById('engineStatus')?.textContent") || error.message); }
await ev("document.getElementById('raw').value="+JSON.stringify(sample));
await ev("document.getElementById('analyse').click()");
try{await until(()=>ev("document.getElementById('pdSurname').value==='TESTER'"));}catch(e){throw Error(await ev("document.getElementById('parseNotice').textContent"));}
await ev("document.getElementById('tdOfficer').value='Sam';document.getElementById('tdOfficer').dispatchEvent(new Event('input'))");
await until(()=>ev("document.getElementById('officerList').childElementCount===1"));
await ev("document.getElementById('pdAms').value='123';document.getElementById('pdAms').dispatchEvent(new Event('input'));document.getElementById('poi').click()");
await until(()=>ev('window.copied.length===1'));
await ev("document.getElementById('interdiction').click()");
try{await until(()=>ev("document.getElementById('emailStatus').textContent.includes('ready')"));}catch(e){throw Error(await ev("document.getElementById('poiStatus').textContent"));}
for(const b of ['copyToBtn','copyCcBtn','copySubjectBtn','copyBodyBtn'])await ev('document.getElementById('+JSON.stringify(b)+').click()');
await until(()=>ev('window.copied.length===5'));
const output=await ev("({copied:window.copied,fields:[...document.querySelectorAll('.field input,.field select')].map(e=>e.value)})");
assert.equal(output.copied.length,5);
assert.equal(output.copied[0].split('\n').indexOf(sample),29);
assert.deepEqual(await ev("[...document.querySelectorAll('#emailPassengerOptions input')].map(input=>input.checked)"),[true]);
assert.ok(await ev("document.querySelector('#copyToBtn').getBoundingClientRect().top - document.querySelector('#emailPassengers').getBoundingClientRect().bottom >= 8"));
assert.match(output.copied[3], /2 passengers/i);
const [body]=await ev('window.formatted');
assert.match(body.plain, /Bob/i);
await ev("document.querySelector('#emailPassengerOptions input').click();document.getElementById('copySubjectBtn').click();document.getElementById('copyBodyBtn').click()");
await until(()=>ev('window.copied.length===7'));
assert.doesNotMatch(await ev('window.copied[5]'), /2 passengers/i);
assert.doesNotMatch(await ev('window.formatted[1].plain'), /Bob/i);
assert.match(body.html, /<table\b/i);
assertEmailLineBreaks(body.html);
assert.match(body.plain, /Alice/i);
const baseline = require('./baseline-clipboard.json');
assert.deepEqual(output, baseline);
await ev("document.querySelectorAll('#passengerList input')[1].click()");
assert.equal(await ev("document.getElementById('pdGiven').value"),'Bob');

const byId = id => 'document.getElementById(' + JSON.stringify(id) + ')';
const click = id => ev(byId(id) + '.click()');
const passenger = index => ev("document.querySelectorAll('#passengerList input')[" + index + "].click()");
const choice = index => "document.querySelectorAll('#offshoreChecklist input')[" + index + "]";
const allChoices = "[...document.querySelectorAll('#offshoreChecklist input')]";
const checklistState = async () => {
  const states = await ev(allChoices + ".map(input => [input.checked,input.disabled,getComputedStyle(input.parentNode).color])");
  assert.deepEqual(states.slice(3), Array(33).fill(neutral));
  return states.slice(0, 3);
};
const copyPOI = async () => {
  const count = await ev('window.copied.length');
  await click('poi');
  await until(async () => await ev('window.copied.length') === count + 1);
  return ev('window.copied.at(-1)');
};
const copyWithChecklist = async () => {
  const payload = JSON.parse(await copyPOI());
  assert.equal(payload.schema, 'mypoi-poi');
  assert.equal(payload.version, 1);
  return payload;
};
const neutral = [false, false, 'rgb(0, 0, 0)'];
const manual = [true, false, 'rgb(176, 0, 32)'];
const disabled = [false, true, 'rgb(102, 102, 102)'];
await passenger(0);
assert.equal(await ev("document.getElementById('bookingBox').nextElementSibling.id"), 'offshoreChecklist');
assert.equal(await ev("document.querySelector('.offshore-legend').textContent"), 'Auto-populated from PNR Push Data');
assert.equal(await ev("document.querySelectorAll('#offshoreChecklist button').length"), 0);
for (const [width, columns] of [[1000,3], [680,2], [390,1]]) {
  await cmd('Emulation.setDeviceMetricsOverride', {width, height:850, deviceScaleFactor:1, mobile:false});
  assert.equal(await ev("getComputedStyle(document.querySelector('.offshore-grid')).gridTemplateColumns.split(' ').length"), columns);
}
await cmd('Emulation.clearDeviceMetricsOverride');
const indicators = await ev(allChoices + ".map(input => [input.value, input.parentNode.textContent.trim()])");
assert.equal(indicators.length, 36);
assert.equal(new Set(indicators.map(([id]) => id)).size, 36);
assert.equal(new Set(indicators.map(([,label]) => label)).size, 36);
assert.deepEqual(indicators.map(([id]) => id), '7 45 6 32 48 60 13 83 61 81 4 5 47 79 72 76 28 9 73 1 8 14 3 49 12 10 64 75 74 19 27 2 77 56 25 15'.split(' '));
assert.deepEqual(indicators.slice(1, 3), [['45', 'Baggage - Excessive'], ['6', 'Baggage - Zero or Low']]);
assert.deepEqual(await checklistState(), [neutral, neutral, neutral]);
assert.equal(await copyPOI(), baseline.copied[0]);
await ev(choice(1) + '.focus()');
for (const type of ['keyDown', 'keyUp']) {
  await cmd('Input.dispatchKeyEvent', {type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32});
}
assert.deepEqual(await checklistState(), [neutral, manual, disabled]);
const {checklist:first, legacy} = await copyWithChecklist();
assert.deepEqual(first, {schema:'mypoi-offshore-checklist', version:1, record:first.record, selected:['45']});
assert.match(first.record, /^[0-9a-f-]{36}$/);
assert.equal(legacy, baseline.copied[0]);
assert.equal(legacy.split('\n').slice(29).join('\n'), sample + '\n---NEXT---\n' + fictionalNotes);
await ev(choice(1) + '.click()');
assert.deepEqual(await checklistState(), [neutral, neutral, neutral]);
await ev(choice(2) + '.click()');
assert.deepEqual(await checklistState(), [neutral, disabled, manual]);
assert.deepEqual((await copyWithChecklist()).checklist.selected, ['6']);
await passenger(1);
assert.deepEqual(await checklistState(), [neutral, neutral, neutral]);
await ev(choice(0) + '.click()');
assert.notEqual((await copyWithChecklist()).checklist.record, first.record);
await passenger(0);
assert.deepEqual(await checklistState(), [neutral, disabled, manual]);
assert.deepEqual((await copyWithChecklist()).checklist, {...first, selected:['6']});
await ev(byId('raw') + ".dispatchEvent(new Event('input'))");
assert.equal(await ev(byId('offshoreChecklist') + '.hidden'), true);
await click('analyse');
await until(() => ev("document.getElementById('pdSurname').value==='TESTER'"));
assert.deepEqual(await checklistState(), [neutral, neutral, neutral]);
await ev(choice(0) + '.click()');
assert.notEqual((await copyWithChecklist()).checklist.record, first.record);
console.log('Offshore checklist Edge passed: responsive grid, catalogue order, legend, keyboard controls, baggage exclusivity, record isolation, direct POI copy, exact legacy clipboard and multiline notes.');

await ev("document.querySelectorAll('#passengerList input')[0].click(); window.scrollTo(0,0);");
await ev("document.getElementById('raw').value="+JSON.stringify(sample.replace('SIN','HKG'))+";document.getElementById('analyse').click()");
await until(()=>ev("document.getElementById('pdInterdiction').value.startsWith('HKG')"));
await ev("document.getElementById('pdAms').value='123';document.getElementById('pdAms').dispatchEvent(new Event('input'));document.getElementById('poi').click()");
await until(()=>ev("document.getElementById('poiStatus').textContent.includes('Copied')"));
await ev("document.getElementById('interdiction').click()");
await until(()=>ev("document.getElementById('emailStatus').textContent.includes('English and Chinese template ready')"));
assert.deepEqual(await ev("[...document.querySelectorAll('#emailPassengerOptions input')].map(input=>input.checked)"),[true]);
await ev("document.getElementById('copyBodyBtn').click()");
await until(()=>ev('window.formatted.length===3'));
assert.match(await ev('window.formatted[2].plain'), /乘客 2/);
assert.match(await ev('window.formatted[2].plain'), /Bob/i);
const bilingualHtml=await ev('window.formatted[2].html');
assertEmailLineBreaks(bilingualHtml);
assert.match(bilingualHtml, /ATTENTION:[^<]+<\/p><p style="margin:0">请注意：/);
assert.equal(await ev("document.getElementById('ccField').value"),'alo@example.invalid; regional@example.invalid');
await ev("document.getElementById('copyCcBtn').click()");
await until(()=>ev("window.copied.at(-1)==='alo@example.invalid; regional@example.invalid'"));
const itinerary="TIF+TESTER:I+ALICE:A:1'TIF+OTHER:I+BOB:A:2'SSR+DOCS:HK:1:NZ:::::/P/AUS/TEST0001/NZL/12JAN90/F/12JAN30/TESTER/ALICE+::1'SSR+DOCS:HK:1:NZ:::::/P/NZL/TEST0002/AUS/15MAY92/M/15MAY30/OTHER/BOB+::2'RCI+NZ:DEMO02'TVL+161126:1400:161126:1700+KIX+HKG+JL+123:Y'TVL+161126:1930:161126:2200+HKG+SIN+HX+456:Y'TVL+161126:2300:171126:1330+SIN+AKL+NZ+281:Y'";
await ev("Date.now=()=>Date.UTC(2026,10,16,11);document.getElementById('raw').value="+JSON.stringify(itinerary)+";document.getElementById('analyse').click()");
await until(()=>ev("document.getElementById('tdPnrNumber').value==='DEMO02'"));
assert.equal(await ev("getComputedStyle(document.getElementById('tdAlert')).display"),'none');
assert.ok(await ev("document.getElementById('pdAms').closest('.field').querySelector('.label').classList.contains('missing')"));
assert.ok(await ev("document.getElementById('bdReturnDate').closest('.field').querySelector('.label').classList.contains('missing')"));
assert.ok(await ev("!document.getElementById('pdSurname').closest('.field').querySelector('.label').classList.contains('missing')"));
await ev("document.getElementById('pdAms').value='123';document.getElementById('pdAms').dispatchEvent(new Event('input'));document.getElementById('poi').click()");
await until(()=>ev("document.getElementById('poiStatus').textContent.includes('Copied')"));
await ev("document.getElementById('interdiction').click()");
await until(()=>ev("document.getElementById('toField').value==='hx@example.invalid'"));
assert.deepEqual(await ev("[...document.querySelectorAll('#emailPortOptions span')].map(el=>[el.textContent,el.className])"),[
  ['KIX (+6 hours)','port-past'],['HKG (−0.5 hours)','port-soon'],['SIN (−4 hours)','port-ahead']
]);
assert.equal(await ev("document.querySelector('input[name=emailPort]:checked').value"),'HKG');
assert.equal(await ev("document.getElementById('ccField').value"),'alo@example.invalid; regional@example.invalid');
assert.doesNotMatch(await ev("document.getElementById('emailPassengerOptions').textContent"),/reference/i);
assert.equal(await ev("document.querySelector('#emailPortOptions label').getBoundingClientRect().top===document.querySelector('#emailPassengerOptions label').getBoundingClientRect().top"),true);
await ev("document.querySelector('#emailPassengerOptions input').click();document.querySelector('input[name=emailPort][value=KIX]').click()");
await until(()=>ev("document.getElementById('toField').value==='kix@example.invalid'"));
assert.equal(await ev("document.getElementById('pdInterdiction').value"),'KIX');
assert.equal(await ev("document.querySelector('#emailPassengerOptions input').checked"),false);
assert.equal(await ev("document.getElementById('ccField').value"),'');
assert.match(await ev("document.getElementById('interdictionEmailHeader').textContent"),/NZ281 at KIX/);
await ev("document.querySelector('input[name=emailPort][value=SIN]').click()");
await until(()=>ev("document.getElementById('toField').value==='sample@example.invalid'"));
assert.match(await ev("document.getElementById('pdInterdiction').value"),/^SIN\b/);
assert.ok(await ev("!document.getElementById('pdAms').closest('.field').querySelector('.label').classList.contains('missing')"));
assert.equal(await ev("document.getElementById('tdAlert').textContent.trim()"),'');
assert.notEqual(await ev("getComputedStyle(document.getElementById('tdAlert')).display"),'none');
await ev("document.getElementById('tdAlert').click()");
await until(()=>ev("document.getElementById('tdAlertStatus').textContent==='Copied TD alert text'"));
assert.equal(await ev("document.getElementById('poiStatus').textContent"),'');
assert.equal(await ev("getComputedStyle(document.getElementById('poiStatus')).display"),'none');
assert.equal(await ev('window.copied.at(-1)'),'Interdiction in progress - refer to CMS');
assert.equal(await ev("getComputedStyle(document.getElementById('interdictionEmailBox')).display"),'none');
assert.equal(await ev("document.querySelector('#tdAlertBox legend').textContent"),'AMS - Add Travel Document Alert');
assert.deepEqual(await ev("[...document.querySelectorAll('#tdAlertBox dt,#tdAlertBox dd')].map(el=>el.textContent)"),[
  'Issuing State','New Zealand','Serial Number','TEST0001','Code','Risk Profile','Informant','Risk Targetting Programme','Authorised',''
]);
assert.deepEqual(await ev("(() => { const box = document.getElementById('tdAlertAuthorised'); box.click(); return [box.checked,box.disabled,getComputedStyle(box).filter]; })()"),[true,true,'grayscale(1)']);
assert.doesNotMatch(await ev("document.getElementById('tdAlertBox').textContent"),/Interdiction in progress/);
await ev("document.getElementById('interdiction').click()");
await until(()=>ev("document.getElementById('toField').value==='sample@example.invalid'"));
assert.equal(await ev("document.querySelector('input[name=emailPort]:checked').value"),'SIN');
assert.equal(await ev("getComputedStyle(document.getElementById('tdAlertBox')).display"),'none');
await ev("document.querySelectorAll('#passengerList input')[1].click()");
assert.equal(await ev("getComputedStyle(document.getElementById('tdAlert')).display"),'none');
await ev("document.getElementById('pdAms').value='456';document.getElementById('pdAms').dispatchEvent(new Event('input'));document.getElementById('poi').click()");
await until(()=>ev("document.getElementById('poiStatus').textContent.includes('Copied')"));
await ev("document.getElementById('interdiction').click()");
await until(()=>ev("getComputedStyle(document.getElementById('tdAlert')).display!=='none'"));
await ev("document.getElementById('tdAlert').click()");
assert.deepEqual(await ev("['tdAlertIssuingState','tdAlertSerialNumber'].map(id=>document.getElementById(id).textContent)"),['Australia','TEST0002']);
if (process.env.MYPOI_SCREENSHOT) {
  const shot=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
  fs.writeFileSync(process.env.MYPOI_SCREENSHOT,Buffer.from(shot.data,'base64'));
}
assert.equal(browserTraffic.filter(u=>u===pointer).length,1);

if (case3.supportsCase3(bundle)) {
  const analyse = input => ev(`(() => {
    const raw = document.getElementById('raw');
    raw.value = ${JSON.stringify(input)};
    raw.dispatchEvent(new Event('input'));
    document.getElementById('analyse').click();
  })()`);
  const case3Fields = {
    pdSurname:'NORTHWIND', pdGiven:'Alice Eleanor Westerly', pdGender:'Female', pdDob:'12/01/1990',
    pdPassport:'CASE3TEST', pdNationality:'Malaysia', pdInterdiction:'SIN Singapore',
    tdFlightNumber:'NZ281', tdPnrNumber:'CASE03', tdOriginPort:'SIN Singapore', tdTransit1:'', tdTransit2:'',
    tdArrivalPort:'AKL Auckland', tdArrivalDate:'17/11/2026', tdArrHour:'09', tdArrMin:'00',
    tdDepartureDate:'16/11/2026', tdDepHour:'23', tdDepMin:'00', bdBookingDate:'01/11/2026',
    bdBaggageWeight:'1 bag, 22 kg total (pooled)', bdReturnDate:'20/11/2026', bdTravelAgency:''
  };
  for (const input of [case3.sample, '', 'UNH+1+PNRGOV:11:1:IA\'SRC\'SSR+DOCS\'', case3.sample]) {
    await analyse(input);
    if (input === case3.sample) {
      await until(() => ev("document.getElementById('tdPnrNumber').value === 'CASE03'"));
      assert.deepEqual(await ev("[...document.querySelectorAll('#passengerList input')].map(input => input.checked)"), [true]);
      assert.deepEqual(await ev(`Object.fromEntries(${JSON.stringify(Object.keys(case3Fields))}.map(id => [id, document.getElementById(id).value]))`), case3Fields);
      assert.match(await ev("document.getElementById('parseNotice').textContent"), /document reference.*conflicts/);
    } else {
      await until(() => ev("!document.getElementById('analyse').disabled"));
      assert.equal(await ev("document.querySelectorAll('#passengerList input').length"), 0);
      assert.equal(await ev("document.getElementById('pdPassport').value"), '');
      const notice = await ev("document.getElementById('parseNotice').textContent");
      if (input) assert.match(notice, /no supported passenger/i);
      else assert.equal(notice, '');
    }
  }
  console.log('Case #3 Edge file:// passed: one selected passenger, all automatic fields, retained warning and fresh state after blank, malformed and repeated input.');
} else {
  console.log('Case #3 Edge scenario skipped: it requires engine 1.0.6 or later.');
}

const case5 = require('./case-5.cjs');
await ev(byId('raw')+'.value='+JSON.stringify(case5.sample));
await click('analyse');
await until(()=>ev(byId('tdPnrNumber')+".value==='DEMO05' && !"+byId('analyse')+'.disabled'));
assert.equal(await ev("document.querySelectorAll('#passengerList input').length"),1);
assert.deepEqual(await ev('Object.fromEntries('+JSON.stringify(Object.keys(case5.fields))+
  '.map(id=>[id,document.getElementById(id).value]))'),case5.fields);
assert.equal(await ev(byId('pdAms')+'.value'),'');
const case5Clipboard=(await copyWithChecklist()).legacy;
const firstEight=case5Clipboard.split('\n').slice(0,8);
assert.deepEqual(firstEight,['NORTHWIND','','Female','08/11/2000','','India','DEMOCASE5','NAN']);
console.log('Case #5 Edge passed: one traveller, all Personal Details and POI clipboard fields.');

const inbound = "TIF+PREFILL:I+SAMPLE:A:1'RCI+NZ:STAY01'TVL+161126:1800:171126:0900+SIN+AKL+NZ+281:A'RPI+1+HK'";
const onward = (date, time = '1200', status = 'HK', flight = 288) =>
  "TVL+" + date + ":" + time + ":" + date + ":2100+AKL+SIN+NZ+" + flight + ":Y'RPI+1+" + status + "'";
const shortStay = 'document.querySelector("#offshoreChecklist input[value=\\"14\\"]")';
const shortStayState = () => ev("(() => { const input = " + shortStay +
  "; return [input.checked,input.disabled,getComputedStyle(input.parentNode).color]; })()");
const analyseStay = async raw => {
  await ev(byId('raw') + '.value=' + JSON.stringify(raw));
  await click('analyse');
  await until(() => ev(byId('tdPnrNumber') + ".value==='STAY01' && !" + byId('analyse') + '.disabled'));
};
const green = [true, false, 'rgb(94, 129, 29)'];
await analyseStay(inbound + onward('301126'));
assert.deepEqual(await shortStayState(), green);
const soloChoice = "document.querySelector('#offshoreChecklist input[value=\"3\"]')";
const regionChoice = "document.querySelector('#offshoreChecklist input[value=\"73\"]')";
const nationalityPortChoice = "document.querySelector('#offshoreChecklist input[value=\"1\"]')";
assert.equal(await ev(soloChoice + '.checked'), true);
await ev(soloChoice + '.click()');
assert.equal(await ev(regionChoice + '.checked'), true);
await ev(regionChoice + '.click()');
assert.equal(await ev("getComputedStyle(document.querySelector('.offshore-option[data-prefilled] input')).accentColor"), green[2]);
assert.deepEqual(await ev(allChoices + '.filter(input => input.checked).map(input => input.value)'), ['14']);
const greenOnly = await copyWithChecklist();
assert.deepEqual(greenOnly.checklist.selected, ['14']);
assert.ok(greenOnly.legacy.includes('\n---NEXT---\n'));
await ev(choice(1) + '.click()');
const mixedTicks = await copyWithChecklist();
assert.deepEqual(mixedTicks.checklist.selected, ['45','14']);
assert.equal(mixedTicks.legacy, greenOnly.legacy);
await ev(shortStay + '.parentNode.click()');
assert.deepEqual(await shortStayState(), neutral);
assert.deepEqual((await copyWithChecklist()).checklist.selected, ['45']);
await ev(choice(1) + '.click()');
assert.equal(await copyPOI(), greenOnly.legacy);
await ev(shortStay + '.parentNode.click()');
assert.deepEqual(await shortStayState(), manual);
assert.deepEqual((await copyWithChecklist()).checklist.selected, ['14']);
const uncertainStays = [
  inbound + onward('011226'), // Exactly 14 calendar days.
  inbound,
  inbound + onward('301126','1200','HL'),
  inbound + onward('301126','1200','HX'),
  inbound + onward('301126') + onward('011226','1200','HK',289),
  inbound + onward('171126','0800'),
  inbound + onward('301126').replace('301126:1200','301126:'),
  "TIF+OTHER:I+SECOND:A:2'" + inbound + onward('301126'),
];
for (const raw of uncertainStays) {
  await analyseStay(raw);
  assert.deepEqual(await shortStayState(), neutral);
}
await analyseStay(inbound + onward('171126','1200'));
assert.deepEqual(await shortStayState(), green);
console.log('PNR prefill Edge passed: 13-day and same-day bookings, exclusive 14-day limit, unknown, unconfirmed, cancelled, competing and reversed itineraries, grouped booking, and green-to-red officer override.');
console.log('POI selection transfer Edge passed: green-only, mixed green and red, cleared green, disabled baggage exclusion, and unchanged legacy notes.');

const documentFor = (dob, sex, passport = 'DEMO0007') =>
  "SSR+DOCS:HK:1:NZ:::::/P/NZL/" + passport + "/NZL/" + dob + "/" + sex + "/12JAN35/PREFILL/SAMPLE+::1'";
const automaticChoices = () => ev(allChoices +
  ".filter(input => !['3','73','1'].includes(input.value) && input.checked && input.parentElement.hasAttribute('data-prefilled')).map(input => input.value)");
const rules = [
  [documentFor('17NOV06','M'), ['7','32']], // 20 on arrival.
  [documentFor('18NOV06','M'), ['32']],     // Still 19.
  [documentFor('18NOV80','F'), ['7']],      // Still 45.
  [documentFor('17NOV80','F'), []],         // 46 on arrival.
  [documentFor('17NOV25','MI'), []],        // Infant marker is not an adult passenger fact.
  [documentFor('17NOV01','') + documentFor('17NOV01','F','DEMO0008'), []],
  [documentFor('','M'), ['32']],           // Explicit code can stand on its own.
];
for (const [documentSegment, expected] of rules) {
  await analyseStay(inbound + documentSegment);
  assert.deepEqual(await automaticChoices(), expected);
}
await analyseStay(inbound.replace("RPI+1+HK'", '') + documentFor('17NOV06','M'));
assert.deepEqual(await automaticChoices(), ['32']);
await analyseStay(inbound + onward('160127') + documentFor('17NOV06','M'));
assert.deepEqual(await automaticChoices(), ['7','32']);
await analyseStay(inbound + onward('170127') + documentFor('17NOV06','M'));
assert.deepEqual(await automaticChoices(), ['7','32','4']);
const monthEnd = inbound.replace('161126:1800:171126:0900', '300726:1800:310726:0900');
await analyseStay(monthEnd + onward('290926'));
assert.deepEqual(await automaticChoices(), []);
await analyseStay(monthEnd + onward('300926'));
assert.deepEqual(await automaticChoices(), ['4']);
console.log('Additional PNR rules Edge passed: matched document facts, inclusive ages 20 and 45, missing/conflicting documents, confirmed arrival, and two-calendar-month threshold including month end.');

const airNzEconomy = inbound.replace('+NZ+281:A', '+NZ:NZ+281:Y');
const ticket = "TKT+0000000000001:T'";
const cash = "FOP+CA::100.00'";
const withTicket = (pnr, ticketAndPayment) => pnr.replace("TVL+", ticketAndPayment + "TVL+");
await analyseStay(withTicket(airNzEconomy, ticket + "DAT+710:151126'" + cash));
assert.deepEqual(await automaticChoices(), ['10','75']);
assert.deepEqual((await copyWithChecklist()).checklist.selected, ['73','3','10','75']);
const manualEconomy = [
  inbound.replace("RPI+1+HK'", "TVL+++++999'RPI+1+HK'"), // Alternate flight supplied without an operator.
  airNzEconomy.replace('281:Y','281:U'),
  airNzEconomy.replace('281:Y','281:F'), // Not in Economy across all NZ route categories.
  airNzEconomy.replace('281:Y','281'),
  airNzEconomy.replace('NZ:NZ','NZ:SQ'),
  airNzEconomy.replace('NZ:NZ','ZZ:ZZ'),
  airNzEconomy + onward('011226').replace('+NZ+288:Y','+NZ:NZ+288:J'),
];
for (const pnr of manualEconomy) {
  await analyseStay(pnr);
  assert.deepEqual(await automaticChoices(), []);
}
const manualPayment = [
  cash,
  ticket + "FOP+CC::100.00'",
  ticket + "FOP+CA:2:100.00'",
  ticket + "FOP+CA::0'",
  ticket + "FOP+CA::50.00+CC::50.00'",
  ticket + cash + "TKT+0000000000002:T'",
  "TKT+0000000000001:T:2'" + cash,
  "TKT+:700'" + cash,
];
for (const evidence of manualPayment) {
  await analyseStay(withTicket(inbound, evidence));
  assert.deepEqual(await automaticChoices(), []);
}
await analyseStay("TIF+OTHER:I+SECOND:A:2'" + withTicket(airNzEconomy, ticket + cash));
assert.deepEqual(await automaticChoices(), []);
console.log('Cabin and payment Edge passed: published Air NZ Economy classes and explicit cash on one ticket; unknown cabin, codeshares, mixed cabins, historical and mixed payment, and ambiguous ticket ownership remain manual.');

const legWithCabin = (pnr, carrier, bookingClass) =>
  pnr.replace('+NZ+281:A', '+' + carrier + ':' + carrier + '+281:' + bookingClass);
for (const [carrier, bookingClass] of [['SQ','E'], ['MH','O'], ['CX','Y'], ['QF','X'], ['EK','U'],
  ['VA','W'], ['QR','W'], ['AA','B'], ['UA','U'], ['AC','U'], ['CA','P'], ['FJ','R']]) {
  await analyseStay(legWithCabin(inbound, carrier, bookingClass));
  assert.deepEqual(await automaticChoices(), ['75'], carrier + ' ' + bookingClass);
}
await analyseStay(legWithCabin(inbound.replace('SIN+AKL','HKG+CHC'), 'CX','Y'));
assert.deepEqual(await automaticChoices(), ['75']);
await analyseStay(legWithCabin(inbound.replace('SIN+AKL','WLG+SYD'), 'QF','Y'));
assert.deepEqual(await automaticChoices(), ['75']);
await analyseStay(legWithCabin(inbound.replace('SIN+AKL','AKL+CHC'), 'JQ','Y') + "APD+320'");
assert.deepEqual(await automaticChoices(), ['75']);
await analyseStay(legWithCabin(inbound.replace('SIN+AKL','AKL+CHC'), 'JQ','Y') + "APD+788'");
assert.deepEqual(await automaticChoices(), []);
await analyseStay(legWithCabin(inbound.replace('SIN+AKL','SIN+HKG'), 'SQ','E'));
assert.deepEqual(await automaticChoices(), []);
const overseasOnly = "TVL+151126:1200:151126:1600+HKG+SIN+ZZ+100:J'RPI+1+HK'";
const nzTransit = legWithCabin(inbound, 'SQ','E') + onward('011226').replace('+NZ+288:Y','+QF:QF+288:Y');
await analyseStay(nzTransit.replace("TVL+", overseasOnly + "TVL+"));
assert.deepEqual(await automaticChoices(), ['75','56']);
await analyseStay(nzTransit.replace('QF:QF','QF:SQ'));
assert.deepEqual(await automaticChoices(), []);
await analyseStay(airNzEconomy + "TVL++AKL+SYD++OPEN'");
assert.deepEqual(await automaticChoices(), ['19']);
await analyseStay(inbound + "TVL++LHR+ORD++OPEN'");
assert.deepEqual(await automaticChoices(), []);
await analyseStay(inbound + "TVL++AKL+SYD++OPEN'RPI+1+HX'");
assert.deepEqual(await automaticChoices(), []);
await analyseStay(inbound + "EQN+1'RCI+NZ:ORIG01:P:151126'");
assert.deepEqual(await automaticChoices(), ['49']);
for (const suffix of ["RCI+NZ:ORIG01:P:151126'", "EQN+1'RCI+NZ:ORIG01::151126'",
  "EQN+1'RCI+NZ:STAY01:P:151126'", "ABI+1'SAC+++A'EQN+1'RCI+NZ:ORIG01:P:151126'"]) {
  await analyseStay(inbound + suffix);
  assert.deepEqual(await automaticChoices(), []);
}
console.log('NZ itinerary rules Edge passed: carrier-specific cabin classes, arrival/departure/domestic/transit airport scope, ignored overseas legs, explicit OPEN and split markers, and independently verified different NZ-bound/onward carriers.');

const nextArrival = "TVL+091226:1800:101226:0900+SIN+AKL+NZ+283:Y'";
const confirmedHeader = "UNH+1+PNRGOV:11:1:IA'TVL+161126:1800:171126:0900+SIN+AKL+NZ+0281'SRC'";
const multipleArrivals = inbound + documentFor('19APR93','F') + onward('301126') + nextArrival;
const ageChoice = "document.querySelector('#offshoreChecklist input[value=\"7\"]')";
const currentAgeAndSolo = () => ev('[' + ageChoice + '.checked,' + soloChoice + '.checked]');
await analyseStay(confirmedHeader + multipleArrivals + "UNT+1+1'");
assert.deepEqual(await currentAgeAndSolo(), [true,true]);
assert.deepEqual(await shortStayState(), green);
assert.deepEqual((await copyWithChecklist()).checklist.selected, ['7','73','1','14','3']);
await analyseStay(confirmedHeader + multipleArrivals + onward('291126','1200','HK',289) + "UNT+1+1'");
assert.deepEqual(await shortStayState(), neutral);
await analyseStay(multipleArrivals);
assert.deepEqual(await currentAgeAndSolo(), [false,false]);
await analyseStay(confirmedHeader.replace('0281','0282') + multipleArrivals + "UNT+1+1'");
assert.deepEqual(await currentAgeAndSolo(), [false,false]);
await analyseStay(confirmedHeader + multipleArrivals.replace('RPI+1+HK','RPI+2+HK') + "UNT+1+1'");
assert.deepEqual(await currentAgeAndSolo(), [true,false]);
await analyseStay(confirmedHeader + "TIF+DEMO GROUP:G'" + multipleArrivals + "UNT+1+1'");
assert.deepEqual(await currentAgeAndSolo(), [true,false]);
await analyseStay(confirmedHeader + multipleArrivals + "EQN+1'RCI+NZ:OTHER1:P:151126'UNT+1+1'");
assert.deepEqual(await currentAgeAndSolo(), [true,false]);
const sharedArrival = 'TVL+161126:1800:171126:0900+SIN+AKL+NZ+281:Y';
const sharedDocs = "TIF+DEMO:I+ALICE:A:1'SSR+DOCS:HK:1:NZ:::::/P/NZL/DEMOAGE1/NZL/12JAN90/F/12JAN30/DEMO/ALICE+::1'TIF+SAMPLE:I+BOB:A:2'SSR+DOCS:HK:1:NZ:::::/P/NZL/DEMOAGE2/NZL/20FEB10/M/12JAN30/SAMPLE/BOB+::2'";
const sharedBooking = (header, quantity) => "UNH+1+PNRGOV:11:1:IA'"+header+"'SRC'RCI+NZ:STAY01'"+sharedDocs+sharedArrival+"'RPI+"+quantity+"+HK'UNT+1+1'";
await analyseStay(sharedBooking(sharedArrival,2));
assert.deepEqual(await currentAgeAndSolo(), [true,false], 'Age should use the matched arrival for the first confirmed traveller');
await passenger(1);
assert.deepEqual(await currentAgeAndSolo(), [false,false], 'A second traveller outside the age range stays clear');
await passenger(0);
assert.deepEqual(await currentAgeAndSolo(), [true,false], 'Switching back restores the first traveller’s own age flag');
for(const [header,quantity] of [[sharedArrival,1],[sharedArrival,3],[sharedArrival.replace('281','282'),2]]){
  await analyseStay(sharedBooking(header,quantity));
  assert.deepEqual(await currentAgeAndSolo(), [false,false]);
}
console.log('Case #4 Edge passed: per-traveller age on a matched shared arrival, age range and traveller switching, mismatched seat count and push flight withheld, no solo prefill.');


const prefillForSelection=()=>ev(allChoices +
  ".filter(input=>input.checked&&input.parentElement.hasAttribute('data-prefilled')).map(input=>input.value)");
await analyseStay(sharedBooking(sharedArrival,2));
assert.deepEqual(await prefillForSelection(), ['7']);
await ev(ageChoice+'.click()');
await ev(choice(1)+'.click()');
assert.ok((await copyWithChecklist()).checklist.selected.includes('45'));
await passenger(1);
assert.deepEqual(await prefillForSelection(), ['32']);
assert.deepEqual((await copyWithChecklist()).checklist.selected, ['32']);
assert.ok(await ev('!'+choice(1)+'.checked'));
await passenger(0);
assert.deepEqual(await prefillForSelection(), []);
assert.deepEqual((await copyWithChecklist()).checklist.selected, ['45']);
await passenger(1);
assert.deepEqual(await prefillForSelection(), ['32']);
await analyseStay(sharedBooking(sharedArrival,2));
assert.deepEqual(await prefillForSelection(), ['7']);
assert.ok(await ev('!'+choice(1)+'.checked'));
console.log('Passenger switching Edge passed: record-specific green age and gender, matching clipboard, isolated officer edits and fresh prefills after Analyse.');

console.log('Flight-push Edge passed: Age and Solo use the uniquely matched confirmed inbound flight, with group, split, more than one seat, and missing or mismatched header checked.');

const firstExit = onward('191126').replace('+NZ+288:Y','+FJ+288:Q');
const laterBusinessExit = onward('111226').replace('+NZ+288:Y','+NZ+290:J');
const visit = confirmedHeader + multipleArrivals.replace(onward('301126'), firstExit)
  .replace('+NZ+281:A', '+NZ+281:Y') + laterBusinessExit + "UNT+1+1'";
await analyseStay(visit);
assert.deepEqual((await copyWithChecklist()).checklist.selected, ['7','73','1','14','3','75','56']);

const departureFlags = () => ev('[' + regionChoice + '.checked,' + nationalityPortChoice + '.checked]');
const sameCountryDoc = documentFor('19APR93','F').replace('/NZL/DEMO0007/NZL/', '/SGP/DEMO0007/SGP/');
await analyseStay(inbound + sameCountryDoc);
assert.deepEqual(await departureFlags(), [true,false]);
await analyseStay(inbound + documentFor('19APR93','F'));
assert.deepEqual(await departureFlags(), [true,true]);
await analyseStay(inbound.replace('SIN+AKL','SYD+AKL') + documentFor('19APR93','F'));
assert.deepEqual(await departureFlags(), [false,true]);
await analyseStay(inbound.replace('SIN+AKL','CDG+AKL') + documentFor('19APR93','F'));
assert.deepEqual(await departureFlags(), [false,true]);
await analyseStay(inbound.replace('SIN+AKL','LAX+AKL') + documentFor('19APR93','F'));
assert.deepEqual(await departureFlags(), [false,true]);
const overseasConnection = "TVL+151126:1000:151126:1100+KUL+SIN+MH+222:Y'RPI+1+HK'";
await analyseStay(inbound.replace('TVL+', overseasConnection + 'TVL+') + documentFor('19APR93','F'));
assert.deepEqual(await departureFlags(), [false,false]);
console.log('Booking chronology Edge passed: current visit separated from a later visit, mixed cabin outside the visit ignored, competing onward travel withheld, and departure region and nationality guarded by agreed origin and boarding countries.');

const option = value => "document.querySelector('#offshoreChecklist input[value=\"" + value + "\"]')";
const toggle = value => ev(option(value) + '.parentNode.click()');
const optionState = value => ev("(() => { const input = " + option(value) +
  "; return [input.checked,input.disabled,getComputedStyle(input.parentNode).color]; })()");
await analyseStay(inbound + onward('191126'));
assert.deepEqual(await optionState('14'), green);
assert.deepEqual(await optionState('4'), disabled);
await toggle('4');
assert.deepEqual(await optionState('4'), disabled);
await toggle('14');
assert.deepEqual(await optionState('4'), neutral);
await ev(option('4') + '.focus()');
for (const type of ['keyDown', 'keyUp']) {
  await cmd('Input.dispatchKeyEvent', {type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32});
}
assert.deepEqual(await optionState('4'), manual);
assert.deepEqual(await optionState('14'), disabled);
await toggle('4');
assert.deepEqual(await optionState('14'), neutral);
await toggle('14');
assert.deepEqual(await optionState('14'), manual);
assert.deepEqual(await optionState('4'), disabled);
await analyseStay(inbound + onward('170127'));
assert.deepEqual(await optionState('4'), green);
assert.deepEqual(await optionState('14'), disabled);

await analyseStay(inbound);
assert.deepEqual(await optionState('3'), green);
assert.deepEqual(await optionState('13'), disabled);
assert.deepEqual(await optionState('60'), disabled);
await toggle('3');
await toggle('13');
await toggle('60');
assert.deepEqual(await optionState('13'), manual);
assert.deepEqual(await optionState('60'), manual);
assert.deepEqual(await optionState('3'), disabled);
await toggle('13');
assert.deepEqual(await optionState('3'), disabled);
await toggle('60');
assert.deepEqual(await optionState('3'), neutral);

await analyseStay(withTicket(inbound, ticket) + documentFor('19APR93','F'));
await toggle('2');
assert.deepEqual(await optionState('77'), disabled);
await toggle('72');
assert.deepEqual(await optionState('76'), disabled);
assert.deepEqual(await optionState('28'), disabled);
const scoped = (await copyWithChecklist()).checklist;
assert.equal(scoped.singleTicket, true);
assert.equal(scoped.singlePassport, true);
assert.ok(scoped.selected.includes('2') && scoped.selected.includes('72'));
assert.ok(!scoped.selected.includes('77') && !scoped.selected.includes('76'));

await analyseStay(withTicket(inbound, ticket + "TKT+0000000000002:T'") +
  documentFor('19APR93','F') + documentFor('19APR93','F','DEMO9999'));
await toggle('2');
assert.deepEqual(await optionState('77'), neutral);
await toggle('72');
assert.deepEqual(await optionState('76'), neutral);
const unscoped = (await copyWithChecklist()).checklist;
assert.equal(unscoped.singleTicket, undefined);
assert.equal(unscoped.singlePassport, undefined);
console.log('Linked indicators Edge passed: both stay directions, green and red states, keyboard and label toggles, solo versus group with compatible group ticks, and scoped passport and ticket conflicts.');


await cmd('Page.reload',{ignoreCache:true});
await loaded(currentVersion);
assert.equal(await ev("document.getElementById('auCheck').hidden"), true);
await ev("Date.now=()=>Date.UTC(2026,10,16,23,15);document.getElementById('raw').value="+JSON.stringify(itinerary)+";document.getElementById('analyse').click()");
await until(()=>ev("!document.getElementById('auCheck').hidden"));
await click('auCheck');
assert.equal(await ev("document.getElementById('auEmailBox').nextElementSibling.id"),'passengerBox');
assert.deepEqual(await ev("[...document.querySelectorAll('#auEmailBox button')].map(button=>button.textContent)"),['To','CC','Subject','E-mail Body']);
assert.equal(await ev("document.querySelector('#auEmailBox input:not([type=checkbox]), #auEmailBox textarea, #auEmailBox table')===null"),true);
const auChoices="[...document.querySelectorAll('#auPassengerOptions input')]";
const toggleAuPassenger=index=>ev(auChoices+'['+index+'].click()');
const copyAuBody=async()=>{
  const count=await ev('window.copied.length');
  await ev("document.querySelector('[data-au-copy=body]').click()");
  await until(()=>ev('window.copied.length==='+String(count+1)));
  return ev('window.formatted.at(-1)');
};
assert.deepEqual(await ev(auChoices+'.map(input=>input.checked)'),[true,true]);
for(const [index,key] of ['to','cc','subject','body'].entries()){
  await ev("document.querySelector('[data-au-copy="+key+"]').click()");
  await until(()=>ev('window.copied.length==='+String(index+1)+" && document.getElementById('auEmailStatus').textContent.startsWith('Copied')"));
}
const auCopies=await ev('window.copied');
assert.deepEqual(auCopies.slice(0,2), [testAuEmail.to,testAuEmail.cc]);
assert.equal(auCopies[2],'Request for information');
assert.match(auCopies[3],/^Greetings,\n\nWe would appreciate/);
assert.match(auCopies[3],/Surname: TESTER\nForenames: Alice/);
assert.match(auCopies[3],/Passenger 1\nSurname: TESTER/);
assert.match(auCopies[3],/Passenger 2\nSurname: OTHER\nForenames: Bob/);
assert.equal((auCopies[3].match(/Journey status: Pre-arrival\nTime until arrival in NZ: 1 h 15 min/g)||[]).length,2);
assert.match(auCopies[3],/Time until arrival in NZ: 1 h 15 min\n\nThis information/);
assert.doesNotMatch(auCopies[3],/Thank you and regards|\[NAME\]|Border Officer/);
const auHtml=(await ev('window.formatted.at(-1)')).html;
assert.match(auHtml,/<\/table><p style="margin:0"><br><\/p>/);
assert.equal((auHtml.match(/<table\b/g)||[]).length,2);
await toggleAuPassenger(0);
const otherOnly=await copyAuBody();
assert.match(otherOnly.plain,/Surname: OTHER\nForenames: Bob/);
assert.doesNotMatch(otherOnly.plain,/TESTER|TEST0001|Passenger 2/);
await toggleAuPassenger(1);
const beforeEmptyAu=await ev('window.copied.length');
await ev("document.querySelector('[data-au-copy=body]').click()");
assert.match(await ev("document.getElementById('auEmailStatus').textContent"),/Select at least one passenger/);
assert.equal(await ev('window.copied.length'),beforeEmptyAu);
await toggleAuPassenger(0);
const firstOnly=await copyAuBody();
assert.match(firstOnly.plain,/Surname: TESTER\nForenames: Alice/);
assert.doesNotMatch(firstOnly.plain,/OTHER|TEST0002/);
await passenger(1);
assert.equal(await ev("document.getElementById('auEmailBox').hidden"),true);
await click('auCheck');
assert.deepEqual(await ev(auChoices+'.map(input=>input.checked)'),[true,true]);
await toggleAuPassenger(0);
const selectedOnly=await copyAuBody();
assert.match(selectedOnly.plain,/Surname: OTHER\nForenames: Bob/);
assert.doesNotMatch(selectedOnly.plain,/TEST0001/);
await ev("document.getElementById('tdArrHour').value='';document.getElementById('tdArrHour').dispatchEvent(new Event('change'))");
assert.equal(await ev("document.getElementById('auEmailBox').hidden"),true);
await click('auCheck');
assert.match((await copyAuBody()).plain,/Time until arrival in NZ: Unable to determine/);
await ev("document.getElementById('raw').dispatchEvent(new Event('input'))");
assert.equal(await ev("document.getElementById('auCheck').hidden && document.getElementById('auEmailBox').hidden"),true);
const twoBookings="SRC'"+itinerary+"SRC'TIF+UNRELATED:I+CASE:A:1'RCI+NZ:OUTS01'TVL+161126:2300:171126:1330+SIN+AKL+NZ+281:Y'";
await ev(byId('raw')+'.value='+JSON.stringify(twoBookings));
await click('analyse');
try {
  await until(()=>ev("document.querySelectorAll('#passengerList input').length===3"));
} catch (error) {
  throw Error(JSON.stringify(await ev("({count:document.querySelectorAll('#passengerList input').length, status:document.getElementById('parseNotice').textContent, analysing:document.getElementById('analyse').disabled})")), {cause:error});
}
assert.match(await ev(byId('passengerList')+'.textContent'),/DEMO02.*OUTS01/);
await click('auCheck');
assert.equal(await ev(auChoices+'.length'),2);
assert.doesNotMatch(await ev(byId('auPassengerOptions')+'.textContent'),/UNRELATED/);
console.log('AU Edge passed: all booking passengers selected by default, individual opt-outs including the current passenger, empty selection blocked, other booking excluded, and formatted text for each included passenger.');

await ev("document.getElementById('analyse').click()");
await until(()=>ev("!document.getElementById('offshoreChecklist').hidden"));
const nzHistory = id => "document.querySelector('#offshoreChecklist input[value="+JSON.stringify(id)+"]')";
for(const [selected,excluded] of [['61','81'],['81','61']]){
  await ev(nzHistory(selected)+'.click()');
  assert.ok(await ev(nzHistory(selected)+'.checked'));
  assert.ok(await ev(nzHistory(excluded)+'.disabled'));
  assert.ok(await ev('!'+nzHistory('83')+'.disabled'));
  const transfer=(await copyWithChecklist()).checklist.selected;
  assert.ok(transfer.includes(selected));
  assert.ok(!transfer.includes(excluded));
  await ev(nzHistory(selected)+'.click()');
}
console.log('NZ immigration-history Edge passed: both exclusion directions and independent foreign history.');

activePointer = alternate;
await cmd('Page.reload',{ignoreCache:true});
await loaded(nextVersion);
await ev("document.getElementById('raw').value="+JSON.stringify(sample)+";document.getElementById('analyse').click()");
await until(()=>ev("document.getElementById('parseNotice').textContent.includes('probe: fetch blocked')"));
assert.ok(await ev("document.getElementById('parseNotice').textContent.includes('probe: DOM and clipboard unavailable')"));
assert.ok(!browserTraffic.includes('/probe'));
activePointer = initial;
await cmd('Page.reload',{ignoreCache:true});
try { await loaded(currentVersion); } catch (error) { throw Error(await ev("document.getElementById('engineStatus')?.textContent") || error.message); }
await ev("document.getElementById('raw').value="+JSON.stringify(sample)+";document.getElementById('analyse').click()");
await until(()=>ev("document.getElementById('pdSurname').value==='TESTER'"));
assert.doesNotMatch(await ev("document.getElementById('parseNotice').textContent"), /probe:/);
assert.deepEqual(await ev('window.releaseAttempts'),
  [pointer,...[bundle,...assetNames].map(name=>'/'+release.commit+'/mypoi-v5/'+name)]);
assert.ok(browserTraffic.includes('/'+alternateCommit+'/mypoi-v5/pnr-engine-'+nextVersion+'.js'));

brokenAsset = {name:bundle,bytes:Buffer.from('modified')};
await cmd('Page.reload',{ignoreCache:true});
await until(()=>ev("document.getElementById('engineStatus')?.textContent.includes('file verification failed')"));
brokenAsset = {name:'poi-notes.txt'};
await cmd('Page.reload',{ignoreCache:true});
await until(()=>ev("document.getElementById('engineStatus')?.textContent.includes('HTTP 404')"));
await ev("document.getElementById('raw').value="+JSON.stringify(sample)+";document.getElementById('analyse').click()");
await until(()=>ev("document.getElementById('parseNotice').textContent.includes('Analysis unavailable')"));
assert.equal(await ev("document.querySelectorAll('#passengerList input').length"),0);
assert.equal(await ev('window.copied.length'),0);
assert.ok((await ev('window.releaseAttempts')).every(url=>!/\/mypoi-v[34](?:\/|-|$)/.test(url)));
assert.ok(browserTraffic.every(url=>url===pointer || /^\/[a-f0-9]{40}\/mypoi-v5\//.test(url)));
assert.ok(requests.filter(r=>/^https?:/.test(r.url)).every(r=>new URL(r.url).hostname==='127.0.0.1'));
console.log('Independence passed: identical HTML switched and rolled back by manifest only, v3 blocked, corrupt engine and missing notes rejected.');
assert.ok(requests.filter(r=>/^https?:/.test(r.url)).every(r=>r.method==='GET'&&!r.postData&&!r.url.includes('DEMO01')&&!r.url.includes('DEMO02')&&!r.url.includes('CASE03')));
console.log('Edge file:// passed: v4 manifest load, worker fetch blocked, no DOM/clipboard, baseline parity for 29 fields and all five copy payloads, passenger selection and manual edits, timed interdiction port selection, missing-field highlighting and the TD alert clipboard workflow.');
socket.close();

}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{
  edge.kill();
  server.closeAllConnections();
  server.close();
  edge.unref();
  setTimeout(()=>{try{fs.rmSync(temp,{recursive:true,force:true});}catch {} process.exit(process.exitCode || 0);},1000);
});
