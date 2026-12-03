const { Blob } = require('node:buffer')
const undici = require('undici')
const maxBytes = 4 * 1024 * 1024

async function recognizeConfigured(blob){
  globalThis.Response ||= undici.Response
  const {recognizeOpenAI}=await import('../server/recognition.mjs')
  return recognizeOpenAI(blob,process.env.OPENAI_API_KEY,process.env.OPENAI_OCR_MODEL,undici.fetch)
}

function createRecognitionHandler({code,recognize=recognizeConfigured}){
  let running=false
  let nextCodeAttempt=0
  return async function handleRecognition(req,res){
    const json=(status,data)=>res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(data))
    if(recognize===recognizeConfigured && !process.env.OPENAI_API_KEY)
      return json(503,{message:'실사진 판독에는 개발 서버를 실행한 PC의 OPENAI_API_KEY가 필요합니다.'})
    if (Date.now()<nextCodeAttempt) return json(429,{message:'잠시 후 PC 접속 코드를 다시 확인해 주세요.'})
    if (req.headers['x-test-code']!==code) {
      nextCodeAttempt=Date.now()+1500
      return json(403,{message:'PC에 표시된 접속 코드를 확인해 주세요.'})
    }
    if (running) return json(429,{message:'다른 사진을 판독 중입니다. 잠시 후 다시 시도해 주세요.'})
    const mime = req.headers['content-type']
    if (!['image/jpeg','image/png'].includes(mime)) return json(415,{message:'JPEG 또는 PNG 사진을 선택해 주세요.'})
    if (Number(req.headers['content-length'])>maxBytes) return json(413,{message:'판독할 사진은 4 MiB 이하여야 합니다.'})
    running = true
    try {
      const chunks = []
      let bytes = 0
      for await (const chunk of req) {
        bytes += chunk.length
        if (bytes>maxBytes) return json(413,{message:'판독할 사진은 4 MiB 이하여야 합니다.'})
        chunks.push(chunk)
      }
      const result = await recognize(new Blob(chunks,{type:mime}))
      return json(result.status,await result.json())
    } catch { return json(502,{message:'영수증을 판독하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.'}) }
    finally { running=false }
  }
}
module.exports={createRecognitionHandler}
if(require.main===module)require('./dev.cjs').main().catch(e=>{console.error(e.message);process.exitCode=1})
