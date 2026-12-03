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
if(cs&&rec.fips){var go=function(){var s=document.createElement('script');s.src='/components/atlas-listings.js?v=2';
  s.onload=function(){window.AtlasListings.county(cs,rec.fips);};document.head.appendChild(s);};
  if(document.readyState==='complete')setTimeout(go,0);else window.addEventListener('load',go);}
try{gaEvent('atlas_county_page',{fips:rec.fips});}catch(e){}
[].forEach.call(document.querySelectorAll('a[data-share]'),function(a){a.addEventListener('click',function(){
  if(a.getAttribute('data-share')==='text'){var m=document.querySelector('meta[property="og:image:alt"]'),c=document.querySelector('link[rel=canonical]');
    a.href='sms:?&body='+encodeURIComponent((m?m.getAttribute('content')+' ':'')+(c?c.href:location.origin+location.pathname));}
  try{gaEvent('county_print',{kind:a.getAttribute('data-share'),fips:rec.fips});}catch(e){}
});});
})();
