const assert = require('node:assert/strict')
const { request } = require('undici')
const { createDevServer } = require('../scripts/dev.cjs')
const { createLoginTestApi } = require('../scripts/login-test-api.cjs')
const { Readable } = require('node:stream')

async function mobileAccess() {
  let starts = 0
  const handler = async (action, body)=>{
    assert.ok(!Object.hasOwn(body, 'accessCode'))
    if (action === 'start') starts++
    return {phase:'working'}
  }
  const api = createLoginTestApi({code:'87654321', http:handler})
  async function requestFromPhone(encrypted, code) {
    const req = Readable.from([Buffer.from(JSON.stringify({accessCode:code}))])
    req.socket = {encrypted}
    req.headers = {'content-type':'application/json'}
    let status
    const res = {writeHead(s){status=s}, end(){}}
    await api.handle(req, res, '/api/test-login/http/start', false)
    return status
  }
  try {
    assert.equal(await requestFromPhone(false, '87654321'), 403)
    assert.equal(await requestFromPhone(true, '87654321'), 200)
    assert.equal(await requestFromPhone(true, '00000000'), 403)
    assert.equal(await requestFromPhone(true, '00000000'), 429)
    assert.equal(starts, 1)
  } finally { await api.close() }
}

async function run() {
  await mobileAccess()
  let begin, finish
  const entered = new Promise(resolve=>{ begin = resolve })
  const finished = new Promise(resolve=>{ finish = resolve })
  let closed = 0
  async function handler(action) {
    if (action === 'respond') { begin(); await finished; return {phase:'authenticated'} }
    if (action === 'close') { closed++; return {phase:'closed'} }
    return {phase:'credentials'}
  }
  const server = createDevServer({code:'example', loginTest:{http:handler, maxRuns:2}})
  await new Promise(resolve=>server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  async function post(path, data={}, headers={}) {
    const response = await request(origin+'/api/test-login/'+path, {
      method:'POST', headers:{origin, 'content-type':'application/json', connection:'close', ...headers}, body:JSON.stringify(data)
    })
    const raw = await response.body.text()
    return {status:response.statusCode, data:response.headers['content-type'].includes('application/json')?JSON.parse(raw):{}}
  }
  try {
    assert.equal((await post('http/start', {}, {origin:'https://example.invalid'})).status, 403)
    assert.equal((await post('http/start', {}, {'content-type':'text/plain'})).status, 415)
    assert.equal((await post('hosted/start')).status, 404)
    const a = await post('http/start'), b = await post('http/start')
    assert.equal(a.data.phase, 'credentials')
    const runId = a.data.runId
    assert.match(runId, /^[a-f0-9]{48}$/)
    assert.notEqual(runId, b.data.runId)
    assert.equal((await post('http/start')).status, 429)
    const expired = await post('http/status', {runId:'unknown'})
    assert.equal(expired.status, 410)
    assert.equal(expired.data.stage, 'session')
    assert.equal(expired.data.code, 'TEST_EXPIRED')
    assert.equal(expired.data.httpStatus, 410)
    assert.equal(expired.data.httpSource, 'local_api')
    const pending = post('http/respond', {runId})
    await entered
    assert.equal((await post('http/respond', {runId})).status, 409)
    assert.equal((await post('http/close', {runId})).data.phase, 'closed')
    finish()
    assert.equal((await pending).status, 410)
    assert.equal(closed, 1)
    assert.equal((await post('http/status', {runId})).status, 410)
    const done = await post('http/respond', {runId:b.data.runId})
    assert.equal(done.data.phase, 'authenticated')
    assert.equal(closed, 2)
    assert.equal((await post('http/close', {runId:b.data.runId})).data.phase, 'closed')
    const pages = [
      ['/test', 'intranet-test'], ['/test/', 'intranet-test'], ['/test?mode=intranet', 'intranet-test'],
      ['/test?mode=receipts', 'main'], ['/test?mode=ocr', 'mobile'], ['/', 'main']
    ]
    for (const [path, entry] of pages) {
      const page = await request(origin+path, {headers:{connection:'close'}})
      assert.equal(page.statusCode, 200, path)
      assert.ok((await page.body.text()).includes('src="/src/'+entry+'.js"'), path)
    }
    console.log('통과 · 로그인 테스트 진입, HTTP 로그인 세션 분리, 동시 요청과 종료 처리')
  } finally {
    finish()
    await new Promise(resolve=>server.close(resolve))
  }
}
run().catch(error=>{console.error(error);process.exitCode=1})
