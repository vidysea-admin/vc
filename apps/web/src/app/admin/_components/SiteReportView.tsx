"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { FeatureItem, ReportMetric, SiteReport, TestStudentMark } from "../_lib/types";
import { ErrorBanner, PageHeading } from "./ui";

/** 28 Dec (feature 26): one site, one month. Every figure is a count or a fixed key: no student words, ids or keys are ever shown. */
export interface SiteReportViewProps {
  siteName: string;
  month: string;
  report: SiteReport | null;
  features: FeatureItem[];
  students: TestStudentMark[];
  canWrite: boolean;
  error: string | null;
  loading: boolean;
  busy: boolean;
  notice: string | null;
  onMonth: (month: string) => void;
  onMark: (studentId: string) => Promise<void>;
  onUnmark: (keyPrefix: string) => Promise<void>;
}

const TOPIC_LABEL: Record<string, string> = {
  careers: "Careers", assessment: "Assessment", shortlist: "Shortlist and saved items", applications: "Applications and progress",
  visa_and_money: "Visa, scholarships and money", profile: "Profile", planning: "Plans and goals", navigation: "Finding a page on the site",
  explore: "Choosing between options", data_requests: "Data export or erasure", general_questions: "General questions",
};
const humanize = (key: string): string => key.replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
const STATE_LABEL = { on: "On", off: "Off", not_controllable: "Not controllable here" } as const;

/** The text of one figure: the number when recorded, "Not recorded" otherwise (never 0 for a missing figure). */
function show(m: ReportMetric, fmt: (n: number) => string = n => n.toLocaleString("en-US")): string {
  return m.value === null ? "Not recorded" : fmt(m.value);
}

function Figure({ label, testId, m, fmt }: { label: string; testId: string; m: ReportMetric; fmt?: (n: number) => string }) {
  return (
    <div className="adm-tile">
      <div className="adm-tile-label">{label}</div>
      <div className="adm-tile-value">
        <span data-testid={testId}>{show(m, fmt)}</span>
      </div>
      {m.reason ? <div className="adm-muted">{m.value === null ? m.reason.replace(/^not recorded:\s*/i, "") : `Partly counted: ${m.reason}`}</div> : null}
    </div>
  );
}

const pct = (n: number) => `${(Math.round(n * 1000) / 10).toString()}%`;
const secs = (ms: number) => `${(Math.round(ms / 100) / 10).toString()} s`;
const usd = (n: number) => `$${n.toFixed(2)}`;

