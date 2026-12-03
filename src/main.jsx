import React, { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Connection from './live/Connection.jsx'
import { PhotoAdd, PhotoMenuItems, ReceiptHome, ReceiptList } from './live/ReceiptViews.jsx'
import { BusyOverlay, ErrorPage, FlowDialog } from './live/FlowFeedback.jsx'
import { categories } from './domain/rules.mjs'
import { demoListRows, planSample, useLedger } from './receipts.mjs'
import { brand, samplePhoto } from './app-images.mjs'

const titles={photos:'영수증 사진',review:'등록 예정 목록',history:'인트라넷 등록 영수증 내역',settings:'설정'}
const failures={
  empty:['등록 대상 0건','등록할 영수증이 없습니다.'],
  scan:['판독 실패','사진 인식 서비스를 실행하지 못했습니다. 사진은 보관됩니다. 다시 시도해 주세요.'],
  save:['저장 결과 확인 중','인트라넷 저장 결과를 확인하고 있습니다.']
}
const popupTitles={uploaded:'업로드 완료',done:'영수증 등록 완료',reset:'현재 사진과 인식 목록을 초기화할까요?'}
const previewDelay=()=>new Promise(resolve=>setTimeout(resolve,1600))

function MockSettings({card,onSave,onReset}) {
  const [editing,setEditing]=useState(false)
  return <form className="account settings" onSubmit={e=>{
    e.preventDefault()
    if(editing)onSave(Object.fromEntries(new FormData(e.currentTarget)))
    else onSave(card)
  }}>
    <div className="setting-row"><span>인트라넷 연결</span><span className="connection"><i aria-hidden="true"/>ON</span></div>
    {editing?<div className="card-fields">{[['first','앞 4자리'],['last','뒤 4자리']].map(([key,label])=>
      <label key={key}>{label}<input name={key} inputMode="numeric" pattern="[0-9]{4}" maxLength="4" required defaultValue={card[key]}/></label>)}</div>:
      <div className="setting-row card-row"><span>법인카드</span><span className="card-number">{card.first} •••• •••• {card.last}</span>
        <button type="button" className="text-button" onClick={()=>setEditing(true)}>수정</button></div>}
    <div className="settings-actions"><button className="primary">설정 저장</button>
      <button type="button" className="secondary" onClick={onReset}>사용내역 초기화</button></div>
  </form>
}

function App() {
  React.useEffect(()=>{document.title='모의 테스트 · 파이언넷 비용청구'},[])
  const [screen,setScreen]=useState('home')
  const [category,setCategory]=useState('lunch')
  const [photoCategory,setPhotoCategory]=useState(null)
  const [rows,setRows]=useState([])
  const [popup,setPopup]=useState(null)
  const [busy,setBusy]=useState(null)
  const [error,setError]=useState(null)
  const [card,setCard]=useState({first:'0456',last:'0007'})
  const lock=useRef(false),anchor=useRef(null),committed=useRef(null)

  function go(next){setPopup(null);setError(null);setScreen(next)}
  async function run(stage,task){
    if(lock.current)return
    lock.current=true;setBusy(stage)
    try{await task()}
    catch{setPopup(null);setError(stage==='scan'?'scan':'save')}
    finally{lock.current=false;setBusy(null)}
  }
  function menu(button=null){anchor.current=button;setPopup('menu')}
  function start(key){
    setCategory(key)
    run('history',async()=>{
      const history=await useLedger('read')
      if(history.length){setRows(history);go('history')}else menu()
    })
  }
  function upload(){
    run('scan',async()=>{
      await previewDelay()
      const planned=planSample(categories[photoCategory],await useLedger('read'))
      setRows(planned)
      if(planned.length)setPopup('uploaded');else setError('empty')
    })
  }
  function save(){
    run('save',async()=>{
      await previewDelay()
      if(committed.current===null)committed.current=await useLedger('register',categories[photoCategory],rows)
      const saved=committed.current
      const history=await useLedger('read')
      if(!saved.length){committed.current=null;go('photos');setError('empty');return}
      if(!saved.every(row=>history.some(item=>item.id===row.id && item.amount===row.amount && item.category===row.category)))throw Error()
      committed.current=null;setPhotoCategory(null);setRows(saved);setPopup('done')
    })
  }
  function reset(){
    setPopup(null)
    run('reset',async()=>{await useLedger('reset');committed.current=null;setPhotoCategory(null);setRows([]);go('home')})
  }
  function back(){go(screen==='review'?'photos':'home')}
  function closePopup(){
    if(popup==='done')go('home')
    else setPopup(null)
  }
  if(error)return <ErrorPage title={failures[error][0]} message={failures[error][1]} onBack={()=>setError(null)}/>
  const list=screen==='review'||screen==='history'
  return <>
    <div inert={Boolean(busy)} aria-busy={Boolean(busy)} className={'shell'+(list?' receipt-page':'')+(screen==='review'?' with-action':'')+(busy==='save'?' saving-receipts':'')}>
      <header>{screen==='home'?<><span className="brand"><img src={brand} width="28" height="28" alt=""/>파이언넷 비용청구</span>
        <button className="settings-button" onClick={()=>go('settings')}><span className="icon app-icon icon-settings" aria-hidden="true"/>설정</button></>:
        <><button className="icon-button" aria-label="돌아가기" onClick={back}><span className="icon app-icon icon-back" aria-hidden="true"/></button>
          <h1>{titles[screen]}</h1>{screen==='settings' && <span className="header-spacer"/>}</>}</header>
      <main className={screen==='photos'?'photos':undefined}>
        {screen==='home' && <ReceiptHome onAdd={start} onCategory={key=>{
          if(photoCategory===key){setCategory(key);go('photos')}else start(key)
        }}/>}
        {screen==='home' && ['/test','/test/'].includes(window.location.pathname) && <a className="text-button" href="?mode=ocr">영수증 사진 판독 테스트</a>}
        {screen==='settings' && <MockSettings card={card} onSave={value=>{setCard(value);go('home')}} onReset={()=>setPopup('reset')}/>}
        {screen==='photos' && <><PhotoAdd onClick={e=>menu(e.currentTarget)}/><div className="gallery">
          {photoCategory && <div className="thumbnail"><img src={samplePhoto} alt={categories[photoCategory]+' 영수증 사진 1'}/>
            <button className="remove" aria-label="1번째 영수증 사진 삭제" onClick={()=>{setPhotoCategory(null);setRows([])}}><span aria-hidden="true">×</span></button></div>}
        </div></>}
        {screen==='history' && <PhotoAdd onClick={()=>menu()}/>}
        {list && <ReceiptList rows={demoListRows(rows)} label={screen==='history'?'전체 등록 완료':'등록 예정'}
          action={screen==='review' && <button className="primary" disabled={Boolean(busy)} onClick={save}>{busy==='save'?'인트라넷 등록 중':'인트라넷 등록'}</button>}/>}
      </main>
      {screen==='photos' && <footer><button className="primary" disabled={!photoCategory||Boolean(busy)} onClick={upload}>영수증 업로드</button></footer>}
    </div>
    {busy==='save'?<span role="status" className="saving-announcement">인트라넷 등록 중</span>:
      busy && <BusyOverlay label={busy==='scan'?'영수증 판독 중':'확인 중'}/>}
    {popup==='menu' && <FlowDialog label="영수증 추가 방법" menu anchor={anchor.current} onClose={closePopup}>
      <PhotoMenuItems onPick={()=>{setPhotoCategory(category);setRows([]);go('photos')}}/></FlowDialog>}
    {popup && popup!=='menu' && <FlowDialog label={popupTitles[popup]} onClose={closePopup}>
      <h2>{popupTitles[popup]}</h2>
      {popup==='uploaded' && <><p>등록 대상 {rows.length}건 · 제외 {planSample(categories[category],[]).length-rows.length}건</p>
        <button className="primary" onClick={()=>go('review')}>확인</button></>}
      {popup==='done' && <button className="primary" onClick={()=>go('home')}>확인</button>}
      {popup==='reset' && <><button className="primary" onClick={reset}>확인</button><button className="text-button" onClick={closePopup}>취소</button></>}
    </FlowDialog>}
  </>
}

createRoot(document.getElementById('root')).render(['/','/index.html','/web','/web/','/web/index.html'].includes(window.location.pathname) ? <Connection /> : <App />)
