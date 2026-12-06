> **Claude review (Dec 6, 2026).** Agent task 025, run by the OpenAI research agent from an anonymised app brief; public TPN and provider sources, checked Dec 6, 2026 (it read the MPA Best Practices workbook v5.3.2 with the AI supplement v1.0). Shield levels and membership prices are as TPN publishes them; assessor and pen-test prices were not published, so get quotes.
>
> **What this means for NarrateCue (Claude's notes).**
> - **Already in our favour:** private S3 with presigned links only, secrets in AWS Secrets Manager, invite-only accounts, CI on every change, and the voice (Kokoro) runs inside the app.
> - **Biggest software gaps:** two-step sign-in (MFA), an audit log (sign-ins, file opens, downloads, exports, deletes, AI calls), project-level access checks on every file and job, and a per-project "no AI upload" switch that stops all outside AI calls (drafting, Whisper transcription, AI review) for pre-release titles.
> - **Owner decisions:** (1) whether the first studio pilot can work without outside AI (imported scripts, manual writing, in-app voice); (2) whether to ask OpenAI, Anthropic and Google for zero-data-retention terms; (3) when to pay for TPN membership ($250/year self-employed, $1,000/year small business) and an assessor, ideally only once a buyer asks for a specific Shield.
> - **Free first step:** the private Blue self-assessment questionnaire in TPN+ gives a gap report at no cost.

# Task 025 — TPN readiness plan for NarrateCue

**Start with the free TPN+ self-assessment. Make a manual workflow with third-party AI blocked the first priority for studio pilots.** Use released or test material until the content owner clears the pre-release workflow. Before paying for an assessment, confirm which Shield your target buyer expects and what the assessment would cover.

All linked sources were checked on **6 December 2026**. Gap estimates come from the app brief. Live settings, vendor contracts and operating evidence still need checking.

## 1. What TPN means for this app

The Trusted Partner Network (TPN) is the Motion Picture Association’s content security program. TPN+ is the portal for questionnaires, assessment reports, fixes and the vendor registry. Studios and streamers use this information to make their own vendor decisions. A post house may ask for it when bringing in software or subcontractors for a studio job. Netflix, for example, lists TPN assessments among the security records it expects vendors to keep and asks partners to flag third parties that will handle sensitive data. TPN issues Shield statuses and assessment reports. When a buyer asks for “TPN certification,” ask which Shield and scope they require. Each buyer decides whether to approve the workflow. [TPN FAQ](https://trustedpartnernetwork.org/faqs/) · [Netflix vendor requirements](https://studiopartner.netflix.net/studio/content-security-requirements-for-vendors-branded) · [Netflix third-party guidance](https://studiopartner.netflix.net/studio/content-security-intro-and-cheat-sheet-branded)

| Shield | What it shows |
|---|---|
| **Blue** | You submitted your own questionnaire. TPN’s onboarding page describes free private Blue status and a private gap report. Paid membership is needed for registry visibility, and the FAQ ties badge use to payment. Update annually. [TPN onboarding](https://trustedpartnernetwork.org/where-to-start/) · [TPN FAQ](https://trustedpartnernetwork.org/faqs/) |
| **Silver** | A TPN-accredited assessor checked the evidence, TPN published the report after review, and you submitted a plan for every finding. Valid for two years from report publication. [TPN onboarding](https://trustedpartnernetwork.org/where-to-start/) |
| **Gold / Gold Star** | TPN’s security team verified that all applicable Best Practice findings were fixed for Gold. Gold Star also closes the Additional Recommendations. Both use the original report’s two-year clock. Older Classic Gold Shields run until expiry under the earlier framework. [TPN FAQ](https://trustedpartnernetwork.org/faqs/) |

**Scope.** Register as a Service Provider and add the in-house application as software offered as a service. The service category describes the business. The application entry and scoping questionnaire determine what gets assessed, including cloud hosting and integrations. TPN recommends an application assessment for web apps that handle content. Ask for an application assessment with cloud scope, including production, storage, database, jobs, AI connections and founder administration. Confirm whether any separate service or site entry is needed. The workbook combines common controls with Site, Cloud and App scope columns across organizational, operational, physical and technical security. The four App-only controls cover error handling and logging, sessions, hosting and security testing. Cloud and App also share controls for cloud responsibilities, configuration and separation of customer access. The workbook is **v5.3.2**, dated **23 September 2026**, with **AI Supplemental v1.0**. [TPN service provider guide, pp. 3, 34–38, 49–50, 64](https://trustedpartnernetwork.org/uploads/documents/tpnplus-service-provider-how-to-guide_v5.3.2_oct2026.pdf) · [MPA workbook](https://trustedpartnernetwork.org/uploads/documents/mpa-content-security-best-practices-v5.3.2-ai-supplemental-v1.0_september-23-2026_english.xlsx)

**Cost and timing.** TPN lists **$250 per year for self-employed providers** and **$1,000 per year for the up-to-$2 million revenue tier**. Confirm which applies to the founder’s business structure. Membership includes registry visibility and access to the assessment process. The assessor is hired separately and quotes per engagement. A published fee for this cloud application scope was **not found**. Ask for two quotes and price the independent security test and any retest separately. The assessor has **15 business days from accepting the request to submit**. Allow extra time for booking, TPN’s report review and fixing findings. A published end-to-end deadline was **not found**. Keep membership current annually and plan reassessment before the two-year report expires. [TPN membership](https://trustedpartnernetwork.org/membership/) · [TPN assessor directory](https://trustedpartnernetwork.org/assessors/) · [TPN service provider guide, pp. 3–4, 63](https://trustedpartnernetwork.org/uploads/documents/tpnplus-service-provider-how-to-guide_v5.3.2_oct2026.pdf)

## 2. Gap table

**Estimate.** S means up to two founder days, M means about three to five days, and L means more than a week or outside coordination. Cash labels are estimates based on using the existing stack where possible. Metered means charges depend on usage or the hosting plan. Quote means an outside service needs a scoped price. The control IDs refer to the linked workbook. [MPA workbook and AI supplement](https://trustedpartnernetwork.org/uploads/documents/mpa-content-security-best-practices-v5.3.2-ai-supplemental-v1.0_september-23-2026_english.xlsx)

| Best-practice area | Starting point from the brief | What to add or prove | Effort / cash |
|---|---|---|---|
| Governance and policies (OR-1.0–1.4, TS-1.18) | Founder runs the service | Name the security owner. Write short policies, an asset list, a review schedule and secure configuration instructions for the app. | M / founder time |
| Risk and cloud (OR-2.0, PS-3.3, TS-1.11–1.12, TS-2.12, TS-8.2) | AWS plus managed Postgres | Map content routes and who secures what. Record risks and deadlines. Check private database access, network boundaries, separation between customers and cloud configuration drift. | M / possible hosting costs |
| Access and MFA (TS-1.6–1.8, TS-8.1) | Email/password sessions, invite-only access, Secrets Manager | Require a second sign-in factor for users and privileged accounts. Separate daily and admin access. Limit permissions and verify session expiry, revocation and project access for every file and job. | L / possible identity service costs |
| Logging and monitoring (TS-1.5, TS-8.0, TS-7.2) | Logging coverage unknown | Log sign-ins, file access, admin edits, deletes and AI actions. Restrict log access and alert on unusual activity. Plan for one year of security logs subject to legal and contract limits. Keep raw media and signed links out of routine logs. | M / metered |
| Encryption (TS-3.0–3.2, TS-8.2) | Private S3 and managed secrets | Verify AES-256 at rest and when transferring content, with TLS 1.2 or higher. Check the app, database, backups and temporary files. Document who controls and rotates keys. | M / possible key and hosting costs |
| Content handling and watermarking (OP-3.0–3.1, TS-1.16) | Private S3 with signed links | Log asset movement by ID. Check project access before issuing short-lived links. Use project aliases and tighter access for sensitive titles. Watermark as agreed with the client. The workbook lists watermarking as an Additional Recommendation. | L / possible watermarking quote |
| Retention and deletion (OR-1.4, OP-3.2, TS-7.3) | Retention settings unknown | Agree on timelines. Test deletion of originals, versions, frames, transcripts, output, job copies and vendor-held data. Document backup expiry and keep deletion evidence. | M / metered |
| Vendors and AI (OR-3.4, OR-5.0, TS-7.2–7.4) | Three providers receive content. Speech runs inside the app | Block unapproved transfers. Record written approval by project, confirm retention and customer isolation with vendors, and check whether transcription or speech has any external calls. | L / possible contract or provider costs |
| Secure development (TS-1.13, TS-4.0–4.2, TS-7.6, TS-8.3) | GitHub and automated build checks | Add code, dependency and secret scans. Document release review and fixes. Test the running app, customer separation and AI behavior. Budget qualifying independent penetration testing annually and after significant changes. | L / free scanners plus paid test quote |
| Incident response (OR-4.0, TS-7.2) | Founder is sole responder | Rehearse stopping uploads and AI transfers, preserving evidence and notifying customers. The AI control specifies client notification within 24 hours of discovery for confirmed or suspected incidents. | M / possible response support |
| Continuity and recovery (OR-1.2–1.3) | One process and one operator | Set acceptable downtime and data loss. Test restoring the database and restarting or cancelling jobs safely. Document how an authorized backup person takes over. | M / metered or support quote |
| Physical and personnel (OR-3.0–3.3, OP-2.0, PS-3.3) | Solo operation, cloud storage | Secure the founder’s workspace and laptop. Document remote work, training and access removal. Confirm founder screening and requirements for future contractors. Collect host evidence for data center controls. | M / possible device or screening costs |

## 3. Phased plan

**Phase 0 · Quick wins.** **Estimate: weeks 1–2**, allowing time to map the workflow and verify key settings. **Software:** secure admin accounts with MFA, confirm storage and database settings, shorten signed-link lifetimes and block external AI on restricted projects. **Paperwork:** diagram the path from upload to deletion, list vendors and decide what media invited testers may use. Start with the free policy templates in TPN+. [TPN Resource Center](https://trustedpartnernetwork.org/links-resources/)

**Phase 1 · Self-assessment ready.** **Estimate: weeks 3–8**, assuming existing hosting can support the access and logging changes. **Software:** finish project-level access, the manual workflow, audit logs, deletion and restore checks. Use Semgrep Community Edition for source code, OSV-Scanner for dependencies, the Gitleaks command-line tool for exposed secrets, ZAP for testing the running app in staging, and fast-check for generated test inputs. Ask the tester how to cover interactive and black-box testing in TS-8.3. **Paperwork:** record vendor terms, approved data flows, incident and recovery drills, and evidence for each questionnaire answer. Submit the private v5.3.2 questionnaire and use the gap report to size the remaining work. [Semgrep](https://semgrep.dev/products/community-edition/) · [OSV-Scanner](https://google.github.io/osv-scanner/) · [Gitleaks](https://github.com/gitleaks/gitleaks) · [ZAP](https://www.zaproxy.org/) · [fast-check](https://fast-check.dev/) · [TPN guide](https://trustedpartnernetwork.org/uploads/documents/tpnplus-service-provider-how-to-guide_v5.3.2_oct2026.pdf)

**Phase 2 · Assessed Shield.** **Paid services:** once the target buyer confirms its requirement, pay for membership, an accredited app/cloud assessor and a qualified independent penetration tester. **Software and paperwork:** close the tester’s findings, save the retest evidence, and submit a fix plan for every TPN finding to reach Silver. If the buyer needs Gold, fix each applicable Best Practice finding and submit evidence for TPN review. Ask the assessor and tester to agree on the scope before booking either engagement. [TPN assessor directory](https://trustedpartnernetwork.org/assessors/) · [TPN onboarding](https://trustedpartnernetwork.org/where-to-start/) · [MPA workbook, TS-4.1](https://trustedpartnernetwork.org/uploads/documents/mpa-content-security-best-practices-v5.3.2-ai-supplemental-v1.0_september-23-2026_english.xlsx)

## 4. The hard questions

**Can frames go to an AI provider?** Only proceed after written project-level approval from the client with authority over the content. List the precise provider, model, data types and purpose. Confirm permitted use, limits on human access, customer isolation, region, subprocessors and retention in writing. The MPA calls for least or zero retention where possible and separate written consent for training or fine-tuning. Treat frames, transcripts, prompts and generated output as sensitive. Ask how much detail TPN expects you to retain in the protected AI audit trail. [MPA AI supplement, OR-5.0 and TS-7.0–7.4](https://trustedpartnernetwork.org/uploads/documents/mpa-content-security-best-practices-v5.3.2-ai-supplemental-v1.0_september-23-2026_english.xlsx)

| Provider | What the published terms say |
|---|---|
| **OpenAI API** | API data is excluded from training by default. Standard abuse logs may contain content for up to 30 days. Approved zero data retention (ZDR) covers eligible endpoints and settings. Files and batch endpoints are ineligible, and flagged images can be held for manual safety review even with ZDR. [OpenAI API data controls](https://developers.openai.com/api/docs/guides/your-data) |
| **Anthropic API** | Commercial policy says inputs and outputs are generally deleted within 30 days, with exceptions. Eligible Messages API features can use an agreed ZDR arrangement. Files and batch features fall outside ZDR. Confirm model eligibility and safety exceptions. Covered models can require the Enterprise Frontier Safeguards arrangement. [Commercial retention](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) · [Claude API controls](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention) |
| **Google Gemini** | Paid Gemini API terms exclude prompts and responses from product improvement and allow limited safety logging. Google Cloud’s Gemini ZDR guidance is separate. Verify the exact model, abuse-logging terms and available exemptions. Check caching, stored sessions and Search or Maps features before use. [Gemini API terms](https://aistudio.google.com/docs/terms) · [Google Cloud ZDR](https://docs.cloud.google.com/gemini-enterprise-agent-platform/resources/zero-data-retention) |

**What should “no AI upload” mean?** Allow timed-script import, manual writing and editing, and approved local speech. Block third-party calls in the server and background jobs, including retries and fallback providers. Disable external transcription for those projects. Verify with test media and outbound logs. An on-device mode would move processing onto the customer’s machine. Pursue it if a buyer also requires footage to stay off NarrateCue’s cloud.

**How can one person separate duties?** Propose named admin and daily accounts, restricted automation for deletion, protected audit records and an independent reviewer for destructive actions and emergency access. OP-3.2 explicitly calls for separating asset handling from destruction. Get TPN to confirm which evidence or independent oversight it accepts. [MPA workbook, OP-3.2 and TS-1.5](https://trustedpartnernetwork.org/uploads/documents/mpa-content-security-best-practices-v5.3.2-ai-supplemental-v1.0_september-23-2026_english.xlsx)

**Does the post house’s TPN status cover the app?** Assume NarrateCue needs its own review or explicit acceptance in the approved workflow. The post house can list the software as a licensed application. Trusted Partner Exchange can share reports with subcontracting clients. Ask who can approve the app and AI providers for that title. [TPN guide, pp. 34–38](https://trustedpartnernetwork.org/uploads/documents/tpnplus-service-provider-how-to-guide_v5.3.2_oct2026.pdf) · [TPN membership](https://trustedpartnernetwork.org/membership/)

## 5. Five things to confirm directly with TPN

1. Which service category, application type and cloud scope should we select? Is any separate site or remote-work assessment needed?
2. Which membership tier applies to a solo, pre-revenue company, and when may it display Blue publicly?
3. What AI vendor evidence and protected audit detail will TPN accept for v5.3.2, including retention and safety-review exceptions?
4. What evidence will satisfy solo-founder screening and independent oversight of destruction or emergency access?
5. What must the independent test cover, and when do material changes to a host, model or workflow trigger fresh review or reassessment?

## Takeaways

- Start with the free, private questionnaire. Silver is the first independently assessed Shield.
- Make pre-release AI access project-specific, with written approval and verified provider terms.
- Budget for independent testing, assessor fees and the founder’s time to produce evidence.

## Open questions for the founder

- Can the first studio pilot use manual writing and imported scripts?
- What does the first target buyer require for its pilot, including a Shield, watermarking and approved vendors?

## Suggested next tasks

- Map the content flows and verify where every background job sends data.
- Prepare the five scoping questions and a short brief for comparable assessor and test quotes.

Claude review needed
