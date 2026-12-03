import React, { useEffect, useRef, useState } from 'react'
import { call } from './api.mjs'
import { BusyOverlay, ErrorPage } from './FlowFeedback.jsx'
import Workspace from './Workspace.jsx'

import { brand } from '../app-images.mjs'

function Approval({action, submit, busy}) {
  const [option, setOption] = useState(null)
  if(action.options.length && !option) return <div className="account"><h1>로그인 방식 선택</h1>
    {action.options.map(o=><button key={o.id} className="secondary" onClick={()=>setOption(o)}>{o.label}</button>)}
    <button disabled={busy} onClick={()=>submit({cancel:true})}>취소</button></div>
  return <form className="account" onSubmit={event=>{
    event.preventDefault()
    const form=event.currentTarget
    const values=Object.fromEntries(new FormData(form))
    form.reset()
    submit({values,...(option?{option:option.id}:{})})
  }}>
    <h1 className="home-title">인트라넷 로그인</h1>
    {action.fields.filter(f=>!option || option.field_ids.includes(f.id)).map(f=><label key={f.id}>{f.label}
      <input name={f.id} type={f.type==='email'?'email':(f.type==='password'||!f.type)?'password':'text'}
        autoComplete={f.type==='password'?'current-password':'off'} required={f.required} />
    </label>)}
    <button className="primary" disabled={busy}>로그인</button>
    <button type="button" className="secondary" disabled={busy} onClick={()=>submit({cancel:true})}>취소</button>
  </form>
}

const companyOrigin='https://world.pionnet.co.kr:8096'

function loginResponse(action,attempt) {
  if(action.origin!==companyOrigin)throw Error('회사 인트라넷 주소를 확인할 수 없습니다.')
  if(action.type==='browser_origin_access')return {decision:'approve'}
  if(action.type!=='browser_authentication')return null
  const options=action.options || []
  if(options.length>1)return null
  const fields=(action.fields || []).filter(f=>!options.length || options[0].field_ids.includes(f.id))
  const account=fields.find(f=>(!f.type || ['text','email','username'].includes(f.type)) && (/아이디|사용자명|계정|이메일|username|user.?id|account|email|login/i.test(f.label+' '+f.id) || f.id==='id'))
  const password=fields.find(f=>f.type==='password' || (!f.type && /비밀번호|password|passwd|^pw$/i.test(f.label || f.id)))
  if(fields.length!==2 || !account || !password || account.id===password.id)return null
  if(!attempt.password)throw Object.assign(Error('회사 아이디와 비밀번호를 확인해 주세요.'),{code:'LOGIN_CREDENTIALS'})
  return {values:{[account.id]:attempt.account,[password.id]:attempt.password},...(options.length?{option:options[0].id}:{})}
}

