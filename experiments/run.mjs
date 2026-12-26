import {create,advance,snapshot} from '../src/core.mjs'
import {createHash} from 'node:crypto'
import {writeFileSync} from 'node:fs'
const online=process.argv.includes('--n8n')
const webhook=process.env.N8N_WEBHOOK||'http://127.0.0.1:5678/webhook/lifenet/advance'
const prefix=online?'n8n-':''
const trials=[],paired=[]
for(const scenario of ['Happy','Normal','Local disaster','Network disaster'])for(const seed of [31,83,151]){
  const block=[]
  for(const mode of ['V0','V1','V2']){
    const t=performance.now(),hash=createHash('sha256')
    let s=create({scenario,seed,mode},[scenario,seed,mode].join('-').replaceAll(' ','_'))
    while(!s.done){
      if(online){
        const res=await fetch(webhook,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({world:s,command:{action:'advance',count:60}}),signal:AbortSignal.timeout(120000)})
        if(!res.ok)throw Error('n8n HTTP '+res.status)
        const {world,events}=await res.json()
        if(world.run_id!==s.run_id||world.tick<=s.tick||world.version!==s.version+1)throw Error('Invalid response')
        s=world;s.outbox=events
      }else advance(s,60)
      for(const e of s.outbox){
        if(e.type==='Request')hash.update(JSON.stringify([e.tick,e.agent,e.detail.split(' · ')[1]]))
        if(e.type==='Supply')hash.update(JSON.stringify([e.tick,e.agent,e.supply]))
      }
      s.outbox=[]
    }
    const view=snapshot(s)
    const row={scenario,seed,mode,minutes:s.tick,trace:hash.digest('hex').slice(0,16),...view.metrics,wall_ms:Math.round(performance.now()-t)}
    for(const f of view.facilities.slice(0,5))for(const k of ['fulfilled','missed'])row[f.id+'_'+k]=f[k]
    block.push(row);trials.push(row)
    if(!online&&seed===31&&scenario==='Normal'&&mode!=='V1')writeFileSync('dashboard/sample/'+(mode==='V0'?'state':'second-run')+'.json',JSON.stringify(view))
  }
  if(new Set(block.map(r=>r.trace)).size!==1)throw Error('paired inputs diverged')
  const [a,,b]=block,delta={scenario,seed,comparison:'V2 minus V0'}
  for(const k of Object.keys(a))if(Number.isFinite(a[k])&&Number.isFinite(b[k])&&!['seed'].includes(k))delta[k]=b[k]-a[k]
  paired.push(delta)
  console.log(scenario,seed,block.map(x=>[x.generated,x.deaths,x.cost]))
}
for(const [file,data] of [['runs',trials],['differences',paired]]){
  const keys=[...new Set(data.flatMap(Object.keys))]
  writeFileSync('experiments/'+prefix+file+'.csv',[keys,...data.map(r=>keys.map(k=>r[k]??''))].map(x=>x.join(',')).join('\n')+'\n')
}
