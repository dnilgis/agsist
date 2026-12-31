window.AtlasDisaster={
mon:['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],
day:function(s){var p=s.split('-');return this.mon[+p[1]-1]+' '+(+p[2])+', '+p[0];},
iso:function(s){return typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&!isNaN(Date.parse(s))?s:'';},
words:function(a){return a.length<2?a[0]:a.slice(0,-1).join(', ')+' and '+a[a.length-1];},
line:function(doc,fips,now){
  var t=now.getFullYear()+'-'+('0'+(now.getMonth()+1)).slice(-2)+'-'+('0'+now.getDate()).slice(-2);
  var l=(doc.counties||{})[fips]||[],best=null,bc=0;
  for(var i=0;i<l.length;i++){var e=(doc.designations||{})[l[i][0]],c=+l[i][1];
    if(!e||!e.type||!e.type.length||e.loan_deadline<t||(c!==1&&c!==2))continue;
    if(!best||(c===1&&bc!==1)){best=e;bc=c;}}
  if(!best)return '';
  var due=' Emergency loan applications are due by '+this.day(best.loan_deadline)+'.';
  return bc===1?'USDA designated this county a disaster area for '+this.words(best.type)+' on '+this.day(best.designated)+' (primary).'+due:
    'A neighboring county was designated a disaster area by USDA for '+this.words(best.type)+' on '+this.day(best.designated)+', so this county is eligible too.'+due;},
none:function(doc){return doc&&doc.counties&&typeof doc.counties==='object'&&doc.designations&&typeof doc.designations==='object'?
  'No open USDA disaster designation for this county or a neighboring county is on the list.':'';},
newest:function(doc){var m='',e=doc&&doc.designations&&typeof doc.designations==='object'?doc.designations:{};
  for(var k in e){var d=this.iso(e[k]&&e[k].designated);if(d>m)m=d;}return m;},
note:function(doc){var f=this.iso(doc&&doc.list_date),a=this.iso(doc&&doc.approved_through)||this.newest(doc),r=this.iso(doc&&doc.updated),s='';
  if(a)s=(f?'The list holds the designations USDA had posted in its file of '+this.day(f)+' (approved through '+this.day(a)+').':
    'The list holds the designations USDA had approved through '+this.day(a)+'.')+' Designations since then are not in it yet.';
  if(r)s+=(s?' We last read it ':'We last read the USDA list ')+this.day(r)+'.';
  return s;}
};
(function(){
var rb=document.getElementById('rc-open');
if(rb)rb.addEventListener('click',function(){
  var box=document.getElementById('rc-box'),o=!box.hidden;box.hidden=o;rb.setAttribute('aria-expanded',o?'false':'true');
  if(o||box.getAttribute('data-on'))return;box.setAttribute('data-on','1');
  var s=document.createElement('script');s.src='/components/rent-calc.js?v=3';
  s.onload=function(){window.AgRentCalc.mount(box,{st:rb.getAttribute('data-st'),fips:rb.getAttribute('data-fips')});};
  s.onerror=function(){box.textContent='The calculator did not load. Try again in a minute.';box.removeAttribute('data-on');};
  document.head.appendChild(s);
});
var rec=JSON.parse(document.getElementById('rec').textContent);
var cp=document.getElementById('cp');
if(cp)cp.addEventListener('click',function(){
  var u=location.origin+location.pathname;
  var done=function(){cp.textContent='Link copied';setTimeout(function(){cp.textContent='Copy link';},1800);};
  if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(u).then(done,function(){window.prompt('Copy this link',u);});}
  else window.prompt('Copy this link',u);
  try{gaEvent('atlas_county_share',{fips:rec.fips});}catch(e){}
});
var cs=document.getElementById('c-sale');
if(cs&&rec.fips){var go=function(){var s=document.createElement('script');s.src='/components/atlas-listings.js?v=4';
  s.onload=function(){window.AtlasListings.county(cs,rec.fips);};document.head.appendChild(s);};
  if(document.readyState==='complete')setTimeout(go,0);else window.addEventListener('load',go);}
var fo=[].slice.call(document.querySelectorAll('details.fold'));
var fh=function(){var t=location.hash.length>1&&document.getElementById(decodeURIComponent(location.hash.slice(1)));var d=t&&t.closest&&t.closest('details.fold');if(d)d.open=true;};
fh();window.addEventListener('hashchange',fh);
window.addEventListener('beforeprint',function(){fo.forEach(function(d){d.setAttribute('data-was',d.open?'1':'');d.open=true;});});
window.addEventListener('afterprint',function(){fo.forEach(function(d){d.open=d.getAttribute('data-was')==='1';});});
var ph=document.getElementById('c-prog');
if(ph&&rec.fips){var dg=function(){var x=new XMLHttpRequest();x.open('GET','/data/disaster/designations.json');
  x.onload=function(){try{var A=window.AtlasDisaster,d=JSON.parse(x.responseText),t=A.line(d,rec.fips,new Date())||A.none(d),n=A.note(d);if(!t)return;
    var p=document.createElement('p');p.className='note';p.id='c-dis';p.textContent=t;ph.parentNode.insertBefore(p,ph.nextSibling);
    if(n){var q=document.createElement('p');q.className='note';q.id='c-dis-list';q.textContent=n;p.parentNode.insertBefore(q,p.nextSibling);}}catch(e){}};
  x.send();};
  if(document.readyState==='complete')setTimeout(dg,0);else window.addEventListener('load',dg);}
try{gaEvent('atlas_county_page',{fips:rec.fips});}catch(e){}
[].forEach.call(document.querySelectorAll('a[data-share]'),function(a){a.addEventListener('click',function(){
  if(a.getAttribute('data-share')==='text'){var m=document.querySelector('meta[property="og:image:alt"]'),c=document.querySelector('link[rel=canonical]');
    a.href='sms:?&body='+encodeURIComponent((m?m.getAttribute('content')+' ':'')+(c?c.href:location.origin+location.pathname));}
  try{gaEvent('county_print',{kind:a.getAttribute('data-share'),fips:rec.fips});}catch(e){}
});});
})();
