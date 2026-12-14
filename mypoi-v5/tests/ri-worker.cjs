const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const read=f=>fs.readFileSync(__dirname+'/../'+f,'utf8');
const context={air:JSON.parse(read('airports.json')),nat:JSON.parse(read('nationalities.json')),ports:{},now:Date.UTC(2026,11,13)};
let call,answer;
const env=vm.createContext({addEventListener:(_,fn)=>call=fn,postMessage:m=>answer=m});
vm.runInContext(read(JSON.parse(read('engine-latest.json')).engine)+'\n'+read('worker-entry.js'),env);
const inbound="TVL+150127:0900:150127:1400+SYD+AKL+NZ+102:Y'";
const person="TIF+TEST:I+KATE:A:1'SSR+DOCS:HK:1:NZ:::::/P/AUS/TEST001/AUS/01JAN94/F/01JAN30/TEST/KATE+::1'";
function analyse({date='',extra='',after='',pax=person,seats=1,complete=true,origin='SYD'}={}){
 const body="UNH+1+PNRGOV:11:1:IA'"+inbound+"SRC+1'RCI+NZ:DEMO"+(date?'::'+date:'')+"'"+pax+extra+inbound+"RPI+"+seats+"+HK'"+after;
 const raw=("UNB+UNOA:4+EXAMPLE+TEST+261213:1200+1'"+body+(complete?"UNT+"+body.split("'").length+"+1'UNZ+1+1'":'')).replaceAll('SYD',origin);
 call({data:{method:'analyse',args:[raw,context]}});
 return answer.result.bookings[0];
}
test('booking timing preserves zero and leaves missing or future dates unknown',()=>{
 for(const [date,n] of [['150127',0],['120127',3],['080127',7],['011226',45],['160127',null],['',null]])assert.equal(analyse({date}).daysBeforeTravel,n);
});
test('no onward requires complete message and no active exit',()=>{
 assert.equal(analyse().noApparentOnward,true);
 assert.equal(analyse({complete:false}).noApparentOnward,false);
 assert.equal(analyse({after:"TVL+220127:0900:220127:1000+AKL+SYD+NZ+103:Y'RPI+1+HK'"}).noApparentOnward,false);
});
test('passport date proxy has positive and negative controls',()=>{
 for(const [expiry,expected] of [['05DEC36',true],['01JAN30',false],['31DEC36',false]])assert.equal(analyse({pax:person.replace('01JAN30',expiry)}).passengers[0].documentFacts.recentPassport,expected);
});
test('ticket payer requires clear evidence',()=>{
 for(const [name,expected] of [['OTHER PERSON',true],['TEST KATE',false],['',false]])assert.equal(analyse({extra:"TKT+9990000000001'FOP+CC'IFT+4:43+"+name+"'"}).passengers[0].thirdPartyPayer,expected);
});
test('distinct cancellations only',()=>{
 const leg="TVL+140127:0900:140127:1400+SYD+AKL+NZ+103:Y'RPI+1+HX'";
 assert.equal(analyse({after:leg+leg}).repeatedCancellations,false);
 assert.equal(analyse({after:leg+leg.replace('103:Y','104:Y')}).repeatedCancellations,true);
});
test('mixed group adult age requires matching seat count',()=>{
 const pax=person+"TIF+TEST:I+SAM:C:2'";
 assert.equal(analyse({pax,seats:2}).passengers[0].documentFacts.ageOnArrival,33);
 assert.equal(analyse({pax,seats:1}).passengers[0].documentFacts.ageOnArrival,undefined);
});

const html=read('RI.html');
const record=vm.runInContext('('+html.slice(html.indexOf('function makeRecord'),html.indexOf('const riskBands')).trim()+')',env);
const outbound=date=>"TVL+"+date+":0900:"+date+":1100+AKL+SYD+NZ+103:Y'RPI+1+HK'";
const cancelled="TVL+140127:0900:140127:1400+SYD+AKL+NZ+103:Y'RPI+1+HX'";
const ticket="TKT+9990000000001:T:1'";
const mixed={pax:person+"TIF+TEST:I+SAM:C:2'",seats:2};
const samples=[
 [4,{after:outbound('160427')},{after:outbound('150227')}],
 [14,{after:outbound('200127')},{after:outbound('290127')}],
 [2,{date:'110127'},{date:'100127'}],
 [77,{date:'100127'},{date:'311226'}],
 [7,mixed,{...mixed,seats:1}],
 [32,{pax:person.replace('/F/','/M/')},{}],
 [48,{date:'150127'},{date:'140127'}],
 [9,{pax:person.replace('01JAN30','05DEC36')},{}],
 [73,{origin:'SIN'},{}],
 [1,{pax:person.replace('/AUS/01JAN94','/NZL/01JAN94')},{}],
 [3,{},mixed],
 [49,{extra:"EQN+1'RCI+NZ:PARENT:P'"},{}],
 [12,{extra:ticket+"FOP+CC'IFT+4:43+TEST OTHER'"},{extra:ticket+"FOP+CC'IFT+4:43+KATE TEST'"}],
 [10,{extra:ticket+"FOP+CA'"},{extra:ticket+"FOP+CC'"}],
 [75,{},mixed],
 [74,{after:cancelled+cancelled.replace('103:Y','104:Y')},{after:cancelled+cancelled}],
 [19,{after:"TVL++AKL+SYD+NZ+OPEN'"},{}],
 [56,{},{after:outbound('200127')}]
];
for(const [id,positive,negative] of samples){
 test('automatic indicator '+id+' selects and clears',()=>{
  for(const [input,expected] of [[positive,true],[negative,false]]){
   const book=analyse(input);
   assert.equal(record(book.passengers[0],book).selected.has(String(id)),expected);
  }
 });
}
