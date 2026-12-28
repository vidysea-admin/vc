import { HandoverInbox } from "./_components/HandoverInbox";

export const dynamic = "force-dynamic";

/** handover (28 Dec): counsellor inbox for students who asked for a person. Needs a counsellor token; see HandoverInbox. */
export default function HandoverPage() {
  return (
    <main className="shell">
      <header className="head"><h1>Student requests for a counsellor</h1></header>
      <HandoverInbox />
    </main>
  );
}
