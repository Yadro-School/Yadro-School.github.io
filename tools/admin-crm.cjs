// Тесты собранного сайта. Запуск с Node.js и Playwright. Все внешние запросы перехватываются.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const root=path.resolve(__dirname,'..')
const host='https://yadro-ed.ru'
async function check(browser,width,school){
  const p=await browser.newPage({viewport:{width,height:900},locale:'ru-RU'})
  p.setDefaultTimeout(10000)
  let calls=[],errors=[]
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,340))})
  p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))console.log(m.text().slice(0,160))})
  const user={id:'mock',role:'admin',name:'Администратор',email:'test@example.org',owner:!school,org:school?'other':''}
  const ticket={id:'m1',name:'Тест',contact:'test@example.org',topic:'Вход',text:'Не могу войти',status:'open',t:Date.now(),ag:{st:'wait',draft:'Добрый день',urg:true}}
  const fixtures={
    me:{user,school:{main:!school,name:'Тестовая школа'}}, users_list:{users:[user]},support_list:{items:[ticket]},
    reg_list:{apps:[{id:'r1',status:'pending',name:'Ученик',role:'student',t:Date.now()}]},
    lead_list:{items:[]},org_list:{items:[]},support_reply:{sent:true},sa_draft:{draft:'Второй ответ'},
    ag_pause:{off:true},ag_runs:{jobs:[{id:'support',when:'Каждые пять минут',off:false}],runs:{},stop:null},
    sa_get:{mode:'draft',run:{t:0},kb:[]},sa_set:{mode:'off',run:{t:0},kb:[]},
    err_list:{items:[{m:'Тестовый сбой',w:'Модуль',t:Date.now()}]},
    sec_stats:{days:[{ev:{login_ok:2,code_fail:4}}],lock:false,feed:[{many:true}]}
  }
  await p.route('**/*',async r=>{
    const u=new URL(r.request().url())
    if(u.origin===host){
      const f=path.resolve(root,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''))
      return f.startsWith(root+path.sep)&&fs.existsSync(f)?r.fulfill({path:f}):r.abort()
    }
    if(u.hostname==='functions.yandexcloud.net' && r.request().method()==='POST'){
      const data=r.request().postDataJSON(),a=data.a
      calls.push(a)
      const denied=school&&a==='lead_list'
      return r.fulfill({status:denied?403:200,headers:{'Access-Control-Allow-Origin':host},json:denied?{ok:false,error:'Нет доступа'}:{ok:true,docs:[],items:[],list:[],...fixtures[a]}})
    }
    return r.abort()
  })
  await p.addInitScript(()=>{
    localStorage.setItem('yadro-token','test-only')
    localStorage.setItem('yadro-crm-github-v2',JSON.stringify({questions:[{id:'q1',name:'Локальный вопрос',note:'Вопрос',answered:false}],leads:[],schools:[],tasks:[]}))
  })
  try {
    await p.goto(host+'/crm/')
    await p.waitForSelector(school?'[data-ticket]':'[data-tab=overview]')
    assert(!calls.some(a=>['sec_stats','err_list','ping','ag_runs'].includes(a)))
    if(!school){
      assert.match(await p.innerText('#main'),/Локальный вопрос|Вопрос/)
      if(width<600){
        await p.click('#open-menu')
        await p.click('#drawer [data-tab=support]')
      }else await p.locator('#nav [data-tab=support]').click()
    } else {
      assert.equal(await p.locator('[data-tab=leads]').count(),0)
      assert.doesNotMatch(await p.innerText('body'),/Локальный вопрос/)
    }
    await p.locator('[data-ticket=m1]').click()
    assert.equal(await p.inputValue('#ticket-form textarea'),'Добрый день')
    await p.click('#ticket-form [type=submit]')
    await p.waitForSelector('#ticket-form',{state:'hidden'})
    assert.equal(calls.filter(a=>a==='support_reply').length,1)
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('yadro-crm-github-v2')).questions[0].id),'q1')
    if(!school){
      await p.goto(host+'/crm/#/registrations')
      await p.waitForSelector('[href*="panel=access"]')
      assert.equal(await p.locator('[href*="panel=access"]').first().getAttribute('href'),host+'/?panel=access#admin')
    }
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    console.log('CRM OK',width,school?'school':'owner')
    assert.deepEqual(errors,[])
    if(school)return
    calls=[]
    await p.goto(host+'/?panel=access#admin')
    await p.waitForSelector('#yx [data-yx-ok]')
    assert.equal(await p.locator('#yx [data-yx-ib=sup]').count(),0)
    assert(!calls.includes('support_list'))
    assert.equal(await p.getAttribute('#yx a[href^="/crm/"]','href'),'/crm/')
    await p.click('[data-yx-s=sys]')
    await p.waitForSelector('#yx-errors')
    await p.getByText(/Тестовый сбой/).first().waitFor()
    assert.match(await p.innerText('#yx'),/e3c0ee2/)
    await p.click('[data-yx-sys=ag]')
    await p.waitForSelector('[data-sa-mode=off]')
    await p.click('[data-sa-mode=off]')
    await p.waitForSelector('[data-sa-mode=off][aria-selected=true]')
    assert(calls.includes('sa_set'))
    p.once('dialog',d=>d.accept())
    await p.click('[data-yx-job=support]')
    await p.waitForFunction(()=>document.querySelector('[data-yx-job="support"]')?.textContent.includes('Включить'))
    assert(calls.includes('ag_pause'))
    assert(!calls.includes('support_list'))
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    assert.deepEqual(errors,[])
    console.log('Admin OK',width)
  }catch(e){
    console.error('Failed:',p.url(),(await p.innerText('body')).trim().slice(0,410),Array.from(new Set(calls)).slice(0,40))
    throw e
  }finally{await p.close()}
}
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined})
  try{for(const [width,school] of [[1366,false],[390,true],[390,false]])await check(browser,width,school)}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