export default function Connection() {
  const [state,setState]=useState({phase:'loading'})
  const [busy,setBusy]=useState(false)
  const [copyStatus,setCopyStatus]=useState('')
  const timer=useRef(null), expiry=useRef(null), version=useRef(0)
  const pending=useRef(null),locked=useRef(false)

  function forget(){
    clearTimeout(expiry.current)
    if(pending.current)pending.current.password=''
    pending.current=null
  }
  function stop(){
    version.current++
    clearTimeout(timer.current)
    forget()
    locked.current=false
  }
  function fail(message,code){
    stop();setBusy(false)
    setState({phase:'error',title:code==='ORIGIN_APPROVAL'?'회사 사이트 접속 승인 실패':code==='LOGIN_CREDENTIALS'?'인트라넷 로그인 실패':'인트라넷 연결 실패',message:message || '인트라넷 연결을 확인할 수 없습니다.'})
  }
  function poll(id){
    clearTimeout(timer.current)
    timer.current=setTimeout(()=>refresh(id).catch(e=>{if(id===version.current)fail(e.message,e.code)}),1500)
  }
  async function refresh(id,initial=false) {
    const status=await call('/status')
    if(id!==version.current)return
    if(status.phase==='ready'){
      forget()
      const permit=await call('/device')
      if(id!==version.current)return
      if(!permit.approved){setState({phase:'approval',code:permit.code,employee:permit.employee});return}
      const session=await call('/session')
      if(id===version.current)setState({phase:'ready',session})
      return
    }
    if(initial){setState({phase:'idle'});return}
    if(status.phase==='failed'){fail(status.message,status.code);return}
    if(status.phase==='action' && status.action.type==='browser_origin_access' && (!pending.current || status.action.origin!==companyOrigin)){
      fail('회사 사이트 접속을 승인하지 못했습니다. 다시 로그인해 주세요.','ORIGIN_APPROVAL');return
    }
    if(status.phase==='action' && pending.current){
      const attempt=pending.current,action=status.action
      if(!attempt.handled.has(action.id)){
        const response=loginResponse(action,attempt)
        if(!response){forget();setState(status);return}
        attempt.handled.add(action.id)
        if(response.values)attempt.password=''
        try{await call('/respond',{requestId:action.id,...response})}
        catch(e){
          if(action.type==='browser_origin_access')e.code='ORIGIN_APPROVAL'
          throw e
        }
        if(id!==version.current)return
      }
      setState({phase:'working'});poll(id);return
    }
    if(['working','opening','job-auth'].includes(status.phase)){
      setState(status);poll(id);return
    }
    forget();setState(status)
  }
  useEffect(()=>{
    const id=version.current
    call('/bootstrap').then(()=>refresh(id,true)).catch(e=>{if(id===version.current)fail(e.message,e.code)})
    return stop
  },[])
  async function run(task) {
    if(locked.current)return
    const id=version.current
    clearTimeout(timer.current)
    locked.current=true;setBusy(true)
    try{await task();if(id===version.current)await refresh(id)}
    catch(e){if(id===version.current)fail(e.message,e.code)}
    finally{if(id===version.current){locked.current=false;setBusy(false)}}
  }
  function signIn(event){
    event.preventDefault()
    if(locked.current||pending.current)return
    if(!window.isSecureContext){fail('휴대폰에서 로그인하려면 이 기기가 신뢰하는 HTTPS 개발 주소로 접속해 주세요.');return}
    const form=event.currentTarget
    setCopyStatus('')
    pending.current={account:form.elements.account.value.trim(),password:form.elements.password.value,handled:new Set()}
    form.reset()
    setState({phase:'working'})
    expiry.current=setTimeout(()=>fail('로그인 확인 시간이 지났습니다. 다시 시도해 주세요.'),180000)
    const id=version.current
    run(async()=>{await call('/bootstrap');if(id===version.current)await call('/connect')})
  }
  function invalidate(){fail('계정 또는 사용 등록 상태를 다시 확인해 주세요.')}
  async function logout(){await call('/logout');stop();setBusy(false);setState({phase:'idle'})}

  if(state.phase==='ready')return <Workspace key={state.session.user.owner} session={state.session} invalidate={invalidate} logout={logout}/>
  if(state.phase==='error')return <ErrorPage title={state.title} message={state.message} onBack={()=>setState({phase:'idle'})}/>
  const working=['working','opening','job-auth'].includes(state.phase)
  const loading=busy || working || state.phase==='loading'
  return <><div className="shell" inert={loading} aria-busy={loading}><header><span className="brand"><img src={brand} width="28" height="28" alt=""/>파이언넷 비용청구</span></header>
    <main className="onboarding">
      {state.phase==='action' ? <Approval key={state.action.id} action={state.action} busy={busy}
        submit={data=>run(()=>call('/respond',{...data,requestId:state.action.id}))}/> :
        state.phase==='approval' ? <><h1 className="home-title">사용 등록</h1><div className="account"><p>회사 아이디와 등록 코드를 관리자에게 전달해 주세요.</p><p>회사 아이디 <strong>{state.employee}</strong></p><span>등록 코드</span>
          <div className="device-code"><strong>{state.code.match(/.{1,4}/g).join('-')}</strong>
          <button aria-label="등록 코드 복사" onClick={async()=>{try{await navigator.clipboard.writeText(state.code);setCopyStatus('복사됨')}catch{setCopyStatus('등록 코드를 선택해 복사해 주세요.')}}}><svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg></button><span role="status" className="copy-result">{copyStatus}</span></div>
          <button className="primary" disabled={busy} onClick={()=>run(async()=>{})}>등록 확인</button>
          <button className="secondary" onClick={()=>logout().catch(e=>fail(e.message,e.code))}>로그아웃</button></div></> :
          <><h1 className="home-title">인트라넷 로그인</h1><form className="account" onSubmit={signIn}>
            <label>회사 아이디<input name="account" autoComplete="username" disabled={!window.isSecureContext} required/></label>
            <label>비밀번호<input name="password" type="password" autoComplete="current-password" disabled={!window.isSecureContext} required/></label>
            <button className="primary" disabled={busy||state.phase==='loading'||!window.isSecureContext}>확인</button>
            {!window.isSecureContext && <p>휴대폰에서 회사 계정을 입력하려면 이 기기가 신뢰하는 HTTPS 주소로 접속해 주세요.</p>}
          </form></>}
    </main></div>{loading && <BusyOverlay label={state.phase==='approval'?'사용 등록 확인 중':'인트라넷 연결 중'}/>}</>
}
