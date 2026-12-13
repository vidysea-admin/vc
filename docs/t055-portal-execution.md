# T-055 · Student portal tools

The VC service and widget own the flow. Vidysea dev and PathLynks pre-production supply their existing authorised interfaces. Keep student identity, consent and history checks on the existing authenticated path.

| Stage | Acceptance |
| --- | --- |
| T-055.1 · Resolve | Use the authenticated tenant, student role, typed request and reviewed tool catalogue. Separate read, locate and open. Never choose a destination from model text. |
| T-055.2 · Read and review | Retrieve only the signed-in student's records using existing readers or confirmed preferences. Check source and completeness. Distinguish missing data from zero records. Block third-party queries. |
| T-055.3 · Show | Only explicit open requests can move the browser for the scoped pages. Match the host, path and query. Verify the mounted panel before reporting success. Keep text and records out of browser navigation markers. |
| T-055.4 · Validate | Test both sites, expired and unavailable reads, conflicting data, wrong tenant, consent, replay, action injection and browser navigation failure. Verify on the restricted hosts after a separate release. |
| T-055.5 · Extend | Add a reviewed adapter per new capability. For state changes require a preview, user confirmation, an authorised write and read-back with replay protection. No generic DOM clicks or arbitrary API calls. |

## Data boundaries

The feature index maps requests to existing tools and approved destinations without embeddings. It is separate from the student's personal facts. A route or schema extracted by ingestion provides discovery evidence only. It cannot authorise a backend call. A rendered page confirms navigation, not the value of a student's assessment.

Signed hosts that only provide assessment counts cannot support report names or a preferred learning method without a trusted extra source. Use the native Know Yourself page for these details. Never infer a test result from chat. No production origin or host repository changes.
