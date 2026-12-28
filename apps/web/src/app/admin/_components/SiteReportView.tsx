"use client";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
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
  /** Each section has its own loading and error state, so one failed read does not blank the others. */
  reportLoading: boolean;
  reportError: string | null;
  featuresLoading: boolean;
  featuresError: string | null;
  studentsLoading: boolean;
  studentsError: string | null;
  /** The error of a write (mark or remove). */
  actionError: string | null;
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
      {m.reason ? <div className="adm-muted">{m.value === null ? m.reason.replace(/^not recorded:\s*/i, "") : `${m.partial ? "Partly counted" : "Note"}: ${m.reason}`}</div> : null}
    </div>
  );
}

const pct = (n: number) => `${(Math.round(n * 1000) / 10).toString()}%`;
const secs = (ms: number) => `${(Math.round(ms / 100) / 10).toString()} s`;
const usd = (n: number) => `$${n.toFixed(2)}`;

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** A section's own states: loading, then error, then empty, then the content. */
function Section({ label, title, loading, error, empty, emptyText, children }: { label: string; title: string; loading: boolean; error: string | null; empty: boolean; emptyText: string; children: ReactNode }) {
  return (
    <section className="adm-card" aria-label={label}>
      <h2>{title}</h2>
      {loading ? <p className="adm-note" data-testid={`loading-${slug(label)}`}>Loading...</p> : error ? <p className="adm-alert" role="alert" data-testid={`error-${slug(label)}`}>{error}</p> : empty ? <p className="adm-note" data-testid={`empty-${slug(label)}`}>{emptyText}</p> : children}
    </section>
  );
}

