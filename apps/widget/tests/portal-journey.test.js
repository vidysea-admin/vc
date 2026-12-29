"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const W = require("../src/vc-widget.js");
const PL = "https://preprodpathlynks.vidysea.com", VY = "https://dev-new.vidysea.com";
const base = "/api/v1/student/ai-counsellor/vc", path = "/career-quest/profile-building";
const tick = () => new Promise(resolve => setImmediate(resolve));
class Node {
  constructor(tag) {
    Object.assign(this,{tagName:tag.toUpperCase(),value:"",className:"",style:{setProperty(){}},children:[],handlers:{},attr:{},text:""});
  }
  attachShadow() { return this.shadowRoot=new Node("shadow"); }
  setAttribute(k,v) { this.attr[k]=String(v); }
  getAttribute(k) { return this.attr[k]??null; }
  hasAttribute(k) { return k in this.attr; }
  addEventListener(k,fn) {(this.handlers[k]??=[]).push(fn);}
  removeEventListener(){}
  fire(k,extra) {return Promise.all((this.handlers[k]||[]).map(fn=>fn({target:this,preventDefault(){},stopPropagation(){},...extra})));}
  appendChild(n) {return this.insertBefore(n);}
  insertBefore(n,ref) {n.parentNode=this; this.children.splice(ref?this.children.indexOf(ref):this.children.length,0,n);return n;}
  removeChild(n) {this.children=this.children.filter(x=>x!==n);n.parentNode=null;}
  get textContent() {return this.text+this.children.map(x=>x.textContent).join("");}
  set textContent(t) {this.children=[];this.text=String(t);}
  find(fn) {if(fn(this))return this;for(const x of this.children){const found=x.find(fn);if(found)return found;}}
  getClientRects(){return [{width:20,height:20}];}
  getBoundingClientRect(){return {left:0,top:0,width:380,height:540};}
  focus(){}
}
const elt=(tag,t)=>{const n=new Node(tag);n.textContent=t;return n;};
const checks={next:"Check your current step in Profile Building.",form:"Review your activity in Profile Building before saving.",log:"Check your log book in Profile Building."};
const prompts={next:"What is my next activity on PathLynks?",form:"Open my activity upload form on PathLynks.",log:"Open my log book."};
const activity=k=>({activityCheck:k,message:checks[k]});
function handoff(vy,dest) {
  const site=vy?"Vidysea":"PathLynks", destination=dest||(vy?"vy_shortlist":"pl_assessments");
  return {message:"Switch to "+site+".",ui:[
    {version:"v0.9",createSurface:{surfaceId:"vc_switch",catalogId:"https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json"}},
    {version:"v0.9",updateComponents:{surfaceId:"vc_switch",components:[
      {id:"root",component:"Card",child:"actions"}, {id:"actions",component:"Column",children:["ack","go"]},
      {id:"ack",component:"CheckBox",label:"I want to continue on "+site+".",value:false},
      {id:"go",component:"Button",child:"caption",variant:"primary",action:{event:{name:"vc_switch",context:{destination}}}},
      {id:"caption",component:"Text",text:"Switch to "+site},
    ]}},
  ]};
}
async function world(response,o={}) {
  const switches=[],assigns=[],actions=[],calls=[],cookies=[],tab=o.tab||new Map(),dialogs=[];
  const doc={body:new Node("body"),documentElement:new Node("html"),createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),createTextNode:t=>elt("text",t)};
  Object.defineProperty(doc,"cookie",{get(){return "";},set(v){cookies.push(v);}});
  const win={crypto:require("node:crypto").webcrypto,innerWidth:1280,innerHeight:800,addEventListener(){},removeEventListener(){},
    location:{origin:o.origin||PL,pathname:o.path||path,assign:url=>assigns.push(url)},sessionStorage:{getItem:k=>tab.get(k)??null,setItem:(k,v)=>tab.set(k,v),removeItem:k=>tab.delete(k)}};
  // The page's own listeners, only for the tests that press the page itself.
  const clicks=[];
  if (o.clicks) {doc.addEventListener=(t,fn)=>{if(t==="click")clicks.push(fn);};doc.removeEventListener=(t,fn)=>{if(clicks.includes(fn))clicks.splice(clicks.indexOf(fn),1);};}
  if (o.observe) win.MutationObserver=class {constructor(fn){this.fn=fn;}observe(_,opts){if(opts.characterData)o.notify=this.fn;}disconnect(){}};
  const host=elt("button",o.origin===VY?"Career Guidance":"Explore Further Studies");
  host.type="button";host.click=()=>switches.push("native");
  const map=new Node("div"),card=new Node("div");
  let label=elt("span","You are here"),head=elt("h3","Review Sample Chapter");
  label.parentNode=card;
  const log=elt("button","Log book0");
  let form=elt("button",o.done?"Mark this stop done":"Log what you did");
  for(const [b,key] of [[log,"log"],[form,"form"]]) {
    b.type="button"; b.click=()=>{
      actions.push(key);
      const dialog=new Node("div");
      dialog.querySelectorAll=q=>q.includes("h3")?[elt("h3",key==="form"?"Log what you did":"Log book")]:q==="textarea"?[new Node("textarea")]:[];
      if(key==="form" && o.sheet)o.sheet(dialog,form);
      dialogs.push(dialog);
    };
  }
  map.querySelectorAll=s=>s==="span"?[label]:s.startsWith("button")?[log,form]:[];
  card.querySelectorAll=s=>s==="h3"?[head]:s.startsWith("button")?[form]:[];
  doc.querySelectorAll=s=>{
    if(s.includes("tour-pb-map"))return o.noMap?[]:o.replaced?[Object.assign(new Node("div"),{querySelectorAll:map.querySelectorAll})]:[map];
    if(s==='input[type="file"]' && o.file)return [{files:[{}]}];
    if(s.includes("button")&&s.includes("title="))return o.duplicate?[host,host]:[host];
    if(s.includes('role="dialog"'))return dialogs;
    return [];
  };
  const id=o.id||"thread-private";
  const fetcher=async (url,init)=>{
    calls.push([url,init.body,o.env&&o.env.now?o.env.now():Date.now()]);
    if(url.endsWith("/turns") && o.replaceAfterSend)o.replaced=true;
    if(url.endsWith("/turns") && o.change){
      if (o.change==="label") {label=elt("span","You are here");label.parentNode=card;}
      if (o.change==="head") head=elt("h3",head.textContent);
      if (o.change==="title") head.textContent="Different Chapter";
      if (o.change==="action") form=Object.assign(elt("button","Log what you did"),{type:"button",click:form.click});
      if (o.change==="hidden") head.hidden=true;
      if (o.change==="background") doc.hidden=true;
    }
    if(url.endsWith("/threads") && o.busy && o.busy.left!==0){if(o.busy.left>0)o.busy.left--;return {ok:false,status:o.busy.status||429,headers:{get(k){return /retry-after/i.test(k)&&o.busy.retryAfter?String(o.busy.retryAfter):null;}},json:async()=>({error:"rate_limited"})};}
    if(url.endsWith("/arrival/arm") && o.arm)return o.arm();
    if(url.endsWith("/profile") && o.profile401){return {ok:false,status:401,headers:{get(){return null;}},json:async()=>({})};}
    if(url.endsWith("/profile") && o.busyProfile && o.busyProfile.left!==0){if(o.busyProfile.left>0)o.busyProfile.left--;return {ok:false,status:429,headers:{get(){return null;}},json:async()=>({error:"rate_limited"})};}
    if(url.endsWith("/turns") && o.turn429){return {ok:false,status:429,headers:{get(){return null;}},json:async()=>({error:"rate_limited"})};}
    const body=url.endsWith("/profile")?{memory:{items:o.items||[]}}:url.endsWith("/threads")?{threads:[{threadId:o.lost?"else":id},...(o.clicks&&!o.lost?[{threadId:"thread-new"}]:[])],...(o.clicks?{threadId:"thread-new"}:{})}:
      url.endsWith("/turns")?{state:"ok",claims:[],sources:[],...(typeof response==="function"?response(JSON.parse(init.body).text):response)}:{threadId:id,turns:o.history||[]};
    return {ok:true,status:200,headers:{get(){return null;}},json:async()=>body};
  };
  const h=W.mount({ok:true,mode:"proxy",turnUrl:base+"/threads",authenticated:{basePath:base},title:"VC",color:"#1f5fbf",voice:false,...(o.cfg||{})},doc,fetcher,{win,profilePollMs:[],nudgeMs:[0,0],listRetryMs:[1,1],freshMs:0,...(o.env||{})});
  if(o.onMount)o.onMount(h);
  await h.ready; if(!o.destroyDuringWait)h.open();
  const tree=h.host.shadowRoot,input=tree.find(n=>n.tagName==="TEXTAREA"),out=tree.find(n=>n.className==="log");
  const ask=async text=>{
    input.value=text;await input.fire("keydown",{key:"Enter"});await tick();
    if(response.activityCheck && win.location.pathname!==path) {
      for(let i=0;i<60 && !assigns.length;i++) await new Promise(resolve=>setTimeout(resolve,3));
    }
  };
  const ack=()=>out.find(n=>n.type==="checkbox"),go=()=>out.find(n=>n.tagName==="BUTTON"&&/^Switch to /.test(n.textContent));
  const offer=()=>out.find(n=>n.tagName==="BUTTON"&&/^Open (?:Profile Building|activity form|log book)$/.test(n.textContent));
  if(o.observe) o.move=()=>{label=elt("span","You are here");label.parentNode=card;};
  return {h,ask,ack,go,input,out,host,tab,assigns,actions,switches,calls,cookies,win,offer,doc,clicks};
}
test("T055.9 visible activity retires when the station marker moves even if the old title stays mounted",async()=>{
  const o={observe:true}, w=await world(activity("next"),o);
  try {
    w.h.host.isConnected=true;await w.ask(prompts.next);
    assert.match(w.out.textContent,/Review Sample Chapter/);
    o.move();o.notify([]);
    assert.doesNotMatch(w.out.textContent,/Review Sample Chapter/);
  } finally {w.h.destroy();}
});
for(const targetVy of [true,false]) test("native handoff needs a live signed turn, checkbox and separate press "+targetVy,async()=>{
  const w=await world(handoff(targetVy),{origin:targetVy?PL:VY,path:"/dashboard"});
  await w.ask(targetVy?"Open my Vidysea shortlist.":"Open my PathLynks assessments.");
  assert.ok(w.ack());assert.ok(w.go().disabled);
  await w.go().fire("click");assert.equal(w.switches.length,0);
  const b=w.go();w.ack().checked=true;await w.ack().fire("change");assert.equal(b.disabled,false);
  await b.fire("click");await b.fire("click");
  assert.deepEqual(w.switches,["native"]);assert.deepEqual(w.assigns,[]);assert.deepEqual([...w.tab],[["vc-guest-signed","1"]]);w.h.destroy();
});
test("malformed, unrequested and foreign switch replies never render a control",async()=>{
  const broken=handoff(true);broken.ui[1].updateComponents.components[3].action.event.context.url="https://example.org";
  for(const [reply,question,origin] of [[broken,"Open my Vidysea shortlist."],[handoff(true),"hello"],[handoff(true),"Open my Vidysea shortlist.",VY],[handoff(true),"Open my Vidysea shortlist.","https://pathlynks.vidysea.com"]]){
    const w=await world(reply,{origin});await w.ask(question);assert.equal(w.ack(),undefined);w.h.destroy();
  }
});
test("switch blocks ambiguous controls, lost thread ownership, hidden chat and unsaved drafts",async()=>{
  for(const variant of ["duplicate","lost","closed","draft","file"]){
    const o={},w=await world(handoff(true),o);await w.ask("Open my Vidysea shortlist.");
    const b=w.go();w.ack().checked=true;await w.ack().fire("change");o[variant]=true;
    if(variant==="closed") w.h.close(); if(variant==="draft")w.input.value="keep";
    await b.fire("click");assert.deepEqual(w.switches,[]);w.h.destroy();
  }
});
test("current plan title is visible only in the local scoped answer",async()=>{
  const w=await world(activity("next"));await w.ask(prompts.next);assert.match(w.out.textContent,/Review Sample Chapter/);
  assert.deepEqual(w.actions,[]);assert.deepEqual([...w.tab],[["vc-guest-signed","1"]]);assert.doesNotMatch(JSON.stringify(w.calls),/Review Sample/);
  w.h.close();assert.doesNotMatch(w.out.textContent,/Review Sample/);w.h.destroy();
});
test("activity actions open only the requested sheet, never mark done or submit",async()=>{
  for(const k of ["log","form"]){
    const w=await world(activity(k));await w.ask(prompts[k]);assert.deepEqual(w.actions,[k]);assert.match(w.out.textContent,/is open/);w.h.destroy();
  }
  for(const [o,prompt] of [[{done:true},prompts.form],[{},prompts.next],[{origin:VY},prompts.form],[{},"Show me someone else's form"]]){
    const w=await world(activity("form"),o);await w.ask(prompt);assert.deepEqual(w.actions,[]);assert.deepEqual(w.assigns,[]);w.h.destroy();
  }
});
test("activity refuses file drafts, swapped map, superseded thread and combined hints",async()=>{
  for (const o of [{file:true},{replaceAfterSend:true},{lost:true},{mixed:true}]) {
    const w=await world({...activity("form"),...(o.mixed?{ui:handoff(true).ui}:{})},o);
    await w.ask(prompts.form); assert.deepEqual(w.actions,[]); assert.deepEqual(w.assigns,[]); w.h.destroy();
  }
});
test("a scoped one-time arrival offers a fresh choice only, never auto-opens a sheet",async()=>{
  for(const k of ["form","log"]) for(const same of [true,false]){
    const w=await world(activity(k),{path:"/dashboard"});await w.ask(prompts[k]);
    assert.deepEqual(w.assigns,[PL+path]);assert.doesNotMatch(JSON.stringify([...w.tab]),/thread-private|form|Review Sample/);
    w.h.destroy();
    const history=[{role:"user",text:prompts[k],at:"1"},{role:"assistant",text:checks[k],at:"2"}];
    const landed=await world({}, {history,tab:w.tab,id:same?undefined:"other-thread"});
    assert.deepEqual(landed.actions,[]);assert.equal(!!landed.offer(),same);
    if(same){await landed.offer().fire("click");assert.deepEqual(landed.actions,[k]);}
    assert.deepEqual([...w.tab],[["vc-guest-signed","1"]]);landed.h.destroy();
    const reload=await world({}, {history,tab:w.tab});assert.deepEqual(reload.actions,[]);reload.h.destroy();
  }
});
test("no activity click when the same map changes its selected station in flight",async()=>{
  for (const change of ["title","label","head","action","hidden","background"]){
    const w=await world(activity("form"),{change});await w.ask(prompts.form);
    assert.deepEqual(w.actions,[],change);w.h.destroy();
  }
});
test("read-only requests can offer navigation or a log button and never trigger either automatically",async()=>{
  for (const [k,text,here] of [["next",prompts.next,false],["log","Show my saved activities.",true],["log","Show my saved activities.",false]]){
    const w=await world(activity(k),{path:here?path:"/dashboard"});await w.ask(text);
    assert.deepEqual(w.actions,[]);assert.deepEqual(w.assigns,[]);assert.ok(w.offer());
    await w.offer().fire("click");assert.deepEqual(w.actions,here?["log"]:[]);assert.deepEqual(w.assigns,here?[]:[PL+path]);w.h.destroy();
  }
});
test("only an exact positive request for this destination can receive a switch",async()=>{
  for(const text of ["Do not open Vidysea","What is Vidysea?","Which university on Vidysea?","Open my Vidysea applications","Open Vidysea","Please show a classmate's Vidysea shortlist"]){
    const w=await world(handoff(true));await w.ask(text);assert.equal(!!w.ack(),false,text);w.h.destroy();
  }
  for(const text of ["Which universities have I shortlisted on Vidysea?","Open my Vidysea shortlist","Meri Vidysea shortlist dikhao"]){
    const w=await world(handoff(true));await w.ask(text);assert.ok(w.ack(),text);w.h.destroy();
  }
});
// G6 part 2 (15 Dec): the server offers Vidysea's university search for a programme search asked on PathLynks. The student never named
// Vidysea, so the card is accepted only for vy_search, only on the PathLynks page, and never for someone else's search.
test("G6: an implicit university-search switch is shown on PathLynks only, still needs the tick and the press",async()=>{
  for(const text of ["i want btech from germany","Masters in computer science in Canada","mujhe germany se btech karna hai","Master's in Germany","what's the best btech in germany"]){
    const w=await world(handoff(true,"vy_search"));await w.ask(text);assert.ok(w.ack(),text);
    await w.go().fire("click");assert.deepEqual(w.switches,[],text);
    w.ack().checked=true;await w.ack().fire("change");await w.go().fire("click");assert.deepEqual(w.switches,["native"],text);w.h.destroy();
  }
  // 22 Dec: with side by side on, whose search it is was settled by the server (the test below); switched off, the words here still decide.
  for(const cfg of [{sideBySide:false},{}]) for(const [reply,text,origin,words] of [[handoff(true,"vy_search"),"i want btech from germany",VY],[handoff(true,"vy_search"),"my friend wants btech in germany",PL,1],
    [handoff(true,"vy_search"),"their son wants masters in canada",PL,1],[handoff(true,"vy_search"),"my mom wants a masters in canada",PL,1],[handoff(true,"vy_search"),"Rahul's btech in germany",PL,1],
    [handoff(true,"vy_search"),"mere bhai ko germany mein btech karna hai",PL,1],[handoff(true),"Open Rahul's Vidysea shortlist"],[handoff(true,"vy_journey"),"i want btech from germany"],[handoff(true),"i want btech from germany"]]){
    if(words && cfg.sideBySide!==false)continue;
    const w=await world(reply,{origin,cfg});await w.ask(text);assert.equal(!!w.ack(),false,text);w.h.destroy();
  }
});
// 22 Dec (side by side): the hand-over between the two test sites.
const quoted=text=>({...handoff(true,"vy_search"),message:'I can open Vidysea\'s university search for "'+text+'". If it does not open there by itself, ask me again in the chat on Vidysea.'});
test("hand-over: the reply that quotes the student's search gets the card, also when it names a family member; a records switch still needs plain own words",async()=>{
  for(const text of ["masters in Canada, my dad's budget is 10 lakh","my parents can pay 10 lakh for a masters in Canada","masters in data science in Canada under 10 lakh"]){
    const w=await world(quoted(text));await w.ask(text);assert.ok(w.ack(),text);assert.match(w.out.textContent,/ask me again in the chat on Vidysea\./);w.h.destroy();
  }
  for(const text of ["add Heidelberg to my PathLynks universities","save Heidelberg for me"]){
    const w=await world(handoff(false,"pl_dashboard"),{origin:VY});await w.ask(text);assert.ok(w.ack(),text);
    w.ack().checked=true;await w.ack().fire("change");await w.go().fire("click");assert.deepEqual(w.switches,["native"],text);
    assert.equal(w.calls.filter(c=>c[0].endsWith("/arrival/arm")).length,0,"nothing goes along to PathLynks");assert.deepEqual(w.cookies,[]);w.h.destroy();
  }
  // "Take me back" in any words, on both sites; the plain "back to" words also with side by side off.
  for(const [reply,text,origin,cfg] of [[handoff(true,"vy_dashboard"),"mujhe Vidysea par wapas le chalo",PL],[handoff(false,"pl_dashboard"),"I want to return to PathLynks now",VY],
    [handoff(true,"vy_dashboard"),"मुझे Vidysea चाहिए",PL],[handoff(true,"vy_dashboard"),"redirect me to the abroad one",PL],[handoff(true,"vy_dashboard"),"take me back to Vidysea",PL,{sideBySide:false}],[handoff(false,"pl_dashboard"),"go back to PathLynks",VY,{sideBySide:false}]]){
    const w=await world(reply,{origin,cfg});await w.ask(text);assert.ok(w.ack(),text);
    w.ack().checked=true;await w.ack().fire("change");await w.go().fire("click");assert.deepEqual(w.switches,["native"],text);w.h.destroy();
  }
  for(const [reply,text,origin,cfg] of [[handoff(false,"pl_dashboard"),"add Heidelberg to my brother's PathLynks universities",VY],[handoff(false,"pl_dashboard"),"Open my PathLynks assessments",VY],
    [handoff(false,"pl_assessments"),"add Heidelberg to my PathLynks universities",VY],[handoff(false,"pl_dashboard"),"add Heidelberg to my PathLynks universities",PL],
    [handoff(false,"pl_dashboard"),"add Heidelberg to my PathLynks universities",VY,{sideBySide:false}],[handoff(true,"vy_shortlist"),"take me to Vidysea again",PL],
    [handoff(true,"vy_dashboard"),"take my brother to Vidysea again",PL],[handoff(true,"vy_dashboard"),"which course is cheapest",PL],[handoff(true,"vy_dashboard"),"hello",PL],
    [handoff(true,"vy_dashboard"),"mujhe Vidysea par wapas le chalo",PL,{sideBySide:false}]]){
    const w=await world(reply,{origin,cfg});await w.ask(text);assert.equal(!!w.ack(),false,text);w.h.destroy();
  }
});
test("hand-over: the press tells the server first and then presses the site's own switch; when that call fails the switch still works",async()=>{
  const press=async w=>{w.ack().checked=true;await w.ack().fire("change");await w.go().fire("click");await tick();};
  const arms=w=>w.calls.filter(c=>c[0].endsWith("/arrival/arm"));
  for(const [name,arm] of [["ok",undefined],["404",()=>({ok:false,status:404,headers:{get(){return null;}},json:async()=>({})})],["offline",()=>{throw new Error("offline");}],["slow",()=>new Promise(()=>{})]]){
    const w=await world(handoff(true,"vy_search"),{arm});let before=-1;w.host.click=()=>{before=arms(w).length;w.switches.push("native");};
    await w.ask("i want btech from germany");assert.equal(arms(w).length,0,"nothing before the press");
    await press(w);
    assert.deepEqual(w.switches,["native"],name);assert.equal(before,1,name+": the call went out before the site's switch");
    assert.deepEqual(arms(w).map(c=>c[1]),["{}"],name);assert.match(w.out.textContent,/Choose Continue in the Further Studies window\./,name);assert.doesNotMatch(w.out.textContent,/verify|sign in/i,name);w.h.destroy();
  }
  for(const [reply,text,cfg] of [[handoff(true),"Open my Vidysea shortlist."],[handoff(true,"vy_search"),"i want btech from germany",{sideBySide:false}]]){
    const w=await world(reply,{cfg});await w.ask(text);await press(w);assert.deepEqual(w.switches,["native"]);assert.equal(arms(w).length,0,text);w.h.destroy();
  }
});
test("switch code: only the press on a switch to Vidysea puts the card's own code in the one five-minute cookie",async()=>{
  const code="k".repeat(31)+"1",press=async w=>{w.ack().checked=true;await w.ack().fire("change");await w.go().fire("click");await tick();};
  for(const [destination,text] of [["vy_search","i want btech from germany"],["vy_dashboard","take me to Vidysea again"]]){
    const w=await world({...handoff(true,destination),switchCode:code});await w.ask(text);assert.ok(w.ack(),text);assert.deepEqual(w.cookies,[],"nothing before the press");
    let before=-1;w.host.click=()=>{before=w.cookies.length;w.switches.push("native");};await press(w);
    assert.deepEqual(w.cookies,["vc_switch="+code+"; domain=.vidysea.com; path=/; max-age=300; secure; samesite=lax"],text);assert.equal(before,1,"it is there before the site switches");
    assert.ok(!w.calls.some(c=>String(c[1]||"").includes(code)),"the code goes nowhere else");w.h.destroy();
  }
  for(const [name,reply,text,o] of [["no code",handoff(true,"vy_search"),"i want btech from germany"],["short",{...handoff(true,"vy_search"),switchCode:"abc"},"i want btech from germany"],
    ["another cookie in it",{...handoff(true,"vy_search"),switchCode:code.slice(0,20)+"; domain=x"},"i want btech from germany"],["a number",{...handoff(true,"vy_search"),switchCode:12},"i want btech from germany"],
    ["own records",{...handoff(true),switchCode:code},"Open my Vidysea shortlist."],["to PathLynks",{...handoff(false,"pl_dashboard"),switchCode:code},"add Heidelberg to my PathLynks universities",{origin:VY}],
    ["switched off",{...handoff(true,"vy_search"),switchCode:code},"i want btech from germany",{cfg:{sideBySide:false}}]]){
    const w=await world(reply,o||{});await w.ask(text);await press(w);assert.deepEqual(w.switches,["native"],name);assert.deepEqual(w.cookies,[],name);w.h.destroy();
  }
});
// 30 Dec (S-27): the site's own header button, without the card in the chat.
const OWN_BUTTON='button[type="button"][title="Explore Further Studies on Vidysea"]', HELD_COOKIE=code=>"vc_switch="+code+"; domain=.vidysea.com; path=/; max-age=300; secure; samesite=lax";
const GONE_COOKIE="vc_switch=; domain=.vidysea.com; path=/; max-age=0; secure; samesite=lax";
/** A press on the page: by default a real one, on the text inside the site's switch button. */
const pagePress=(w,extra,inside=OWN_BUTTON)=>w.clicks.slice().forEach(fn=>fn({type:"click",isTrusted:true,target:{closest:s=>s===inside?w.host:null},...extra}));
const armsOf=w=>w.calls.filter(c=>c[0].endsWith("/arrival/arm"));
const study=code=>({message:"You usually need transcripts and a passport.",...(code?{switchCode:code}:{})});
test("own switch button: a real press on it hands the newest code over the way the card does, and nothing is kept before that press",async()=>{
  const a="a".repeat(32),b="b".repeat(32),replies=[study(a),study(b),study()];
  const w=await world(()=>replies.shift(),{clicks:true});
  await w.ask("masters in computer science in Germany, what documents?");await w.ask("and the cost?");await w.ask("thanks");
  assert.equal(w.ack(),undefined,"no card");assert.deepEqual(w.cookies,[]);assert.equal(armsOf(w).length,0);
  pagePress(w,{isTrusted:false});pagePress(w,{},"a[href]");pagePress(w,{target:w.h.host});pagePress(w,{target:{}});
  assert.deepEqual(w.cookies,[],"a script, another button, the chat itself");
  pagePress(w);assert.deepEqual(w.cookies,[HELD_COOKIE(b)]);await tick();assert.deepEqual(armsOf(w).map(c=>c[1]),["{}"]);
  assert.deepEqual(w.switches,[],"the site's button does its own work");
  assert.ok(!w.calls.some(c=>/a{32}|b{32}/.test(String(c[1]||"")+c[0])),"the code goes nowhere else");assert.doesNotMatch(JSON.stringify([...w.tab]),/a{32}|b{32}/);
  w.h.destroy();assert.equal(w.clicks.length,0);pagePress(w);assert.equal(w.cookies.filter(c=>c===HELD_COOKIE(b)).length,1);
});
test("own switch button: no code, an odd code, another site or side by side off leaves today's behaviour",async()=>{
  const code="c".repeat(32);
  for(const [name,reply,o] of [["no code",study()],["short",study("abc")],["another cookie in it",study("c".repeat(20)+"; domain=x")],["a number",{...study(),switchCode:12}],
    ["on Vidysea",study(code),{origin:VY,path:"/dashboard"}],["the real site",study(code),{origin:"https://pathlynks.vidysea.com"}],["switched off",study(code),{cfg:{sideBySide:false}}]]){
    const w=await world(reply,{clicks:true,...(o||{})});await w.ask("masters in germany");pagePress(w);await tick();
    assert.deepEqual(w.cookies,[],name);assert.equal(armsOf(w).length,0,name);w.h.destroy();
  }
});
test("own switch button: the code is forgotten after five minutes, in another chat, after a reply about distress, and when the student is signed out",async()=>{
  const code="d".repeat(32);let now=1_000_000;
  const start=async()=>{const o={clicks:true,env:{now:()=>now}},w=await world(text=>/sad/.test(text)?{state:"concern",message:"Please talk to someone."}:/end/.test(text)?{state:"escalated"}:study(code),o);w.o=o;await w.ask("masters in germany");return w;};
  let w=await start();now+=299_000;pagePress(w);assert.deepEqual(w.cookies,[HELD_COOKIE(code)],"still good");now+=1_000;pagePress(w);assert.equal(w.cookies.length,1,"five minutes after the reply");w.h.destroy();
  w=await start();now-=5_000;pagePress(w);assert.deepEqual(w.cookies,[],"a clock that went back");w.h.destroy();
  for(const text of ["I am so sad","I want to end it"]){w=await start();await w.ask(text);pagePress(w);assert.deepEqual(w.cookies,[],text);w.h.destroy();}
  w=await start();assert.equal(await w.h.newThread(),true);pagePress(w);assert.deepEqual(w.cookies,[],"a new chat");w.h.destroy();
  w=await start();assert.equal(await w.h.selectThread("thread-private"),true);pagePress(w);assert.deepEqual(w.cookies,[],"a chat opened from the list");w.h.destroy();
  w=await start();await w.h.refreshThreads(true);pagePress(w);assert.deepEqual(w.cookies,[HELD_COOKIE(code)],"the same student");w.h.destroy();
  w=await start();w.o.lost=true;await w.h.refreshThreads(true);pagePress(w);assert.deepEqual(w.cookies,[GONE_COOKIE],"signed out, or another student");w.h.destroy();
});
test("own switch button: a press by another account is taken back at once, and the card's own press still writes its code once",async()=>{
  const code="e".repeat(32),json=body=>({ok:true,status:200,headers:{get(){return null;}},json:async()=>body});
  for(const [armed,want] of [[true,[HELD_COOKIE(code)]],[false,[HELD_COOKIE(code),GONE_COOKIE]]]){
    const w=await world(study(code),{clicks:true,arm:()=>json({armed})});await w.ask("masters in germany");
    pagePress(w);await tick();await tick();assert.deepEqual(w.cookies,want,"armed "+armed);w.h.destroy();
  }
  const w=await world({...handoff(true,"vy_dashboard"),switchCode:code},{clicks:true});await w.ask("take me to Vidysea again");assert.ok(w.ack());
  w.host.click=()=>{w.switches.push("native");pagePress(w,{isTrusted:false});};
  w.ack().checked=true;await w.ack().fire("change");await w.go().fire("click");await tick();
  assert.deepEqual(w.switches,["native"]);assert.deepEqual(w.cookies,[HELD_COOKIE(code)]);assert.equal(armsOf(w).length,1);w.h.destroy();
});
const chipReply={message:"Is it for this year?",ui:[{version:"v0.9",createSurface:{surfaceId:"vc_cards",catalogId:"https://vidysea.com/a2ui/vc-catalog/v1.json"}},
  {version:"v0.9",updateComponents:{surfaceId:"vc_cards",components:[{id:"root",component:"Column",children:["ch"]},{id:"ch",component:"Chips",items:[{label:"Yes",ask:"Yes, open the search"}]}]}}]};
