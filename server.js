import modules from './modules.js';import express from 'express';import pg from 'pg';import fs from 'fs';
import {randomBytes,scryptSync,timingSafeEqual} from 'crypto';
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL est obligatoire.');
const db=new pg.Pool({connectionString:process.env.DATABASE_URL, max:10, connectionTimeoutMillis:10000, idleTimeoutMillis:30000});
db.on('error',e=>console.error('PostgreSQL pool error:',e.message));
const q=async(s,p)=>(await db.query(s,p)).rows;
const hash=(p,s=randomBytes(16).toString('hex'))=>s+':'+scryptSync(p,s,64).toString('hex');
const ok=(p,h)=>timingSafeEqual(Buffer.from(hash(p,h.split(':')[0])),Buffer.from(h));
await q(fs.readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
const {ADMIN_EMAIL,ADMIN_PASSWORD}=process.env;
if(!(await q('SELECT 1 FROM users'))[0]){
 if(!ADMIN_EMAIL||!(ADMIN_PASSWORD?.length>=12))throw Error('Définissez ADMIN_EMAIL et ADMIN_PASSWORD (12 caractères minimum)');
 await q("INSERT INTO users(email,password,role) VALUES($1,$2,'admin')",[ADMIN_EMAIL.toLowerCase(),hash(ADMIN_PASSWORD)]);}
const F=['nom','prenom','naissance','email','telephone','entreprise','ville','pays'];
const L=['Nom','Prénom','Date de naissance','E-mail','Téléphone','Entreprise','Ville','Pays'];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const page=(u,title,body)=>`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)} | ISM Gestion</title><style>
body{margin:0;font:15px system-ui;background:#f4f5f7;color:#262b33}nav{background:#0f2344;padding:12px;display:flex;gap:6px;flex-wrap:wrap}nav a,nav button{color:#fff;background:none;border:0;border-radius:10px;padding:10px 14px;text-decoration:none;font:inherit}nav a.on{background:#fff;color:#0f2344}
main{padding:16px;max-width:1000px;margin:auto}input,select{font:inherit;padding:9px;border:1px solid #ccd1d9;border-radius:8px;display:block;margin:4px 0 12px;width:100%;box-sizing:border-box}button,.b{font:inherit;background:#0f2344;color:#fff;border:0;border-radius:8px;padding:9px 14px;text-decoration:none;cursor:pointer}
.t{overflow:auto;background:#fff;border:1px solid #e1e4e9;margin-top:12px}table{border-collapse:collapse;width:100%}td,th{padding:10px;border-bottom:1px solid #e1e4e9;text-align:left;white-space:nowrap}
@media(min-width:800px){body{display:flex}nav{flex-direction:column;width:200px;min-height:100vh;box-sizing:border-box}main{flex:1}}</style>
${u?`<nav>${[['/tableau','Tableau de bord','admin assistant direction'],['/','Participants','admin assistant direction commercial'],['/import','Import','admin assistant'],['/anniversaires','Anniversaires','admin assistant direction'],['/campagnes','Campagnes','admin commercial direction'],['/modeles','Modèles','admin commercial'],['/gmail','Gmail','admin'],['/users','Utilisateurs','admin']].filter(x=>x[2].includes(u.role)).map(x=>`<a href="${x[0]}" class="${x[1]==title?'on':''}">${x[1]}</a>`).join('')}<form method="post" action="/logout"><button>Déconnexion</button></form></nav>`:''}<main><h1>${title}</h1>${body}</main></body></html>`;
const app=express();
app.disable('x-powered-by');
app.set('trust proxy',1);
app.use((req,res,next)=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; script-src 'none'");
 if(process.env.NODE_ENV==='production')res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');
 next();
});
app.use(express.urlencoded({extended:false,limit:'2mb',parameterLimit:20000}));
// Protection CSRF par vérification stricte de l'origine des requêtes de modification.
app.use((req,res,next)=>{if(!['POST','PUT','PATCH','DELETE'].includes(req.method))return next();const expected=`${req.protocol}://${req.get('host')}`;const source=req.get('origin')||req.get('referer');try{if(!source||new URL(source).origin!==new URL(expected).origin)return res.status(403).send('Requête refusée : origine non autorisée.');}catch{return res.status(403).send('Requête refusée : origine invalide.');}next();});
const wrap=f=>(req,res,next)=>f(req,res,next).catch(next);
app.get('/health',wrap(async(req,res)=>{await q('SELECT 1');res.status(200).json({status:'ok',database:'connected'});}));
const log=(u,a)=>q('INSERT INTO activity_logs(user_id,action) VALUES($1,$2)',[u.id,a]);
const login=(m='')=>page(null,'Connexion',`<p>${m}</p><form method="post"><label>E-mail<input name="email" type="email" required></label><label>Mot de passe<input name="password" type="password" required></label><button>Se connecter</button></form>`);
const fails=new Map();
app.get('/login',(req,res)=>res.send(login()));
app.post('/login',wrap(async(req,res)=>{
 const email=String(req.body.email||'').trim().toLowerCase(),f=fails.get(email)||{n:0,t:0};
 if(f.n>=5&&Date.now()-f.t<9e5)return res.status(429).send(login('Trop d’essais. Réessayez dans 15 minutes.'));
 const [u]=await q('SELECT * FROM users WHERE email=$1',[email]);
 if(!u||!req.body.password||!ok(String(req.body.password),u.password)){fails.set(email,{n:f.n+1,t:Date.now()});return res.status(401).send(login('E-mail ou mot de passe incorrect.'));}
 fails.delete(email);const t=randomBytes(32).toString('hex');
 await q("INSERT INTO sessions VALUES($1,$2,now()+interval '8 hours')",[t,u.id]);
 const cookie=['s='+t,'Path=/','HttpOnly','SameSite=Lax','Max-Age=28800',...(process.env.NODE_ENV==='production'?['Secure']:[])].join('; ');
 res.setHeader('Set-Cookie',cookie);res.redirect('/');}));
