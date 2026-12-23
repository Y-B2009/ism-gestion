import multer from 'multer';import mammoth from 'mammoth';import Excel from 'exceljs';
import {randomBytes,createCipheriv,createDecipheriv,createHash} from 'crypto';
export default async function(app,{q,esc,page,wrap,can,log,F,L}){
await q(`ALTER TABLE participants ADD COLUMN IF NOT EXISTS desabonne boolean DEFAULT false;
CREATE TABLE IF NOT EXISTS settings(k text PRIMARY KEY,v text);
CREATE TABLE IF NOT EXISTS templates(id serial PRIMARY KEY,categorie text,nom text,objet text,corps text);
CREATE TABLE IF NOT EXISTS campaigns(id serial PRIMARY KEY,objet text,corps text,user_id int,at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS recipients(id serial PRIMARY KEY,campaign_id int REFERENCES campaigns,participant_id int REFERENCES participants ON DELETE SET NULL,email text,status text DEFAULT 'attente',tries int DEFAULT 0,next_at timestamptz DEFAULT now(),sent_at timestamptz,error text);
CREATE TABLE IF NOT EXISTS birthdays(participant_id int REFERENCES participants ON DELETE CASCADE,year int,queued boolean DEFAULT false,PRIMARY KEY(participant_id,year));
CREATE INDEX IF NOT EXISTS recipients_queue_idx ON recipients(status,next_at,id);
CREATE INDEX IF NOT EXISTS recipients_sent_idx ON recipients(sent_at);
CREATE INDEX IF NOT EXISTS participants_birthday_idx ON participants(naissance)`);
// Un envoi interrompu reste en échec à vérifier manuellement : ne jamais le renvoyer automatiquement.
await q("UPDATE recipients SET status='echec',error=COALESCE(error,'Envoi interrompu : vérifier Gmail avant toute relance.') WHERE status='en_cours'");
const get=async k=>(await q('SELECT v FROM settings WHERE k=$1',[k]))[0]?.v;
const set=(k,v)=>q('INSERT INTO settings VALUES($1,$2) ON CONFLICT(k) DO UPDATE SET v=$2',[k,v]);
const table=(h,r)=>`<div class="t"><table><tr>${h.map(x=>`<th>${x}</th>`).join('')}</tr>${r.map(x=>`<tr>${x.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
const area=(n,v='')=>`<textarea name="${n}" rows="8" style="width:100%" required>${esc(v)}</textarea>`;
const ADMIN=can('admin'),EDIT=can('admin','assistant'),SEND=can('admin','commercial'),SEE=can('admin','commercial','direction'),BD=can('admin','assistant','direction');

// Import
const up=multer({limits:{fileSize:5e6}}).single('file');
const norm=s=>String(s).normalize('NFD').replace(/[^a-z]/gi,'').toLowerCase();
const key=h=>{h=norm(h);return h.startsWith('prenom')?'prenom':h.startsWith('nom')?'nom':h.includes('naissance')?'naissance':/mail|courriel/.test(h)?'email':h.startsWith('tel')?'telephone':/entreprise|societe/.test(h)?'entreprise':h=='ville'?'ville':h=='pays'?'pays':null};
const fromRows=rows=>{const k=(rows[0]||[]).map(key);return k.includes('nom')?rows.slice(1).map(r=>Object.fromEntries(k.map((x,i)=>[x,String(r[i]??'').trim()]).filter(x=>x[0]))):[]};
const csv=t=>{const d=t.split('\n')[0].includes(';')?';':',';const R=[[]];let c='',quoted=false;t=t.replace(/^\uFEFF/,'').replace(/\r/g,'');
 for(let i=0;i<t.length;i++){const x=t[i];if(x=='"'){if(quoted&&t[i+1]=='"'){c+='"';i++}else quoted=!quoted}else if(!quoted&&(x==d||x=='\n')){R.at(-1).push(c);c='';if(x=='\n')R.push([])}else c+=x}
 R.at(-1).push(c);return R.filter(r=>r.some(Boolean))};
const text=h=>h.replace(/<[^>]+>/g,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&').trim();
async function parse(f){const n=f.originalname.toLowerCase();
 if(n.endsWith('.csv'))return fromRows(csv(f.buffer.toString('utf8')));
 if(n.endsWith('.xlsx')){const w=new Excel.Workbook();await w.xlsx.load(f.buffer);const r=[];w.worksheets[0].eachRow(x=>r.push(Array.from({length:x.cellCount},(_,i)=>{const c=x.getCell(i+1);return c.value instanceof Date?c.value.toISOString().slice(0,10):c.text})));return fromRows(r)}
 if(!n.endsWith('.docx'))return [];
 const h=(await mammoth.convertToHtml({buffer:f.buffer})).value;
 const tables=[...h.matchAll(/<table>(.*?)<\/table>/gs)].flatMap(t=>fromRows([...t[1].matchAll(/<tr>(.*?)<\/tr>/gs)].map(r=>[...r[1].matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/gs)].map(c=>text(c[1])))));
 if(tables.length)return tables;
 const out=[];let p={};for(const [,l] of h.matchAll(/<(?:p|li)>(.*?)<\/(?:p|li)>/gs)){const m=text(l).match(/^([^:]+):(.*)$/);const k=m&&key(m[1]);if(!k)continue;if(p[k]!==undefined){out.push(p);p={}}p[k]=m[2].trim()}
 if(Object.keys(p).length)out.push(p);return out}
const date=s=>{if(!s)return null;let m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);const iso=m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:s;const d=new Date(iso+'T00:00Z');return !isNaN(d)&&d.toISOString().startsWith(iso)&&d<new Date()?iso:false};
const mail=s=>/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(s);
async function preview(u,rows,msg=''){const known=new Set((await q('SELECT lower(email) e FROM participants WHERE email IS NOT NULL')).map(x=>x.e)),seen=new Set();
 const body=rows.map((r,i)=>{const e=(r.email||'').toLowerCase(),w=[];if(!r.nom||!r.prenom)w.push('nom ou prénom manquant');if(date(r.naissance)===false)w.push('date invalide');if(e&&!mail(e))w.push('e-mail invalide');if(known.has(e))w.push('déjà dans la base');if(e&&seen.has(e))w.push('doublon dans le fichier');seen.add(e);
  const miss=F.filter(k=>!r[k]).length;if(miss)w.push(miss+' champ(s) vide(s)');
  return [`<input type="checkbox" name="ok${i}" ${w.some(x=>!x.includes('vide'))?'':'checked'}>`,esc(w.join(', ')),...F.map(k=>`<input name="${k}${i}" value="${esc(r[k])}" style="min-width:140px">`)]});
 return page(u,'Vérifier l’import',`<p>${esc(msg)}</p><form method="post" action="/import/confirm"><input type="hidden" name="n" value="${rows.length}"><label>Fiche déjà présente<select name="dup"><option value="skip">Ignorer</option><option value="merge">Fusionner (compléter et remplacer)</option></select></label>${table(['Importer','Alertes',...L],body)}<p><button>Confirmer l’import</button></p></form>`)}
app.get('/import',EDIT,(req,res)=>res.send(page(req.u,'Import',`<form method="post" enctype="multipart/form-data"><input type="file" name="file" accept=".docx,.xlsx,.csv" required><button>Analyser le fichier</button></form>`)));
app.post('/import',EDIT,up,wrap(async(req,res)=>{let r=[];try{r=req.file?await parse(req.file):[]}catch{}
 if(!r.length||r.length>500)return res.status(400).send(page(req.u,'Import','<p>Fichier illisible, sans colonne « Nom » reconnue, ou de plus de 500 lignes.</p>'));res.send(await preview(req.u,r))}));
app.post('/import/confirm',EDIT,wrap(async(req,res)=>{const b=req.body,left=[];let done=0;
 for(let i=0;i<Math.min(+b.n,500);i++){const r=Object.fromEntries(F.map(k=>[k,String(b[k+i]||'').trim()]));if(!b['ok'+i])continue;
  const d=date(r.naissance);if(!r.nom||!r.prenom||d===false||(r.email&&!mail(r.email))){left.push(r);continue}
  const v=F.map(k=>k=='naissance'?d:r[k]||null);
  const x=await q(`INSERT INTO participants(${F}) VALUES(${F.map((_,j)=>'$'+(j+1))}) ON CONFLICT (lower(email)) DO ${b.dup=='merge'?'UPDATE SET '+F.map(k=>`${k}=COALESCE(EXCLUDED.${k},participants.${k})`):'NOTHING'} RETURNING id`,v);done+=x.length}
 await log(req.u,'Import de '+done+' fiche(s)');
 left.length?res.send(await preview(req.u,left,done+' fiche(s) enregistrée(s). Corrigez les lignes restantes.')):res.redirect('/')}));

// Messages
const fill=(t,p)=>t.replace(/\{\{(nom|prenom|entreprise|ville|pays)\}\}/g,(_,k)=>p[k]||'');
const queue=async(uid,objet,corps,ids)=>{objet=String(objet||'').trim();corps=String(corps||'').trim();ids=[...new Set((Array.isArray(ids)?ids:String(ids??'').split(',')).map(Number).filter(n=>Number.isSafeInteger(n)&&n>0))];if(!objet||!corps||!ids.length)throw Error('Campagne incomplète ou aucun destinataire sélectionné.');const [c]=await q('INSERT INTO campaigns(objet,corps,user_id) VALUES($1,$2,$3) RETURNING id',[objet.slice(0,250),corps.slice(0,50000),uid]);
 const added=await q('INSERT INTO recipients(campaign_id,participant_id,email) SELECT $1,id,email FROM participants WHERE id=ANY($2::int[]) AND email IS NOT NULL AND NOT desabonne RETURNING id',[c.id,ids]);if(!added.length){await q('DELETE FROM campaigns WHERE id=$1',[c.id]);throw Error('Aucun destinataire éligible (adresse absente ou désabonnement).')}};
const WISH=['Joyeux anniversaire {{prenom}}','Cher(e) {{prenom}},\n\nLe Cabinet ISM-Cameroun vous souhaite un très joyeux anniversaire.\n\nCordialement,\nCabinet ISM-Cameroun'];
const today=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Douala',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return [+p.year,+p.month,+p.day,+p.hour]};
const next=`SELECT p.*,(SELECT min(d) FROM (SELECT (naissance+make_interval(years=>y-extract(year FROM naissance)::int))::date d FROM generate_series($1::int,$1::int+1) y) z WHERE d>=$2::date) jour FROM participants p WHERE naissance IS NOT NULL`;
const upcoming=async()=>{const [y,m,d]=today(),t=`${y}-${m}-${d}`;return q(`SELECT *,to_char(jour,'DD/MM') j,jour-$2::date reste FROM (${next}) x ORDER BY jour`,[y,t])};
const wishes=async(p,uid)=>{const [y]=today();if(!p.email||p.desabonne)return false;const x=await q('INSERT INTO birthdays(participant_id,year,queued) VALUES($1,$2,true) ON CONFLICT(participant_id,year) DO UPDATE SET queued=true WHERE NOT birthdays.queued RETURNING 1',[p.id,y]);
 if(x[0]){try{const [t]=await q("SELECT objet,corps FROM templates WHERE id=$1",[+(await get('wish_tpl'))||0]);await queue(uid,t?.objet||WISH[0],t?.corps||WISH[1],[p.id]);return true}catch(e){await q('UPDATE birthdays SET queued=false WHERE participant_id=$1 AND year=$2',[p.id,y]);throw e}}return false};
async function daily(){const [y,,,h]=today();if(await get('auto')!=='1'||h<Math.min(23,Math.max(0,Number(await get('hour')||8)))||!await get('gmail'))return;for(const p of (await upcoming()).filter(p=>p.reste===0&&p.email&&!p.desabonne)){try{await wishes(p,null)}catch(e){console.error('Birthday queue error:',e.message)}}}
app.get('/anniversaires',BD,wrap(async(req,res)=>{const all=await upcoming(),m=today()[1];const tpl=await q('SELECT id,nom FROM templates'),auto=await get('auto')=='1';
 const list=r=>table(['Date','Participant','Dans',''],r.map(p=>[p.j,esc(p.prenom+' '+p.nom),p.reste+' j',p.reste==0&&p.email&&!p.desabonne&&req.u.role!='direction'?`<form method="post" action="/anniversaires/${p.id}"><button>Envoyer les vœux</button></form>`:'']));
 const [y]=today(),past=await q(`SELECT prenom,nom,to_char(naissance,'DD/MM') j FROM participants WHERE to_char(naissance,'MM')=$1 AND to_char(naissance,'DD')::int<$2`,[String(m).padStart(2,'0'),today()[2]]);
 res.send(page(req.u,'Anniversaires',`<h2>Aujourd’hui</h2>${list(all.filter(p=>p.reste==0))}<h2>7 prochains jours</h2>${list(all.filter(p=>p.reste>0&&p.reste<=7))}<h2>Reste du mois</h2>${list(all.filter(p=>p.reste>7&&+p.j.slice(3)==m))}<h2>Passés ce mois</h2>${table(['Date','Participant'],past.map(p=>[p.j,esc(p.prenom+' '+p.nom)]))}<p>${all.length} anniversaire(s) à venir sur 12 mois</p>${req.u.role=='admin'?`<h2>Envoi automatique</h2><form method="post" action="/anniversaires"><label>État<select name="auto"><option value="0">Désactivé</option><option value="1" ${auto?'selected':''}>Activé</option></select></label><label>Heure (Douala)<input type="number" name="hour" min="0" max="23" value="${+(await get('hour')||8)}"></label><label>Modèle<select name="tpl"><option value="0">Message par défaut</option>${tpl.map(t=>`<option value="${t.id}">${esc(t.nom)}</option>`)}</select></label><button>Enregistrer</button></form>`:''}`))}));
app.post('/anniversaires',ADMIN,wrap(async(req,res)=>{const hour=Number(req.body.hour),auto=req.body.auto==='1'?'1':'0',tpl=Number(req.body.tpl)||0;if(!Number.isInteger(hour)||hour<0||hour>23)return res.status(400).send('Heure invalide.');if(tpl&&!(await q('SELECT 1 FROM templates WHERE id=$1',[tpl]))[0])return res.status(400).send('Modèle introuvable.');await set('auto',auto);await set('hour',String(hour));await set('wish_tpl',String(tpl));await log(req.u,'Réglage anniversaires');res.redirect('/anniversaires')}));
app.post('/anniversaires/:id',EDIT,wrap(async(req,res)=>{const p=(await upcoming()).find(p=>p.id==req.params.id&&p.reste==0);if(p)await wishes(p,req.u.id);res.redirect('/anniversaires')}));

// Modèles
const CAT=['Vœux d’anniversaire','Remerciements','Communications institutionnelles','Personnalisés'];
app.get('/modeles',SEND,wrap(async(req,res)=>{const all=await q('SELECT * FROM templates ORDER BY id'),t=all.find(x=>x.id==req.query.id)||{};
 res.send(page(req.u,'Modèles',`${table(['Catégorie','Nom',''],all.map(x=>[esc(x.categorie),esc(x.nom),`<a href="?id=${x.id}">Modifier</a> <a href="/campagnes?tpl=${x.id}">Utiliser</a>`]))}<form method="post"><input type="hidden" name="id" value="${t.id||''}"><label>Catégorie<select name="categorie">${CAT.map(c=>`<option ${c==t.categorie?'selected':''}>${c}</option>`)}</select></label><label>Nom<input name="nom" value="${esc(t.nom)}" required></label><label>Objet<input name="objet" value="${esc(t.objet)}" required></label>${area('corps',t.corps)}<button>Enregistrer</button> ${t.id?'<button name="del" value="1">Supprimer</button>':''}</form>`))}));
app.post('/modeles',SEND,wrap(async(req,res)=>{const b=req.body,v=[b.categorie,b.nom,b.objet,b.corps];
 if(b.del)await q('DELETE FROM templates WHERE id=$1',[+b.id]);else if(b.id)await q('UPDATE templates SET categorie=$1,nom=$2,objet=$3,corps=$4 WHERE id=$5',[...v,+b.id]);else await q('INSERT INTO templates(categorie,nom,objet,corps) VALUES($1,$2,$3,$4)',v);res.redirect('/modeles')}));

// Campagnes
app.get('/campagnes',SEE,wrap(async(req,res)=>{const [t={}]=await q('SELECT * FROM templates WHERE id=$1',[+req.query.tpl||0]);
 const people=await q('SELECT id,nom,prenom,email,desabonne FROM participants WHERE email IS NOT NULL ORDER BY nom');
 const hist=await q(`SELECT c.id,c.objet,to_char(c.at,'DD/MM/YYYY') d,u.email auteur,count(r.id) n,count(*) FILTER(WHERE r.status='accepte') s,count(*) FILTER(WHERE r.status='echec') e FROM campaigns c LEFT JOIN recipients r ON r.campaign_id=c.id LEFT JOIN users u ON u.id=c.user_id GROUP BY c.id,u.email ORDER BY c.id DESC`);
 res.send(page(req.u,'Campagnes',`${req.u.role!='direction'?`<form method="post" action="/campagnes/apercu"><label>Objet<input name="objet" value="${esc(t.objet)}" required></label>${area('corps',t.corps)}<p>Variables : {{nom}} {{prenom}} {{entreprise}} {{ville}} {{pays}}</p>${table(['','Destinataire','E-mail',''],people.map(p=>[p.desabonne?'':`<input type="checkbox" name="d${p.id}">`,esc(p.prenom+' '+p.nom),esc(p.email),`<button formnovalidate formaction="/desabonner/${p.id}">${p.desabonne?'Réabonner':'Désabonner'}</button>`]))}<button>Prévisualiser</button></form>`:''}<h2>Historique</h2>${table(['Date','Objet','Auteur','Total','Acceptés par Gmail','Échecs',''],hist.map(h=>[h.d,`<a href="/campagnes/${h.id}">${esc(h.objet)}</a>`,esc(h.auteur||'Automatique'),h.n,h.s,h.e,h.e>0&&req.u.role!='direction'?`<form method="post" action="/campagnes/${h.id}/retry"><button>Réessayer les échecs</button></form>`:'']))}`))}));
app.post('/desabonner/:id',SEND,wrap(async(req,res)=>{await q('UPDATE participants SET desabonne=NOT desabonne WHERE id=$1',[+req.params.id]);await log(req.u,'Désabonnement modifié '+ +req.params.id);res.redirect('/campagnes')}));
app.post('/campagnes/apercu',SEND,wrap(async(req,res)=>{const {objet,corps}=req.body,ids=Object.keys(req.body).filter(k=>/^d\d+$/.test(k)).map(k=>+k.slice(1));
 const [p]=await q('SELECT * FROM participants WHERE id=ANY($1) LIMIT 1',[ids]);if(!p)return res.send(page(req.u,'Aperçu','<p>Sélectionnez au moins un destinataire.</p>'));
 res.send(page(req.u,'Aperçu',`<h2>${esc(fill(objet,p))}</h2><p style="white-space:pre-wrap">${esc(fill(corps,p))}</p><form method="post" action="/campagnes"><input type="hidden" name="objet" value="${esc(objet)}"><textarea name="corps" hidden>${esc(corps)}</textarea><input type="hidden" name="ids" value="${ids}"><button>Confirmer l’envoi à ${ids.length} destinataire(s)</button></form>`))}));
app.post('/campagnes',SEND,wrap(async(req,res)=>{await queue(req.u.id,req.body.objet,req.body.corps,String(req.body.ids).split(',').map(Number));await log(req.u,'Campagne '+req.body.objet);res.redirect('/campagnes')}));
app.get('/campagnes/:id',SEE,wrap(async(req,res)=>{const [c={}]=await q('SELECT * FROM campaigns WHERE id=$1',[+req.params.id||0]);const r=await q('SELECT * FROM recipients WHERE campaign_id=$1',[c.id]);
 res.send(page(req.u,'Détail campagne',`<h2>${esc(c.objet)}</h2><p style="white-space:pre-wrap">${esc(c.corps)}</p>${table(['E-mail','Statut','Erreur'],r.map(x=>[esc(x.email),x.status,esc(x.error)]))}`))}));
app.post('/campagnes/:id/retry',SEND,wrap(async(req,res)=>{await q("UPDATE recipients SET status='attente',tries=0,next_at=now() WHERE campaign_id=$1 AND status='echec'",[+req.params.id]);res.redirect('/campagnes')}));

// Gmail
const {GOOGLE_CLIENT_ID:cid,GOOGLE_CLIENT_SECRET:sec,ENC_KEY,BASE_URL}=process.env;
const SENDER='cabinetismcameroun@gmail.com',ready=cid&&sec&&BASE_URL&&ENC_KEY?.length>=32;
const k=()=>createHash('sha256').update(ENC_KEY).digest();
const enc=s=>{const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',k(),iv),d=Buffer.concat([c.update(s),c.final()]);return Buffer.concat([iv,c.getAuthTag(),d]).toString('base64')};
const dec=s=>{const b=Buffer.from(s,'base64'),c=createDecipheriv('aes-256-gcm',k(),b.subarray(0,12));c.setAuthTag(b.subarray(12,28));return c.update(b.subarray(28),undefined,'utf8')+c.final('utf8')};
const token=async p=>{const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:cid,client_secret:sec,...p})});const j=await r.json();if(!r.ok)console.error('Google OAuth error:',j.error||r.status);return j};
app.get('/gmail',ADMIN,wrap(async(req,res)=>{const on=await get('gmail');res.send(page(req.u,'Gmail',!ready?'<p>Configuration serveur incomplète : voir le guide.</p>':on?'<p>Autorisation enregistrée. Envoyez une campagne test à vous-même pour la vérifier.</p><form method="post" action="/gmail/off"><button>Déconnecter</button></form>':`<a class="b" href="/gmail/connect">Autoriser ${SENDER}</a>`))}));
app.get('/gmail/connect',ADMIN,wrap(async(req,res)=>{if(!ready)return res.status(503).send('Configuration Gmail incomplète.');const s=randomBytes(32).toString('hex');await set('state',s);await set('state_exp',String(Date.now()+10*60*1000));
 res.redirect('https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({client_id:cid,redirect_uri:BASE_URL.replace(/\/$/,'')+'/gmail/callback',response_type:'code',scope:'openid email https://www.googleapis.com/auth/gmail.send',access_type:'offline',prompt:'consent',login_hint:SENDER,state:s}))}));
app.get('/gmail/callback',ADMIN,wrap(async(req,res)=>{const saved=await get('state'),expiry=Number(await get('state_exp')||0);if(!req.query.state||!saved||req.query.state!==saved||Date.now()>expiry||!req.query.code)return res.sendStatus(400);await q("DELETE FROM settings WHERE k IN ('state','state_exp')");
 const t=await token({grant_type:'authorization_code',code:req.query.code,redirect_uri:BASE_URL.replace(/\/$/,'')+'/gmail/callback'});if(!t.access_token||!t.refresh_token)return res.status(400).send(page(req.u,'Gmail','<p>Autorisation refusée ou incomplète. Recommencez.</p>'));
 const info=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{authorization:'Bearer '+t.access_token}});const account=info.ok?await info.json():{};if(String(account.email||'').toLowerCase()!==SENDER||account.email_verified!==true)return res.status(403).send(page(req.u,'Gmail','<p>Le compte Google autorisé doit être exactement cabinetismcameroun@gmail.com et vérifié. Aucun jeton n’a été enregistré.</p>'));
 await set('gmail',enc(t.refresh_token));await log(req.u,'Connexion Gmail vérifiée : '+SENDER);res.redirect('/gmail')}));
app.post('/gmail/off',ADMIN,wrap(async(req,res)=>{await q("DELETE FROM settings WHERE k='gmail'");await log(req.u,'Déconnexion Gmail');res.redirect('/gmail')}));
const b64=s=>'=?UTF-8?B?'+Buffer.from(s).toString('base64')+'?=';
let busy=false;
async function send(){const rt=await get('gmail');if(!ready||!rt||busy||Date.now()<+(await get('pause')||0))return;
 const [{n}]=await q("SELECT count(*)::int n FROM recipients WHERE sent_at>now()-interval '24 hours'");if(n>=400)return;busy=true;
 try{const t=await token({grant_type:'refresh_token',refresh_token:dec(rt)});if(!t.access_token){if(t.error=='invalid_grant')await q("DELETE FROM settings WHERE k='gmail'");return}
 const [r]=await q(`UPDATE recipients SET status='en_cours' WHERE id=(SELECT id FROM recipients WHERE status='attente' AND next_at<=now() ORDER BY id LIMIT 1) RETURNING *`);if(!r)return;
 const [c]=await q('SELECT * FROM campaigns WHERE id=$1',[r.campaign_id]),[p]=await q('SELECT * FROM participants WHERE id=$1',[r.participant_id]);
 if(!p||p.desabonne)return await q("UPDATE recipients SET status='bloque' WHERE id=$1",[r.id]);
 const raw=`To: ${r.email.replace(/[\r\n]/g,'')}\r\nSubject: ${b64(fill(c.objet,p).replace(/[\r\n]/g,' '))}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(fill(c.corps,p)).toString('base64')}`;
 const x=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{authorization:'Bearer '+t.access_token,'content-type':'application/json'},body:JSON.stringify({raw:Buffer.from(raw).toString('base64url')})});
 if(x.ok)await q("UPDATE recipients SET status='accepte',sent_at=now(),error=NULL WHERE id=$1",[r.id]);
 else{const e=await x.text(),quota=x.status==429||/limitExceeded|quota/i.test(e);if(quota)await set('pause',String(Date.now()+36e5));
  await q("UPDATE recipients SET status=$2,tries=tries+$3,next_at=now()+interval '15 minutes',error=$4 WHERE id=$1",[r.id,quota||(x.status>=500&&r.tries<3)?'attente':'echec',quota?0:1,e.slice(0,200)])}
 }finally{busy=false}}