test("hand-over: a chip the student really pressed can draw the switch card, and nothing else that needs a typed question",async()=>{
  const chip=w=>w.out.find(n=>n.tagName==="BUTTON"&&n.textContent==="Yes");
  for(const [name,event,second,cfg,want] of [["pressed",{isTrusted:true},handoff(true,"vy_search"),{},true],["a script's press",{},handoff(true,"vy_search"),{},false],
    ["switched off",{isTrusted:true},handoff(true,"vy_search"),{sideBySide:false},false],["another switch",{isTrusted:true},handoff(true,"vy_shortlist"),{},false]]){
    const w=await world(text=>text==="Yes, open the search"?second:chipReply,{cfg});await w.ask("masters in canada");
    assert.ok(chip(w),name);await chip(w).fire("click",event);await tick();assert.equal(!!w.ack(),want,name);w.h.destroy();
  }
  const act=await world(text=>text===prompts.log?activity("log"):{...chipReply,ui:JSON.parse(JSON.stringify(chipReply.ui).replace("Yes, open the search",prompts.log))});
  await act.ask("masters in canada");await chip(act).fire("click",{isTrusted:true});await tick();assert.deepEqual(act.actions,[]);assert.equal(act.offer(),undefined,"an activity still needs the student's own typed words");act.h.destroy();
});
test("hand-over: the PathLynks landing offers to add the Vidysea shortlist, and the press only sends that sentence",async()=>{
  const line="Add my Vidysea shortlist here",find=w=>w.out.find(n=>n.tagName==="BUTTON"&&n.textContent===line);
  const w=await world({message:"Which one would you like to add?"},{path:"/dashboard"});
  assert.ok(find(w));assert.equal(w.calls.filter(c=>c[0].endsWith("/turns")).length,0,"an offer, nothing is sent");
  await find(w).fire("click");await tick();
  const turns=w.calls.filter(c=>c[0].endsWith("/turns"));assert.equal(turns.length,1);assert.equal(JSON.parse(turns[0][1]).text,line);assert.deepEqual(w.assigns,[]);w.h.destroy();
  for(const o of [{path:"/dashboard",cfg:{sideBySide:false}},{origin:VY,path:"/student/journey-details"}]){const n=await world({},o);assert.equal(find(n),undefined);n.h.destroy();}
});
test("shortlist verification is never a combined switch or activity control",async()=>{
  for(const [reply,text] of [[handoff(true),"Open my Vidysea shortlist"],[activity("form"),prompts.form]]){
    const w=await world({...reply,shortlistCheck:"visible"});await w.ask(text);assert.deepEqual(w.actions,[]);assert.equal(!!w.ack(),false);w.h.destroy();
  }
});

