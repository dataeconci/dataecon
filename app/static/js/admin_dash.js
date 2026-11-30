(function(){
var PAL=['#1f5f99','#c2a15a','#0b2a4a','#5b9bd5','#8aa0b5','#a8873f','#2f8f6b','#b03a2e'];
var st={days:30,tab:'over',data:null,sort:{i:-1,asc:true},rows:[],cols:[],timer:null};
var $=function(i){return document.getElementById(i);};
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function n(v){return Number(v||0).toLocaleString('fr-FR');}
var tip=$('ad-tip');
document.addEventListener('mousemove',function(e){var t=e.target.closest&&e.target.closest('[data-tip]');if(!t){tip.hidden=true;return;}tip.textContent=t.getAttribute('data-tip');tip.hidden=false;tip.style.left=(e.clientX+12)+'px';tip.style.top=(e.clientY+14)+'px';});
function short(l){l=String(l);return /^\d{4}-\d{2}-\d{2}$/.test(l)?l.slice(8)+'/'+l.slice(5,7):/^\d{4}-\d{2}$/.test(l)?l.slice(5)+'/'+l.slice(2,4):l;}
function empty(){return '<div class="ad-empty">Aucune donnée sur cette période.</div>';}
function nice(m){if(m<=4)return 4;var p=Math.pow(10,Math.floor(Math.log(m)/Math.LN10)),f=m/p,u=f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10;var r=u*p;return Math.ceil(r/4)*4>=m&&r%4!==0?Math.ceil(m/4)*4:r;}
function axis(max){var s='';for(var t=0;t<=4;t++){var y=170-150*t/4;s+='<line x1="48" x2="600" y1="'+y+'" y2="'+y+'" stroke="#e3e9ef"/><text x="43" y="'+(y+3)+'" text-anchor="end" font-size="10" fill="#52606d">'+n(Math.round(max*t/4))+'</text>';}return s;}
function xlabels(L,bw,x0){var s='',k=Math.ceil(L.length/10);L.forEach(function(l,i){if(i%k===0)s+='<text x="'+(x0+i*bw+bw/2)+'" y="188" text-anchor="middle" font-size="10" fill="#52606d">'+esc(short(l))+'</text>';});return s;}
function stacked(labels,A,B,na,nb){
  var tot=A.map(function(v,i){return v+B[i];}),mx=Math.max.apply(null,tot.concat([1]));if(!tot.some(function(v){return v>0;}))return empty();
  var bw=552/labels.length,s='<svg viewBox="0 0 610 200">'+axis(mx);
  labels.forEach(function(l,i){var x=48+i*bw+bw*.14,w=bw*.72,ha=150*A[i]/mx,hb=150*B[i]/mx,tip=short(l)+' : '+A[i]+' '+na+', '+B[i]+' '+nb;
    s+='<g data-tip="'+esc(tip)+'"><rect x="'+x+'" y="'+(170-ha)+'" width="'+w+'" height="'+ha+'" fill="'+PAL[0]+'"/><rect x="'+x+'" y="'+(170-ha-hb)+'" width="'+w+'" height="'+hb+'" fill="'+PAL[1]+'"/><rect x="'+x+'" y="20" width="'+w+'" height="150" fill="transparent"/></g>';});
  return s+xlabels(labels,bw,48)+'</svg><div class="ad-leg"><span style="color:'+PAL[0]+'">&#9632;</span> '+na+' &nbsp; <span style="color:'+PAL[1]+'">&#9632;</span> '+nb+'</div>';}
function line(labels,V,unit){
  var mx=nice(Math.max.apply(null,V.concat([1])));if(!V.some(function(v){return v>0;}))return empty();
  var bw=552/labels.length,pts=V.map(function(v,i){return [48+i*bw+bw/2,170-150*v/mx];}),s='<svg viewBox="0 0 610 200">'+axis(mx);
  s+='<polygon fill="rgba(31,95,153,.10)" points="'+pts.map(function(p){return p[0]+','+p[1];}).join(' ')+' '+pts[pts.length-1][0]+',170 '+pts[0][0]+',170"/><polyline fill="none" stroke="'+PAL[0]+'" stroke-width="2.5" points="'+pts.map(function(p){return p[0]+','+p[1];}).join(' ')+'"/>';
  pts.forEach(function(p,i){s+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+(labels.length>40?2:4)+'" fill="'+PAL[1]+'" data-tip="'+esc(short(labels[i])+' : '+n(V[i])+' '+unit)+'"/>';});
  return s+xlabels(labels,bw,48)+'</svg>';}
function donut(d){
  var t=d.reduce(function(a,x){return a+x[1];},0);if(!t)return empty();
  var cx=80,cy=80,r=72,r2=44,a0=-Math.PI/2,s='<svg viewBox="0 0 330 160">';
  d.forEach(function(x,i){var a1=a0+2*Math.PI*x[1]/t,tp=esc(x[0]+' : '+n(x[1])+' ('+Math.round(100*x[1]/t)+' %)');
    if(d.filter(function(y){return y[1]>0;}).length===1){s+='<circle cx="'+cx+'" cy="'+cy+'" r="'+((r+r2)/2)+'" fill="none" stroke="'+PAL[i%8]+'" stroke-width="'+(r-r2)+'" data-tip="'+tp+'"/>';}
    else if(x[1]>0){var l=a1-a0>Math.PI?1:0;s+='<path d="M'+(cx+r*Math.cos(a0))+','+(cy+r*Math.sin(a0))+' A'+r+','+r+' 0 '+l+' 1 '+(cx+r*Math.cos(a1))+','+(cy+r*Math.sin(a1))+' L'+(cx+r2*Math.cos(a1))+','+(cy+r2*Math.sin(a1))+' A'+r2+','+r2+' 0 '+l+' 0 '+(cx+r2*Math.cos(a0))+','+(cy+r2*Math.sin(a0))+' Z" fill="'+PAL[i%8]+'" stroke="#fff" data-tip="'+tp+'"/>';}
    a0=a1;});
  s+='<text x="'+cx+'" y="'+(cy+5)+'" text-anchor="middle" font-size="16" font-weight="700" fill="#0b2a4a">'+n(t)+'</text>';
  d.forEach(function(x,i){s+='<rect x="170" y="'+(12+i*20)+'" width="10" height="10" fill="'+PAL[i%8]+'"/><text x="186" y="'+(21+i*20)+'" font-size="11" fill="#0b2a4a">'+esc(String(x[0]).slice(0,24))+' ('+n(x[1])+')</text>';});
  return s+'</svg>';}
function hbar(d){
  if(!d.length)return empty();var mx=Math.max.apply(null,d.map(function(x){return x[1];}).concat([1])),s='<svg viewBox="0 0 330 '+(d.length*26+8)+'">';
  d.forEach(function(x,i){var y=4+i*26,w=170*x[1]/mx;s+='<text x="0" y="'+(y+14)+'" font-size="11" fill="#0b2a4a">'+esc(String(x[0]).slice(0,22))+'</text><rect x="140" y="'+y+'" width="'+w+'" height="18" rx="3" fill="'+PAL[0]+'" data-tip="'+esc(x[0]+' : '+n(x[1]))+'"/><text x="'+(146+w)+'" y="'+(y+13)+'" font-size="11" fill="#52606d">'+n(x[1])+'</text>';});
  return s+'</svg>';}
var NAMES={standard:'Standard',premium:'Premium',free:'Gratuit',formation:'Formation',analyse:'Analyse de données',consulting:'Consulting',nouvelle:'Nouvelle',en_cours:'En cours',terminee:'Terminée',refusee:'Refusée'};
function nm(d){return d.map(function(x){return [NAMES[x[0]]||x[0],x[1]];});}
function kpis(k){
  var cards=[
   ['Utilisateurs',n(k.users_total),'+'+n(k.users_new)+' sur la période','users'],
   ['Entreprises',n(k.orgs_total),'+'+n(k.orgs_new)+' sur la période','orgs'],
   ['Abonnements actifs',n(k.abo_actifs),n(k.abo_expire7)+' expirent sous 7 jours','abos'],
   ['Revenus (FCFA)',n(k.rev_total),'abonnements '+n(k.rev_abo)+' / certificats '+n(k.rev_cert),'abos'],
   ['Certificats délivrés',n(k.certs),n(k.certs_paid)+' payés, '+n(k.certs_verif)+' à vérifier','certs'],
   ['Demandes de services',n(k.reqs),n(k.reqs_open)+' ouvertes','demandes'],
   ['Paiements à valider',n(k.dem_wait),'abonnements en attente','abos',k.dem_wait>0],
   ['E-mails confirmés',k.confirm_rate+' %',n(k.confirmed)+' comptes','users'],
   ['Réponses aux formulaires',n(k.responses),'espaces entreprise','orgs'],
   ['Candidatures en attente',n(k.cands_wait),'espace carrières',null,k.cands_wait>0]];
  $('ad-kpis').innerHTML=cards.map(function(c){return '<button class="ad-kpi'+(c[4]?' warn':'')+'" '+(c[3]?'data-go="'+c[3]+'"':'')+'><span>'+c[0]+'</span><b>'+c[1]+'</b><i>'+c[2]+'</i></button>';}).join('');
  [].forEach.call(document.querySelectorAll('[data-go]'),function(b){b.onclick=function(){tab(b.dataset.go);};});}
function drawOver(){
  var d=st.data,s=d.series,r=d.repartition;
  $('c-inscr').innerHTML=stacked(s.labels,s.particuliers,s.entreprises,'particuliers','entreprises');
  $('c-rev').innerHTML=line(s.labels,s.revenus,'FCFA');
  $('c-types').innerHTML=donut(r.types_comptes);
  $('c-abo').innerHTML=donut(nm(r.abonnements));
  $('c-sect').innerHTML=hbar(r.secteurs);
  $('c-serv').innerHTML=hbar(nm(r.services));
  $('c-taille').innerHTML=hbar(r.tailles);}
function load(){
  fetch('/admin/api/stats?days='+st.days,{credentials:'same-origin'}).then(function(r){return r.json();}).then(function(d){
    st.data=d;$('ad-upd').textContent='Données du '+d.generated+' (UTC)';kpis(d.kpis);drawOver();if(st.tab!=='over')loadList();});}
var TITLES={users:'Utilisateurs',orgs:'Entreprises',abos:'Abonnements et paiements',certs:'Certificats',demandes:'Demandes de services'};
function loadList(){
  var q=$('ad-q').value;
  fetch('/admin/api/liste?kind='+st.tab+'&days='+st.days+'&q='+encodeURIComponent(q),{credentials:'same-origin'}).then(function(r){return r.json();}).then(function(d){
    st.cols=d.cols;st.rows=d.rows;$('ad-ltitle').textContent=TITLES[st.tab];
    $('ad-count').textContent=d.total+' ligne(s)'+(d.total>d.rows.length?' (les '+d.rows.length+' premières affichées, export complet disponible)':'');
    $('ad-export').href='/admin/api/export.csv?kind='+st.tab+'&days='+st.days+'&q='+encodeURIComponent(q);drawTable();});}
function drawTable(){
  var rows=st.rows.slice(),i=st.sort.i;
  if(i>=0)rows.sort(function(a,b){var x=a[i],y=b[i],nx=parseFloat(x),ny=parseFloat(y);var c=(!isNaN(nx)&&!isNaN(ny)&&String(nx)===String(x).trim())?nx-ny:String(x).localeCompare(String(y),'fr');return st.sort.asc?c:-c;});
  $('ad-table').innerHTML='<tr>'+st.cols.map(function(c,j){return '<th data-i="'+j+'">'+esc(c)+(i===j?(st.sort.asc?' &#9650;':' &#9660;'):'')+'</th>';}).join('')+'</tr>'+
    (rows.map(function(r){return '<tr>'+r.map(function(v){return '<td>'+esc(v)+'</td>';}).join('')+'</tr>';}).join('')||'<tr><td colspan="'+st.cols.length+'" class="ad-empty">Aucun résultat.</td></tr>');
  [].forEach.call($('ad-table').querySelectorAll('th'),function(h){h.onclick=function(){var j=+h.dataset.i;st.sort={i:j,asc:st.sort.i===j?!st.sort.asc:true};drawTable();};});}
function tab(t){
  st.tab=t;[].forEach.call(document.querySelectorAll('#ad-tabs button'),function(b){b.classList.toggle('on',b.dataset.t===t);});
  $('ad-over').hidden=t!=='over';$('ad-list').hidden=t==='over';st.sort={i:-1,asc:true};if(t!=='over')loadList();window.scrollTo({top:0,behavior:'smooth'});}
[].forEach.call(document.querySelectorAll('#ad-tabs button'),function(b){b.onclick=function(){tab(b.dataset.t);};});
[].forEach.call(document.querySelectorAll('#ad-period button'),function(b){b.onclick=function(){st.days=+b.dataset.d;[].forEach.call(document.querySelectorAll('#ad-period button'),function(x){x.classList.toggle('on',x===b);});load();};});
$('ad-refresh').onclick=load;
var qt;$('ad-q').oninput=function(){clearTimeout(qt);qt=setTimeout(loadList,250);};
$('ad-auto').onchange=function(){clearInterval(st.timer);if(this.checked)st.timer=setInterval(load,60000);};
load();
})();