/** One topic table: shown topics with numbers, then ONE group for everything hidden (a number only when 5 or more together). */
function TopicsTable({ topics }: { topics: SiteReport["topics"] }) {
  return (
    <div className="adm-scroll">
      <table className="adm-table" data-testid="topics-table">
        <thead>
          <tr>
            <th>Topic</th>
            <th className="adm-num">Turns</th>
          </tr>
        </thead>
        <tbody>
          {(topics.items ?? []).map(t => (
            <tr key={t.topic}>
              <td>{TOPIC_LABEL[t.topic] ?? humanize(t.topic)}</td>
              <td className="adm-num">{t.count.toLocaleString("en-US")}</td>
            </tr>
          ))}
          {topics.other ? (
            <tr data-testid="topics-other">
              <td>Other topics</td>
              <td className="adm-num">{topics.other.count === null ? `fewer than ${topics.other.fewerThan ?? 5}` : topics.other.count.toLocaleString("en-US")}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

export function SiteReportView({ siteName, month, report, features, students, canWrite, reportLoading, reportError, featuresLoading, featuresError, studentsLoading, studentsError, actionError, busy, notice, onMonth, onMark, onUnmark }: SiteReportViewProps) {
  const [studentId, setStudentId] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const id = studentId.trim();
    if (!id || busy) return;
    setStudentId("");
    void onMark(id);
  };
  // One live region, always mounted: only its text changes (a region added after the page loads is often not announced).
  const live = notice ?? (reportLoading ? "Loading the report." : reportError ? "The report could not be loaded." : report ? "The report is ready." : "");
  return (
    <div>
      <p>
        <Link href="/admin/sites">Back to sites</Link>
      </p>
      <PageHeading title={`Usage report: ${siteName}`} />
      <div role="status" aria-live="polite" className="adm-note" data-testid="live-status">{live}</div>
      <ErrorBanner error={actionError} />
      <form className="adm-filters" onSubmit={e => e.preventDefault()}>
        <label className="adm-field">
          <span>Month</span>
          <input type="month" value={month} onChange={e => e.target.value && onMonth(e.target.value)} data-testid="report-month" />
        </label>
      </form>
      <p className="adm-note">Months run from midnight to midnight India time. These are counts only: no student words, names or ids are shown. Test accounts are left out of every figure.</p>

      <Section label="Use of the chat" title="Use of the chat" loading={reportLoading} error={reportError} empty={!report} emptyText="There is no report to show.">
        {report ? (
          <>
            <h3>Conversations</h3>
            <div className="adm-tiles">
              <Figure label="Guest conversations" testId="rep-conv-guest" m={report.conversations.guest} />
              <Figure label="Signed-in conversations" testId="rep-conv-signedin" m={report.conversations.signedIn} />
              <Figure label="Voice sessions" testId="rep-conv-voice" m={report.conversations.voice} />
            </div>
            <h3>Messages</h3>
            <div className="adm-tiles">
              <Figure label="Guest messages" testId="rep-guest" m={report.modes.guest} />
              <Figure label="Signed-in messages" testId="rep-signedin" m={report.modes.signedIn} />
              <Figure label="Voice sessions" testId="rep-voice" m={report.modes.voice} />
            </div>
            <h3>How chat answers ended</h3>
            <div className="adm-tiles">
              <Figure label="Answered" testId="rep-answered" m={report.answers.answered} />
              <Figure label="No sourced answer" testId="rep-nosource" m={report.answers.noSource} />
              <Figure label="Failed" testId="rep-failed" m={report.answers.failed} />
              <Figure label="Safety replies" testId="rep-safety" m={report.answers.safety} />
              <Figure label="Asked to sign in" testId="rep-signin" m={report.answers.signInAsked} />
            </div>
            <h3>Speed, cost and handovers</h3>
            <div className="adm-tiles">
              <Figure label="Usual answer time (median)" testId="rep-p50" m={report.answerTimeMs.p50} fmt={secs} />
              <Figure label="Slow answer time (90 in 100 are faster)" testId="rep-p90" m={report.answerTimeMs.p90} fmt={secs} />
              <Figure label="Model cost" testId="rep-cost" m={report.costUsd} fmt={usd} />
              <Figure label="Handed over to University Finder" testId="rep-finder" m={report.handovers.finder} />
              <Figure label="Handed over to a human counsellor" testId="rep-counsellor" m={report.handovers.counsellor} />
              <Figure label="Turns from test accounts" testId="rep-test" m={report.testTurns} />
            </div>
          </>
        ) : null}
      </Section>

      <Section label="Student records" title="Student records on signed-in turns" loading={reportLoading} error={reportError} empty={!report} emptyText="There is no report to show.">
        {report ? (
          <div className="adm-tiles">
            <Figure label="Turns that needed the record" testId="rep-rec-needed" m={report.profileRecords.needed} />
            <Figure label="Record shown" testId="rep-rec-arrived" m={report.profileRecords.arrived} />
            <Figure label="Record not shown" testId="rep-rec-missing" m={report.profileRecords.missing} />
          </div>
        ) : null}
      </Section>

      <Section
        label="Topics"
        title="What students ask about"
        loading={reportLoading}
        error={reportError}
        empty={!report || report.topics.items === null}
        emptyText={report?.topics.items === null ? `No topics to show. ${report.topics.reason ? report.topics.reason.replace(/^not recorded:\s*/i, "") : ""}` : "There is no report to show."}
      >
        {report ? (
          <>
            {report.topics.reason ? <p className="adm-muted">{report.topics.partial ? "Partly counted" : "Note"}: {report.topics.reason}</p> : null}
            <TopicsTable topics={report.topics} />
            <p className="adm-note">Topics are counted from a fixed list. Topics with fewer than 5 turns are not shown as numbers and are grouped together.</p>
          </>
        ) : null}
      </Section>

      <Section label="What is switched on" title="What is switched on" loading={featuresLoading} error={featuresError} empty={features.length === 0} emptyText="Nothing to list yet.">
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
      </Section>

      <section className="adm-card" aria-label="Test accounts">
        <h2>Test accounts</h2>
        <p className="adm-note">Marked test students are left out of the figures above. Only a short code is kept for each, never the student id.</p>
        {studentsLoading ? <p className="adm-note" data-testid="loading-test-accounts">Loading...</p> : null}
        {!studentsLoading && studentsError ? <p className="adm-alert" role="alert" data-testid="error-test-accounts">{studentsError}</p> : null}
        {!studentsLoading && !studentsError && students.length === 0 ? <p className="adm-note" data-testid="empty-test-accounts">No test accounts are marked for this site.</p> : null}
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
      </section>
    </div>
  );
}
