import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {create,advance,review,request,snapshot,run,rank,commit,validate,packing} from '../src/core.mjs'
const fixture=(extra={})=>create({mode:'V1',scenario:'Quiet',restock:false,...extra})
const facility=(w,id)=>w.facilities.find(f=>f.id===id)
const take=(w,id,g,n)=>{
  const b=facility(w,id).batches.find(b=>b.g===g)
  w.stats.sourced[g]+=n-b.qty;b.qty=n
}
function jump(w,n){
  while(n>0){advance(w,Math.min(60,n));n-=60}
}
test('T01 local stock allocated once',()=>{
  const s=fixture(),r=request(s,'H1',2,3,20)
  advance(s,1)
  assert.equal(r.state,'Fulfilled');assert.equal(r.decision.action,'CONSUME_LOCAL')
  assert.equal(s.stats.consumed[2],3);assert.equal(r.bot,undefined)
})
test('T02 partial fill retains identity, deadlines and one contract across serialization',()=>{
  const s=fixture();take(s,'H1',2,3)
  const r=request(s,'H1',2,5,35)
  advance(s,1)
  assert.deepEqual([r.decision.action,r.decision.local_units,r.decision.external_units,r.decision.remaining_time],['PARTIAL_LOCAL_AND_REQUEST',3,2,34])
  assert.equal(r.decision.agent_id,'H1');assert.equal(r.decision.request_id,r.id)
  advance(s,2)
  assert.equal(r.state,'Assigned');assert.equal(r.need,2)
  const saved=JSON.parse(JSON.stringify(s))
  advance(saved,32)
  assert.equal(saved.requests[0].state,'Fulfilled')
  assert.equal(saved.stats.consumed[2],5);assert.equal(saved.stats.deliveries,1)
})
test('T03 end-to-end arrival beats proximity and bank wins equal time',()=>{
  const a={eta:27,supplier:'H4',cost:5},b={eta:26,supplier:'B2',cost:15}
  assert.equal([a,b].sort(rank)[0],b)
  assert.equal([a,{...b,eta:27}].sort(rank)[0].supplier,'B2')
  const s=fixture({fleet:1,local:0})
  s.bots[0].node='B1'
  const r=request(s,'H2',2,3,60);advance(s,3)
  assert.equal(r.supplier,'B1') // B2 is one km closer to H2
})
test('T04 one scarce batch cannot be promised twice. Bank maximizes feasible count',()=>{
  const s=fixture({local:0});take(s,'B1',0,4);take(s,'B2',0,0)
  const rs=[4,2,2].map((n,i)=>request(s,'H'+(i+1),0,n,60+i))
  assert.deepEqual(packing(s,facility(s,'B1'),rs.map(r=>({r,eta:35}))).map(x=>x.r.units),[2,2])
  advance(s,1);assert.deepEqual(rs.map(r=>r.offers.length),[0,1,1])
  assert.equal(snapshot(s).facilities[5].reserved[0],4)
  advance(s,3);assert.ok(validate(s))
})
test('T05 one bot accepts one simultaneous award. Stale offer cannot be reused',()=>{
  const s=fixture({local:0,fleet:1})
  const rs=[request(s,'H1',0,1,80),request(s,'H1',2,1,81)]
  advance(s,2);const old=rs[1].bids[0];assert.ok(old)
  advance(s,1);assert.equal(rs.filter(r=>r.bot).length,1)
  assert.equal(commit(s,rs[1],old),false)
  advance(s,60);assert.ok(validate(s))
})
test('T06 exact deadline succeeds. A minute late never commits or double-counts',()=>{
  for(const [deadline,expected] of [[19,'Fulfilled'],[18,'Missed']]){
    const s=fixture({local:0}),r=request(s,'H1',2,1,deadline)
    advance(s,40);assert.equal(r.state,expected);assert.equal(s.stats.deaths,deadline===18?1:0)
    if(deadline===18)assert.equal(r.bot,undefined)
  }
})
test('T07 own patient holds are protected. Emergency release bounded to half',()=>{
  const w=fixture({mode:'V2',bank:0})
  for(const h of w.facilities.slice(0,5))take(w,h.id,2,h.id==='H2'?8:0)
  const r=request(w,'H1',2,4,50);request(w,'H2',2,10,40);advance(w,1)
  assert.equal(r.offers.length,0)
  const y=fixture({mode:'V2',bank:0})
  for(const h of y.facilities.slice(0,5))take(y,h.id,2,h.id==='H2'?9:0)
  const z=request(y,'H1',2,4,60);advance(y,1)
  assert.equal(z.offers.length,1);assert.equal(z.offers[0].supplier,'H2')
  assert.equal(snapshot(y).facilities[1].reserved[2],4)
})
test('T08 bot finishes shipment, rests and retains lifetime cost. Staging rests at node',()=>{
  const s=fixture({threshold:1,local:0})
  const r=request(s,'H1',2,2,50);advance(s,18)
  const b=s.bots.find(b=>b.id===r.bot)
  assert.ok(b.job&&b.cycle>1);advance(s,1);assert.equal(b.state,'Resting')
  const cost=b.cost;advance(s,15);assert.equal(b.cycle,0);assert.equal(b.cost,cost)
  const z=fixture({mode:'V2',threshold:1});advance(z,11)
  const a=z.bots.find(x=>x.leg);assert.ok(a)
  jump(z,a.leg.duration-1);assert.equal(a.state,'Resting');assert.equal(a.leg,null)
})
test('T09 no arrivals needed for proactive activity. Estimates adapt and stay private',()=>{
  const s=create();advance(s,60)
  assert.equal(s.stats.generated,0);assert.equal(s.stats.refills,2);assert.ok(s.stats.moves>0)
  assert.ok(s.bots[0].q.B1!==9);assert.ok(s.bots.some(b=>b.success.B1>0))
  assert.equal(new Set(s.bots.map(b=>b.success.B1)).size,2)
  assert.ok(s.facilities.every(f=>f.reviews===1));assert.ok(s.bots.every(b=>b.reviews===1))
  assert.equal(Object.keys(s.bulletins).length,2)
  const prior=s.facilities[0].est[0];jump(s,1380)
  assert.equal(s.facilities[0].est[0],+(prior*.7).toFixed(5))
  assert.equal(s.facilities[5].lastLearning,1440)
})
test('T10 supply and expiry conserve unit counts. Invalid stock is never consumed',()=>{
  const s=fixture({life:1}),z=fixture({life:1})
  for(const w of [s,z]){jump(w,1440);assert.ok(w.stats.waste[2]>0);assert.ok(validate(w))}
  assert.deepEqual(s.stats.sourced,z.stats.sourced)
  assert.ok(s.facilities.slice(0,5).every(f=>!f.batches.length))
})
test('T11 expired, forged or stale proposals fail closed. No simultaneous duplicate action',()=>{
  const s=create(),o=review(s)
  assert.equal(o.agent_id,'H1');assert.ok(!o.bots&&!o.facilities)
  for(const patch of [{agent_id:'H2'},{tick:2},{choice:'STEAL'},{choice:null}]){
    assert.throws(()=>advance(s,1,{agent_id:'H1',tick:0,choice:'SHARE',reason:'test',...patch},true))
    assert.equal(s.tick,0)
  }
  const w=fixture({local:0}),r=request(w,'H1',0,1,80)
  advance(w,2);const p=r.bids[0]
  w.tick=4;assert.equal(commit(w,r,p),false)
})
test('T12 native and portable JSON execute the same simulation in Code nodes',()=>{
  for(const dir of ['native','portable']){
    const wf=JSON.parse(readFileSync('workflows/'+dir+'/00-Dispatcher.json'))
    const body={world:create(),command:{action:'advance',count:10}}
    const getCode=name=>wf.nodes.find(n=>n.name===name).parameters.jsCode
    const input=value=>({first:()=>({json:value})})
    const [item]=new Function('$input',getCode('Build private observation'))(input({body}))
    assert.equal(item.json.agent_id,'H1')
    const reply={agent_id:'H1',tick:0,choice:'SHARE',reason:'fixture'}
    const [result]=new Function('$input','$',getCode('Validate and advance'))(input(reply),()=>input({body}))
    const expected=run({...body,model:true,proposal:reply})
    assert.deepEqual(result.json,expected);assert.equal(result.json.world.tick,1)
    assert.equal(result.json.view.facilities[0].plan,'SHARE')
    assert.equal(result.json.view.facilities[1].plan,'BALANCED')
  }
})
test('T13 reproducibility and T14 paired traces preserve exogenous events',()=>{
  const go=mode=>{
    const w=create({scenario:'Network disaster',surgeStart:1,mode})
    jump(w,1440);return w
  }
  const one=go('V2'),two=go('V2'),base=go('V0')
  assert.deepEqual(one,two)
  const trace=w=>w.outbox.filter(e=>['Request','Supply'].includes(e.type)).map(e=>[e.tick,e.agent,e.detail.split(' · ').at(-1),e.supply])
  assert.deepEqual(trace(one),trace(base))
  assert.equal(base.stats.messages,0);assert.equal(base.stats.moves,0)
})
