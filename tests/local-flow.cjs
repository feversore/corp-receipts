const assert = require('node:assert/strict')
require('fake-indexeddb/auto')

async function run() {
  globalThis.crypto ||= require('node:crypto').webcrypto
  const { Local } = await import('../src/domain/photos.mjs')
  const {rowsForPhoto}=await import('../src/domain/images.mjs')
  const old={id:'photo-2',index:1,source:'photo',merchant:'신한카드',date:'2026-12-07',total:1200}
  const source={recognitionProvider:'openai',receipts:[old]}
  const corrected=await rowsForPhoto(source,'openai',async()=>[{index:0},{...old,merchant:'모퉁이서점'}])
  assert.deepEqual(corrected,[{...old,merchant:'모퉁이서점'}])
  await assert.rejects(rowsForPhoto(source,'openai',async()=>[{...old,total:1300}]))
  const local = new Local('receipt-history-selection')
  try {
    const draft = {id:'draft',hash:'draft-hash'}
    const selected = {id:'new',hash:'new-hash'}
    await local.add('tester',0,[draft],'meet')
    const batch = await local.add('tester',0,[selected],'lunch',true)
    assert.deepEqual(batch.photos.filter(p=>!p.parked).map(p=>p.id),['new'])
    const result = {id:'new',status:'eligible'}
    await local.analysis('tester',batch,new Map([['new',[result]]]),{results:[result]},'openai')
    await local.complete('tester',{batchId:batch.batchId,epoch:0,receiptIds:['new']})
    const remaining = await local.resume('tester','meet')
    assert.deepEqual(remaining.photos.filter(p=>!p.parked).map(p=>p.id),['draft'])
  } finally { local.channel?.close() }
  console.log('통과 · 신규 사진 묶음 분리, 등록 완료 썸네일 제거, 기존 미등록 사진 복원')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
