const API="https://api.mollie.com/v2";
async function call(path,options={}){const r=await fetch(API+path,{...options,headers:{"Authorization":`Bearer ${process.env.MOLLIE_API_KEY}`,"Content-Type":"application/json",...(options.headers||{})}});const j=await r.json();if(!r.ok)throw new Error(j.detail||"Mollie error");return j}
export async function createMollieCustomer({name,email}){return call("/customers",{method:"POST",body:JSON.stringify({name,email})})}
export async function createFirstMolliePayment({customerId,amount,currency="EUR",userId}){const base=process.env.NEXT_PUBLIC_APP_URL;return call("/payments",{method:"POST",body:JSON.stringify({amount:{currency,value:amount},customerId,sequenceType:"first",description:"Networkly AI Pro - premier paiement",redirectUrl:`${base}/billing/success`,webhookUrl:`${base}/api/webhooks/mollie`,metadata:{userId}})})}
export async function getMolliePayment(id){return call(`/payments/${id}`)}
export async function createMollieSubscription({customerId,amount,currency="EUR",userId}){const base=process.env.NEXT_PUBLIC_APP_URL;return call(`/customers/${customerId}/subscriptions`,{method:"POST",body:JSON.stringify({amount:{currency,value:amount},interval:"1 month",description:"Networkly AI Pro",webhookUrl:`${base}/api/webhooks/mollie`,metadata:{userId}})})}
export async function cancelMollieSubscription({customerId,subscriptionId}){return call(`/customers/${customerId}/subscriptions/${subscriptionId}`,{method:"DELETE"})}

export function getMollieSubscription(customerId, subscriptionId) {
 return call("/customers/" + encodeURIComponent(customerId) + "/subscriptions/" + encodeURIComponent(subscriptionId));
}

export async function listMollieSubscriptions(customerId) {
 const path = "/customers/" + encodeURIComponent(customerId) + "/subscriptions";
 const subscriptions = [];
 let next = path;
 while (next) {
  const page = await call(next);
  subscriptions.push(...page._embedded.subscriptions);
  const href = page._links?.next?.href;
  if (!href) break;
  const url = new URL(href);
  if (url.origin !== new URL(API).origin || url.pathname !== "/v2" + path || next === path + url.search) {
   throw new Error("Invalid Mollie pagination");
  }
  next = path + url.search;
 }
 return subscriptions;
}
