import React, { useEffect, useRef, useState } from 'react'
import { categories } from '../domain/rules.mjs'
import { CategoryIcon } from '../category-icon.jsx'

export function ReceiptHome({disabled, onCategory, onAdd}) {
  return <><h1 className="home-title">영수증 등록</h1><div className="categories">
    {Object.entries(categories).map(([key,label]) => <div key={key} className="category">
      <button className="category-label" disabled={disabled} onClick={()=>onCategory(key)}>
        <CategoryIcon name={key}/><strong>{label}</strong>{key==='learning' && <small>개인카드 테스트</small>}</button>
      <button className="plus" disabled={disabled} aria-label={label+' 영수증 추가'} onClick={()=>onAdd(key)}>＋</button>
    </div>)}</div></>
}

export function PhotoMenuItems({onPick}) {
  return [['camera','카메라'],['photos','사진'],['file','파일']].map(([key,label])=>
    <button type="button" key={key} className="menu-item" onClick={()=>onPick(key)}>
      <span className="menu-icon" aria-hidden="true"><span className={'icon app-icon icon-'+key}/></span>
      {label}
    </button>)
}

export function PhotoAdd({disabled,onClick}) {
  return <div className="photo-toolbar"><button type="button" className="plus photo-plus" aria-label="영수증 사진 추가" disabled={disabled} onClick={onClick}>＋</button></div>
}

export function ReceiptList({rows, label, processing=false, emptyMessage, action}) {
  const total=rows.reduce((sum,row)=>sum+row.total,0)
  return <><p>{label} {rows.length}건</p>
    {rows.length===0 && emptyMessage && <p className="subtle">{emptyMessage}</p>}
    <ul className={'receipts '+(processing?'saving-receipts':'')}>{rows.map(r=><li key={r.id}>
    <CategoryIcon name={r.category}/><div className="receipt-detail"><p className="receipt-meta">{categories[r.category]} {r.testDate && '원본 결제일 '}<time>{r.date}</time></p>
    {r.testDate && <p className="receipt-meta">테스트 사용일 <time>{r.testDate}</time></p>}
    <strong>{r.merchant}</strong><p className="business">{r.business}</p></div><strong className="amount">{r.total.toLocaleString('ko-KR')}원</strong>
  </li>)}</ul>
    <footer className="receipt-footer"><p className="receipt-summary"><span>총합계</span><strong>{total.toLocaleString('ko-KR')}원</strong></p>{action}</footer></>
}

export function Modal({children,close,label}) {
  const ref=useRef(null)
  useEffect(()=>{const dialog=ref.current;dialog.showModal();return ()=>dialog.close()},[])
  return <dialog ref={ref} aria-label={label} className="live-dialog" onCancel={e=>{e.preventDefault();close()}}
    onClick={e=>{if(e.target===ref.current)close()}}><div>{children}</div></dialog>
}
export function Thumbnail({entry,onRemove,disabled}) {
  const [url,setUrl]=useState('')
  useEffect(()=>{const value=URL.createObjectURL(entry.blob);setUrl(value);return ()=>URL.revokeObjectURL(value)},[entry.blob])
  return <div className="thumbnail"><img src={url || undefined} alt={categories[entry.category]+' 영수증 사진'}/>
    <button className="remove" aria-label="사진 삭제" disabled={disabled} onClick={onRemove}><span>×</span></button></div>
}

