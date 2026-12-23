import { getChatThread, readStudentMemoryRevision, recentProfileFactWindow, type ProfileFactDoc, type SiteSubject, type tenantScopedDb } from "@vc/db";
import { listedDetailGroup, redactPii } from "@vc/schemas";

type Db = ReturnType<typeof tenantScopedDb>;
const labels = {
  career_goal: "career goal", intended_major: "subject", hobby: "hobby",
  intended_degree: "degree", target_country: "target country",
} as const;
type Key = keyof typeof labels;
type Owner = SiteSubject & { db: Db };
const maxAge = 365 * 86400000;
type Candidate = { owner: Owner; row: ProfileFactDoc; timestamp: number };

async function sourceAllowed({owner, row, timestamp}: Candidate, at: number) {
  return at >= timestamp && at - timestamp < maxAge && !!row.threadId &&
    (await getChatThread(owner.db,{studentId:owner.studentId,threadId:row.threadId}))?.textStored === true;
}

/** Only the direct, closed, owner request can call this VC read. No partner text, quote,
 * previous value, pending change or identifier becomes graph/model input or durable history. */
export async function linkedPreferences(
  keys: readonly Key[], local: Owner, partner: Owner, cap: number, now: number,
  eligible: (key: string) => boolean,
  knownNames: string[],
) {
  const revision = await readStudentMemoryRevision(partner.db, partner.studentId, new Date(now));
  const windows = await Promise.all([local,partner].map(async owner => {
    const {active, latest, full} = await recentProfileFactWindow(owner.db,owner.studentId,now);
    const allowed = active.filter(row => eligible(row.key)).slice(0,cap)
      .filter(row => row.source === "chat" && row.status === "confirmed" && row.studentId === owner.studentId);
    return {owner, latest, full, allowed};
  }));
  const used: Candidate[] = [];
  const lines: string[] = [];
  const readable = (value: string) => /^[\p{L}\p{M}][\p{L}\p{M} &+()'-]{0,79}$/u.test(value) && redactPii(value,{knownNames}).text === value;
  const saidOn = (chosen: Candidate, latest: number) =>
    `(confirmed on ${chosen.owner.tenantId === "pathlynks-preprod" ? "PathLynks" : "Vidysea"}, ${new Date(latest).toISOString().slice(0,10)}).`;
  for (const key of keys.slice(0,cap)) {
    // Rank decisions before values. A full page cannot prove the absence of a
    // decision for this key. An invalid clock on either site also fails closed.
    const latest = Math.max(...windows.map(w => w.latest.get(key) ?? (w.full ? NaN : -Infinity)));
    const winners = windows.filter(w => w.latest.get(key) === latest);
    const current = winners.flatMap(({owner,allowed}) =>
      allowed.filter(row => row.key === key).map(row => ({owner,row,timestamp:latest})));
    const chosen = current[0];
    const label = labels[key];
    const unavailable = `I couldn't verify a current ${label}.`;
    // 23 Dec: a student can have several hobbies on one site. They are told together; one that cannot be shown is left out.
    if (listedDetailGroup(key) !== undefined && winners.length === 1 && current.length > 1) {
      const allowed = await Promise.all(current.map(async c => readable(c.row.value.trim()) && await sourceAllowed(c, now)));
      const shown = current.filter((_, i) => allowed[i]), names = [...new Set(shown.map(c => c.row.value.trim()))];
      if (names.length > 1) {
        used.push(...shown);
        lines.push(`Your hobbies are ${names.slice(0,-1).join(", ")} and ${names.at(-1)} ${saidOn(shown[0]!, latest)}`);
      } else if (names.length === 1) {
        used.push(...shown);
        lines.push(`Your ${label} is ${names[0]} ${saidOn(shown[0]!, latest)}`);
      } else lines.push(unavailable);
      continue;
    }
    // Invalid, ambiguous or expired latest observations must never revive an older answer.
    if (!chosen || current.length !== winners.length || !(await Promise.all(current.map(c => sourceAllowed(c, now)))).every(Boolean)) {
      lines.push(unavailable);
      continue;
    }
    if (current.some(c => c.row.value !== chosen.row.value)) {
      used.push(...current);
      lines.push(`Your portals have different ${label} preferences from the same time. Which is current?`);
      continue;
    }
    const value = chosen.row.value.trim();
    if (!readable(value)) {
      lines.push(unavailable);
      continue;
    }
    used.push(chosen);
    lines.push(`Your ${label} is ${value} ${saidOn(chosen, latest)}`);
  }
  return {
    message: lines.join(" "),
    // Local revision, both policies, pairing, thread consent and fences are checked
    // by chat publication. Partner decisions and source-thread withdrawal are separate.
    async current(at: number) {
      if (!(await Promise.all(used.map(c => sourceAllowed(c, at)))).every(Boolean)) return false;
      return revision === await readStudentMemoryRevision(partner.db, partner.studentId, new Date(at));
    },
  };
}
