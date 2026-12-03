import React, { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Modal, PhotoAdd, PhotoMenuItems, ReceiptHome, ReceiptList, Thumbnail } from './live/ReceiptViews.jsx'
import { planSample, demoListRows } from './receipts.mjs'
import { brand } from './app-images.mjs'
import { BusyOverlay } from './live/FlowFeedback.jsx'
import { receiptImage } from './domain/images.mjs'
import { categories, classify, normalize } from './domain/rules.mjs'

const historyExample = demoListRows(planSample('중식대', []).concat({id:'demo-3',merchant:'샘플분식 종로점',business:'3456789012',date:'2026-11-25',amount:6500}).map((row,index)=>({
  ...row, category:['중식대','일반회의비','야근식대'][index]
})))

function MobileReview() {
  const [page,setPage] = useState('home')
  const [category,setCategory] = useState('lunch')
  const [menu,setMenu] = useState(false)
  const [reviewReady,setReviewReady] = useState(false)
  const [code,setCode] = useState(() => /^#\d{8}$/.test(location.hash) ? location.hash.slice(1) : '')
  const [card,setCard] = useState('')
  const [photos,setPhotos] = useState([])
  const [rows,setRows] = useState([])
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const inputs = useRef({})
  const nextId = useRef(1)
  const processing = useRef(false)
  const eligible = rows.filter(row => row.status === 'eligible')
  const excluded = rows.filter(row => row.status !== 'eligible')

  const activePhotos=photos.filter(p=>!p.parked)
  function start(key){
    setCategory(key)
    go('history')
  }
  function choose(key) { setCategory(key); setMenu(true); setError('') }
  function go(next) { setPage(next); setError('') }
  function selectFiles(e) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length) return
    if (files.some(file => file.size > 25*1024*1024)) { setError('25 MiB 이하의 사진을 선택해 주세요.'); return }
    const added = files.map(blob => ({id:nextId.current++, category, blob}))
    setPhotos(current => [...(page!=='photos'?current.map(p=>({...p,parked:true})):current),...added])
    go('photos')
  }
  async function review() {
    if (processing.current) return
    processing.current = true
    setBusy(true); setError('')
    try {
      const results = []
      for (const photo of activePhotos) {
        let receipts = photo.receipts
        if (!receipts) {
          const image = await receiptImage(photo.blob)
          const response = await fetch('/recognitions', {method:'POST', headers:{'Content-Type':image.type,'X-Test-Code':code},body:image})
          const body = await response.json()
          if (!response.ok) throw Error(body.message || '영수증 판독을 완료하지 못했습니다.')
          receipts = body.receipts
          setPhotos(current => current.map(p => p.id === photo.id ? {...p,receipts} : p))
        }
        if (!receipts.length) {
          results.push({id:String(photo.id),category:photo.category,status:'unreadable',reason:'사진에서 전표를 찾지 못했습니다.'})
        }
        for (const [index,receipt] of receipts.entries()) {
          const row = {...normalize(receipt),id:photo.id+'-'+index,category:photo.category,owner:'local-test',last:''}
          results.push({...row,...classify(row,{first:card,owner:row.owner,last:row.last},results)})
        }
      }
      setRows(results); setReviewReady(true)
    } catch (err) { setError(err.message || '연결 상태를 확인하고 다시 시도해 주세요.') }
    finally { processing.current=false; setBusy(false) }
  }
  return <><div inert={busy} className={'shell '+(['review','history'].includes(page)?'receipt-page':'')} aria-busy={busy}>
    <header>{page==='home' ? <span className="brand"><img src={brand} width="28" height="28" alt=""/>파이언넷 비용청구</span> :
      <><button className="icon-button" disabled={busy} aria-label="돌아가기" onClick={()=>go(page==='review'?'photos':'home')}><span className="icon app-icon icon-back" aria-hidden="true"/></button>
      <h1>{page==='history'?'등록 내역 예시':page==='photos'?'영수증 사진':'등록 예정 영수증 목록'}</h1></>}
      <span className="local-mode">모바일 판독 테스트</span></header>
    <main>
      {page==='home' && <ReceiptHome onAdd={start} onCategory={key=>{
        setCategory(key)
        if (photos.some(p=>p.category===key)){
          if(photos.some(p=>p.category===key && p.parked))setPhotos(current=>current.map(p=>({...p,parked:p.category!==key})))
          go('photos')
        }else start(key)
      }}/>}
      {page==='photos' && <>
        <PhotoAdd disabled={busy} onClick={()=>choose(category)}/>
        <div className="gallery">{activePhotos.map(p=><Thumbnail key={p.id} entry={p} disabled={busy} onRemove={()=>setPhotos(current=>current.filter(x=>x.id!==p.id))}/>)}</div>
        <div className="test-fields">
          <label>테스트 카드 앞 4자리<input value={card} inputMode="numeric" maxLength={4} disabled={busy} onChange={e=>setCard(e.target.value.replace(/\D/g,''))}/></label>
          <label>PC 접속 코드 8자리<input value={code} inputMode="numeric" maxLength={8} disabled={busy} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/></label>
          <p>업로드하면 선택한 사진을 OpenAI로 보내 판독합니다.</p>
        </div></>}
      {page==='history' && <><PhotoAdd disabled={busy} onClick={()=>choose(category)}/><p className="subtle">화면 확인용 예시입니다. 실제 등록 내역은 운영 웹앱에서 확인할 수 있습니다.</p>
        <ReceiptList rows={historyExample} label="전체 등록 내역 예시"/></>}
      {page==='review' && <><ReceiptList rows={eligible} label="등록 예정"/>
        {excluded.length>0 && <section className="test-excluded"><h2>제외 · 확인 필요 {excluded.length}건</h2>
          {excluded.map(r=><p key={r.id}><strong>{r.merchant || categories[r.category]}</strong>{r.date && ' · '+r.date}{Number.isSafeInteger(r.total) && ' · '+r.total.toLocaleString('ko-KR')+'원'}<br/>{r.reason}</p>)}</section>}
        <p className="subtle">테스트 카드와 촬영한 사진으로 만든 목록입니다. 회사 예산과 기존 청구 내역은 확인 전입니다.</p></>}
      {['camera','photos','file'].map(kind=><input hidden key={kind} ref={el=>{inputs.current[kind]=el}} type="file" accept="image/*"
        multiple={kind!=='camera'} capture={kind==='camera'?'environment':undefined} onChange={selectFiles}/>)}
    </main>
    {error && <p className="notice" role="alert">{error}</p>}
    {page==='photos' && <footer><button className="primary" disabled={busy || !activePhotos.length || card.length!==4 || code.length!==8} onClick={review}>{busy?'판독 중…':'영수증 업로드'}</button></footer>}
    {reviewReady && <Modal label="판독 결과" close={()=>setReviewReady(false)}>
      <h2>판독 완료</h2><p>등록 예정 {eligible.length}건 · 제외 및 확인 필요 {excluded.length}건</p>
      <button className="primary" onClick={()=>{setReviewReady(false);go('review')}}>등록 예정 목록 보기</button>
    </Modal>}
    {menu && <Modal label="사진 추가 방법" close={()=>setMenu(false)}>
      <PhotoMenuItems onPick={key=>{setMenu(false);inputs.current[key]?.click()}}/></Modal>}
  </div>{busy && <BusyOverlay label="영수증 판독 중"/>}</>
}
createRoot(document.getElementById('root')).render(<MobileReview/>)
