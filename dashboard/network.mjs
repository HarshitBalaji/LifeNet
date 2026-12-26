// Fixed coordinates are percentages of the graph. Only edge weights affect the clock.
export const sites = [
  ['H1','Hospital A',12.5,23],['H2','Hospital B',50,14],['H3','Hospital C',87.5,23],
  ['H4','Hospital D',18,75],['H5','Hospital E',82,75],
  ['B1','Blood Bank 1',33,46],['B2','Blood Bank 2',67,46]
].map(([id,name,x,y])=>({id,name,x,y,kind:id[0]==='H'?'Hospital':'Blood bank'}))
export const hospitals=sites.slice(0,5), banks=sites.slice(5)
export const edges=[
  ['H1','H2',11],['H2','H3',10],['H1','H4',9],['H3','H5',9],['H4','H5',15],
  ['B1','H1',6],['B1','H2',7],['B1','H4',5],['B1','B2',9],
  ['B2','H2',6],['B2','H3',5],['B2','H5',7]
].map(([a,b,km])=>({a,b,km,id:[a,b].sort().join('-')}))
export const byID=Object.fromEntries(sites.map(s=>[s.id,s]))
export function name(id){return byID[id]?.name||id?.replace('BOT-','Bot ')||'Network'}
export const groups=['O+','O−','A+','A−','B+','B−','AB+','AB−']
