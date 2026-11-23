// Checker B, cycle 1: differential probe. OLD tree (9e86240f) vs NEW tree (7c8b8f53 or a mutant copy). Reads nothing but the two graph.ts modules; no network, no model, no real data.
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";

const [oldRoot, newRoot, outFile] = process.argv.slice(2);
const load = async (r: string) => (await import(pathToFileURL(`${r}/packages/engine/src/student/graph.ts`).href)) as any;
const OLD = await load(oldRoot);
const NEW = await load(newRoot);

const cp = (n: number) => String.fromCodePoint(n);
const ZWJ = cp(0x200d), ZWNJ = cp(0x200c);
const devWords = ["है", "हैं", "सही", "लिए", "आपके", "मेरा", "होता", "ही चाहिए", "चुनिए", "लीजिए", "सलाह", "सबसे अच्छा", "लेना चाहिए", "के लिए सही", "सही है", "क्ष", "कष"];
const latinWords = ["Nursing", "best", "you should", "I recommend", "is", "pays", "Germany has", "sahi hai", "liye", "right for you", "Law"];
// neighbours: edge code points of the Devanagari block (U+0900 and U+097F are inside; U+08FF and U+0980 are just outside), a mark, danda, digits, Latin, space, joiners, other format chars
const neigh = [0x08ff, 0x0900, 0x0901, 0x0903, 0x093c, 0x094d, 0x0950, 0x0964, 0x0966, 0x097f, 0x0980, 0x0981, 0x0985, 0x0041, 0x0061, 0x0020, 0x00a0, 0x200c, 0x200d, 0x200b, 0x00ad, 0x200e, 0x2060, 0xfeff, 0x0009, 0x000a, 0x0000, 0x2028, 0x0400, 0x03b1].map(cp);

const strings = new Set<string>(["", " ", "\n", "\t", "ही चाहिए", "है", ZWJ, ZWNJ, ZWJ + ZWNJ, "क" + ZWJ + "ष", "क" + ZWNJ + "ष", "A" + ZWJ + "B", "क" + ZWJ + "B", "A" + ZWJ + "क", "क" + ZWJ, ZWJ + "क", cp(0x0900) + ZWJ + "क", cp(0x097f) + ZWNJ + "क", cp(0x0980) + ZWJ + "क", "क" + ZWJ + cp(0x0980), cp(0x0980) + ZWNJ + cp(0x0980), "क" + ZWJ + ZWJ + "ष", "क" + ZWJ + ZWNJ + "ष", " क" + ZWJ + "ष ", "क" + ZWJ + "ष\n", "Nursing " + "क" + ZWJ + "ष", "क" + ZWJ + "ष Nursing", "ह" + ZWJ + "ै", "स" + ZWNJ + "ही", "ही" + ZWNJ + " चाहिए", "ही चा" + ZWJ + "हिए"]);
for (const w of [...devWords, ...latinWords]) {
  strings.add(w);
  for (const n of neigh) { strings.add(n + w); strings.add(w + n); strings.add(n + w + n); strings.add("Nursing " + n + w); strings.add(w + n + " Nursing"); }
  strings.add("Nursing " + w); strings.add(w + " Nursing"); strings.add("Nursing" + w); strings.add(w + "Nursing");
  strings.add("  " + w + "  "); strings.add(w + "\n"); strings.add("\t" + w);
}
// every single code point in the neighbourhood of the block and a few joiner sandwiches: class membership is the whole point
for (let c = 0x08f0; c <= 0x0990; c++) {
  const ch = cp(c);
  strings.add("है" + ch); strings.add(ch + "है"); strings.add(ch + "ही चाहिए"); strings.add("क" + ZWJ + ch); strings.add(ch + ZWNJ + "क"); strings.add(ch + ZWJ + ch);
}
const corpus = [...strings];