app.use(wrap(async(req,res,next)=>{req.t=/(?:^|; )s=(\w+)/.exec(req.headers.cookie||'')?.[1];
 [req.u]=await q('SELECT u.* FROM sessions JOIN users u ON u.id=user_id WHERE token=$1 AND expires>now()',[req.t]);
 req.u?next():res.redirect('/login');}));
const can=(...r)=>(req,res,next)=>r.includes(req.u.role)?next():res.status(403).send(page(req.u,'Accès refusé',''));
const edit=can('admin','assistant');
app.post('/logout',wrap(async(req,res)=>{await q('DELETE FROM sessions WHERE token=$1',[req.t]);res.setHeader('Set-Cookie','s=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'+(process.env.NODE_ENV==='production'?'; Secure':''));res.redirect('/login');}));
app.get('/',wrap(async(req,res)=>{const s=String(req.query.q||''),w=['admin','assistant'].includes(req.u.role);
 const r=await q("SELECT *,to_char(naissance,'YYYY-MM-DD') naissance FROM participants WHERE concat_ws(' ',nom,prenom,email,entreprise) ILIKE $1 ORDER BY nom,prenom",['%'+s+'%']);
 res.send(page(req.u,'Participants',`<form><input name="q" value="${esc(s)}" placeholder="Nom, prénom, e-mail ou entreprise"></form>${w?'<a class="b" href="/p/new">Ajouter un participant</a>':''}<p>${r.length} résultat(s)</p><div class="t"><table><tr>${L.map(l=>`<th>${l}</th>`).join('')}<th></th></tr>${r.map(p=>`<tr>${F.map(k=>`<td>${esc(p[k])}</td>`).join('')}<td>${w?`<a href="/p/${p.id}">Modifier</a>`:''}</td></tr>`).join('')}</table></div>`));}));
