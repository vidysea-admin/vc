import { LINKED_FACTS_DEADLINE_MS, type LinkedSiteFact } from "@vc/engine";
import type { SiteSubject } from "@vc/db";
import type { ChatPersonDeps } from "./chat.js";
import type { PartnerProfileReader } from "./partners.js";

const VID = "vidysea-dev";
const PL = "pathlynks-preprod";
// Both partner profile readers accept this exact signed student subject format.
const TEST_SUBJECT = /^preprod\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const plKeys = new Map([["assessment_status", "PathLynks assessment status"], ["saved_careers", "PathLynks saved careers"]]);
const vidKeys = new Map([["shortlist", "Vidysea shortlisted programmes"], ["journey_plans", "Vidysea journey maps"]]);

/**
 * T-077. A verified student JWT identifies only one account. For a single synthetic
 * pair the operator can attest to both exact test subjects. No legacy demo IDs,
 * database matches, token extras, profile fields or first-available runtime pairing.
 */
export function devPairingFromEnv(
  env: Record<string, string | undefined>,
  readers: ReadonlyMap<string, PartnerProfileReader>,
): ChatPersonDeps | undefined {
  const vid = env.VC_TEST_VIDYSEA_DEV_SUBJECT;
  const pl = env.VC_TEST_PATHLYNKS_PREPROD_SUBJECT;
  if (env.VC_TEST_PAIRING_CONFIRMED_SAME_PERSON !== "1" || !vid || !pl || !TEST_SUBJECT.test(vid) || !TEST_SUBJECT.test(pl)) return undefined;
  const acceptsSubject = (site: SiteSubject) =>
    (site.tenantId === VID && site.studentId === vid) || (site.tenantId === PL && site.studentId === pl);

  return {
    vidyseaTenantId: VID, pathlynksTenantId: PL, acceptsSubject,
    pairing: {
      getPathlynksPairing: async id => ({ ok: true, rows: id === vid ? [{ pathlynksStudentId: pl }] : [] }),
      getVidyseaPairing: async id => ({ ok: true, rows: id === pl ? [{ vidyseaUserId: vid }] : [] }),
    },
    async readLinkedProfile(site) {
      if (!acceptsSubject(site)) return [];
      const reader = readers.get(site.tenantId);
      if (!reader || reader.tenantId !== site.tenantId) return [];
      const source = site.tenantId === PL ? "pathlynks" : "vidysea";
      const keys = source === "pathlynks" ? plKeys : vidKeys;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const facts = await Promise.race([
          reader.facts(site.studentId),
          new Promise<never[]>((resolve) => { timer = setTimeout(() => resolve([]), LINKED_FACTS_DEADLINE_MS); }),
        ]);
        const out: LinkedSiteFact[] = [];
        for (const [key, label] of keys) {
          const fact = facts.find(f => f.source === source && f.key === key);
          if (fact?.value) out.push({ key: label, value: fact.value.slice(0, 900), source });
        }
        return out;
      } catch { return []; }
      finally { if (timer) clearTimeout(timer); }
    },
  };
}
