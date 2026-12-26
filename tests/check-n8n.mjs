// Sends a temporary synthetic run directly to the dispatcher. Leaves the dashboard database alone.
import {create,validate} from '../src/core.mjs'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const url=process.env.N8N_WEBHOOK||'http://127.0.0.1:5678/webhook/lifenet/advance'
let world=create({scenario:'Quiet'},randomUUID())
while(world.tick<60){
  const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({world,command:{action:'advance',count:60-world.tick}}),signal:AbortSignal.timeout(120000)})
  if(!res.ok)throw Error('n8n returned '+res.status+' · '+(await res.text()).slice(0,250))
  const {world:next,events}=await res.json()
  assert.equal(next.run_id,world.run_id)
  assert.ok(next.tick>world.tick&&next.tick<=60)
  assert.equal(next.version,world.version+1)
  validate(next)
  for(const e of events)if(e.type==='Policy')console.log(e.agent,e.decision.choice,e.decision.reason)
  world=next
}
assert.equal(world.stats.generated,0)
assert.ok(world.stats.refills>0&&world.stats.moves>0)
assert.ok([...world.facilities,...world.bots].every(a=>a.reviews===1))
console.log('PASS ·',world.roster.length,'agents ·',world.stats.refills,'restocks ·',world.stats.moves,'repositioning trips')
