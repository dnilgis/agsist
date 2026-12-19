/* atlas-listings.js: "Farms for sale" on the Farmland Atlas (Dec 2, 2026).
   Listings from land brokers who gave AGSIST permission (data/land-listings/brokers.json), read from
   /data/land-listings/index.json only when a reader asks: the map's "Farms for sale" button, or an Atlas county page's
   own list (farmland-atlas/county.js loads this file when the page has its #c-sale card).
   Facts only: name, acres, asking price or "Call for pricing", the price an acre, status, the broker, the day AGSIST
   saw it, and a link to the listing on the broker's own site. An upcoming auction (status "upcoming", Dec 19, 2026:
   Schrader) shows its acres, tracts and auction day instead of a price, labelled "Upcoming auction reported by <firm>",
   and leaves the list once its day has passed. Dec 19, 2026: more land firms (Hertz, Halderman, Wieman, Martin's,
   Younger, Schrader's farms for sale); a for-sale row reads "Listed by <firm>", and a firm that prints no price on
   its list reads "Price not listed" (index "np"), never "Call for pricing". The place is the county only: every dot sits at the
   middle of its county (or of its counties), never at the farm, and says so.
   AtlasListings.toggle(button)  the map layer on or off
   AtlasListings.county(card, fips)  fill and show one county page's card (it stays hidden when the county has none) */