app.get('/tableau',BD,wrap(async(req,res)=>{const [s]=await q(`SELECT (SELECT count(*) FROM participants) a,(SELECT count(DISTINCT lower(entreprise)) FROM participants) b,(SELECT count(*) FROM campaigns c WHERE EXISTS(SELECT 1 FROM recipients WHERE campaign_id=c.id AND status='accepte')) c,(SELECT count(*) FROM recipients WHERE status='accepte') d`);
 const up=await upcoming(),act=await q(`SELECT to_char(at AT TIME ZONE 'Africa/Douala','DD/MM HH24:MI') d,u.email,action FROM activity_logs l LEFT JOIN users u ON u.id=user_id ORDER BY l.id DESC LIMIT 20`);
 res.send(page(req.u,'Tableau de bord',`${table(['Participants','Entreprises','Anniversaires du jour','Campagnes envoyées','E-mails acceptés'],[[s.a,s.b,up.filter(p=>p.reste==0).length,s.c,s.d]])}<h2>Prochains anniversaires</h2>${table(['Date','Participant'],up.slice(0,5).map(p=>[p.j,esc(p.prenom+' '+p.nom)]))}<h2>Activités récentes</h2>${table(['Date','Utilisateur','Action'],act.map(a=>[a.d,esc(a.email),esc(a.action)]))}`))}));
const tick=f=>()=>f().catch(e=>console.error(e.message));
tick(daily)();setInterval(tick(daily),6e4);setInterval(tick(send),Math.max(10000,Number(process.env.SEND_MS)||20000));
}