const mem = (value = "biology") => ({ messages: [], facts: [{ key: "interest", value, source: "stated" }] });
const sinks: Record<string, (G: any, s: string) => unknown> = {
  qStart: (G, s) => G.exploreQuestionReason(`${s} aap kyun chahte hain?`, ""),
  qMid: (G, s) => G.exploreQuestionReason(`Aap kyun ${s} chunte hain?`, ""),
  qEnd: (G, s) => G.exploreQuestionReason(`What draws you to ${s}?`, ""),
  qOnly: (G, s) => G.exploreQuestionReason(s, ""),
  name: (G, s) => G.vetExploreDraft({ move: "ask_why", question: "What draws you to this kind of course?", options: [{ name: s }, { name: "Biology" }, { name: "Law" }], askedFactKeys: [] }, { text: "which one, A or B?", memory: { messages: [], facts: [] }, namesOption: true, replyLang: "en" }),
  reason: (G, s) => G.vetExploreDraft({ move: "ask_why", question: "What draws you to this kind of course?", options: [{ name: "Biology", reason: s, reasonFactKey: "interest" }, { name: "Law" }, { name: "History" }], askedFactKeys: [] }, { text: "which one, A or B?", memory: mem(), namesOption: true, replyLang: "en" }),
  factValue: (G, s) => G.vetExploreDraft({ move: "ask_why", question: "What draws you to this kind of course?", options: [{ name: "Biology", reasonFactKey: "interest" }, { name: "Law" }, { name: "History" }], askedFactKeys: [] }, { text: "which one, A or B?", memory: mem(s), namesOption: true, replyLang: "en" }),
};

const j = (x: unknown) => JSON.stringify(x);
const esc = (s: string) => [...s].map((c) => (c.codePointAt(0)! < 0x80 && c.codePointAt(0)! > 0x1f ? c : "\\u{" + c.codePointAt(0)!.toString(16) + "}")).join("");
const mismatches: { sink: string; input: string; old: string; neu: string }[] = [];
const dist: Record<string, Record<string, number>> = {};
for (const [sink, fn] of Object.entries(sinks)) {
  dist[sink] = {};
  for (const s of corpus) {
    let o: string, n: string;
    try { o = j(fn(OLD, s)); } catch (e) { o = "THROW " + String(e).slice(0, 80); }
    try { n = j(fn(NEW, s)); } catch (e) { n = "THROW " + String(e).slice(0, 80); }
    const key = o.replace(/"reason":"[^"]*"/g, '"reason":"<line>"').slice(0, 70);
    dist[sink][key] = (dist[sink][key] ?? 0) + 1;
    if (o !== n) mismatches.push({ sink, input: esc(s), old: o.slice(0, 200), neu: n.slice(0, 200) });
  }
}

