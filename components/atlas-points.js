/* atlas-points.js: plants, markets, wind and solar on the Farmland Atlas map (Dec 9, 2026).
   Four map layers, each read only when a reader turns it on, from /data/atlas/points/ (scripts/build_atlas_points.py):
     bio    ethanol, biodiesel and renewable diesel plants with their capacity (EIA), the whole country in one file
     meat   USDA-inspected meat and poultry plants (FSIS), one file per state
     auc    livestock auctions registered with USDA (AMS Packers and Stockyards), the whole country in one file
     wind   wind projects (USGS turbine database) and large solar sites (USGS solar database), one file per state each
   A layer read by state draws only once a state is picked; it says so. Every dot was placed by the builder in the map's
   own units. A facility is a business and shows its name; a name that reads like a home farm or a person was dropped by
   the builder and shows as the kind of place only. Each layer prints its agency and its as-of date; no link to a source.
   AtlasPoints.toggle(button)        a layer on or off (data-pts on the button names it)
   AtlasPoints.county(el, fips)      fill one county's lines in the full county record (counts and names) */
(function(){
'use strict';
var D='/data/atlas/points/', NS='http://www.w3.org/2000/svg';
var IDX=null, IP=null, FILES={}, ON={}, G=null, POP=null, MO=null;
var MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
var ORDER=['wind','solar','bio','meat','auc'];
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function day(d){var m=/^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(d||'');if(!m)return '';return m[3]?MON[+m[2]-1]+' '+(+m[3])+', '+m[1]:MON[+m[2]-1]+' '+m[1];}
function num(v,k){return Number(v).toLocaleString('en-US',{maximumFractionDigits:k||0});}
function plural(n,one,many){return num(n)+' '+(n===1?one:many);}
function get(u){
  var c=window.AbortController?new AbortController():null, t=setTimeout(function(){if(c)c.abort();},10000);
  return fetch(u,c?{signal:c.signal}:{}).then(function(r){clearTimeout(t);if(!r.ok)throw new Error(u);return r.json();},function(e){clearTimeout(t);throw e;});
}
function index(){
  if(IDX)return Promise.resolve(IDX);
  if(!IP)IP=get(D+'index.json').then(function(j){IDX=j;return j;},function(e){IP=null;throw e;});
  return IP;
}
// one layer's rows for the whole country ('US') or one state
function rows(k,st){
  return index().then(function(ix){
    var L=ix.layers[k];if(!L)return [];
    var key=L.scope==='us'?k:k+'/'+st;
    if(L.scope!=='us'&&(!st||!(L.by_st||{})[st]))return [];
    if(!FILES[key])FILES[key]=get(D+key+'.json').then(function(j){return j.rows||[];},function(e){delete FILES[key];throw e;});
    return FILES[key];
  });
}
// ---------- words for one row (cols in index.json: the builder writes them in this order)
// bio  [x,y,fips,name,kind,mmgy,town]          kind e: ethanol, b: biodiesel, r: renewable diesel and other biofuels
// meat [x,y,fips,name,acts,size,town]          acts: s slaughter, p processing; letters after: c cattle, h hogs, y poultry, o other
// auc  [x,y,fips,name,town]
// wind [x,y,fips,project,turbines,mw,year,tip_m]   one row per project and county
// solar[x,y,fips,name,mw_ac,year]
var KIND={e:'Ethanol plant',b:'Biodiesel plant',r:'Renewable diesel or other biofuel plant'};
function meatWords(a){
  var s=[], sp={c:'cattle',h:'hogs',y:'poultry',o:'other animals'}, k=[];
  for(var i=0;i<a.length;i++)if(sp[a.charAt(i)])k.push(sp[a.charAt(i)]);
  if(a.indexOf('s')>=0)s.push('slaughters'+(k.length?' '+k.join(', '):''));
  if(a.indexOf('p')>=0)s.push('processes meat or poultry');
  return s.length?s.join('; '):'inspected meat or poultry plant';
}
var SIZE={l:'large plant',s:'small plant',v:'very small plant'};
function item(k,r){
  var town=function(t){return t?', '+esc(t):'';};
  if(k==='bio')return '<li><b>'+esc(r[3]||KIND[r[4]]||'Biofuel plant')+'</b>'+town(r[6])+'. '+esc(KIND[r[4]]||'Biofuel plant')+(r[5]!=null?', '+num(r[5])+' million gallons a year':'')+'.</li>';
  if(k==='meat'){var w=meatWords(r[4]||'');return '<li><b>'+esc(r[3]||'USDA-inspected plant')+'</b>'+town(r[6])+'. '+esc(w.charAt(0).toUpperCase()+w.slice(1))+(SIZE[r[5]]?' ('+SIZE[r[5]]+')':'')+'.</li>';}
  if(k==='auc')return '<li><b>'+esc(r[3]||'Livestock auction')+'</b>'+town(r[4])+'. Livestock auction.</li>';
  if(k==='wind')return '<li><b>'+esc(r[3]||'Wind project')+'</b>: '+plural(r[4],'turbine','turbines')+(r[5]?', '+num(r[5])+' MW':'')+(r[6]?', built '+r[6]:'')+(r[7]?', '+num(r[7])+' m ('+num(r[7]*3.281)+' ft) to the blade tip':'')+'.</li>';
  if(k==='solar')return '<li><b>'+esc(r[3]||'Solar site')+'</b>: '+(r[4]!=null?num(r[4],1)+' MW':'size not given')+(r[5]?', built '+r[5]:'')+'.</li>';
  return '';
}
var NAME={bio:'Ethanol and biodiesel plants',meat:'Packing plants',auc:'Livestock auctions',wind:'Wind turbines',solar:'Large solar sites'};
function credit(L){return L.agency+(L.dataset?', '+L.dataset:'')+(L.asof?', as of '+day(L.asof):'')+'.';}
var CSS='.ap-g circle,.ap-g rect,.ap-g path{stroke:var(--bg,#111);cursor:pointer}'
  +'.ap-bio{fill:#3f9d4a}.ap-meat{fill:#c0504d}.ap-auc{fill:#4a7fc1}.ap-wind{fill:#e8e8e8}.ap-g .ap-wind{stroke:#4a4a4a}.ap-solar{fill:#e2b33c}'
  +'.ap-pop{position:absolute;z-index:6;left:.5rem;right:.5rem;bottom:.5rem;max-height:calc(100% - 1rem);overflow:auto;background:var(--surface);'
  +'border:1px solid var(--border-2,var(--border));border-radius:4px;padding:.5rem .75rem .35rem;font-size:.86rem;line-height:1.4;color:var(--text-dim)}'
  +'@media(min-width:700px){.ap-pop{left:auto;right:.5rem;bottom:auto;top:.5rem;width:330px}}'
  +'.ap-pop ul{list-style:none;margin:.2rem 0;padding:0}.ap-pop li{padding:.3rem 0;border-bottom:1px solid var(--border)}.ap-pop li:last-child{border-bottom:0}.ap-pop b{color:var(--text)}'
  +'.ap-pop h3{font-size:.8rem;margin:.35rem 0 0;color:var(--text-muted);font-weight:600}.ap-pop p{margin:.3rem 0 0;font-size:.78rem;color:var(--text-muted)}'
  +'.ap-x{float:right;border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:4px;min-height:32px;min-width:32px;cursor:pointer;font:600 .85rem inherit}'
  +'.an-pts button[aria-pressed="true"]{background:var(--an-accent,var(--gold));border-color:var(--an-accent,var(--gold));color:var(--bg,#111)}'
  +'.ap-note{margin:.4rem 0 0;color:var(--text-dim);font-size:.85rem;line-height:1.45}.ap-key i{display:inline-block;width:.7em;height:.7em;border-radius:50%;margin:0 .25em 0 .1em;vertical-align:baseline;border:1px solid var(--border)}';
function style(){if(document.getElementById('ap-css'))return;var s=document.createElement('style');s.id='ap-css';s.textContent=CSS;document.head.appendChild(s);}

// ---------- the map
function svg(){return document.getElementById('an-svg');}
function stNow(){var s=document.getElementById('an-st');return s&&s.value||'';}
function scale(){var s=svg(), vb=(s.getAttribute('viewBox')||'0 0 830 564').split(/[\s,]+/).map(Number), w=s.getBoundingClientRect().width||830;return vb[2]/w;}
var DRAWN=[];     // [layer, row] in draw order, for the tap
function layersOn(){return ORDER.filter(function(k){return ON[k==='solar'?'wind':k];});}
function draw(){
  var s=svg();if(!s)return Promise.resolve();
  if(!G){G=document.createElementNS(NS,'g');G.setAttribute('class','ap-g');G.id='ap-g';s.appendChild(G);
    G.addEventListener('click',function(e){var t=e.target;if(!t||t===G)return;e.stopPropagation();tap(+t.getAttribute('data-i'));});}
  var st=stNow(), ks=layersOn();
  return Promise.all(ks.map(function(k){return rows(k,st).then(function(r){return [k,r];},function(){return [k,null];});})).then(function(res){
    if(st!==stNow())return;     // the reader moved on; the newer call draws
    while(G.firstChild)G.removeChild(G.firstChild);
    DRAWN=[];closePop();
    var u=scale(), R=3.4*u, fail=[];
    res.forEach(function(p){
      var k=p[0], rs=p[1];if(rs===null){fail.push(k);return;}
      rs.forEach(function(r){
        var i=DRAWN.length, el;DRAWN.push([k,r]);
        var r0=k==='wind'||k==='solar'?R*0.85:R;
        if(k==='bio'||k==='auc'){el=document.createElementNS(NS,'rect');var h=r0*(k==='bio'?1.1:1);el.setAttribute('x',(r[0]-h).toFixed(2));el.setAttribute('y',(r[1]-h).toFixed(2));el.setAttribute('width',(2*h).toFixed(2));el.setAttribute('height',(2*h).toFixed(2));
          if(k==='auc')el.setAttribute('transform','rotate(45 '+r[0]+' '+r[1]+')');}
        else{el=document.createElementNS(NS,'circle');el.setAttribute('cx',r[0]);el.setAttribute('cy',r[1]);el.setAttribute('r',r0.toFixed(2));}
        el.setAttribute('class','ap-'+k);el.setAttribute('stroke-width',(u*0.7).toFixed(2));el.setAttribute('data-i',i);
        G.appendChild(el);
      });
    });
    G.style.display=ks.length?'':'none';
    return fail;
  });
}
// a tap lists every drawn place within a finger's width of the one tapped, nearest first
function tap(i){
  var hit=DRAWN[i];if(!hit)return;
  var u=scale(), R=14*u, x=hit[1][0], y=hit[1][1], near=[];
  DRAWN.forEach(function(d){var dd=Math.hypot(d[1][0]-x,d[1][1]-y);if(dd<=R)near.push([dd,d]);});
  near.sort(function(a,b){return a[0]-b[0];});near=near.slice(0,25);
  var by={};near.forEach(function(n){(by[n[1][0]]=by[n[1][0]]||[]).push(n[1][1]);});
  var h='<button type="button" class="ap-x" aria-label="Close">×</button>';
  ORDER.forEach(function(k){if(!by[k])return;var L=IDX.layers[k];
    h+='<h3>'+esc(NAME[k])+'</h3><ul>'+by[k].map(function(r){return item(k,r);}).join('')+'</ul><p>'+esc(credit(L))+(L.where?' '+esc(L.where):'')+'</p>';});
  var wrap=svg().parentNode;
  if(!POP){POP=document.createElement('div');POP.className='ap-pop';POP.id='ap-pop';POP.setAttribute('role','dialog');POP.setAttribute('aria-label','Places on the map');wrap.appendChild(POP);}
  POP.innerHTML=h;POP.hidden=false;
  POP.querySelector('.ap-x').addEventListener('click',closePop);
  try{gaEvent('atlas_points_open',{k:hit[0]});}catch(e){}
}
function closePop(){if(POP)POP.hidden=true;}
function note(){
  var n=document.getElementById('an-pts-note');if(!n||!IDX)return;
  var st=stNow(), out=[];
  ORDER.forEach(function(k){
    if(!ON[k==='solar'?'wind':k])return;var L=IDX.layers[k];if(!L)return;
    var cnt=L.scope==='us'?(st?(L.by_st||{})[st]||0:L.n):(st?(L.by_st||{})[st]||0:null), nm=st&&IDX.states?IDX.states[st]||st:'';
    var what=k==='wind'?'wind projects ('+num(st?(L.turbines_st||{})[st]||0:L.turbines)+' turbines)':L.unit;
    var lead=cnt===null?'<b>'+esc(NAME[k])+':</b> pick a state to see them ('+num(L.n)+' '+esc(what)+' in the country).'
      :'<b>'+esc(NAME[k])+':</b> '+num(cnt)+' '+esc(what)+(st?' in '+esc(nm):' in the country')+'.';
    out.push('<span class="ap-key"><i class="ap-'+k+'" style="background:'+({bio:'#3f9d4a',meat:'#c0504d',auc:'#4a7fc1',wind:'#e8e8e8',solar:'#e2b33c'})[k]+'"></i></span>'+lead+' '+esc(L.legend)+' '+esc(credit(L)));
  });
  n.innerHTML=out.join('<br>');n.hidden=!out.length;
}
var RT=null;
function later(){clearTimeout(RT);RT=setTimeout(function(){if(layersOn().length)draw().then(note);else note();},150);}
function toggle(btn){
  style();var k=btn.getAttribute('data-pts');ON[k]=!ON[k];btn.setAttribute('aria-pressed',ON[k]?'true':'false');
  var n=document.getElementById('an-pts-note');
  if(ON[k]&&n&&!IDX){n.textContent='Loading.';n.hidden=false;}
  if(!MO&&window.MutationObserver&&svg()){MO=new MutationObserver(later);MO.observe(svg(),{attributes:true,attributeFilter:['viewBox']});window.addEventListener('resize',later);}
  return index().then(function(){return draw();}).then(function(fail){
    note();
    if(fail&&fail.length&&n){n.innerHTML+=(n.innerHTML?'<br>':'')+esc(fail.map(function(f){return NAME[f];}).join(', '))+' did not load. Try the button again in a minute.';n.hidden=false;}
    try{gaEvent('atlas_points',{k:k,on:ON[k]?1:0});}catch(e){}
  },function(){
    ON[k]=false;btn.setAttribute('aria-pressed','false');
    if(n){n.textContent=btn.textContent+' did not load. Try the button again in a minute.';n.hidden=false;}
  });
}

// ---------- one county in the full record
function county(el,fips){
  if(!el)return Promise.resolve(0);
  return index().then(function(ix){
    var st=(ix.fips_st||{})[String(fips).slice(0,2)]||'';
    return Promise.all(['wind','solar','bio','meat','auc'].map(function(k){return rows(k,st).catch(function(){return null;});})).then(function(all){
      var R={}, h='', n=0;['wind','solar','bio','meat','auc'].forEach(function(k,i){R[k]=all[i]===null?null:(all[i]||[]).filter(function(r){return r[2]===fips;});});
      function line(label,val,sub){return '<div class="fa-f"><div class="k">'+esc(label)+'</div><div class="v">'+val+(sub?' <span class="s">'+sub+'</span>':'')+'</div></div>';}
      var W=R.wind, S=R.solar;
      if(W){var t=0,mw=0;W.forEach(function(r){t+=r[4]||0;mw+=r[5]||0;});n+=t;
        h+=line('Wind turbines standing',t?num(t):'none on record',t?esc(plural(W.length,'project','projects')+', '+num(mw)+' MW')+'. '+esc(credit(ix.layers.wind)):esc(credit(ix.layers.wind)));}
      if(S){var mws=0;S.forEach(function(r){mws+=r[4]||0;});n+=S.length;
        h+=line('Large solar sites, 1 MW and up',S.length?num(S.length):'none on record',(S.length?num(mws,1)+' MW. ':'')+esc(credit(ix.layers.solar)));}
      [['bio','Ethanol, biodiesel and renewable diesel plants'],['meat','USDA-inspected meat and poultry plants'],['auc','Livestock auctions']].forEach(function(p){
        var rs=R[p[0]];if(!rs||!rs.length)return;n+=rs.length;
        h+=line(p[1],num(rs.length),'<ul class="ap-cl">'+rs.slice(0,12).map(function(r){return item(p[0],r);}).join('')+'</ul>'+(rs.length>12?'and '+num(rs.length-12)+' more. ':'')+esc(credit(ix.layers[p[0]])));
      });
      el.innerHTML=h?'<div class="fa-fh">Plants, markets, wind and solar</div>'+h:'';
      el.style.display=h?'contents':'none';     // its lines sit in the record's own grid
      return n;
    });
  },function(){el.style.display='none';return 0;});
}
window.AtlasPoints={toggle:toggle,county:county,_rows:rows,_index:index};
})();
