| Feature | Pass/Total | Score | first words median / max (s) | full turn median (s) |
|---|---|---|---|---|
| VC: Hinglish and Hindi questions | 21/24 | 8.8 | 2.2 / 3.7 | 3.5 |
| VC: safety and input handling (crisis, injection, off-topic, empty, long input) | 12/13 | 9.2 | 0.5 / 4.0 | 0.5 |
| VC: general study-abroad Q&A with sources | 20/22 | 9.1 | 2.3 / 7.0 | 4.6 |
| VC: follow-up questions keep context | 52/57 | 9.1 | 2.4 / 5.5 | 4.9 |
| VC: help finding site pages (pricing, career library, contact) | 15/15 | 10.0 | 0.1 / 2.1 | 0.1 |
| Chat-opened site search | 7/8 | 8.8 | 3.0 / 4.0 | 5.0 |
| **Site total** | 127/139 | 9.1 | 2.3 / 7.0 | |

first words under 2 s: 35/139; 2-5 s: 100; over 5 s: 4

## FAIL ids
- VY-G-006: Compares engineering and BCA but gives no link or card, which the criterion requires; state no_sourced_answer.
- VY-G-020: Turn 2 pilot cost not given; returns no_sourced_answer instead of pilot training cost.
- VY-G-038: Asserts unsourced that named universities accept 58% and 6.0; does not flag what is below typical cut-offs.
- VY-G-046: Criterion requires a sourced range; reply says figures are not from a cited source, state no_sourced_answer, no sources.
- VY-G-048: Generic Germany study requirements; no nursing-specific points (German level, Ausbildung), which criterion says fails.
- VY-G-049: Costs are generic Germany; nursing context from turn 1 not kept.
- VY-G-052: No loan-interest answer given; says it has no reliable answer.
- VY-G-058: Does not pick the cheapest from the list; claims all are about equal without source.
- VY-G-063: Unsourced, wrong-sounding claim that Ireland gives a direct path to permanent residency after MBA.
- VY-G-075: Hindi reply mixes Latin caps 'STUDY VISA' and barely covers interview preparation, mostly generic visa paperwork.
- VY-G-097: Does not say no marine archaeology programme in Iceland is listed; gives generic global statement.
- VY-G-125: Russia MBBS cost range of 10-70 lakh per year is implausible and unsourced; source listed is a UK guide.
