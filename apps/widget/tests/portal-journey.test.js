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
  const switches=[],assigns=[],actions=[],calls=[],tab=o.tab||new Map(),dialogs=[];
  const doc={body:new Node("body"),documentElement:new Node("html"),createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),createTextNode:t=>elt("text",t)};
  const win={crypto:require("node:crypto").webcrypto,innerWidth:1280,innerHeight:800,addEventListener(){},removeEventListener(){},
    location:{origin:o.origin||PL,pathname:o.path||path,assign:url=>assigns.push(url)},sessionStorage:{getItem:k=>tab.get(k)??null,setItem:(k,v)=>tab.set(k,v),removeItem:k=>tab.delete(k)}};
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
    calls.push([url,init.body]);
    if(url.endsWith("/turns") && o.replaceAfterSend)o.replaced=true;
    if(url.endsWith("/turns") && o.change){
      if (o.change==="label") {label=elt("span","You are here");label.parentNode=card;}
      if (o.change==="head") head=elt("h3",head.textContent);
      if (o.change==="title") head.textContent="Different Chapter";
      if (o.change==="action") form=Object.assign(elt("button","Log what you did"),{type:"button",click:form.click});
      if (o.change==="hidden") head.hidden=true;
      if (o.change==="background") doc.hidden=true;
    }
    if(url.endsWith("/threads") && o.busy && o.busy.left!==0){if(o.busy.left>0)o.busy.left--;return {ok:false,status:o.busy.status||429,headers:{get(){return null;}},json:async()=>({error:"rate_limited"})};}
    const body=url.endsWith("/profile")?{memory:{items:[]}}:url.endsWith("/threads")?{threads:[{threadId:o.lost?"else":id}]}:
      url.endsWith("/turns")?{state:"ok",claims:[],sources:[],...response}:{threadId:id,turns:o.history||[]};
    return {ok:true,status:200,headers:{get(){return null;}},json:async()=>body};
  };
  const h=W.mount({ok:true,mode:"proxy",turnUrl:base+"/threads",authenticated:{basePath:base},title:"VC",color:"#1f5fbf",voice:false},doc,fetcher,{win,profilePollMs:[],nudgeMs:[0,0],listRetryMs:[1,1]});
  await h.ready; h.open();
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
  return {h,ask,ack,go,input,out,host,tab,assigns,actions,switches,calls,win,offer,doc};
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
  for(const [reply,text,origin] of [[handoff(true,"vy_search"),"i want btech from germany",VY],[handoff(true,"vy_search"),"my friend wants btech in germany"],
    [handoff(true,"vy_search"),"their son wants masters in canada"],[handoff(true,"vy_search"),"my mom wants a masters in canada"],[handoff(true,"vy_search"),"Rahul's btech in germany"],
    [handoff(true,"vy_search"),"mere bhai ko germany mein btech karna hai"],[handoff(true),"Open Rahul's Vidysea shortlist"],[handoff(true,"vy_journey"),"i want btech from germany"],[handoff(true),"i want btech from germany"]]){
    const w=await world(reply,{origin});await w.ask(text);assert.equal(!!w.ack(),false,text);w.h.destroy();
  }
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
