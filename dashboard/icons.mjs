const shapes={
 map:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
 compare:'<path d="M4 20v-7m7 7V4m7 16V9" stroke-width="3"/>',
 flask:'<path d="M9 3h6m-5 0v7L4 19a1.4 1.4 0 0 0 1.3 2h13.4a1.4 1.4 0 0 0 1.3-2l-6-9V3M7 15h10"/>',
 book:'<path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1Zm0 0v14"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 play:'<path d="M6 4q0-2 2-1l13 8q1 1 0 2L8 21q-2 1-2-1Z" stroke="none" fill="currentColor"/>',
 pause:'<rect x="5" y="3.5" width="5" height="17" rx="1.25" fill="currentColor" stroke="none"/><rect x="14" y="3.5" width="5" height="17" rx="1.25" fill="currentColor" stroke="none"/>',
 step:'<path d="M5 5l10 7-10 7ZM19 5v14"/>',
 reset:'<path d="M3 11a9 9 0 1 1 2.3 7M3 5v6h6"/>',
 unmet:'<path d="M12 2C10 6 4.7 10.1 4.7 14.6a7.3 7.3 0 1 0 14.6 0C19.3 10.2 14 6 12 2Z"/><path d="M12 10v4m0 3h.01" stroke-width="2.2"/>',
 heart:'<path d="M3.3 13.2C-2 4.8 7.7.5 12 6.7 16.3.5 26 4.8 20.7 13.2L12 21l-5.3-4.8"/><path d="M2 13h5.3l2.2-3.5 3.5 6 2-3h3"/>',
 timer:'<path d="M9 2h6m-3 0v3m6 2 2-2m-8 8 3-3"/><circle cx="12" cy="13.5" r="8"/>',
 coins:'<ellipse cx="9.5" cy="6" rx="7" ry="3"/><path d="M2.5 6v8c0 1.2 2.3 2.6 5.4 2.9M2.5 10c0 1.3 2.5 2.7 6.1 2.9M16.5 6v2"/><circle cx="16" cy="16" r="5.6"/><path d="M16 14v4"/>',
 sliders:'<path d="M3 5h4m4 0h10M3 12h10m4 0h4M3 19h5m4 0h9"/><circle cx="9" cy="5" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="19" r="2"/>',
 gear:'<path d="m9.5 2-.7 2.3-2 .9-2.2-.8-2.2 3.8 1.8 1.6-.1 2.5-1.6 1.8 2.1 3.8 2.5-.5 2 1.2.5 2.4h4.8l.5-2.4 2-1.2 2.5.5 2.1-3.8-1.6-1.8-.1-2.5 1.8-1.6-2.2-3.8-2.2.8-2-.9L14.5 2Z"/><circle cx="12" cy="11.5" r="3.1"/>',
 expand:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',
 fit:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/><circle cx="12" cy="12" r="3"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',
 cursor:'<path d="m8 8 12.5 5.2-5 1.6-1.7 5.4ZM5 5 3 3m6 1V2M4 9H2m10-4 2-2M5 12l-2 2"/>',
 cross:'<path fill="currentColor" stroke="none" d="M8.2 3a1 1 0 0 1 1-1h5.6a1 1 0 0 1 1 1v5.2H21a1 1 0 0 1 1 1v5.6a1 1 0 0 1-1 1h-5.2V21a1 1 0 0 1-1 1H9.2a1 1 0 0 1-1-1v-5.2H3a1 1 0 0 1-1-1V9.2a1 1 0 0 1 1-1h5.2Z"/>',
 drop:'<path fill="currentColor" stroke="none" d="M12 1C11 1 3.9 10 3.9 14.3A8.1 8.1 0 1 0 20.1 14.3C20.1 10 13 1 12 1Z"/><path d="M7.6 14.4q.1 3 3 4.1" stroke="var(--agent,white)" stroke-width="1.6"/>',
 bot:'<path d="M12 7V4H9M2 12v4m20-4v4" stroke-width="2.2"/><rect x="5" y="7" width="14" height="13" rx="3.5" fill="currentColor"/><path d="M9.5 12v2.5m5-2.5v2.5" stroke="var(--agent,white)" stroke-width="2"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.15" stroke-width="2"/>',
 download:'<path d="M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5"/>',
 chevron:'<path d="m6 9 6 6 6-6"/>',
 log:'<path d="M2 12h5l3-9 4 18 3-9h5"/>',
 layers:'<path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
 filter:'<path d="M3 5h18l-7 8v6l-4 2v-8Z"/>',
 moon:'<path fill="currentColor" d="M20 14A9 9 0 0 1 10 4 9 9 0 1 0 20 14Z"/>'
}
export function icon(name,size=18){
  return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+shapes[name]+'</svg>'
}
export function fillIcons(root=document){
  root.querySelectorAll('[data-i]').forEach(x=>x.innerHTML=icon(x.dataset.i,x.dataset.size||18))
}
