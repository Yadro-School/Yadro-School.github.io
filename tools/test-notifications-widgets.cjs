// Run: node tools/test-notifications-widgets.cjs
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
function integration(file){
 const h=fs.readFileSync(path.join(root,file),'utf8');
 const m=h.match(/<script id="yd-notify-widgets-v1">([\s\S]*?)<\/script>/);
 assert.ok(m,'native integration must be bundled: '+file);
 for(const name of ['push_register','push_unregister','notify_prefs_get','assessment_feed','window.yadroNotifyPrefs?.mark("schedule")','window.yadroNotifyPrefs?.profileHtml()'])assert.ok(h.includes(name),name);
 return m[1];
}
const js=integration('app/index.html');
assert.equal(js,integration('index.html'),'mobile and website must use same bridge');
const context={module:{exports:{}},Intl,Date};
vm.runInNewContext(js,context);
const h=context.module.exports;
const now=new Date(2027,0,12,10,3),tomorrow=new Date(now);tomorrow.setDate(now.getDate()+1);
const record={subject:'Алгебра',teacher:'PRIVATE_TEACHER',room:'309',date:now,time:['09:35','10:15']};
const next={subject:'Физика',room:'204',date:now,time:['10:35','11:15'],change:{was:'Алгебра'}};
const data={now:+now,lessons:[record,next,{...next,date:tomorrow,time:['08:00','08:40'],subject:'Химия'},{...next,off:true}],homework:[{id:'hw1',subject:'Физика',text:'§ 31',due:+tomorrow,student:'PRIVATE_STUDENT'}],tests:[{subject:'Физика',due:+tomorrow,text:'Контрольная'}],grades:[{subject:'Алгебра',value:8,date:+now,owner:'PRIVATE_STUDENT'}],showGrades:false,liveActivity:false};
const snap=h.makeSnapshot(data);
assert.equal(snap.currentLesson.subject,'Алгебра');assert.equal(snap.nextLesson.subject,'Физика');
assert.equal(snap.day.tomorrowFirst.subject,'Химия');assert.equal(snap.schedule.length,3);
assert.equal(snap.grades.length,0);assert.equal(h.makeSnapshot({...data,showGrades:true}).grades[0].value,8);
assert.ok(!JSON.stringify(snap).includes('PRIVATE_'),'snapshot must not expose names');
assert.equal(h.normalPrefs({}).ch.push,0);
assert.equal(h.allowed({quiet:0,ev:{grade:0}},'grade','app',now),false);
assert.equal(h.allowed({quiet:1},'grade','app',new Date('2026-12-31T20:00:00Z')),false);
assert.equal(h.newItems(null,[{key:'one'}]).length,0);
assert.equal(h.newItems(['one'],[{key:'one'},{key:'two'}]).length,1);
assert.equal(h.makeSnapshot({...data,lessons:[{...record,time:['99:99','10:15']}]}).schedule.length,0);
console.log('Notification preferences, widget snapshot, privacy and bundle tests passed');
