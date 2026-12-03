import React, { useEffect, useState } from 'react'

export function CardForm({card,onSave,busy}) {
  return <form className="account" onSubmit={e=>{e.preventDefault();onSave(Object.fromEntries(new FormData(e.currentTarget)))}}>
    <div className="card-fields">{[['first','앞 4자리'],['last','뒤 4자리']].map(([key,label])=>
      <label key={key}>{label}<input name={key} defaultValue={card?.[key] || ''} inputMode="numeric" pattern="[0-9]{4}" maxLength="4" required /></label>
    )}</div><button className="primary" disabled={busy}>{card?'설정 저장':'등록'}</button>
  </form>
}

export default function Settings({user,onManage,run,onSave,onReset,onLogout,busy}) {
  const [editing,setEditing]=useState(false)
  return <div className="account settings">
    <div className="setting-row"><span>인트라넷 연결</span><span className="connection"><i aria-hidden="true"/>ON</span></div>
    {editing?<CardForm card={user.card} busy={busy} onSave={async card=>{if(await onSave(card))setEditing(false)}}/>:
      <div className="setting-row"><span>법인카드</span><span>{user.card.first} •••• •••• {user.card.last}</span>
        <button className="text-button" disabled={busy} onClick={()=>setEditing(true)}>수정</button></div>}
    {user.admin && <button className="text-button" onClick={onManage}>사용자 승인 관리</button>}
    <div className="actions"><button className="secondary" disabled={busy} onClick={onReset}>사용내역 초기화</button>
      <button className="text-button" disabled={busy} onClick={()=>run(onLogout)}>로그아웃</button></div>
  </div>
}
export function UserApproval({request,run,busy}) {
  const [users,setUsers]=useState(null)
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true
    request('/devices',{action:'list'}).then(data=>{if(active)setUsers(data.users)})
      .catch(e=>{if(active)setError(e.message)})
    return ()=>{active=false}
  },[])
  async function update(data){
    await request('/devices',data)
    setUsers((await request('/devices',{action:'list'})).users)
    setError('')
  }
  return <div className="account user-approval">
    <form onSubmit={event=>{
      event.preventDefault()
      const form=event.currentTarget
      const fields=Object.fromEntries(new FormData(form))
      run(async()=>{await update({action:'approve',...fields});form.reset()})
    }}>
      <label>회사 아이디<input name="employee" autoComplete="off" maxLength={40} required/></label>
      <label>등록 코드<input name="code" autoComplete="off" required/></label>
      <button className="primary" disabled={busy}>사용자 승인</button>
    </form>
    <section><h2>승인된 사용자</h2>
      {error && <p role="alert">{error}</p>}
      {users===null ? !error && <p role="status">승인 목록 확인 중…</p> : users.length===0 ? <p>승인된 사용자가 없습니다.</p> :
        users.map(employee=><div className="setting-row" key={employee}><strong>{employee}</strong>
          <button className="text-button" disabled={busy} onClick={()=>{
            if(window.confirm(employee+'의 모든 브라우저에서 사용 등록을 해제할까요?'))run(()=>update({action:'revoke',employee}))
          }}>승인 해제</button></div>)}
    </section>
  </div>
}
