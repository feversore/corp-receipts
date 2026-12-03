const sample = [
  { id: 'demo-1', merchant: '샘플식당 종로점', business: '1234567890', amount: 12000 },
  { id: 'demo-2', merchant: '샘플카페 종로점', business: '1234567890', amount: 8000 }
]

export function planSample(category, registered) {
  const ids = new Set(registered.map(row => row.id))
  return sample.filter(row => !ids.has(row.id))
    .map(row => ({ ...row, category, date: '2026-11-25' }))
}

export function demoListRows(rows) {
  const categoryKey = { '중식대':'lunch', '일반회의비':'meet', '야근식대':'night' }
  return rows.map(row=>({...row, category:categoryKey[row.category], total:row.amount}))
}

export function total(rows) {
  return rows.reduce((sum, row) => sum + row.amount, 0)
}

// 쓰기 트랜잭션 안에서 기존 전표를 다시 읽어 여러 탭의 동시 등록을 직렬화한다.
export function useLedger(action, category, reviewed) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('pionnet-receipts-demo-v1', 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore('claims', { keyPath: 'id' })
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const db = opening.result
      const tx = db.transaction('claims', action === 'read' ? 'readonly' : 'readwrite')
      const claims = tx.objectStore('claims')
      let result = []
      if (action === 'reset') {
        claims.clear()
      } else {
        const read = claims.getAll()
        read.onsuccess = () => {
          if (action === 'read') {
            result = read.result
            return
          }
          result = planSample(category, read.result)
          if (reviewed) result = result.filter(row=>reviewed.some(item=>item.id===row.id))
          result.forEach(row => claims.add(row))
        }
      }
      tx.onabort = () => { db.close(); reject(tx.error) }
      tx.oncomplete = () => { db.close(); resolve(result) }
    }
  })
}
