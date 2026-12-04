"use client";
import {useEffect,useState} from "react";
import DeleteConsultant from "../consultants/DeleteConsultant";
export default function CustomerAdmin(){
 const [d,setD]=useState(null),[error,setError]=useState(""),[note,setNote]=useState("");
 const [confirmingEmail,setConfirmingEmail]=useState(false),[emailError,setEmailError]=useState(""),[emailNotice,setEmailNotice]=useState("");useEffect(()=>{const id=new URLSearchParams(location.search).get("id");fetch("/api/admin/customer?id="+encodeURIComponent(id||"")).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error);setD(j)}).catch(e=>setError(e.message))},[]);
 async function act(name,extra={}){const r=await fetch("/api/admin/customer-action",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({customerId:d.customer.id,action:name,...extra})});const j=await r.json();if(!r.ok){setError(j.error);return}location.reload()}
 async function confirmEmail(){
  if(confirmingEmail||!window.confirm("As-tu vérifié que le client utilise bien cette adresse ?\n\n"+d.customer.email))return;
  setConfirmingEmail(true);
  setEmailError("");
  setEmailNotice("");
  try{
   const response=await fetch("/api/admin/customer-action",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({customerId:d.customer.id,action:"confirm_email",expectedEmail:d.customer.email}),
   });
   const result=await response.json();
   if(!response.ok||!result.emailConfirmedAt)throw new Error(result.error||"La validation a échoué. Réessaie.");
   setD(current=>({...current,customer:{...current.customer,email_confirmed_at:result.emailConfirmedAt}}));
   setEmailNotice("Adresse e-mail confirmée.");
  }catch(err){
   setEmailError(err.message||"La validation a échoué. Réessaie.");
  }finally{
   setConfirmingEmail(false);
  }
 }
 if(error)return <div className="adminpage"><div className="admincard"><h1>Client</h1><p className="notice">{error}</p></div></div>;if(!d)return <div className="adminpage"><div className="admincard">Chargement…</div></div>;
 const c=d.customer,gb=(d.stats.storage_bytes/1073741824).toFixed(2);return <div className="adminpage"><div className="admincard"><p className="eyebrow">FICHE CLIENT</p><h1>{c.full_name||c.email}</h1><p>{c.company||"Compte Networkly"} · {c.email}</p><p>Confirmation de l’e-mail{" "}<strong>{c.email_confirmed_at?"Confirmée":c.email?"En attente":"Adresse indisponible"}</strong></p>
 {c.email&&!c.email_confirmed_at&&!c.is_admin&&c.account_status!=="suspended"&&<button type="button" className="generate" disabled={confirmingEmail} onClick={confirmEmail}>{confirmingEmail?"Validation en cours…":"Valider manuellement l’e-mail"}</button>}
 {emailError&&<p className="notice" role="alert">{emailError}</p>}
 {emailNotice&&<p className="notice" role="status">{emailNotice}</p>}
 <div className="fields"><div><small>Formule</small><strong>{c.plan==="pro"?"Pro":"Free"}</strong></div><div><small>Statut</small><strong>{c.subscription_status||"inactive"}</strong></div><div><small>Paiement</small><strong>{c.payment_provider||"—"}</strong></div><div><small>Inscription</small><strong>{new Date(c.created_at).toLocaleDateString("fr-FR")}</strong></div></div></div><div className="admincard"><h2>Utilisation</h2><div className="fields"><div><small>Stockage</small><strong>{gb} Go</strong></div><div><small>Médias</small><strong>{d.stats.media_count}</strong></div><div><small>Réseaux connectés</small><strong>{d.stats.social_connected}</strong></div></div></div><div className="admincard"><h2>Historique des paiements</h2>{d.billing?.length?d.billing.map((x,i)=><div className="networkrow" key={i}><span><strong>{Number(x.amount||0).toFixed(2)} {x.currency}</strong><small>{x.provider} · {new Date(x.created_at).toLocaleDateString("fr-FR")}</small></span><span>{x.status}</span></div>):<p>Aucun paiement enregistré.</p>}</div><div className="admincard"><h2>Réseaux sociaux</h2>{d.social.length?d.social.map((x,i)=><p key={i}><strong>{x.provider}</strong> — {x.account_name||"Compte connecté"} — {x.connected?"Connecté":"Déconnecté"}</p>):<p>Aucun réseau connecté.</p>}</div><div className="admincard"><h2>Publications récentes</h2>{d.content.length?d.content.map(x=><div className="networkrow" key={x.id}><span><strong>{x.title||"Publication"}</strong><small>{x.platform||"—"}</small></span><span>{x.publish_status||x.status}</span></div>):<p>Aucune publication.</p>}</div><div className="admincard"><h2>Notes administratives</h2><textarea value={note} onChange={e=>setNote(e.target.value)} placeholder="Note interne…"/><button className="generate" onClick={()=>note.trim()&&act("note",{note})}>Ajouter</button>{d.notes?.map(n=><p key={n.id}><small>{new Date(n.created_at).toLocaleDateString("fr-FR")}</small> — {n.note}</p>)}</div><div className="admincard"><h2>Actions administratives</h2><p>État du compte : <strong>{c.account_status||"active"}</strong></p><div className="cardactions">{!c.is_admin && !c.deletion_requested_at && <DeleteConsultant id={c.id} fromDetail />}<button onClick={()=>act(c.account_status==="suspended"?"restore":"suspend")}>{c.account_status==="suspended"?"Rétablir le compte":"Suspendre le compte"}</button>{c.plan!=="pro"&&<button onClick={()=>act("grant_pro")}>Accorder Pro</button>}</div></div></div>
}