"use client";
import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { SiteReportView } from "../../../../_components/SiteReportView";
import { can } from "../../../../_lib/permissions";
import { useSession } from "../../../../_lib/session";
import { useAction, useLoad } from "../../../../_lib/use-load";

/** The month the page opens on: this month in India time. */
const thisMonth = (): string => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 7);

export default function SiteReportPage() {
  const { api, role } = useSession();
  const params = useParams<{ id: string }>();
  const siteId = decodeURIComponent(Array.isArray(params.id) ? params.id[0] : params.id);
  const [month, setMonth] = useState(thisMonth);
  const sites = useLoad(() => api.listSites(), "sites");
  const report = useLoad(() => api.siteReport(siteId, month), `report|${siteId}|${month}`);
  const features = useLoad(() => api.siteFeatures(siteId), `features|${siteId}`);
  const students = useLoad(() => api.testStudents(siteId), `students|${siteId}`);
  const action = useAction();
  const [notice, setNotice] = useState<string | null>(null);
  if (!role) return null;
  const site = (sites.data ?? []).find(s => s.partnerId === siteId);
  if (!site && !sites.loading) {
    return (
      <div>
        <p>
          <Link href="/admin/sites">Back to sites</Link>
        </p>
        <p className="adm-note" role={sites.error ? "alert" : "status"}>{sites.error ?? "That site was not found."}</p>
      </div>
    );
  }
  return (
    <SiteReportView
      siteName={site?.name ?? siteId}
      month={month}
      report={report.data}
      features={features.data ?? []}
      students={students.data ?? []}
      canWrite={can(role, "site.write")}
      reportLoading={report.loading}
      reportError={report.error}
      featuresLoading={features.loading}
      featuresError={features.error}
      studentsLoading={students.loading}
      studentsError={students.error}
      actionError={action.error}
      busy={action.busy}
      notice={notice}
      onMonth={setMonth}
      onMark={async studentId => {
        setNotice(null);
        const done = await action.run(async () => {
          await api.markTestStudent(siteId, studentId);
        });
        if (done) {
          setNotice("Marked. The report leaves this student out from now on, for past months too.");
          students.reload();
          report.reload();
        }
      }}
      onUnmark={async keyPrefix => {
        setNotice(null);
        const done = await action.run(async () => {
          await api.unmarkTestStudent(siteId, keyPrefix);
        });
        if (done) {
          students.reload();
          report.reload();
        }
      }}
    />
  );
}