(function(){
'use strict';
var URL_='/data/land-listings/index.json', NS='http://www.w3.org/2000/svg', IDX=null, P=null, ON=false, G=null, POP=null, MO=null;
var MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function day(d){var m=/^(\d{4})-(\d{2})-(\d{2})/.exec(d||'');return m?MON[+m[2]-1]+' '+(+m[3])+', '+m[1]:'';}
function num(v){return Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g,',');}
function money(v){return '$'+num(v);}
function acres(r){if(r.a==null)return 'Acres not stated';var p=String(r.a).split('.');return (r.ax?'About ':'')+num(+p[0])+(p[1]?'.'+p[1]:'')+' acres';}
function price(r){
  if(r.p!=null)return money(r.p);
  if(r.pl!=null)return money(r.pl)+' to '+money(r.ph);
  if(r.pa!=null&&r.paf==='l')return money(r.pa)+' an acre';
  return r.np?'Price not listed':'Call for pricing';
}
function perAcre(r){
  if(r.pa==null)return '';
  return r.paf==='l'?money(r.pa)+' an acre, as listed':money(r.pa)+' an acre (asking price over acres)';
}
function status(r,b){
  if(r.s==='upcoming')return 'Upcoming auction reported by '+(b.short||b.name)+', '+day(r.d);
  return r.s==='under contract'?'Under contract':'For sale';
}
function auctionLine(r){return acres(r)+(r.t?' · '+r.t+' tract'+(r.t===1?'':'s'):'');}
// the reader's own date, to drop an auction whose day has passed even when the index was not rebuilt
function todayIso(){var d=new Date();return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);}
function place(r){return r.c.join(' and ')+(r.c.length>1?' counties, ':' County, ')+r.st;}
// a listing not seen for 21 days or more is left out (scripts/land_listings.py STALE_DAYS), by this device's clock, so
// an index that stopped being rebuilt never keeps showing an old listing as for sale
var STALE_DAYS=21;
function fresh(rows){
  var now=Date.now();
  var t=todayIso();
  return rows.filter(function(r){var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(r.seen||'');
    if(r.s==='upcoming'&&!(r.d&&r.d>=t))return false;
    return m&&(now-Date.UTC(+m[1],+m[2]-1,+m[3]))/864e5<STALE_DAYS;});
}
function load(){
  if(IDX)return Promise.resolve(IDX);
  if(P)return P;
  var c=window.AbortController?new AbortController():null, t=setTimeout(function(){if(c)c.abort();},10000);
  P=fetch(URL_,c?{signal:c.signal}:{}).then(function(r){if(!r.ok)throw new Error('listings');return r.json();})
    .then(function(j){clearTimeout(t);j.listings=fresh(j.listings);IDX=j;return j;},function(e){clearTimeout(t);P=null;throw e;});
  return P;
}
function item(r,brokers){
  var b=brokers[r.b]||{name:r.b,short:r.b}, pa=perAcre(r);
  if(r.s==='upcoming')return '<li class="fs-li"><b class="fs-n">'+esc(r.n)+'</b>'
    +'<span class="fs-f">'+esc(auctionLine(r))+'</span>'
    +'<span class="fs-f">'+esc(status(r,b))+' · '+esc(place(r))+'</span>'
    +'<span class="fs-f">Seen '+esc(day(r.seen))+'</span>'
    +'<a class="fs-a" href="'+esc(r.u)+'" target="_blank" rel="noopener">See the auction at '+esc(b.short||b.name)+'</a></li>';
  return '<li class="fs-li"><b class="fs-n">'+esc(r.n)+'</b>'
    +'<span class="fs-f">'+esc(acres(r))+' · '+esc(price(r))+(pa?' · '+esc(pa):'')+'</span>'
    +'<span class="fs-f">'+esc(status(r,b))+' · '+esc(place(r))+'</span>'
    +'<span class="fs-f">Listed by '+esc(b.name)+' · Seen '+esc(day(r.seen))+'</span>'
    +'<a class="fs-a" href="'+esc(r.u)+'" target="_blank" rel="noopener">See the listing at '+esc(b.short||b.name)+'</a></li>';
}
function credit(j){
  var s=[];for(var k in j.brokers)s.push(j.brokers[k].short||j.brokers[k].name);
  return 'Listings from '+s.join(', ')+', read '+day(j.read)+'.';
}
var CSS='.fs-ul{list-style:none;margin:0;padding:0}.fs-li{display:flex;flex-direction:column;gap:.1rem;padding:.5rem 0;border-bottom:1px solid var(--border)}'
  +'.fs-li:last-child{border-bottom:0}.fs-n{color:var(--text);font-size:.95rem}.fs-f{color:var(--text-dim);font-size:.85rem;line-height:1.4}'
  +'.fs-a{color:var(--gold);font-size:.88rem;font-weight:600;min-height:32px;display:inline-flex;align-items:center}'
  +'.fs-g circle{fill:var(--gold);stroke:var(--bg,#111);cursor:pointer}.fs-g text{fill:var(--bg,#111);font-weight:700;pointer-events:none;text-anchor:middle;dominant-baseline:central}'
  +'.fs-g g:focus{outline:none}.fs-g g:focus circle,.fs-g g.on circle{stroke:var(--text);}'
  +'.fs-pop{position:absolute;z-index:5;left:.5rem;right:.5rem;bottom:.5rem;max-height:calc(100% - 1rem);overflow:auto;background:var(--surface);'
  +'border:1px solid var(--border-2,var(--border));border-radius:4px;padding:.5rem .75rem .25rem}'
  +'@media(min-width:700px){.fs-pop{left:auto;right:.5rem;bottom:auto;top:.5rem;width:320px}}'
  +'.fs-ph{display:flex;justify-content:space-between;align-items:flex-start;gap:.5rem}.fs-ph p{margin:.2rem 0;color:var(--text-muted);font-size:.8rem;line-height:1.35}'
  +'.fs-x{border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:4px;min-height:32px;min-width:32px;cursor:pointer;font:600 .85rem inherit}'
  +'.fs-w{margin:.45rem 0 0;color:var(--text-muted);font-size:.78rem;line-height:1.35}#an-fs[aria-pressed="true"]{background:var(--gold);border-color:var(--gold);color:var(--bg,#111)}.fs-note{margin:.4rem 0 0;color:var(--text-dim);font-size:.85rem;line-height:1.45}.fs-note a{color:var(--gold)}';
function style(){if(document.getElementById('fs-css'))return;var s=document.createElement('style');s.id='fs-css';s.textContent=CSS;document.head.appendChild(s);}