export function SiteReportView({ siteName, month, report, features, students, canWrite, error, loading, busy, notice, onMonth, onMark, onUnmark }: SiteReportViewProps) {
  const [studentId, setStudentId] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const id = studentId.trim();
    if (!id || busy) return;
    setStudentId("");
    void onMark(id);
  };
  return (
    <div>
      <p>
        <Link href="/admin/sites">Back to sites</Link>
      </p>
      <PageHeading title={`Usage report: ${siteName}`} />
      <ErrorBanner error={error} />
      <form className="adm-filters" onSubmit={e => e.preventDefault()}>
        <label className="adm-field">
          <span>Month</span>
          <input type="month" value={month} onChange={e => e.target.value && onMonth(e.target.value)} data-testid="report-month" />
        </label>
      </form>
      <p className="adm-note">Months run from midnight to midnight India time. These are counts only: no student words, names or ids are shown. Test accounts are left out of every figure.</p>

      {loading ? <p className="adm-note" role="status">Loading...</p> : null}
      {!loading && !report && !error ? <p className="adm-note">There is no report to show.</p> : null}

      {report ? (
        <>
          <section className="adm-tiles" aria-label="Use of the chat">
            <Figure label="Conversations" testId="rep-conversations" m={report.conversations} />
            <Figure label="Messages" testId="rep-messages" m={report.messages} />
            <Figure label="Guest" testId="rep-guest" m={report.modes.guest} />
            <Figure label="Signed in" testId="rep-signedin" m={report.modes.signedIn} />
            <Figure label="Voice sessions" testId="rep-voice" m={report.modes.voice} />
            <Figure label="Turns with no answer or a failure" testId="rep-noanswer" m={report.noAnswerShare} fmt={pct} />
            <Figure label="Usual answer time (median)" testId="rep-p50" m={report.answerTimeMs.p50} fmt={secs} />
            <Figure label="Slow answer time (90 in 100 are faster)" testId="rep-p90" m={report.answerTimeMs.p90} fmt={secs} />
            <Figure label="Model cost" testId="rep-cost" m={report.costUsd} fmt={usd} />
            <Figure label="Handed over to University Finder" testId="rep-finder" m={report.handovers.finder} />
            <Figure label="Handed over to a human counsellor" testId="rep-counsellor" m={report.handovers.counsellor} />
            <Figure label="Turns from test accounts" testId="rep-test" m={report.testTurns} />
          </section>

          <section className="adm-card" aria-label="Student records">
            <h2>Student records on signed-in turns</h2>
            <div className="adm-tiles">
              <Figure label="Turns that needed the record" testId="rep-rec-needed" m={report.profileRecords.needed} />
              <Figure label="Record arrived" testId="rep-rec-arrived" m={report.profileRecords.arrived} />
              <Figure label="Record missing" testId="rep-rec-missing" m={report.profileRecords.missing} />
            </div>
          </section>

          <section className="adm-card" aria-label="Topics">
            <h2>What students ask about</h2>
            {report.topics.items === null ? (
              <p className="adm-note" data-testid="topics-empty">No topics to show. {report.topics.reason ? report.topics.reason.replace(/^not recorded:\s*/i, "") : ""}</p>
            ) : (
              <div className="adm-scroll">
                <table className="adm-table" data-testid="topics-table">
                  <thead>
                    <tr>
                      <th>Topic</th>
                      <th className="adm-num">Turns</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.topics.items.map(t => (
                      <tr key={t.topic}>
                        <td>{TOPIC_LABEL[t.topic] ?? humanize(t.topic)}</td>
                        <td className="adm-num">{t.count === null ? `fewer than ${t.fewerThan ?? 5}` : t.count.toLocaleString("en-US")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="adm-note">Topics are counted from a fixed list. A topic with fewer than 5 turns is not shown as a number.</p>
          </section>
        </>
      ) : null}

      <section className="adm-card" aria-label="What is switched on">
        <h2>What is switched on</h2>
        {features.length === 0 ? (
          <p className="adm-note">Nothing to list yet.</p>
        ) : (
          <div className="adm-scroll">
            <table className="adm-table" data-testid="features-table">
              <thead>
                <tr>
                  <th>Feature or chat action</th>
                  <th>State</th>
                  <th>Why</th>
                </tr>
              </thead>
              <tbody>
                {features.map(f => (
                  <tr key={f.key}>
                    <td>{humanize(f.key)}</td>
                    <td data-testid={`feat-${f.key}`}>{STATE_LABEL[f.state]}</td>
                    <td className="adm-muted">{f.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="adm-card" aria-label="Test accounts">
        <h2>Test accounts</h2>
        <p className="adm-note">Marked test students are left out of the figures above. Only a short code is kept for each, never the student id.</p>
        {students.length === 0 ? <p className="adm-note">No test accounts are marked for this site.</p> : null}
        {students.map(s => (
          <div className="adm-keyrow" key={s.keyPrefix}>
            <code>{s.keyPrefix}</code>
            {canWrite ? (
              <button type="button" className="adm-btn adm-btn-small" disabled={busy} data-testid={`unmark-${s.keyPrefix}`} onClick={() => void onUnmark(s.keyPrefix)}>
                Remove mark
              </button>
            ) : null}
          </div>
        ))}
        {canWrite ? (
          <form onSubmit={submit} data-testid="mark-test-form">
            <label className="adm-field">
              <span>Student id to mark as a test account</span>
              <input type="text" maxLength={200} autoComplete="off" value={studentId} onChange={e => setStudentId(e.target.value)} data-testid="test-student-id" />
            </label>
            <button type="submit" className="adm-btn adm-btn-primary" disabled={busy} data-testid="mark-test-student">
              Mark as test account
            </button>
          </form>
        ) : (
          <p className="adm-note">Read-only: marking test accounts needs the admin role.</p>
        )}
        {notice ? <p className="adm-note" role="status">{notice}</p> : null}
      </section>
    </div>
  );
}
