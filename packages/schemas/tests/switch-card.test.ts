import { test } from "node:test";
import assert from "node:assert/strict";
import { A2UI_BASIC_CATALOG_V09, AnonymousTurnResponseSchema, TurnResponseSchema, UiSurfaceSchema } from "../src/index.js";

const base = { state:"ok", claims:[], sources:[] };
const signed = { ...base, profileFactsUsed:[] };
const destinations = [
  "vy_shortlist", "vy_journey", "vy_applications", "vy_scholarships", "vy_search", "vy_dashboard",
  "pl_assessments", "pl_activities", "pl_subjects", "pl_matches", "pl_dashboard",
];

function surface(destination: unknown = "vy_shortlist", id = "vc_switch") {
  const components: Record<string, unknown>[] = [
    {id:"root",component:"Card",child:"actions"},
    {id:"actions",component:"Column",children:["ack","go"]},
    {id:"ack",component:"CheckBox",label:"I want to switch to Vidysea.",value:false},
    {id:"go",component:"Button",child:"caption",variant:"primary",action:{event:{name:"vc_switch",context:{destination}}}},
    {id:"caption",component:"Text",text:"Continue to Vidysea"},
  ];
  return [
    {version:"v0.9",createSurface:{surfaceId:id,catalogId:A2UI_BASIC_CATALOG_V09}},
    {version:"v0.9",updateComponents:{surfaceId:id,components}},
  ] as const;
}

test("T-055.9 switch cards belong only to signed turns with a known destination", () => {
  for (const dest of destinations) {
    const ui=surface(dest);
    assert.deepEqual(UiSurfaceSchema.parse(ui),ui);
    assert.equal(TurnResponseSchema.safeParse({...signed,ui}).success,true);
    assert.equal(AnonymousTurnResponseSchema.safeParse({...base,ui}).success,false);
  }
  for (const dest of [null,"","vy_unknown","https://example.org",false,{},["pl_activities"]]) {
    assert.equal(UiSurfaceSchema.safeParse(surface(dest)).success,false);
  }
});

test("T-055.9 switch consent is visible, unchecked and paired with exactly one typed action", () => {
  for (const alter of [
    (c:Record<string, unknown>[])=>{ c[2]!.value=true; },
    (c:Record<string, unknown>[])=>{ c[2]!.hidden=true; },
    (c:Record<string, unknown>[])=>{ c[1]!.children=["go","ack"]; },
    (c:Record<string, unknown>[])=>{ c[3]!.child="ack"; },
    (c:Record<string, unknown>[])=>{ c[3]!.action={event:{name:"vc_switch",context:{destination:"vy_search",url:"https://example.org"}}}; },
    (c:Record<string, unknown>[])=>{ c[3]!.action={event:{name:"vc_open",context:{url:"https://example.org"}}}; },
    (c:Record<string, unknown>[])=>{ c.push({id:"extra",component:"Text",text:"extra"}); },
    (c:Record<string, unknown>[])=>{ c.reverse(); },
    (c:Record<string, unknown>[])=>{ c.splice(2,1); },
  ]) {
    const ui=surface(); alter(ui[1].updateComponents.components);
    assert.equal(UiSurfaceSchema.safeParse(ui).success,false);
  }
  assert.equal(UiSurfaceSchema.safeParse(surface("vy_shortlist","vc_tools")).success,false);
  const reserved=surface();
  reserved[1].updateComponents.components.splice(0,5,{id:"root",component:"Text",text:"Ordinary text"});
  assert.equal(UiSurfaceSchema.safeParse(reserved).success,false);
});

test("T-055.9 switch captions and labels are bounded plain text",()=>{
  for (const [index,key,max] of [[2,"label",140],[4,"text",60]] as const) {
    for(const value of [" ", "https://example.org", "www.example.org", "Visit example.org", "<a>click</a>", "click\nnow", "x".repeat(max+1)]) {
      const ui=surface();
      ui[1].updateComponents.components[index]![key]=value;
      assert.equal(UiSurfaceSchema.safeParse(ui).success,false,key);
    }
    const ui=surface();
    ui[1].updateComponents.components[index]![key]="x".repeat(max);
    assert.equal(UiSurfaceSchema.safeParse(ui).success,true);
  }
});

test("T-055.9 shortlist checks can only read a visible signed-in panel",()=>{
  for (const liveRecord of ["activity","shortlist","linked","assessment","preference"]) {
    assert.equal(TurnResponseSchema.safeParse({...signed,liveRecord}).success,true);
    assert.equal(AnonymousTurnResponseSchema.safeParse({...base,liveRecord}).success,false);
  }
  assert.equal(TurnResponseSchema.safeParse({...signed,liveRecord:"other"}).success,false);
  assert.equal(TurnResponseSchema.safeParse({...signed,shortlistCheck:"visible"}).success,true);
  assert.equal(AnonymousTurnResponseSchema.safeParse({...base,shortlistCheck:"visible"}).success,false);
  for (const shortlistCheck of ["save","submit","open",true,null,{page:"visible"}]) {
    assert.equal(TurnResponseSchema.safeParse({...signed,shortlistCheck}).success,false);
  }
});

test("T-055.9 activity checks are closed and signed only",()=>{
  for(const activityCheck of ["next","form","log"]) {
    assert.equal(TurnResponseSchema.safeParse({...signed,activityCheck}).success,true);
    assert.equal(AnonymousTurnResponseSchema.safeParse({...base,activityCheck}).success,false);
  }
  for(const activityCheck of [null,"save","submit",{},["form"],false]) {
    assert.equal(TurnResponseSchema.safeParse({...signed,activityCheck}).success,false);
  }
});