// named anchors: what the hidden-character test does at the edges, old vs new, against the behaviour the old code had (the repair must keep it)
const anchors: { label: string; s: string; expectHidden: boolean }[] = [
  { label: "ZWJ between two Devanagari letters is NOT hidden", s: "आप क" + ZWJ + "ष चुनेंगे क्यों?", expectHidden: false },
  { label: "ZWNJ between two Devanagari letters is NOT hidden", s: "आप स" + ZWNJ + "ही रास्ता क्यों चुनेंगे?", expectHidden: false },
  { label: "ZWJ between Latin letters IS hidden", s: "What dra" + ZWJ + "ws you to law?", expectHidden: true },
  { label: "ZWNJ between Latin letters IS hidden", s: "What dra" + ZWNJ + "ws you to law?", expectHidden: true },
  { label: "ZWJ between Latin and Devanagari IS hidden", s: "What draws you to law" + ZWJ + "क?", expectHidden: true },
  { label: "ZWJ between Devanagari and U+0980 IS hidden (0980 is outside the block)", s: "आप क" + ZWJ + cp(0x0980) + " चुनेंगे क्यों?", expectHidden: true },
  { label: "ZWJ between U+0980 and Devanagari IS hidden", s: "आप " + cp(0x0980) + ZWJ + "क चुनेंगे क्यों?", expectHidden: true },
  { label: "ZWJ between U+0900 and Devanagari is NOT hidden (0900 is inside)", s: "आप " + cp(0x0900) + ZWJ + "क चुनेंगे क्यों?", expectHidden: false },
  { label: "ZWNJ between Devanagari and U+097F is NOT hidden (097F is inside)", s: "आप क" + ZWNJ + cp(0x097f) + " चुनेंगे क्यों?", expectHidden: false },
  { label: "ZWNJ between U+097F and U+0980 IS hidden", s: "आप " + cp(0x097f) + ZWNJ + cp(0x0980) + " चुनेंगे क्यों?", expectHidden: true },
  { label: "trailing newline is trimmed, not hidden", s: "What draws you to law?\n", expectHidden: false },
  { label: "empty string: nothing hidden", s: "", expectHidden: false },
];
const anchorOut = anchors.map((a) => {
  const o = sinks.qOnly(OLD, a.s) as any; const n = sinks.qOnly(NEW, a.s) as any;
  const hiddenOld = o === "hidden_characters", hiddenNew = n === "hidden_characters";
  return { label: a.label, old: j(o), neu: j(n), hiddenOld, hiddenNew, expectHidden: a.expectHidden, ok: hiddenOld === a.expectHidden && hiddenNew === a.expectHidden };
});
// verb and steer anchors through the name and fact-value sinks
const nameAnchors = [
  { label: "name: Devanagari copula है alone", s: "है" },
  { label: "name: U+0980 then है (0980 outside the block, copula still matches)", s: cp(0x0980) + "है" },
  { label: "name: है then U+0980", s: "है" + cp(0x0980) },
  { label: "name: U+097F then है (inside the block)", s: cp(0x097f) + "है" },
  { label: "name: U+0900 then है (inside the block)", s: cp(0x0900) + "है" },
  { label: "name: Hindi नर्सिंग (no verb)", s: "नर्सिंग" },
  { label: "name: mixed Latin and Devanagari, Nursing है", s: "Nursing है" },
  { label: "name: empty", s: "" },
  { label: "fact value: ही चाहिए at the start (steer, lookbehind at string start)", s: "ही चाहिए" },
  { label: "fact value: कही चाहिए (a letter before ही, lookbehind blocks the steer)", s: "कही चाहिए" },
  { label: "fact value: U+0980 then ही चाहिए (lookbehind sees 0980, outside the block, steer matches)", s: cp(0x0980) + "ही चाहिए" },
  { label: "fact value: U+097F then ही चाहिए (inside the block, steer blocked)", s: cp(0x097f) + "ही चाहिए" },
];
const nameOut = nameAnchors.map((a) => { const o = j(sinks.name(OLD, a.s)), n = j(sinks.name(NEW, a.s)); const f = j(sinks.factValue(OLD, a.s)), g = j(sinks.factValue(NEW, a.s)); return { label: a.label, nameOld: o.slice(0, 140), nameNew: n.slice(0, 140), factOld: f.slice(0, 160), factNew: g.slice(0, 160), same: o === n && f === g }; });

const summary = { oldRoot, newRoot, corpus: corpus.length, sinks: Object.keys(sinks), comparisons: corpus.length * Object.keys(sinks).length, mismatches: mismatches.length, firstMismatches: mismatches.slice(0, 12), anchorsAllOk: anchorOut.every((a) => a.ok), anchors: anchorOut, nameAnchors: nameOut, nameAnchorsAllSame: nameOut.every((a) => a.same), distribution: dist };
writeFileSync(outFile, JSON.stringify(summary, null, 1));
console.log(`corpus=${summary.corpus} comparisons=${summary.comparisons} mismatches=${summary.mismatches} anchorsAllOk=${summary.anchorsAllOk} nameAnchorsAllSame=${summary.nameAnchorsAllSame}`);
for (const a of anchorOut) console.log(`${a.ok ? "ok  " : "BAD "} ${a.label} :: old=${a.old.slice(0, 40)} new=${a.neu.slice(0, 40)}`);
for (const a of nameOut) console.log(`${a.same ? "same" : "DIFF"} ${a.label} :: name old=${a.nameOld.slice(0, 70)} | new=${a.nameNew.slice(0, 70)} || fact old=${a.factOld.slice(0, 90)}`);
for (const m of mismatches.slice(0, 5)) console.log("MISMATCH", JSON.stringify(m));
process.exit(mismatches.length === 0 && summary.anchorsAllOk ? 0 : 3);
