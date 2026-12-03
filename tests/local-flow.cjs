const assert = require('node:assert/strict')
require('fake-indexeddb/auto')

async function run() {
  const { planSample, total, useLedger } = await import('../src/receipts.mjs')
  assert.deepEqual(await useLedger('read'), [])
  const review = planSample('중식대', [])
  assert.equal(review.length, 2)
  assert.equal(total(review), 20000)
  assert.equal(planSample('중식대', review.slice(0, 1)).length, 1)
  const attempts = await Promise.all([useLedger('register', '중식대'), useLedger('register', '중식대')])
  assert.deepEqual(attempts.map(rows => rows.length).sort(), [0, 2])
  const saved = await useLedger('read')
  assert.deepEqual(saved, review)
  assert.deepEqual(planSample('일반회의비', saved), [])
  await useLedger('reset')
  assert.deepEqual(await useLedger('read'), [])
  assert.equal((await useLedger('register', '야근식대'))[0].category, '야근식대')
  globalThis.crypto ||= require('node:crypto').webcrypto
  const { Local } = await import('../src/domain/photos.mjs')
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
  console.log('통과 · 예시 판독 2건, 합계 20,000원, 동시 등록 및 재등록 중복 방지, 초기화')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