// ---------- the map layer
function svg(){return document.getElementById('an-svg');}
function center(f){
  var p=svg()&&svg().querySelector('path[data-f="'+f+'"]');if(!p||!p.getBBox)return null;
  var b=p.getBBox();return b.width?[b.x+b.width/2,b.y+b.height/2]:null;
}
function scale(){
  var s=svg(), vb=(s.getAttribute('viewBox')||'0 0 830 564').split(/[\s,]+/).map(Number), w=s.getBoundingClientRect().width||830;
  return vb[2]/w;   // map units in one screen pixel
}
var GROUPS=null;
function groups(j){
  var by={}, out=[];
  j.listings.forEach(function(r){
    var cs=r.f.map(center).filter(Boolean);if(cs.length!==r.f.length)return;
    var x=0,y=0;cs.forEach(function(c){x+=c[0];y+=c[1];});x/=cs.length;y/=cs.length;
    var k=r.f.join('-');if(!by[k]){by[k]={x:x,y:y,rows:[],multi:r.f.length>1};out.push(by[k]);}by[k].rows.push(r);
  });
  return out;
}
// dots closer than a tap apart at this zoom become one dot holding all their listings; zoom in (a state) and they part
function clusters(u){
  var D=2.6*9*u, out=GROUPS.map(function(g){return {x:g.x,y:g.y,m:[g],n:g.rows.length};}), hit=true;
  // merge the closest pair until no two dots touch; a merged dot sits at the mean of its counties
  while(hit){
    hit=false;var bi=-1,bj=-1,bd=D;
    for(var i=0;i<out.length;i++)for(var j=i+1;j<out.length;j++){var d=Math.hypot(out[i].x-out[j].x,out[i].y-out[j].y);if(d<bd){bd=d;bi=i;bj=j;}}
    if(bi>=0){var a=out[bi],b=out[bj],m=a.m.concat(b.m),x=0,y=0;m.forEach(function(g){x+=g.x;y+=g.y;});
      out[bi]={x:x/m.length,y:y/m.length,m:m.sort(function(p,q){return q.rows.length-p.rows.length;}),n:a.n+b.n};out.splice(bj,1);hit=true;}
  }
  return out;
}
function where(g){
  return g.multi?'Approximate: the middle of '+g.rows[0].c.join(' and ')+' counties, not the farm\'s location.':'Approximate: county center, not the farm\'s location.';
}
function label(c){
  var names=[], st=c.m[0].rows[0].st;
  c.m.forEach(function(g){g.rows[0].c.forEach(function(n){if(names.indexOf(n)<0)names.push(n);});});
  var list=names.length>1?names.slice(0,-1).join(', ')+' and '+names[names.length-1]+' counties':names[0]+' County';
  return (c.n>1?c.n+' farms':'A farm')+' for sale in '+list+', '+st;
}
function popup(c,el){
  var wrap=svg().parentNode;
  if(!POP){POP=document.createElement('div');POP.className='fs-pop';POP.id='fs-pop';POP.setAttribute('role','dialog');POP.setAttribute('aria-label','Farms for sale');wrap.appendChild(POP);}
  POP.innerHTML='<div class="fs-ph"><p>'+esc(label(c))+'.</p><button type="button" class="fs-x" aria-label="Close">×</button></div>'
    +c.m.map(function(g){return '<p class="fs-w">'+esc(where(g))+'</p><ul class="fs-ul">'+g.rows.map(function(r){return item(r,IDX.brokers);}).join('')+'</ul>';}).join('');
  POP.hidden=false;
  [].forEach.call(G.querySelectorAll('g.on'),function(g){g.classList.remove('on');});el.classList.add('on');
  POP.querySelector('.fs-x').addEventListener('click',function(){close();el.focus();});
  try{gaEvent('atlas_farms_for_sale_open',{n:c.n});}catch(e){}
}
function close(){if(POP)POP.hidden=true;if(G)[].forEach.call(G.querySelectorAll('g.on'),function(g){g.classList.remove('on');});}
function paint(){
  if(!G||!GROUPS)return;
  var u=scale(), R=9*u;
  while(G.firstChild)G.removeChild(G.firstChild);
  close();
  clusters(u).forEach(function(c){
    var g=document.createElementNS(NS,'g'), ci=document.createElementNS(NS,'circle'), r=c.n>1?R*1.25:R;
    ci.setAttribute('cx',c.x.toFixed(2));ci.setAttribute('cy',c.y.toFixed(2));ci.setAttribute('r',r.toFixed(2));ci.setAttribute('stroke-width',(R/4).toFixed(2));g.appendChild(ci);
    if(c.n>1){var t=document.createElementNS(NS,'text');t.setAttribute('x',c.x.toFixed(2));t.setAttribute('y',c.y.toFixed(2));t.setAttribute('font-size',(11*u).toFixed(2));t.textContent=c.n;g.appendChild(t);}
    g.setAttribute('tabindex','0');g.setAttribute('role','button');g.setAttribute('aria-label',label(c));
    g.addEventListener('click',function(e){e.stopPropagation();popup(c,g);});
    g.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();popup(c,g);}});
    G.appendChild(g);
  });
}
var RT=null;
function later(){clearTimeout(RT);RT=setTimeout(function(){if(ON)paint();},120);}
function draw(j){
  var s=svg();G=document.createElementNS(NS,'g');G.setAttribute('class','fs-g');G.id='fs-g';
  GROUPS=groups(j);s.appendChild(G);paint();
  if(!MO&&window.MutationObserver){MO=new MutationObserver(later);MO.observe(s,{attributes:true,attributeFilter:['viewBox']});window.addEventListener('resize',later);}
  return GROUPS.reduce(function(a,g){return a+g.rows.length;},0);
}
function waitMap(){
  return new Promise(function(ok,no){var t0=Date.now();(function tick(){
    if(svg()&&svg().querySelector('path[data-f]'))return ok();
    if(Date.now()-t0>10000)return no(new Error('map'));setTimeout(tick,150);})();});
}
function note(h){var n=document.getElementById('an-fs-note');if(!n)return;n.innerHTML=h;n.hidden=!h;}
function toggle(btn){
  style();ON=!ON;btn.setAttribute('aria-pressed',ON?'true':'false');
  if(!ON){if(G)G.style.display='none';close();note('');return Promise.resolve();}
  if(G){G.style.display='';paint();note(G.getAttribute('data-note'));return Promise.resolve();}
  note('Loading farms for sale.');
  return Promise.all([load(),waitMap()]).then(function(r){
    var j=r[0], placed=draw(j), b=Object.keys(j.brokers).length, k=j.listings.length;
    var h='<b>Farms for sale:</b> '+num(k)+' listing'+(k===1?'':'s')+' from '+b+' broker'+(b===1?'':'s')+(placed<k?', '+num(placed)+' on this map':'')+'. '
      +'Each dot sits at the county center, not the farm\'s location; a number counts listings close together. Tap a dot, or pick a state to spread them out. '+esc(credit(j))+' '
      +'Land brokers: <a href="/land-brokers">list your farms and ranches free</a>.';
    G.setAttribute('data-note',h);if(ON)note(h);else G.style.display='none';
    try{gaEvent('atlas_farms_for_sale',{n:k});}catch(e){}
  },function(){
    ON=false;btn.setAttribute('aria-pressed','false');
    note('Farms for sale did not load. Try the button again in a minute.');
  });
}

// ---------- an Atlas county page
function county(card,fips){
  return load().then(function(j){
    var rows=j.listings.filter(function(r){return r.f.indexOf(fips)>=0;});
    if(!rows.length)return 0;
    style();
    card.innerHTML='<h2 id="c-sale-h">Farms for sale</h2><ul class="fs-ul">'+rows.map(function(r){return item(r,j.brokers);}).join('')+'</ul>'
      +'<p class="note">'+esc(credit(j))+' The listing is somewhere in this county; open it for the place. Asking prices as listed; '
      +'$ an acre is the asking price over the acres unless the broker lists its own. Land brokers: <a href="/land-brokers">list your farms and ranches free</a>.</p>';
    card.setAttribute('aria-labelledby','c-sale-h');card.hidden=false;
    return rows.length;
  },function(){return 0;});
}
window.AtlasListings={toggle:toggle,county:county,_load:load};
})();