// QuestLogSheet keeps one modal mounted across form, Saving and Saved.
// The map changes only after the host reloads the signed-in student's list.
async function activitySheet() {
  const stop="Review Sample Chapter", submit=elt("button","Log it"), type=elt("b","Sample type");
  const s={observe:true,stage:"Log what you did",stop,type:type.textContent};
  const note=new Node("textarea");
  Object.defineProperty(note,"value",{get(){throw new Error("the widget must not read the note");}});
  submit.click=()=>assert.fail("VC must never press Log it");
  s.sheet=(dialog,mapAction)=>{
    s.dialog=dialog; s.mapAction=mapAction;
    dialog.querySelectorAll=q=>{
      if(q==="h3")return [elt("h3",s.stage)];
      if(q==="textarea")return [note,new Node("textarea")];
      if(q==="p > b")return s.stage==="Saved"?[elt("b",s.type),elt("b",s.stop)]:[elt("b",s.stop)];
      if(q==='button[aria-pressed="true"] > b')return [type];
      if(q==='button[type="button"]')return s.stage==="Log what you did"?[submit]:[];
      if(q==='[role="alert"]' && s.alert)return [elt("p","Sample error")];
      return [];
    };
  };
  const w=await world(activity("form"),s);
  w.h.host.isConnected=true;
  await w.ask(prompts.form);
  assert.deepEqual(w.actions,["form"]);
  s.press=async(trusted=true)=>{
    await s.dialog.fire("click",{target:submit,currentTarget:s.dialog,isTrusted:trusted});
    s.stage="Saving";s.notify([]);
  };
  s.finish=async()=>{
    s.stage="Saved";s.mapAction.textContent="Mark this stop done";s.notify([]);await tick();
  };
  return {w,s};
}
test("T055.11 student save needs a matching acknowledgement and same-stop readback, in either order",async()=>{
  for(const receiptFirst of [true,false]){
    const {w,s}=await activitySheet();
    try {
      await s.press();
      if(receiptFirst)s.stage="Saved";
      else s.mapAction.textContent="Mark this stop done";
      s.notify([]);await tick();
      assert.doesNotMatch(w.out.textContent,/now shows an activity/);
      await s.finish();
      assert.match(w.out.textContent,/PathLynks now shows an activity on this stop/);
      assert.deepEqual(w.actions,["form"]);
      assert.deepEqual([...w.tab],[["vc-guest-signed","1"]]);
      assert.doesNotMatch(JSON.stringify(w.calls)+w.out.textContent,/Sample type|Review Sample Chapter|activity\/rich/);
      s.dialog.hidden=true;s.notify([]);
      assert.match(w.out.textContent,/now shows an activity/);
      s.move();s.notify([]);
      assert.doesNotMatch(w.out.textContent,/now shows an activity/);
    } finally {w.h.destroy();}
  }
});
test("T055.11 no confirmation on synthetic saves, errors, stale ownership or mismatched evidence",async()=>{
  for(const variant of ["no press","synthetic","lost","hidden","different stop","different type","moved","alert","closed","no reload","stale form"]){
    const {w,s}=await activitySheet();
    try {
      if(variant==="stale form")s.mapAction.textContent="Mark this stop done";
      if(variant!=="no press")await s.press(variant!=="synthetic");
      if(variant==="lost")s.lost=true;
      if(variant==="hidden")w.doc.hidden=true;
      if(variant==="different stop")s.stop="Different chapter";
      if(variant==="different type")s.type="Different type";
      if(variant==="moved")s.move();
      if(variant==="alert")s.alert=true;
      if(variant==="closed")w.h.close();
      if(variant==="no reload"){
        s.stage="Saved";s.notify([]);s.dialog.hidden=true;s.notify([]);
        assert.match(w.out.textContent,/log book/i);
      }
      await s.finish();
      assert.doesNotMatch(w.out.textContent,/now shows an activity/,variant);
      assert.deepEqual(w.actions,["form"],variant);
    } finally {w.h.destroy();}
  }
});

