// End-to-end API contract with isolated SQLite and synthetic company/OpenAI responses.
const assert=require('node:assert/strict')
const { webcrypto }=require('node:crypto')
const { openLocalDatabase }=require('../server/local-db.cjs')
Object.assign(globalThis,{Request:require('undici').Request,Response:require('undici').Response,Headers:require('undici').Headers,Blob:require('node:buffer').Blob})
globalThis.crypto ||= webcrypto
const Clock=Date
globalThis.Date=class extends Clock {
  constructor(...args){super(...(args.length?args:['2026-11-27T06:00:00Z']))}
  static now(){return new Clock('2026-11-27T06:00:00Z').getTime()}
}
async function run(){
  const {mySiteIdPage}=await import('../server/my-site-id.mjs')
  const pageUrl='https://receipts.example/my-site-id?subject=untrusted'
  const anonymous=mySiteIdPage(new Request(pageUrl,{headers:{cookie:'subject=untrusted','oai-authenticated-user-email':'private@example.test'}}))
  assert.equal(anonymous.status,401)
  assert.match(anonymous.headers.get('cache-control'),/no-store/)
  const loginPage=await anonymous.text()
  assert.match(loginPage,/href="\/signin-with-chatgpt\?return_to=%2Fmy-site-id"/)
  assert.doesNotMatch(loginPage,/private@example|untrusted|id="copy"/)
  const signedHeaders={'oai-authenticated-user-id':'my<&"site','oai-authenticated-user-email':'private@example.test'}
  const signed=mySiteIdPage(new Request(pageUrl,{headers:signedHeaders}))
  assert.equal(signed.status,200)
  assert.match(signed.headers.get('cache-control'),/no-store/)
  const idPage=await signed.text()
  assert.match(idPage,/value="my&lt;&amp;&quot;site"/)
  assert.doesNotMatch(idPage,/private@example|untrusted|my<&"/)
  assert.match(idPage,/id="copy"/)
  for (const [method,headers,status] of [['HEAD',signedHeaders,200],['HEAD',{},401],['POST',signedHeaders,405]]) {
    const response=mySiteIdPage(new Request(pageUrl,{method,headers}))
    assert.equal(response.status,status)
    assert.match(response.headers.get('cache-control'),/no-store/)
    assert.equal(await response.text(),'')
  }
  const {webGateway}=await import('../server/gateway.mjs')
  const {safeAction}=await import('../server/agent.mjs')
  const {devicePermissions,manageDevices}=await import('../server/devices.mjs')
  const {period,classify,duplicate}=await import('../src/domain/rules.mjs')
  const {recognizeOpenAI}=await import('../server/recognition.mjs')
  const origin='https://receipts.example',company='https://world.pionnet.co.kr:8096'
  const db=await openLocalDatabase(),env={DB:db,OPENAI_API_KEY:'fixture',RECEIPT_OWNER_SITE_SUBJECT:'site-owner'}
  const req=new Request(origin,{headers:{'oai-authenticated-user-id':'site-owner'}})
  assert.equal((await devicePermissions(db,'feversore','owner',req,env)).admin,true)
  assert.equal((await devicePermissions(db,'FEVERSORE','other',req,env)).admin,false)
  assert.equal((await devicePermissions(db,'feversore','another',new Request(origin),env)).admin,false)
  const pendingDevice=await devicePermissions(db,'employee','device-a',req,env)
  assert.equal(pendingDevice.admin,false)
  assert.equal((await manageDevices(db,false,{action:'list'})).status,403)
  const another = await devicePermissions(db,'other','device-b',req,env)
  const list = async()=> (await (await manageDevices(db,true,{action:'list'})).json()).users
  assert.deepEqual(await list(),[])
  assert.equal(pendingDevice.employee,'employee')
  assert.equal((await manageDevices(db,true,{action:'approve',code:pendingDevice.code})).status,400)
  assert.equal((await manageDevices(db,true,{action:'approve',employee:'employee',code:another.code})).status,404)
  assert.equal((await devicePermissions(db,'other','device-b',req,env)).approved,false)
  assert.equal((await manageDevices(db,true,{action:'approve',employee:'employee',code:pendingDevice.code.match(/.{4}/g).join('-')})).status,200)
  const second = await devicePermissions(db,'employee','device-c',req,env)
  assert.equal(second.approved,false)
  assert.equal((await manageDevices(db,true,{action:'approve',employee:'employee',code:second.code})).status,200)
  assert.deepEqual(await list(),['employee'])
  assert.equal((await devicePermissions(db,'employee','device-a',req,env)).approved,true)
  await manageDevices(db,true,{action:'revoke',employee:'employee'})
  assert.equal((await devicePermissions(db,'employee','device-a',req,env)).approved,false)
  assert.deepEqual(await list(),[])
  assert.equal((await devicePermissions(db,'employee','device-c',req,env)).approved,false)
  assert.throws(()=>safeAction({type:'computer_use_approval_request',request:{type:'browser_authentication',credential_origin:'https://example.com'}}))
  assert.equal(period('2026-12-10','2026-12-25'),'waiting')
  assert.equal(period('2026-12-10','2026-12-26'),'eligible')
  assert.equal(period('2026-12-10','2027-01-15'),'eligible')
  assert.equal(period('2026-12-10','2027-01-16'),'expired')
  assert.equal(period('2026-12-31','2026-12-29'),'future')
  const prior={owner:'A',first:'0456',last:'0007',date:'2026-11-23',business:'1234567890',total:5500,approval:'0012'}
  assert.equal(duplicate(prior,{...prior,approval:''}),'suspect')
  assert.equal(duplicate(prior,{...prior,approval:'0013'}),'')
  const sample=new Blob([Uint8Array.from([137,80,78,71,13,10,26,10])],{type:'image/png'})
  for(const [status,detail,expected] of [
    [401,{code:'invalid_api_key'},'OCR_AUTH'], [403,{},'OCR_ACCESS'], [404,{code:'model_not_found'},'OCR_MODEL'],
    [429,{code:'insufficient_quota'},'OCR_QUOTA'], [429,{type:'rate_limit_exceeded'},'OCR_RATE_LIMIT'],
    [429,{},'OCR_UPSTREAM'], [400,{code:'invalid_image'},'OCR_REQUEST'], [503,{},'OCR_UPSTREAM']
  ]){
    const reply=await recognizeOpenAI(sample,'fixture','fixture',async()=>Response.json({error:{...detail,message:'PRIVATE_FIXTURE'}},{status}))
    const error=await reply.json()
    assert.equal(error.code,expected)
    assert.equal(reply.status,status===429?429:502)
    assert.ok(error.message.includes(String(status)))
    assert.ok(!error.message.includes('PRIVATE_FIXTURE'))
  }
  for(const simulated of [{status:'incomplete'}, {status:'completed',output:[{type:'message',content:[{type:'refusal'}]}]}]){
    assert.equal((await recognizeOpenAI(sample,'fixture','fixture',async()=>Response.json(simulated))).status,502)
  }
  let cookies='',state='idle',task='',turn=0,saves=0,reads=0,ocrCalls=0;
  const loginReport={origin:company,employee:'A01',claimant:'테스트직원',screen:'비용청구'};
  const receipt={merchant:'테스트 식당',business:'1234567890',date:'2026-11-25',total:11000,first:'0456',net:null,vat:null,approval:'00000001',approvedAt:'12:05',paidAt:'12:05',manualReview:false,cancelled:false};
  const actual={key:'42',claimant:'테스트직원',category:'lunch',date:receipt.date,business:receipt.business,merchant:receipt.merchant,total:11000,net:10000,vat:1000,usage:'법인(0007)',last:'0007'};
  const pending=(type)=>({type:'computer_use_approval_request',request_id:type,request:type==='access'?{type:'browser_origin_access',origin:company}:{type:'browser_authentication',credential_origin:company,options:[],fields:[{id:'pw',label:'비밀번호',type:'password',required:true}]}});
  globalThis.fetch=async(url,opt)=>{
    const path=new URL(url).pathname,body=opt.body&&JSON.parse(opt.body);
    if(path === '/v1/responses'){
      assert.equal(body.store,false);assert.equal(body.text.format.strict,true);assert.equal(body.input[0].content[1].type,'input_image');
      ocrCalls++;return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({receipts:[{...receipt,prefixPosition:'visible_start',cardSource:'payment'}]})}]}]});
    }
    if(path==='/v1/agents/sessions'){assert.deepEqual(body.environment.network.allowed_domains,['world.pionnet.co.kr']);turn=1;state='access';return Response.json({id:'S'});}
    if(path.endsWith('/events')){
      const event=body.events[0];if(event.response){state=state==='access'?'login':'ready';}
      else{
        task=event.input[0].content[0].text;turn++;
        if(task.includes('single authorized Save')){saves++;throw Error('lost reply');}
        if(task.includes('Read only. Open a fresh'))reads++;
      }
      return Response.json({});
    }
    if(path.endsWith('/S'))return Response.json({status:'idle',required_actions:['access','login'].includes(state)?[pending(state)]:[]});
    if(path.endsWith('/turns'))return Response.json({data:[{id:'T'+turn,status:'completed',usage:{input_tokens:30,output_tokens:10}}]});
    if(path.endsWith('/items')){
      const r=task?{origin:company,employee:'A01',budget:'202611/팀별월정기예산/전략기획팀',nonce:task.match(/nonce ([0-9a-f-]{36})/)[1]}:loginReport;
      if(task.includes('No Save.'))r.drafts=[actual];
      else if(task)r.snapshot={rows:saves?[actual]:[],count:saves,total:saves*11000};
      return Response.json({data:[{type:'computer_use_call',status:'completed',turn_id:'T'+turn},{role:'assistant',type:'message',status:'completed',phase:'final_answer',content:[{type:'output_text',text:JSON.stringify(r)}]}]});
    }
    throw Error('Unexpected fixture path '+path);
  };
  async function post(path,body={},otherCookie=null){
    const image=body instanceof Uint8Array;
    const req=new Request(origin+'/api/web/'+path,{method:'POST',headers:{origin,cookie:otherCookie??cookies,'content-type':image?'image/png':'application/json'},body:image?body:JSON.stringify(body)});
    const r=await webGateway(req,env);
    const cookie=r.headers.get('set-cookie');if(cookie)cookies=cookie.split(';')[0];
    return {status:r.status,...await r.json()};
  }
  await post('bootstrap');await post('connect');
  assert.equal((await post('history')).status,401);
  assert.equal((await post('session')).status,401);
  assert.equal((await post('status')).action.type,'browser_origin_access');
  await post('respond',{requestId:'access',decision:'approve'});
  assert.equal((await post('status')).action.type,'browser_authentication');
  await post('respond',{requestId:'login',values:{pw:'synthetic-fixture'}});
  assert.equal((await post('status')).phase,'ready');
  assert.equal((await post('session')).status,403);
  assert.equal((await post('history')).status,403);
  const device=await post('device');
  assert.equal(device.admin,false);
  assert.equal((await post('devices',{action:'approve',code:device.code})).status,403);
  await db.prepare('UPDATE device_request SET approved=1 WHERE code=?').bind(device.code).run();
  assert.equal((await post('session',{},'')).status,401);
  const otherRow={hash:'other-receipt',merchant:'다른 직원',date:'2026-11-25',total:33000};
  await db.prepare("INSERT INTO web_receipt_state(owner,kind,id,revision,data) VALUES(?,'registered',?,1,?)").bind('other-owner',otherRow.hash,JSON.stringify(otherRow)).run();
  assert.deepEqual((await post('history',{owner:'other-owner'})).rows,[]);
  const card=await post('card',{first:'0456',last:'0007'});assert.equal(card.user.card.last,'0007');
  const photo=Uint8Array.from([137,80,78,71,13,10,26,10,12]);
  const first=await post('recognitions',photo);
  assert.equal(first.receipts.length,1);
  assert.equal((await post('recognitions',photo)).cached,true);assert.equal(ocrCalls,1);
  const batchId=crypto.randomUUID();
  const rows=[{...first.receipts[0],id:crypto.randomUUID(),category:'lunch',total:999}];
  const plan=await post('plans',{batchId,epoch:0,rows});
  assert.equal(plan.results[0].total,11000);assert.equal(plan.results[0].status,'eligible');assert.equal(saves,0);
  assert.equal((await post('jobs',{planId:plan.id})).status,'running');
  const job='jobs/'+plan.id;
  await post(job);await post(job);assert.equal((await post(job)).status,'uncertain');assert.equal(saves,1);
  assert.deepEqual((await post('history')).rows,[]);
  await post(job+'/retry');await post(job);assert.equal((await post(job)).status,'done');
  assert.equal(saves,1);assert.equal(reads,2);
  assert.equal((await post(job+'/retry')).status,'done');
  assert.equal((await post('reset')).user.epoch,1);
  const history=await post('history');
  assert.deepEqual(history.rows,[{id:plan.results[0].hash,category:'lunch',date:receipt.date,merchant:plan.results[0].merchant,business:receipt.business,total:receipt.total}]);
  assert.equal(saves,1);
  const stored=(await db.prepare('SELECT * FROM web_receipt_state').all()).results
  assert.ok(stored.some(r=>r.kind==='registered'))
  assert.ok(!JSON.stringify(stored).includes('synthetic-fixture'))
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM claim_lock').first()).n,0)
  assert.equal((await post('logout')).ok,true)
  assert.equal((await post('devices',{action:'list'})).status,401)
}
run().then(()=>console.log('통과 · 로그인·승인·판독·등록·단절 재조회·중복·권한·월 경계')).catch(e=>{console.error(e);process.exitCode=1})