const form=(u,p,id,m='')=>page(u,id?'Modifier la fiche':'Nouveau participant',`<p>${m}</p><form method="post">${F.map((k,i)=>`<label>${L[i]}<input name="${k}" type="${k=='naissance'?'date':k=='email'?'email':'text'}" value="${esc(p[k])}" ${i<2?'required':''}></label>`).join('')}<button>Enregistrer</button></form>${id&&u.role=='admin'?`<details><summary>Supprimer la fiche</summary><form method="post" action="/p/${+id}/delete"><button>Confirmer la suppression</button></form></details>`:''}`);
app.get('/p/:id',edit,wrap(async(req,res)=>{const id=+req.params.id||0;const [p]=id?await q("SELECT *,to_char(naissance,'YYYY-MM-DD') naissance FROM participants WHERE id=$1",[id]):[{}];p?res.send(form(req.u,p,id)):res.redirect('/');}));
app.post('/p/:id',edit,wrap(async(req,res)=>{const id=+req.params.id||0,v=F.map(k=>String(req.body[k]||'').trim()||null);
 const mail=v[3],birth=v[2];if(!v[0]||!v[1]||(mail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail))||(birth&&!/^\d{4}-\d{2}-\d{2}$/.test(birth)))return res.status(400).send(form(req.u,req.body,id,'Vérifiez le nom, le prénom, la date et l’adresse e-mail.'));
 try{await q(id?`UPDATE participants SET ${F.map((k,i)=>k+'=$'+(i+1))} WHERE id=$9`:`INSERT INTO participants(${F}) VALUES(${F.map((k,i)=>'$'+(i+1))})`,id?[...v,id]:v);}
 catch(e){return res.status(400).send(form(req.u,req.body,id,e.code=='23505'?'Cette adresse e-mail existe déjà.':'Vérifiez les champs saisis.'));}
 await log(req.u,(id?'Modification ':'Création ')+v[0]);res.redirect('/');}));
app.post('/p/:id/delete',can('admin'),wrap(async(req,res)=>{await q('DELETE FROM participants WHERE id=$1',[+req.params.id]);await log(req.u,'Suppression fiche '+ +req.params.id);res.redirect('/');}));
const R=['assistant','commercial','direction','admin'];
app.get('/users',can('admin'),wrap(async(req,res)=>{const r=await q('SELECT email,role FROM users ORDER BY email');
 res.send(page(req.u,'Utilisateurs',`<div class="t"><table>${r.map(x=>`<tr><td>${esc(x.email)}<td>${x.role}`).join('')}</table></div><h2>Créer un compte</h2><form method="post"><label>E-mail<input type="email" name="email" required></label><label>Mot de passe (12 caractères minimum)<input type="password" name="password" minlength="12" required></label><label>Rôle<select name="role">${R.map(x=>`<option>${x}</option>`)}</select></label><button>Créer le compte</button></form>`));}));
app.post('/users',can('admin'),wrap(async(req,res)=>{const email=String(req.body.email||'').trim().toLowerCase(),password=String(req.body.password||''),role=req.body.role;
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<12||!R.includes(role))return res.status(400).send(page(req.u,'Utilisateurs','<p>Adresse e-mail ou mot de passe invalide. Le mot de passe doit contenir au moins 12 caractères.</p><a href="/users">Retour</a>'));
 try{await q('INSERT INTO users(email,password,role) VALUES($1,$2,$3)',[email,hash(password),role]);}catch(e){if(e.code==='23505')return res.status(409).send(page(req.u,'Utilisateurs','<p>Un compte utilise déjà cette adresse e-mail.</p><a href="/users">Retour</a>'));throw e;}
 await log(req.u,'Compte créé '+email);res.redirect('/users')}));
await modules(app,{q,esc,page,wrap,can,log,F,L});
app.use((e,req,res,next)=>{console.error(e);res.status(500).send('Erreur serveur. Réessayez.');});
const server=app.listen(Number(process.env.PORT)||3000,'0.0.0.0',()=>console.log(`ISM Gestion écoute sur le port ${server.address().port}`));
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>server.close(async()=>{await db.end();process.exit(0)}));