// r37 P0 (R37-1): a busy thread list (429 or 5xx) is not a login problem. One short retry, then the turn goes out.
for(const status of [429,503]) test("a busy thread list is retried and the turn is still sent "+status,async()=>{
  const o={}, w=await world({message:"Here is your next step."},o);
  try {
    o.busy={left:1,status};
    await w.ask("What is my next step?");
    for(let i=0;i<60 && !w.calls.some(c=>c[0].endsWith("/turns"));i++) await new Promise(r=>setTimeout(r,3));
    assert.ok(w.calls.some(c=>c[0].endsWith("/turns")),"turn sent after the retry");
    assert.doesNotMatch(w.out.textContent,/couldn't verify this chat|check your login/i);
  } finally {w.h.destroy();}
});
test("a thread list that stays busy never sends the turn and never blames the login",async()=>{
  const o={}, w=await world({message:"x"},o); 
  try {
    o.busy={left:-1,status:429};
    await w.ask("What is my next step?");
    for(let i=0;i<40;i++) await new Promise(r=>setTimeout(r,3));
    assert.ok(!w.calls.some(c=>c[0].endsWith("/turns")),"no unverified turn");
    assert.doesNotMatch(w.out.textContent,/check your login/i);
    assert.match(w.out.textContent,/busy|try again/i);
  } finally {w.h.destroy();}
});

// 19 Dec (live): the widget spent the API's 30 requests a minute on its own list and profile reads, so a real turn got 429.
const count=(w,re)=>w.calls.filter(c=>re.test(c[0])).length;
const settle=async(w,n)=>{for(let i=0;i<200 && count(w,/\/turns$/)<n;i++) await new Promise(r=>setTimeout(r,3));await new Promise(r=>setTimeout(r,25));};
test("four turns inside one minute use at most 20 requests and every turn is sent",async()=>{
  const w=await world({message:"Here is your next step."},{env:{now:()=>1000,freshMs:5000}});
  try {
    for(let i=1;i<=4;i++){await w.ask("Question number "+i);await settle(w,i);}
    assert.equal(count(w,/\/turns$/),4);
    assert.ok(w.calls.length<=20,"requests: "+w.calls.length);
    assert.ok(count(w,/\/threads$/)<=6,"thread lists: "+count(w,/\/threads$/));
    assert.ok(count(w,/\/profile$/)<=7,"profile reads: "+count(w,/\/profile$/));
  } finally {w.h.destroy();}
});
// 23 Dec (live, signed in): nine quick messages ended in "Lots of questions at once": each one cost four to five requests, the saved details among them although nothing
// had changed in them.
const PROFILE=/\/profile$/, saved={factId:"fact-1",key:"budget",value:"20 lakh",status:"confirmed",source:"chat",readOnly:false};
test("one message that changes no saved detail costs the message, the check of the chat before and after it, and nothing else",async()=>{
  let clock=1000;
  const w=await world({message:"Here is your next step."},{items:[saved],env:{now:()=>clock,freshMs:5000}});
  try {
    await w.ask("Question one");await settle(w,1);
    clock+=8000;const before=w.calls.length;
    await w.ask("Question two");await settle(w,2);
    assert.deepEqual(w.calls.slice(before).map(c=>c[0].split("/vc")[1]),["/threads","/threads/thread-private/turns","/threads"]);
  } finally {w.h.destroy();}
});
test("nine quick messages in one minute are all sent and stay inside both limits of the API",async()=>{
  let clock=1000;
  const w=await world({message:"Here is your next step."},{env:{now:()=>clock,freshMs:5000}});
  try {
    for(let i=1;i<=9;i++){await w.ask("Question number "+i);await settle(w,i);clock+=6500;}
    assert.equal(count(w,/\/turns$/),9);
    // 28 Dec: the handover preview has its own limiter in the API (handover.ts), so it does not use the chat's 30 a minute
    const chatCalls=w.calls.filter(c=>!/\/handover\//.test(c[0])).length;
    assert.ok(chatCalls<=30,"requests: "+chatCalls);
    assert.ok(count(w,/\/(?:threads|profile)$/)<=21,"reads: "+count(w,/\/(?:threads|profile)$/));
    assert.doesNotMatch(w.out.textContent,/Lots of questions|busy right now/);
  } finally {w.h.destroy();}
});
for(const [name,message] of [["asks to save","Here is what I noted:\n- budget: 25 lakh\n\nShould I save this to your profile? Say yes or no."],["says it saved","Saved. Budget: 25 lakh."],
  ["points to the card","It is not saved yet. Press Save on the card to keep it."],["is in Hindi","क्या मैं इसे आपकी प्रोफ़ाइल में सेव कर दूँ? हाँ या नहीं लिखिए।"],["is in Hinglish","Kya main ise aapki profile mein save kar doon? Haan ya nahi likhiye."]])
  test("an answer that "+name+" reads the saved details at once",async()=>{
    const w=await world({message},{env:{now:()=>1000,freshMs:5000}});
    try {
      await w.ask("Question one");await settle(w,1);const before=count(w,PROFILE);
      await w.ask("My budget is 25 lakh");await settle(w,2);
      assert.equal(count(w,PROFILE)-before,1);
    } finally {w.h.destroy();}
  });
test("the open list is read after every message; a closed one is read when the student opens it, and only if a message was sent since",async()=>{
  const o={items:[saved],env:{now:()=>1000,freshMs:0}},w=await world({message:"Here is your next step."},o);
  const list=()=>w.h.host.shadowRoot.find(n=>n.id==="vc-facts"),button=w.h.host.shadowRoot.find(n=>n.tagName==="BUTTON"&&n.getAttribute&&n.getAttribute("aria-controls")==="vc-facts");
  try {
    await w.ask("Question one");await settle(w,1);
    const before=count(w,PROFILE);
    await w.ask("Question two");await settle(w,2);
    assert.equal(count(w,PROFILE),before,"closed: not read");
    o.items=[{...saved,value:"25 lakh"}];
    await button.fire("click");await wait(25);
    assert.equal(count(w,PROFILE),before+1,"opened after a message: read");
    assert.match(list().textContent,/25 lakh/);
    await button.fire("click");await button.fire("click");await wait(25);
    assert.equal(count(w,PROFILE),before+1,"opened again with nothing sent: not read");
    await w.ask("Question three");await settle(w,3);
    assert.equal(count(w,PROFILE),before+2,"open: read after the message");
  } finally {w.h.destroy();}
});
test("a save card on screen is checked after the next message, so an answered one goes",async()=>{
  const o={items:[{...saved,factId:"fact-2",status:"proposed",pendingChange:{candidateId:"cand-1",version:"v-1",value:"20 lakh",proposedAt:"2026-12-23T00:00:00.000Z",threadId:"thread-private"},threadId:"thread-private"}],env:{now:()=>1000,freshMs:0}};
  const w=await world({message:"Here is your next step."},o),root=()=>w.h.host.shadowRoot.textContent;
  try {
    assert.match(root(),/Save to your profile\?/);
    o.items=[{...saved}];
    await w.ask("Which exams come next");await settle(w,1);
    assert.doesNotMatch(root(),/Save to your profile\?/);
  } finally {w.h.destroy();}
});
test("a thread list read inside the freshness window is reused, one outside it is read again",async()=>{
  let clock=1000;
  const w=await world({message:"ok"},{env:{now:()=>clock,freshMs:5000}});
  try {
    await w.ask("First question");await settle(w,1);
    const before=count(w,/\/threads$/);
    await w.ask("Second question");await settle(w,2);
    const reused=count(w,/\/threads$/)-before;
    clock+=20000;
    const mid=count(w,/\/threads$/);
    await w.ask("Third question");await settle(w,3);
    assert.ok(reused<=1,"second turn re-read the list "+reused+" times");
    assert.ok(count(w,/\/threads$/)-mid>=1,"a stale list is read again before the turn");
  } finally {w.h.destroy();}
});
test("after a turn the profile is polled at most twice",async()=>{
  const delays=[],real=global.setTimeout;
  global.setTimeout=(fn,ms,...a)=>{if(ms>=5000&&ms<100000)delays.push(ms);return real(fn,ms,...a);};
  const w=await world({message:"ok"},{env:{profilePollMs:undefined,freshMs:5000}});
  try {await w.ask("Question");await settle(w,1);} finally {global.setTimeout=real;w.h.destroy();}
  assert.ok(delays.length<=2,"poll timers: "+delays.join(","));
  assert.ok(delays.length>=1);
});
test("a 429 on the turn shows a calm busy note, keeps the text, never says check your login",async()=>{
  const w=await world({message:"x"},{turn429:true});
  try {
    await w.ask("Please help me choose");await settle(w,1);
    assert.match(w.out.textContent,/Lots of questions at once/);
    assert.doesNotMatch(w.out.textContent,/check your login|couldn't verify/i);
    assert.equal(w.input.value,"Please help me choose");
  } finally {w.h.destroy();}
});
test("a 429 on the profile read before a turn is busy, not a login problem, and the draft stays",async()=>{
  let clock=1000;const o={env:{now:()=>clock}},w=await world({message:"x"},o);
  try {
    clock+=61000;o.busyProfile={left:-1};
    await w.ask("Please help me choose");
    for(let i=0;i<40;i++) await new Promise(r=>setTimeout(r,3));
    assert.ok(!w.calls.some(c=>c[0].endsWith("/turns")));
    assert.match(w.out.textContent,/Lots of questions at once/);
    assert.doesNotMatch(w.out.textContent,/check your login/i);
    assert.equal(w.input.value,"Please help me choose");
  } finally {w.h.destroy();}
});
for(const [name,seconds,left,reads,expected] of [
  ["recovers",38,1,2,[38000]],["still busy",38,-1,2,[38000]],
  ["upper bound",60,1,2,[60000]],["beyond bound",61,1,1,[]],
  ["short then long",38,2,3,[1000,38000]],["destroyed",38,1,1,[38000]]
]) test("signed startup long Retry-After "+name,async()=>{
  let handle,w;
  const waits=[],timer=global.setTimeout,destroyDuringWait=name==="destroyed";
  const busy={left,status:429,get retryAfter(){return name==="short then long" && this.left===1 ? 1 : seconds;}};
  try {
    global.setTimeout=(fn,ms,...args)=>{
      if([1000,15000,38000,60000,61000].includes(ms)){
        waits.push(ms);
        if(destroyDuringWait)handle.destroy();
        return timer(fn,0,...args);
      }
      return timer(fn,ms,...args);
    };
    w=await world({message:"ok"},{busy,onMount:h=>{handle=h;},destroyDuringWait});
    assert.deepEqual(waits,expected);
    assert.equal(count(w,/\/threads$/),reads);
    assert.equal(count(w,/\/public\//),0);
    assert.equal(count(w,/\/threads\/thread-private$/),left>0 && seconds<=60 && !destroyDuringWait ? 1 : 0);
    assert.doesNotMatch(w.out.textContent,/check your login/i);
    if(left<0 || seconds>60)assert.match(w.out.textContent,/Lots of questions at once/);
  } finally {global.setTimeout=timer;if(handle)handle.destroy();}
});
test("a signed-in start whose first list answers 429 waits as told, stays signed in and then loads",async()=>{
  const w=await world({message:"Here you go."},{busy:{left:3,status:429,retryAfter:1},env:{retryAfterCapMs:5}});
  try {
    assert.equal(count(w,/\/threads$/),4,"initial read, two retries, one more try");
    assert.ok(!w.calls.some(c=>/\/public\//.test(c[0])),"never the anonymous route");
    assert.doesNotMatch(w.out.textContent,/check your login/i);
    await w.ask("What is my next step?");await settle(w,1);
    assert.ok(w.calls.some(c=>/threads\/thread-private\/turns$/.test(c[0])),"turn goes to the owned thread");
  } finally {w.h.destroy();}
});
test("a signed-in start that stays 429 never switches to the anonymous route and shows the busy note",async()=>{
  const w=await world({message:"x"},{busy:{left:-1,status:429,retryAfter:1},env:{retryAfterCapMs:5}});
  try {
    assert.equal(count(w,/\/threads$/),5,"three reads plus at most two more tries");
    assert.ok(!w.calls.some(c=>/\/public\//.test(c[0])));
    assert.match(w.out.textContent,/Lots of questions at once/);
    assert.doesNotMatch(w.out.textContent,/check your login/i);
  } finally {w.h.destroy();}
});

// P0-c review: a 429 on any background read (poll, background refresh) only says wait. It never revokes the chat, the memory or the draft.
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const KEPT=/Question one/, LOGIN=/check your login|couldn't verify/i;
async function polled(o,env){
  o.env={freshMs:0,...env};const w=await world({message:"Here is your answer."},o);
  await w.ask("Question one");await settle(w,1);
  w.input.value="my typed draft";
  return w;
}
for(const [name,flag] of [["profile read of the poll","busyProfile"],["list read of the poll","busy"]]) test("a 429 on the "+name+" keeps the chat, memory and typed text",async()=>{
  const o={}, w=await polled(o,{profilePollMs:[30]});
  try {
    o[flag]=flag==="busy"?{left:-1,status:429,retryAfter:1}:{left:-1};
    await wait(150);
    assert.match(w.out.textContent,KEPT);assert.doesNotMatch(w.out.textContent,LOGIN);
    assert.equal(w.input.value,"my typed draft");
  } finally {w.h.destroy();}
});
test("a 429 on a background refresh keeps the chat, memory and typed text; a later 401 still revokes",async()=>{
  const o={}, w=await polled(o,{profilePollMs:[]});
  try {
    o.busyProfile={left:-1};
    await w.h.refreshProfile();
    assert.match(w.out.textContent,KEPT);assert.doesNotMatch(w.out.textContent,LOGIN);assert.equal(w.input.value,"my typed draft");
    o.busy={left:-1,status:429};o.busyProfile=null;
    await w.h.refreshProfile();
    assert.match(w.out.textContent,KEPT);assert.doesNotMatch(w.out.textContent,LOGIN);assert.equal(w.input.value,"my typed draft");
    o.busy=null;o.profile401=true;
    await w.h.refreshProfile();
    assert.match(w.out.textContent,LOGIN);assert.doesNotMatch(w.out.textContent,KEPT);
  } finally {w.h.destroy();}
});
test("after a 429 turn no list or profile read follows until the API's wait is over",async()=>{
  const w=await world({message:"x"},{turn429:true,env:{freshMs:0,profilePollMs:[30]}});
  try {
    await w.ask("Please help me choose");await settle(w,1);await wait(100);
    const at=w.calls.findIndex(c=>/\/turns$/.test(c[0]));
    assert.ok(at>=0);
    assert.deepEqual(w.calls.slice(at+1).map(c=>c[0]),[],"no read after the 429 turn");
  } finally {w.h.destroy();}
});
test("a list read inside the freshness window cannot stand in for ownership before the first turn",async()=>{
  const w=await world({message:"x"},{env:{now:()=>1000,freshMs:5000}});
  try {
    const before=count(w,/\/threads$/);
    await w.ask("Question one");await settle(w,1);
    assert.ok(count(w,/\/threads$/)>before,"the first turn read the list again");
  } finally {w.h.destroy();}
});
test("four turns 15 s apart, with the follow-up polls firing, stay under the API's 30 requests in any 60 s and each poll costs at most 2",async()=>{
  let clock=1000;
  const w=await world({message:"Here is your next step."},{env:{now:()=>clock,freshMs:5000,profilePollMs:[40]}});
  try {
    for(let i=1;i<=4;i++){
      await w.ask("Question number "+i);await settle(w,i);
      const seen=w.calls.length;
      clock+=6000;                  // the 6 s poll fires on its timer, after the clock moved
      for(let k=0;k<200 && w.calls.length<seen+2;k++) await wait(5);
      await wait(20);               // the 20 s poll never fires: the next turn (15 s later) clears it
      clock+=9000;
    }
    assert.equal(count(w,/\/turns$/),4);
    const polls=w.calls.filter(c=>/\/(?:threads|profile)$/.test(c[0]) && [6000,21000,36000,51000].includes(c[2]-1000));
    assert.ok(polls.length<=8,"poll reads "+polls.length);
    const t=w.calls.map(c=>c[2]);let worst=0;
    for(const a of t){worst=Math.max(worst,t.filter(b=>b>=a&&b<a+60000).length);}
    assert.ok(worst<30,"requests in the worst 60 s window: "+worst+" "+w.calls.map(c=>(c[2]-1000)/1000+c[0].split("/vc")[1]).join(" "));
  } finally {w.h.destroy();}
});

// P0-c round 2: opening a past chat or starting a new one runs an owner check. A 429 list there is busy, not a login problem.
for(const [name,act] of [["opening a past chat",w=>w.h.selectThread("thread-private")],["starting a new chat",w=>w.h.newThread()]]) {
  test(name+" while the thread list answers 429 keeps the session and says busy",async()=>{
    const o={}, w=await polled(o,{profilePollMs:[]});
    try {
      o.busy={left:-1,status:429};
      assert.equal(await act(w),false);
      assert.match(w.out.textContent,KEPT);
      assert.match(w.out.textContent,/Lots of questions at once/);
      assert.doesNotMatch(w.out.textContent,LOGIN);
      assert.equal(w.input.value,"my typed draft");
    } finally {w.h.destroy();}
  });
  test(name+" while the thread list answers 401 still revokes",async()=>{
    const o={}, w=await polled(o,{profilePollMs:[]});
    try {
      o.busy={left:-1,status:401};
      assert.equal(await act(w),false);
      assert.match(w.out.textContent,LOGIN);
      assert.doesNotMatch(w.out.textContent,KEPT);
    } finally {w.h.destroy();}
  });
}
