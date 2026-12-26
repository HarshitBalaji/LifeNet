import {API_BASE, POLL_MS, defaults} from './config.mjs'
import {sites, edges} from './network.mjs'

const base=API_BASE.replace(/\/+$/,'')
let current, onState, onError, timer
let queue=Promise.resolve()
const escaped=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
function displayCopy(value){
  if(typeof value==='string')return escaped(value)
  if(Array.isArray(value))return value.map(displayCopy)
  if(value && typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,displayCopy(v)]))
  return value
}
// Normalize the wire format into the view used by the original dashboard.
export function toView(raw){
  if(!raw?.metrics||!Number.isInteger(raw.tick)||!Array.isArray(raw.facilities)||!Array.isArray(raw.bots))throw Error('Expected a LifeFlow state object. See sample/state.json.')
  const s=displayCopy(raw)
  s.config={...defaults,...s.config}
  s.facilities=Object.fromEntries(s.facilities.map(f=>[f.id,f]))
  for(const node of sites){
    const f=s.facilities[node.id]
    if(!f||f.stock?.length!==8||f.reserved?.length!==8)throw Error('Missing inventory for '+node.id)
    Object.assign(f,node)
    f.heat??=0
  }
  for(const b of s.bots){
    if(!Object.hasOwn(s.facilities,b.node))throw Error('Unknown bot location')
    if(b.leg){
      const edge=edges.find(e=>e.id===[b.leg.from,b.leg.to].sort().join('-'))
      if(!edge||!(b.leg.duration>0))throw Error('Invalid bot route')
      b.leg.edge=edge.id
    }
  }
  s.events=(s.events||[]).reverse().map(e=>({related:[],...e}))
  s.requests??=[]
  s.pending=s.requests.filter(r=>!r.closed&&!['Fulfilled','Missed'].includes(r.state))
  s.m={...s.metrics,missed:s.metrics.deaths}
  s.history??=[]
  s.sequence=s.version
  return s
}
async function json(url,options={}){
  const res=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(130000),...options})
  if(!res.ok)throw Error((await res.json().catch(()=>({}))).detail || 'HTTP '+res.status+' on '+url)
  return res.json()
}
function publish(raw){
  const view=toView(raw)
  current=raw
  onState(view)
}
export function rawState(){return current}
// The backend alone advances live time. One network request at a time prevents
// an older poll response from replacing the result of a control action.
function request(command){
  clearTimeout(timer)
  queue=queue.then(async()=>{
    clearTimeout(timer)
    try{
      const data=command
        ? await json(base+'/control',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({...command,run_id:current.run_id,command_id:crypto.randomUUID?.()||String(Date.now())})})
        : await json(base+'/state')
      publish(data)
    }catch(error){onError(error)}
    finally{timer=setTimeout(()=>request(),POLL_MS)}
  })
  return queue
}
export function control(action,values={}){
  if(!current)return
  return request({action,...values})
}
export async function connect(receive,report){
  onState=receive;onError=report
  return request()
}
