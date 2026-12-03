const name='pionnet-receipts-photos-v1';
const fresh=(owner,epoch=0)=>({owner,epoch,batchId:crypto.randomUUID(),revision:0,photos:[],plan:null,job:null,lastCategory:'lunch'});
export class Local {
  constructor(dbName=name,{keepUnreadable=false}={}){this.name=dbName;this.keepUnreadable=keepUnreadable;this.channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel(dbName):null;}
  async db(){if(this.database)return this.database;this.database=await new Promise((resolve,reject)=>{const r=indexedDB.open(this.name,1);r.onupgradeneeded=()=>r.result.createObjectStore('batches',{keyPath:'owner'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});return this.database;}
  async read(owner){const db=await this.db();return new Promise((resolve,reject)=>{const r=db.transaction('batches').objectStore('batches').get(owner);r.onsuccess=()=>resolve(r.result||fresh(owner));r.onerror=()=>reject(r.error);});}
  async change(owner,fn){const db=await this.db();return new Promise((resolve,reject)=>{const tx=db.transaction('batches','readwrite'),s=tx.objectStore('batches'),request=s.get(owner);let result,error;request.onsuccess=()=>{try{result=fn(request.result||fresh(owner));s.put(result);}catch(e){error=e;tx.abort();}};tx.oncomplete=()=>{this.channel?.postMessage({owner});resolve(result);};tx.onabort=()=>reject(error||tx.error);tx.onerror=()=>reject(tx.error);});}
  sync(owner,epoch){
    return this.change(owner,s=>{
      if(s.epoch!==epoch)return fresh(owner,epoch);
      if(!s.job&&s.plan&&s.photos.some(p=>p.result&&p.recognitionProvider!=='openai')){
        s.plan=null;
        s.revision++;
      }
      return s;
    });
  }
  add(owner,epoch,photos,category,newSelection=false){
    return this.change(owner,s=>{
      if(s.epoch!==epoch||s.job)throw Error('사진 목록의 현재 상태를 다시 확인해 주세요.');
      if(newSelection)for(const draft of s.photos)draft.parked=true;
      const existing=new Map(s.photos.map(p=>[p.hash,p]));
      for(const p of photos){
        const draft=existing.get(p.hash);
        if(draft){
          if(draft.parked && draft.category!==category){
            draft.category=category;
            if(draft.receipts)draft.receipts=draft.receipts.map(row=>({...row,category}));
          }
          draft.parked=false;continue;
        }
        const added={...p,category};
        s.photos.push(added);existing.set(p.hash,added);
      }
      s.lastCategory=category;s.revision++;s.plan=null;return s;
    });
  }
  resume(owner,category){
    return this.change(owner,s=>{
      if(s.job)throw Error('현재 등록 결과를 먼저 확인해 주세요.');
      for(const p of s.photos)p.parked=p.category!==category;
      s.revision++;s.plan=null;s.lastCategory=category;return s;
    });
  }
  remove(owner,id){return this.change(owner,s=>{s.photos=s.photos.filter(p=>p.id!==id);s.revision++;s.plan=null;return s;});}
  analysis(owner,snapshot,byPhoto,plan,provider){
    return this.change(owner,s=>{
      if(s.epoch!==snapshot.epoch||s.revision!==snapshot.revision||s.batchId!==snapshot.batchId)throw Error('사진 목록이 변경되었습니다. 다시 업로드해 주세요.');
      const results=new Map(plan.results.map(r=>[r.id,r]));
      s.photos=s.photos.flatMap(photo=>{
        if(photo.parked)return [photo];
        const receipts=byPhoto.get(photo.id).filter(r=>results.get(r.id).status!=='unreadable');
        return receipts.length?[{...photo,result:null,receipts,recognitionProvider:provider}]:this.keepUnreadable?[{...photo,result:null,receipts:null,recognitionProvider:null}]:[];
      });
      s.plan=plan;
      return s;
    });
  }
  job(owner,job){return this.change(owner,s=>{if(!job||(job.epoch===s.epoch&&job.batchId===s.batchId))s.job=job;return s;});}
  complete(owner,job){return this.change(owner,s=>{if(job.batchId!==s.batchId||job.epoch!==s.epoch)return s;const done=new Set(job.receiptIds);s.photos=s.photos.flatMap(p=>{
    if(!p.receipts)return done.has(p.id)?[]:[p];
    const receipts=p.receipts.filter(r=>!done.has(r.id));
    return receipts.length?[{...p,receipts}]:[];
  });s.plan=null;s.job=null;s.batchId=crypto.randomUUID();s.revision++;return s;});}
  reset(owner,epoch){return this.change(owner,()=>fresh(owner,epoch));}
}
export async function photo(file){if(file.size>25*1024*1024)throw Error('25MB 이하의 영수증 이미지를 선택해 주세요.');const bytes=await file.arrayBuffer();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');return {id:crypto.randomUUID(),hash,blob:file,created:new Date().toISOString()};}
