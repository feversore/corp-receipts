import React, { useEffect, useRef, useState } from 'react'
import { call } from './api.mjs'
import { Local, photo } from '../domain/photos.mjs'
import { rowsForPhoto, receiptImage } from '../domain/images.mjs'
import { BusyOverlay, ErrorPage, FlowDialog } from './FlowFeedback.jsx'
import { countsMatch, koreaDay, shiftMonth, period, learningTestDate } from '../domain/rules.mjs'
import Settings, { CardForm, UserApproval } from './Settings.jsx'
import { PhotoAdd, PhotoMenuItems, ReceiptHome, ReceiptList, Thumbnail } from './ReceiptViews.jsx'

import { brand } from '../app-images.mjs'

export default function Workspace({session,restoring,invalidate,logout}) {
  const [user,setUser]=useState(session.user)
  const [storage]=useState(()=>new Local('pionnet-receipts-photos-v1',{keepUnreadable:true}))
  const [batch,setBatch]=useState(null)
  const [page,setPage]=useState(user.card?'home':'card')
  const [category,setCategory]=useState('lunch')
  const [budgetMonth,setBudgetMonth]=useState(()=>shiftMonth(koreaDay().slice(0,7),-1))
  const [modal,setModal]=useState(null)
  const [busy,setBusy]=useState(null)
  const [error,setError]=useState('')
  const [failure,setFailure]=useState(null)
  const [history,setHistory]=useState(null)
  const [restore,setRestore]=useState(0)
  const locked=useRef(false), alive=useRef(true), inputs=useRef({})
  const request=async(path,data)=>{
    try{return await call(path,data,user.owner)}
    catch(e){
      if(e.status===401 || e.status===403)invalidate(e)
      throw e
    }
  }
  async function run(task,stage='확인 중') {
    if(locked.current)return false
    locked.current=true;setBusy(stage);setError('')
    try{await task();return true}
    catch(e){
      if(alive.current){
        if(stage==='영수증 판독 중')setFailure({title:'판독 실패',message:e.message})
        else if(stage==='인트라넷 등록 중')setFailure({title:'저장 결과 확인 중',message:e.message})
        else setError(e.message)
      }
      return false
    }
    finally{locked.current=false;if(alive.current)setBusy(null)}
  }

  useEffect(()=>{
    alive.current=true
    let mounted=true
    async function init() {
      let saved=await storage.sync(user.owner,user.epoch)
      const cleared=(session.clearedTests||[session.clearedTest]).find(t=>t && (saved.job?.id===t.id || saved.plan?.id===t.id))
      if(cleared)
        saved=await storage.complete(user.owner,cleared)
      const pending=session.jobs.find(j=>j.epoch===saved.epoch && j.batchId===saved.batchId)
      if(pending)saved=await storage.job(user.owner,pending)
      if(!mounted)return
      setBatch(saved);setCategory(saved.lastCategory)
      if(restoring && saved.job && user.card)setPage('review')
    }
    init().catch(e=>setError(e.message))
    if(storage.channel)storage.channel.onmessage=async e=>{
      if(!mounted || e.data.owner!==user.owner)return
      const next=await storage.read(user.owner)
      if(mounted){setBatch(next);setModal(null)}
    }
    return ()=>{mounted=false;alive.current=false;storage.channel?.close()}
  },[user.owner])

  useEffect(()=>{
    let active=true
    async function check(){
      if(document.hidden || !active)return
      try{const r=await call('/session',{},user.owner);if(active){
        if(r.user.owner!==user.owner || r.user.admin!==user.admin)invalidate()
      }}
      catch(e){if(active && [401,403].includes(e.status))invalidate(e)}
    }
    const timer=setInterval(check,30000)
    document.addEventListener('visibilitychange',check)
    return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',check)}
  },[user.owner,user.admin])

  useEffect(()=>{
    if(!batch?.job || !['running','done'].includes(batch.job.status))return
    let active=true, timer
    async function poll(){
      try {
        const job=await request('/jobs/'+batch.job.id)
        if(!active)return
        if(job.status==='running'){timer=setTimeout(poll,1800);return}
        if(job.status==='done'){
          const {show}=await request('/jobs/'+job.id+'/notice')
          if(!active)return
          const next=await storage.complete(user.owner,job.testResult ? {...job,receiptIds:[]} : job)
          if(active){
            setBatch(next);setPage(show && !job.testResult?'review':'home')
            if(show)setModal(job.testResult?{type:'test',...job.testResult}:{type:'done',testSave:job.savePreviousMonthTest,rows:(batch.plan?.results || []).filter(row=>row.status==='eligible')})
          }
        }else{
          const next=await storage.job(user.owner,job)
          if(active){setBatch(next);setFailure({title:'저장 결과 확인 중',message:job.error?.message || '인트라넷 저장 결과를 확인하고 있습니다.'})}
        }
      }catch(e){if(active){setError(e.message);timer=setTimeout(poll,4500)}}
    }
    poll()
    return ()=>{active=false;clearTimeout(timer)}
  },[batch?.job?.id,batch?.job?.status,restore])

  const visiblePhotos=(batch?.photos || []).filter(p=>!p.parked)
  const eligible=modal?.type==='done'?modal.rows:(batch?.plan?.results || []).filter(r=>r.status==='eligible')
  const personalTest=eligible.length>0 && eligible.every(row=>row.category==='learning')
  const selectedMonth=batch?.job?.budgetMonth || budgetMonth
  const monthMismatch=selectedMonth && eligible.every(row=>row.date.slice(0,7)!==selectedMonth)
  const testDatesMatch=eligible.every(row=>row.testDate===learningTestDate && row.testDate.slice(0,7)===selectedMonth && period(row.testDate)==='eligible')
  const showTestSave=personalTest && (batch?.job ? batch.job.savePreviousMonthTest : user.admin)
  const processing=Boolean(busy || ['running','done'].includes(batch?.job?.status))
  function choose(key,anchor=null) {setCategory(key);setModal({type:'menu',anchor})}
  function go(next){setError('');setModal(null);setPage(next)}
  function openHistory(key,fromHome=false){
    if(fromHome && key==='learning'){choose(key);return}
    return run(async()=>{
      setHistory(null)
      setCategory(key)
      const result=await request('/history')
      if(!alive.current)return
      const registered=result.rows
      if(fromHome && !registered.length){choose(key);return}
      setHistory(registered);go('history')
    })
  }
  async function canEdit(){
    if(!batch.job)return
    const r=await request('/jobs/'+batch.job.id+'/cancel-unsent',{})
    if(!r.cancelled)throw Error('기존 등록 결과를 먼저 확인해 주세요.')
    setBatch(await storage.job(user.owner,null))
  }
  function selectFiles(event) {
    const files=Array.from(event.target.files || [])
    event.target.value=''
    if(!files.length)return
    run(async()=>{
      await canEdit()
      const additions=await Promise.all(files.map(photo))
      setBatch(await storage.add(user.owner,user.epoch,additions,category,page!=='photos'));go('photos')
    })
  }
  async function upload(){
    await canEdit()
    const snap=await storage.read(user.owner)
    const byPhoto=new Map()
    for(const item of snap.photos.filter(p=>!p.parked)){
      const rows=await rowsForPhoto(item,'openai',async blob=>{
        const result=await request('/recognitions',await receiptImage(blob))
        return result.receipts.length?result.receipts:[{source:result.source,index:0,manualReview:true}]
      })
      byPhoto.set(item.id,rows)
    }
    const records=Array.from(byPhoto.values()).flat()
    if(!records.length)throw Error('등록할 사진을 선택해 주세요.')
    const plan=await request('/plans',{batchId:snap.batchId,epoch:snap.epoch,rows:records.map(({id,category,source,index})=>({id,category,source,index}))})
    if(!countsMatch(records.length,plan.results))throw Error('판독 건수를 확인할 수 없습니다.')
    const firstTestReceipt=plan.results.find(r=>r.status==='eligible' && r.testDate)
    if(firstTestReceipt)setBudgetMonth(firstTestReceipt.testDate.slice(0,7))
    setBatch(await storage.analysis(user.owner,snap,byPhoto,plan,'openai'))
    const count=plan.results.filter(r=>r.status==='eligible').length
    if(!count){setFailure({title:'등록 대상 0건',message:plan.results.find(r=>r.reason)?.reason || '등록할 영수증이 없습니다.'});return}
    setModal({type:'upload',count,excluded:plan.results.length-count,reason:plan.results.find(r=>r.reason)?.reason})
  }
  async function save(savePreviousMonthTest=false){
    if(!batch.plan)return
    const path=batch.job?'/jobs/'+batch.job.id+'/retry':'/jobs'
    const job=await request(path,{planId:batch.plan.id,...(personalTest && {budgetMonth:selectedMonth,savePreviousMonthTest})})
    setBatch(await storage.job(user.owner,job));setRestore(n=>n+1)
  }
  function saveCard(card){return run(async()=>{
    const r=await request('/card',card)
    setUser(r.user)
    setBatch(await storage.change(user.owner,b=>({...b,revision:b.revision+1,plan:null})))
    go('home')
  })}
  const titles={card:'법인카드 등록',settings:'설정',admin:'사용자 승인 관리',photos:'영수증 사진',review:'등록 예정 목록',history:'인트라넷 등록 영수증 내역'}
  const saving=page==='review' && (busy==='인트라넷 등록 중' || ['running','done'].includes(batch?.job?.status))
  if(failure)return <ErrorPage title={failure.title} message={failure.message} onBack={()=>setFailure(null)}/>
  return <><div inert={Boolean(processing)} className={'shell '+(page==='review'?'receipt-page with-action':page==='history'?'receipt-page':'')+(saving?' saving-receipts':'')} aria-busy={Boolean(processing)}>
    <header>{page==='home'?<><span className="brand"><img src={brand} width="28" height="28" alt=""/>파이언넷 비용청구</span>
        <button className="settings-button" disabled={busy} onClick={()=>go('settings')}><span className="icon app-icon icon-settings" aria-hidden="true"/>설정</button></>:
      <>{page!=='card' && <button className="icon-button" aria-label="돌아가기" disabled={processing}
        onClick={()=>go(page==='admin'?'settings':page==='review'?'photos':'home')}><span className="icon app-icon icon-back" aria-hidden="true"/></button>}<h1>{titles[page]}</h1></>}</header>
    <main>
      {page==='card' && <CardForm busy={busy} onSave={saveCard}/>}
      {page==='home' && <ReceiptHome disabled={!batch||processing} onAdd={key=>openHistory(key,true)} onCategory={key=>{
        setCategory(key)
        if(batch.photos.some(p=>p.parked && p.category===key)){
          run(async()=>{await canEdit();setBatch(await storage.resume(user.owner,key));go('photos')})
        }else if(visiblePhotos.some(p=>p.category===key))go(eligible.some(r=>r.category===key)?'review':'photos')
        else openHistory(key,true)
      }}/>}
      {page==='admin' && user.admin && <UserApproval request={request} run={run} busy={processing}/>}
      {page==='settings' && <Settings user={user} onManage={()=>go('admin')} run={run} busy={processing} onSave={saveCard} onReset={()=>setModal({type:'reset'})} onLogout={logout}/>}
      {page==='photos' && <><PhotoAdd disabled={processing} onClick={e=>choose(category,e.currentTarget)}/>
        <div className="gallery">{visiblePhotos.map(p=><Thumbnail key={p.id} entry={p} disabled={processing} onRemove={()=>run(async()=>{await canEdit();setBatch(await storage.remove(user.owner,p.id))})}/>)}</div></>}
      {page==='review' && <>
        {personalTest && <div className="account"><label>테스트 예산 기준월<input type="month" value={selectedMonth} disabled={Boolean(batch.job)} onChange={e=>setBudgetMonth(e.target.value)}/></label>
          <p>{selectedMonth.replace('-','')}/팀별월정기예산/전략기획팀 · 개인카드 · 면세</p>
          {user.admin && <p>테스트 행을 등록하면 위 예산의 실제 청구 합계가 증가합니다. 비고에 원본 결제일을 남깁니다.</p>}
          {user.admin && !testDatesMatch && <p>11월 1일 테스트 사용일이 보이도록 다시 업로드하고 청구 가능한 2026년 11월 예산을 선택하세요.</p>}
          {showTestSave && !batch.job && <button className="secondary" disabled={processing||!monthMismatch} onClick={()=>run(()=>save(),'인트라넷 등록 중')}>HTTP 예산 조회 테스트</button>}</div>}
        <ReceiptList rows={eligible} label={personalTest?'자기계발비 테스트 대상':'등록 예정'} processing={processing} action={
          <button className="primary" disabled={processing||!eligible.length||(personalTest&&!batch.job&&!(showTestSave?testDatesMatch:monthMismatch))}
            onClick={()=>run(()=>save(Boolean(showTestSave)),'인트라넷 등록 중')}>
            {saving?'인트라넷 처리 중':batch?.job?.status==='uncertain'?'저장 결과 재조회':showTestSave?'11월 1일로 테스트 행 등록':personalTest?'HTTP 예산 조회 테스트':'인트라넷 등록'}
          </button>}/></>}
      {page==='history' && (history
        ? <><PhotoAdd disabled={processing} onClick={()=>choose(category)}/><ReceiptList rows={history} label="전체 등록 완료" emptyMessage="이 앱에서 인트라넷 등록을 완료한 영수증이 없습니다."/></>
        : busy ? <p role="status">등록 내역을 불러오는 중…</p>
               : <button className="secondary" onClick={()=>openHistory(category)}>등록 내역 다시 조회</button>)}
      {['camera','photos','file'].map(kind=><input hidden key={kind} type="file" accept="image/*" capture={kind==='camera'?'environment':undefined}
        multiple={kind!=='camera'} ref={node=>{inputs.current[kind]=node}} onChange={selectFiles}/>)}
    </main>
    {error && <p role="alert" className="notice">{error}</p>}
    {page==='photos' && <footer><button className="primary" disabled={processing||!visiblePhotos.length} onClick={()=>run(upload,'영수증 판독 중')}>영수증 업로드</button></footer>}
    </div>
    {modal && !busy && <FlowDialog menu={modal.type==='menu'} anchor={modal.anchor} label={{menu:'사진 추가 방법',upload:'판독 결과',done:'등록 결과',test:'예산 조회 테스트 결과',reset:'초기화 확인'}[modal.type]} onClose={()=>modal.type==='done'?go('home'):setModal(null)}>
      {modal.type==='menu' && <PhotoMenuItems onPick={key=>{setModal(null);inputs.current[key]?.click()}}/>}
      {modal.type==='upload' && <><h2>{modal.count?'업로드 완료':'등록 대상 0건'}</h2><p>등록 대상 {modal.count}건 · 제외 {modal.excluded}건</p>{modal.reason&&<p>{modal.reason}</p>}
        <button className="primary" onClick={()=>go(modal.count?'review':'photos')}>{modal.count?'확인':'돌아가기'}</button></>}
      {modal.type==='done' && <><h2>{modal.testSave?'테스트 등록 성공':'영수증 등록 완료'}</h2><button className="primary" onClick={()=>go('home')}>확인</button></>}
      {modal.type==='test' && <><h2>{modal.readOnly?'예산 조회 완료':'테스트 결과'}</h2>
        <p>{modal.readOnly ? `${modal.month} 전략기획팀 청구 내역 ${modal.count}건을 확인했습니다. 영수증 결제월이 달라 저장 요청을 보내지 않았습니다.` : modal.alert}</p>
        <button className="primary" onClick={()=>go('home')}>확인</button></>}
      {modal.type==='reset' && <><h2>사용내역 초기화</h2><p>현재 작업 사진과 등록 예정 목록을 비울까요?</p><button className="primary" onClick={()=>run(async()=>{
        const r=await request('/reset');setUser(r.user);setBatch(await storage.reset(user.owner,r.user.epoch));go('home')
      })}>초기화</button><button className="text-button" onClick={()=>setModal(null)}>취소</button></>}
    </FlowDialog>}
    {saving?<span className="saving-announcement" role="status">인트라넷 등록 중</span>:busy && <BusyOverlay label={busy}/>}</>
}
