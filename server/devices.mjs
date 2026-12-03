const reply = (value,status=200) => Response.json(value,{status,headers:{'cache-control':'no-store'}})

export async function devicePermissions(db, employee, device, request, env) {
  // The hosted browser reports the account visible in the intranet UI. Anchor privileged
  // operations to an independently authenticated Site owner as well (never a browser-supplied role).
  const subject = request.headers.get('oai-authenticated-user-id')
  const admin = employee === 'feversore' && Boolean(subject && env.RECEIPT_OWNER_SITE_SUBJECT && subject === env.RECEIPT_OWNER_SITE_SUBJECT)
  let entry = await db.prepare('SELECT code,approved FROM device_request WHERE employee=? AND device=?').bind(employee,device).first()
  if (!entry) {
    const code = crypto.randomUUID().replace(/-/g,'').slice(0,24).toUpperCase()
    await db.prepare('INSERT INTO device_request(employee,device,code) VALUES(?,?,?) ON CONFLICT(employee,device) DO NOTHING').bind(employee,device,code).run()
    entry = await db.prepare('SELECT code,approved FROM device_request WHERE employee=? AND device=?').bind(employee,device).first()
  }
  return { employee, admin, approved:admin || Boolean(entry.approved), code:entry.code }
}
export async function manageDevices(db, admin, input) {
  if (!admin) return reply({message:'관리자만 접근할 수 있습니다.'},403)
  if (input.action === 'list') {
    const rows = await db.prepare('SELECT DISTINCT employee FROM device_request WHERE approved=1 AND employee<>? ORDER BY employee').bind('feversore').all()
    return reply({users:rows.results.map(row=>row.employee)})
  }
  const employee = typeof input.employee === 'string' ? input.employee.trim() : ''
  if (!/^[-A-Za-z0-9_]{1,40}$/.test(employee) || employee==='feversore') return reply({message:'회사 아이디를 확인해 주세요.'},400)
  if (input.action === 'revoke') {
    const result = await db.prepare('UPDATE device_request SET approved=0 WHERE employee=? AND approved=1').bind(employee).run()
    return result.meta.changes ? reply({ok:true}) : reply({message:'승인된 사용자를 찾을 수 없습니다.'},404)
  }
  const code = typeof input.code==='string' ? input.code.trim().replace(/-/g,'').toUpperCase() : ''
  if (input.action!=='approve' || !/^[0-9A-F]{24}$/.test(code)) return reply({message:'등록 코드를 확인해 주세요.'},400)
  const result = await db.prepare('UPDATE device_request SET approved=1 WHERE employee=? AND code=?').bind(employee,code).run()
  return result.meta.changes ? reply({ok:true}) : reply({message:'회사 아이디와 등록 코드가 일치하지 않습니다.'},404)
}
