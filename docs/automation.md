# How AnaJobRobot automation works

[Português do Brasil](automacao.md) · [First search walkthrough](first-search.md) · [Project overview](../README.md)

This reference explains everything the app does without a click: when it searches, how it decides what a listing means, when it calls DeepSeek, how it builds documents and the exact conditions for sending an email. It describes the code on `main`. Function and file names point developers to the implementation.

## At a glance

| Stage                  | What starts it                                                                   | Does anything leave your PC?                                                       | Cost                  |
| ---------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------- |
| Search                 | **Search jobs**, or the schedule in **Settings → Search and sources**            | The app reads public job APIs: GitHub, Joonow, Greenhouse, Lever, Gupy and Sólides | Free                  |
| Local rules            | Every new or changed listing                                                     | No                                                                                 | Free                  |
| AI matching            | A search, for listings that qualify, or **Analyze with DeepSeek** on one listing | Masked job text, career facts and approved answers go to DeepSeek                  | Paid, capped per day  |
| Documents              | A match that passes verification                                                 | No                                                                                 | Free                  |
| Email                  | **Send** on one listing, or a search when automatic sending is fully configured  | An email with `CV.pdf` goes through your SMTP server                               | Your provider's terms |
| Expiry and maintenance | A 30-second timer, each search, imports and app startup                          | No                                                                                 | Free                  |

**Out of the box nothing is sent.** The schedule is **Manual**, live email and automatic sending are off, and no DeepSeek key is stored. Until you change that, the only network activity is reading public listings when you click **Search jobs**.

**What the app never automates:** employer website forms, sign-ins, LinkedIn, salary negotiation, replies to employers, extra attachments and interview scheduling. Those always stay with you.

## Running and scheduling

- **One local service.** `npm start` or **Start AnaJobRobot.cmd** runs a service that listens only on `127.0.0.1`, port `4381` by default (`ANA_PORT`). It also opens the next port, `4382` by default, as a lock so only one copy runs per port. Data lives in `%LOCALAPPDATA%\AnaJobRobot\ana.sqlite`, or under `ANA_HOME` when set.
- **The launcher reuses a running copy.** If the dashboard answers, the launcher just opens it. Otherwise it starts the service in the background, appends its output to `startup.log` in the data folder, waits up to about 12 seconds and opens the default browser. Set `ANA_NO_BROWSER` to skip the browser.
- **A timer runs every 30 seconds.** Each tick expires old Joonow data (see [Expiry and retention](#expiry-and-retention)). It then starts a search if **Search frequency** is not **Manual**, the app is not paused, and at least that many minutes have passed since the last search started.
- **Frequencies.** **Manual**, 30 min, 1 h, 3 h, 6 h, 12 h or 24 h. The server rejects any value between 1 and 29 minutes.
- **Timing is measured from the start of the last search**, even one that failed. After the computer wakes or the app restarts, the first tick starts one search if the interval has passed. Missed intervals are not replayed.
- **Only one job runs at a time.** A search does nothing if another search, a manual send or analysis, or a credential save is in progress. A skipped scheduled search tries again on the next tick.
- **Pause** (**Pause** / **Resume** in the sidebar) stops scheduled and manual searches, stops the AI phase before the next listing and blocks every email, manual ones included. A request already in flight is allowed to finish.
- **The dashboard refreshes itself** every 2 seconds while work is running and every 15 seconds otherwise. The **Search jobs** button shows **Searching…**, **Matching…** or **Sending…**.
- **Nothing runs while the app is stopped or the computer sleeps.**

## What one search does

`scan()` in `src/app.ts` runs these steps.

```mermaid
flowchart TD
  A["Search jobs or schedule"] --> B{"Paused or busy?"}
  B -->|paused| X["Stop: Automation paused"]
  B -->|busy| Y["Do nothing"]
  B -->|no| C["Record start time and expire Joonow data"]
  C --> D["Fetch every enabled source in parallel"]
  D --> E["Per source: merge listings, apply local rules, close missing jobs, record health"]
  E --> F{"Profile verified and DeepSeek key saved?"}
  F -->|no| Z["Done"]
  F -->|yes| G["Next job, newest first"]
  G --> H{"Qualifies for matching?"}
  H -->|no| G
  H -->|yes| I["DeepSeek match, then build documents"]
  I --> J{"Same recipient used in the last 30 days?"}
  J -->|yes| K["Hold in Review"] --> G
  J -->|no| L{"Every automatic email gate passes?"}
  L -->|no| G
  L -->|yes| M["Send email"] --> G
```

1. **Guard.** The search returns at once if another task is running, and fails with **Automation paused** when paused.
2. **Start.** It records the start time, then expires old Joonow data.
3. **Discovery.** All enabled sources are fetched at the same time. For each source, inside one database transaction, the app:
   - merges each listing into an existing job or creates a new one ([Duplicate detection](#duplicate-detection));
   - marks every listing returned by this search as _refreshed in this search_;
   - runs the [local rules](#local-eligibility-rules) on every job whose status is **New**;
   - closes jobs the source no longer lists, but only when the source proves its list is complete ([Job sources](#job-sources));
   - records the source's health: the listing count, or an error code shown as **Failed**.

   One failing source never blocks the others. Its transaction is rolled back and the rest continue.

4. **Matching phase.** This runs only when the profile is confirmed and a DeepSeek key is saved. The key is decrypted once. Jobs are visited newest first. The phase **stops** when the app is paused, the profile is no longer confirmed, a credential is being saved or the stored key changes. A job is **skipped** when any of these hold:
   - it has a stale draft waiting for your confirmation;
   - its last AI answer failed verification and neither the job nor the profile has changed since;
   - it came from a source but was not refreshed in this search;
   - its status is not **New**, **Review** or **Ready**;
   - it has no description;
   - its source is now disabled.

   Manually imported jobs are never "refreshed", but they are still matched when they qualify, because they have no source to refresh them.

5. **Per job.** The app runs [AI matching](#ai-matching-with-deepseek). If the job's recipient already received an attempt in the last 30 days, the job is held in **Review**. Otherwise, if every [automatic email gate](#extra-gates-for-automatic-sends) passes, the email goes out.
6. **Errors.** A problem specific to one job lets the loop continue: unverifiable AI output, a blocked send, data that changed during the step, a missing record or a duplicate attempt. Anything else stops the matching phase and shows its message: budget, key, profile, Windows vault, HTTP or connection failures, or an uncertain delivery.

## Job sources

Every request has a 30-second timeout. HTML is converted to plain text and descriptions are cut at 18,000 characters. Listings without a title or a URL are dropped. A listing whose deadline (`application_deadline`, `applicationDeadline` or `validThrough`) has passed is dropped. A date-only deadline stays valid through the end of that UTC day; a deadline with a time expires at that moment.

| Source           | Request                                                                                           | What the app keeps                                                                                                                                   | Closing and expiry                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Backend Brasil   | GitHub issues of `backend-br/vagas`: open, newest first, 40 per request                           | Title, company from the text after `@` in the title, location from `[brackets]` and labels, issue body, creation date. Pull requests are ignored.    | When GitHub returns fewer than 40 items, the list is complete and open jobs missing from it are closed. With 40 items, nothing is closed. |
| Front-End Brasil | The same for `frontendbr/vagas`                                                                   | The same                                                                                                                                             | The same                                                                                                                                  |
| Joonow           | `country=BR&limit=20&q=<query>`, plus the same query with `work=Anywhere`, merged by URL          | Title, company, city, region, country, work model, remote countries, salary label, posting date, application link, language                          | Expires 24 hours after it was last returned. See [Expiry and retention](#expiry-and-retention).                                           |
| Greenhouse       | Each board code (up to 12, letters, digits, `_` and `-`), all jobs with content. Default `stone`. | Title, `company_name` (or the board code), location, content, first-published date, board code                                                       | Jobs missing from a board that was fetched in this search are closed.                                                                     |
| Lever            | Each board code (up to 12), 80 postings per board. Default `ciandt`.                              | Title, board code as company, location and workplace type, hosted and application links, description, lists and additional text, creation date       | Not closed automatically.                                                                                                                 |
| Gupy             | Candidate search tool `search_jobs`: the shared query, 20 results, newest first                   | Title, career page name (empty when confidential), city, state, country, workplace type, description, salary label unless not disclosed              | Not closed automatically.                                                                                                                 |
| Sólides          | Candidate search tool `buscar_vagas` with the shared query                                        | Title, company, location (always includes Brasil), work mode, and contract, seniority, PcD notes, description and skills combined as the description | Not closed automatically.                                                                                                                 |

The shared query (default `desenvolvedor`) is used by Joonow, Gupy and Sólides. A board list containing an invalid code fails that source with **Check employer board names**. Only 12 codes per service are read. The rest are ignored.

**Listing language.** Joonow states each listing's language. For the other sources, the app marks a listing as English if its title or first 500 characters contain common English words (_the, you, your, we, our, with, experience, engineer, developer_) and none of a few Portuguese ones (_vaga, você, para, com, desenvolvedor_). Otherwise it is Portuguese. **Import job** uses the **Job language** you select, which starts at the interface language.

## Duplicate detection

`identity()` in `src/core.ts` and `Store.add()` in `src/store.ts`.

- **URL identity.** Only `http` and `https` links without embedded credentials are accepted. To compare links, the app lowercases the host, removes `www.`, drops a trailing `/`, deletes tracking parameters (`utm_*`, `ref`, `source`, `gh_src`, `trk`) and sorts the remaining parameters. The `#fragment` is kept.
- **Aliases.** A job remembers the identity of every listing URL and application URL that matched it. A listing that matches any alias updates that job instead of creating a new one, and its source is added to the job's origins. Without any URL, a manual import is identified by its company, title and description.
- **Refresh from the same source.** For a job without a submission or attempt, the app updates the last-seen time and board code. If the listing returns after being closed, or its title, company, description, links, location, pay or language changed, the app copies the new data and [invalidates the match](#when-results-become-outdated).
- **Description you paste.** Pasting a description into a job that had none stores it as your own text, marks a possible duplicate and invalidates the match. Your pasted text keeps priority over later source descriptions.
- **Possible duplicates.** A new job with a non-empty company is flagged when another job has the same company and title (ignoring accents and case). Possible duplicates always need review and are never sent automatically.
- **Existing applications.** Importing a URL that belongs to an application already sent, being sent or uncertain changes nothing. The import form shows a warning and keeps your text.

## Local eligibility rules

`evaluate()` in `src/core.ts` reads the title, location, description and pay together, ignoring accents and case. A **skip** puts the job in **Skipped**. Any other flag sends it to **Review**. With neither, the job stays **New** until it is matched.

| Check                 | Skips the job when                                                                                                                                                                                                                          | Sends it to review when                                                                                                                                                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Region                | The text restricts candidates to another place: "US only", "USA/UK/Canada/Europe/EU/United States/India/EMEA only", "must be/reside/live (based/located) in the US/UK/Canada/Europe", or "outside/excluding/except/exceto/excludes Brazil". | The location does not mention Brasil/Brazil/BR, the text does not say remote/based in/residir no/em todo o Brasil, and it is not remote and worldwide/anywhere in the world/global remote/any country.                                                                |
| Work arrangement      | **Remote only** is on and the listing says presencial/híbrido/hybrid/on-site/in office without saying remote.                                                                                                                               | The listing mentions both remote and on-site or hybrid work, or **Remote only** is on and the listing never says remote.                                                                                                                                              |
| Title                 | No accepted title term appears in the title. The defaults include developer, desenvolvedor, software, frontend, backend, full stack, programador, engenheiro de dados and devops.                                                           | —                                                                                                                                                                                                                                                                     |
| Excluded terms        | Any excluded term appears anywhere.                                                                                                                                                                                                         | —                                                                                                                                                                                                                                                                     |
| Contract              | A contract preference is set and the listing mentions only the other type (CLT or PJ).                                                                                                                                                      | A preference is set and the listing mentions neither.                                                                                                                                                                                                                 |
| Location              | —                                                                                                                                                                                                                                           | Location terms are set and none appears.                                                                                                                                                                                                                              |
| Seniority             | —                                                                                                                                                                                                                                           | Seniority terms are set and none appears in the title.                                                                                                                                                                                                                |
| Required technologies | —                                                                                                                                                                                                                                           | Any required term is missing.                                                                                                                                                                                                                                         |
| Pay                   | —                                                                                                                                                                                                                                           | A preferred pay is set and the app finds no amount in that currency (R$/BRL, US$/USD, €/EUR), the amount is lower, or the period word (month/mensal/mês or year/anual/ano) is missing. "k" and "mil" multiply by 1,000. The app never converts currencies or periods. |
| Description           | —                                                                                                                                                                                                                                           | The description is empty.                                                                                                                                                                                                                                             |
| Possible duplicate    | —                                                                                                                                                                                                                                           | See [Duplicate detection](#duplicate-detection).                                                                                                                                                                                                                      |

Preferred skills never skip or flag a job. They are sent to DeepSeek to help rank the match.

## Job statuses

```mermaid
stateDiagram-v2
  state "Verify delivery" as Uncertain
  [*] --> New: discovered or imported
  New --> Skipped: a local rule skips it
  New --> Review: a rule flag or a match with flags
  New --> Ready: a match with no flags
  Review --> Skipped: Skip
  Skipped --> Review: Reopen
  Ready --> Sending: Send or automatic email
  Review --> Sending: Send
  Sending --> Sent: SMTP server accepted
  Sending --> Uncertain: error, timeout or crash
  Uncertain --> Sent: Mark as submitted
  New --> Closed: the source stopped listing it
  Closed --> New: the listing returns
  Sent --> Interview
  Sent --> Offer
  Sent --> Rejected
```

| Status (EN / PT)                  | Meaning                                                           | Where it appears             |
| --------------------------------- | ----------------------------------------------------------------- | ---------------------------- |
| New / Nova                        | Passed the local rules, not yet matched                           | Dashboard, **Jobs**          |
| Review / Revisar                  | Needs your attention: a flag, a manual decision or a failed match | **Review**, **Jobs**         |
| Ready / Pronta                    | Matched with no flags                                             | **Review**, **Jobs**         |
| Skipped / Ignorada                | Ruled out by a rule or by you                                     | **Jobs**, filter **Skipped** |
| Closed / Encerrada                | No longer listed, or an expired Joonow archive                    | **Jobs**, filter **Closed**  |
| Sending / Enviando                | An email is being sent right now                                  | **Jobs**                     |
| Verify delivery / Verificar envio | The send result is unknown                                        | **Review**, **Jobs**         |
| Sent / Enviada                    | The SMTP server accepted the email, or you marked it as submitted | **Applications**             |
| Interview, Offer, Rejected        | Outcomes you record                                               | **Applications**             |

**Sending**, **Verify delivery**, **Sent** and the three outcomes are final: the job can never be analyzed or emailed again. Any job that is not being sent, even a closed one, can be marked as submitted. Outcomes are only available after a submission is recorded. The dashboard's **Open jobs** counts everything that is not skipped, closed or submitted.

## AI matching with DeepSeek

`analyze()` in `src/ai.ts`.

### When a job is analyzed

- **During a search**, for jobs that pass the conditions in [step 4](#what-one-search-does).
- **On request**, with **Analyze with DeepSeek** on a listing that has a description and no draft. A manual request also retries a job whose last answer failed verification.
- **Never twice for the same input.** If the draft already matches the current job and profile, no request is made.
- **Never for final, closed or stale jobs.** A job you confirmed whose draft is out of date waits for your decision instead.
- **Local rules come first.** If a rule now skips the job, it moves to **Skipped** without a request.
- **Requirements.** A confirmed profile with a name and at least one career fact (**Verify your profile first.**), and a saved key (**Add the DeepSeek key in Settings.**).

### What is sent

One request to `https://api.deepseek.com/chat/completions` with temperature 0, JSON output, thinking disabled, a 1,600-token answer limit and a 45-second timeout. It contains:

- the interface language and the listing language;
- the job title, location and the first 10,000 characters of the description;
- every career fact row, as `Portuguese || English` when both exist;
- every approved answer row;
- your preferred skills and required technologies.

Before sending, email addresses, `http(s)` links and phone-like sequences of 10 or more digits are replaced with `[redacted]`. Your name, email, links, location, seniority, contract and pay preferences are **not** sent. The app adds contact details locally when it builds the documents. Masking is pattern-based, so remove anything sensitive from career facts before confirming the profile.

The model choices are `deepseek-flash` (shown as DeepSeek V4.1-Flash-1214) and `deepseek-v4-pro`. The provider decides which version answers each name.

### Daily budget

Before each request the app reserves an estimated cost:

> (request size in bytes × input price + 1,600 × output price) ÷ 1,000,000

The prices are hard-coded in `src/ai.ts` per million tokens: USD 0.30 in and 1.20 out for `deepseek-flash`, 1.32 and 3.96 for `deepseek-v4-pro`. Bytes overestimate tokens, so the estimate is cautious. For example, a 20 KB request on `deepseek-flash` reserves about USD 0.008.

- If today's total plus the reservation would exceed **Daily budget (USD)**, no request is made and the app shows **Daily AI budget reached.** A budget of 0 blocks every request.
- The reservation is recorded before the request. When DeepSeek reports token usage, the reservation is replaced by the cost of the actual tokens. A failed request keeps its reservation.
- "Today" is your computer's local calendar day. Provider billing is authoritative.

### How the answer is checked

`validateMatch()` in `src/validation.ts` rejects the whole answer when any check fails:

- the JSON must have a score from 0 to 100, a reason, at least one fact, at least one quote, a list of missing items, a list of questions and a language (`pt` or `en`);
- the profile must still be confirmed;
- every selected fact must exist in your profile. For a Portuguese document, a fact written only in English needs a translation;
- every quote must appear word for word (ignoring accents and case) in the masked title, location or first 10,000 characters of the description;
- a translation must belong to a selected fact and keep exactly the same numbers as the original.

If the job or the profile changed while DeepSeek was answering, the answer is discarded with **Data changed. Reopen the job.** The cost still counts.

A rejected answer moves the job to **Review** with **AI output could not be verified.** The app remembers the input that failed. Later searches skip the job until the job or profile changes. **Analyze with DeepSeek** makes a new paid attempt.

### Flags added after matching

A verified match becomes **Ready** only when it has no flags and you have not taken the job into manual handling. Otherwise it goes to **Review**.

| Flag             | Message                                                 | Raised when                                                                                                                                                                                                                         |
| ---------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local rule flags | See [Local eligibility rules](#local-eligibility-rules) | Kept from the rules                                                                                                                                                                                                                 |
| `duplicate`      | Possible duplicate. Check history.                      | The job is a possible duplicate                                                                                                                                                                                                     |
| `score`          | Below score threshold                                   | Score below **Minimum automation score (%)**, 80 by default                                                                                                                                                                         |
| `answer`         | Missing answer                                          | The model listed missing requirements, or a screening question has no approved answer                                                                                                                                               |
| `portal`         | Finish on the employer site                             | No email recipient was found                                                                                                                                                                                                        |
| `instructions`   | Check employer instructions                             | The model found screening questions, the description is longer than 10,000 characters, or it mentions words such as salary, pretensão, assunto/subject, GitHub, portfólio, cover letter, carta de apresentação, apenas, only or PcD |
| `translation`    | Check translation                                       | The model translated a fact, or an English document uses a fact without an approved English version                                                                                                                                 |

## Building the application documents

`assemble()` in `src/core.ts` builds a draft in the language the model chose.

- **CV.** Name, then email and links, then the job title, a heading (_Relevant experience and skills_ or _Experiência e competências relevantes_) and one bullet per selected fact in the model's order. A fact uses your approved translation after `||` or the verified model translation.
- **Letter.** A greeting with the company name, one sentence naming the role, an optional sentence quoting a short phrase from the listing (under 68 characters, letters, digits and basic punctuation), your first three selected facts, a closing and your name.
- **Answers.** Each screening question followed by the approved answer the model picked, or `—`.
- **Email body.** The letter followed by the answers.
- **Subject.** The listing's own `assunto:` or `subject:` text when present (2 to 125 characters). Otherwise `<role> — <your name>`.
- **Recipient.** Filled only when the description contains exactly one distinct email address and an explicit invitation such as "apply by/via/to", "email your CV/resume/application", "send … CV/resume/email", "envie/enviar … currículo/CV/e-mail" or "candidatura por e-mail". Otherwise it stays empty and the job is flagged for the employer site.
- **PDFs.** A4 pages in Helvetica, first line in bold. Characters the font cannot draw become `?`. The email attaches only `CV.pdf`. The letter is in the body, and **Letter PDF** is a separate download.

Editing the letter or answers does not rewrite the email body. Edit each field you intend to send.

## When results become outdated

Every draft carries a fingerprint (`version()` in `src/store.ts`) of the listing and the settings that shape a match:

- **Listing:** title, company, description, links, location, pay and language.
- **Profile and matching:** name, sender email, links, career facts, approved answers, profile confirmation, accepted titles, required and preferred skills, seniority, excluded terms, location, **Remote only**, contract, preferred pay, currency, period, score threshold and model.

Changing the interface language, sources, query, schedule, budget, mailbox, approved recipients, delivery switches or daily limit does not affect drafts.

When the fingerprint changes because you save settings, a source updates the listing, a closed listing returns or you paste a description, `invalidate()` runs:

- **Jobs you never touched** lose their draft, score and flags, return to **New** and go through the local rules again.
- **Jobs you took into manual handling** (skipped, reopened, edited, or held as a repeat recipient) keep their status: **Review**, or **Skipped** if you skipped them. Their draft, if any, is kept and marked stale.
- **A stale draft** is never re-analyzed, matched during searches or sent. The job panel explains what changed. Check every field and choose **Confirm draft**. Confirming records the draft as current and allows a manual **Send**. Confirming never sends anything.

Saving settings without changing any of the fields above keeps current drafts valid. A job that was never matched has no fingerprint, so it goes through the local rules again on every save.

## Manual decisions

Your actions mark a job as handled by you. Handled jobs are never sent automatically, and later refreshes or settings changes keep your decision.

| Action                                 | Effect                                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Skip**                               | Moves the job to **Skipped** and remembers that you chose it                                                       |
| **Reopen**                             | Moves a skipped job back to **Review** under manual handling. A local rule can still skip it again during matching |
| **Save draft** / **Confirm draft**     | Stores your edited draft as current, clears the stale warning and keeps the job in **Review**                      |
| **Analyze with DeepSeek**              | Makes one paid match, also after a failed one                                                                      |
| **Send**                               | Asks for confirmation, then runs the [delivery sequence](#delivery-sequence) once                                  |
| **Mark as submitted**                  | Records a submission you completed elsewhere. It is allowed on closed jobs and blocks any later email for that job |
| **Interview**, **Offer**, **Rejected** | Records an outcome after a submission                                                                              |

Every action is added to the job's history with a timestamp. If the job changed since you opened it, the action is refused with **Data changed. Reopen the job.**

## Email delivery

`allowed()` and `deliver()` in `src/delivery.ts`.

### Gates for every send

Manual and automatic sends both require all of these:

- **Enable live email delivery** is on and the app is not paused;
- the profile is confirmed and the sender email is valid;
- an SMTP host is set and the app password is saved;
- the job has a draft with a valid recipient, and the draft is current, not stale;
- the job has never had a send attempt and is not final;
- the job is **Ready** or **Review**;
- the job was seen by its source in the last 24 hours (manual imports: imported or re-imported in the last 24 hours);
- fewer attempts than the **Daily send limit** have been made today.

The **Send** button appears only on an open, unskipped job with a saved draft that has a recipient, while live delivery is on. It asks for confirmation.

### Extra gates for automatic sends

During a search, an email goes out without a click only when, in addition:

- **Auto-send to approved recipients** is on;
- the job is **Ready**: no flags, a score at or above the threshold, not a possible duplicate and not under manual handling;
- the recipient is exactly the single address the listing invites, and exactly matches an entry in **Approved automatic recipients** (case-sensitive);
- the job came from a source, not a manual import, and that source is still enabled;
- the source returned the job in this same search;
- the listing has a posting date less than 7 days old;
- no attempt went to the same recipient in the last 30 days.

### Delivery sequence

```mermaid
sequenceDiagram
  participant App as AnaJobRobot
  participant SMTP as Your SMTP server
  App->>App: Check the gates, daily limit and repeat recipient
  App->>App: Render CV.pdf and the message
  App->>SMTP: Connect and log in to verify
  SMTP-->>App: OK, or an error that uses no attempt
  App->>App: Re-check everything, then reserve the attempt as Sending
  App->>SMTP: Send the message
  SMTP-->>App: Accepted means Sent. Anything else means Verify delivery
```

1. **Check** the gates above. An automatic send to a recent recipient is held in **Review** instead.
2. **Prepare** the connection: port 465 uses TLS from the start, 587 must upgrade with STARTTLS. The username is **SMTP username** or the sender email. The connection timeout is 15 seconds and the socket timeout 30 seconds. The mail library cannot read local files or URLs.
3. **Render** the message: from the sender email, to the recipient, the subject with line breaks removed, the body as plain text and `CV.pdf`.
4. **Verify** the connection and login. If this fails, nothing is recorded, no attempt is used and the job stays sendable after you fix the settings.
5. **Re-check**, without waiting on anything in between: the job is unchanged, every gate still passes, the mailbox host, port, username and password are unchanged, the daily limit still has room and, for automatic sends, the source is still enabled and the recipient is still not recent.
6. **Reserve** the attempt. The job becomes **Sending** with the attempt time, a snapshot of the sender and draft, and, for Joonow, the role and employer.
7. **Send.** If the server accepts the message, the job becomes **Sent** with the message ID in its history. On any error, timeout or crash, it becomes **Verify delivery**.

**Sent** means your SMTP server accepted the message. It does not prove the employer received it.

### Daily limit and repeat recipients

- The **Daily send limit** (default 3, up to 100) counts every reserved attempt on your local calendar day, including uncertain ones. Live delivery cannot be turned on with a limit of 0.
- An address that received an attempt in the last 30 days, compared without regard to case, puts any other job addressed to it in **Review** with **Possible duplicate. Check history.** The check runs after each match during a search, after **Analyze with DeepSeek** and inside every automatic send. If the role is genuinely different, open it in **Review** and use **Send**.

### Uncertain results

**Verify delivery** is never retried automatically. Check your mailbox's sent folder and any provider receipt. If the email went out, choose **Mark as submitted**. If the app was closed during a send, the job is changed from **Sending** to **Verify delivery** at the next start.

## Expiry and retention

The app keeps Joonow listing data for at most 24 hours after Joonow last returned it. `currentJob()` and `Store.expire()` in `src/store.ts` apply this to every Joonow job not returned by a search for 24 hours.

- **Deleted:** jobs without a pasted description, a manual decision, a submission or an attempt.
- **Archived:** everything else. The listing data is removed: the title becomes "Joonow", and the company, links, location and pay are cleared. URL identities are replaced by one-way SHA-256 fingerprints, so a returning listing is still recognized. The archive keeps your pasted description, any previous pasted description, your draft (if you handled the job or applied), history, attempt and submission times, receipt, the sent snapshot and, for submissions, the role and employer.
- **Status:** archives of open jobs become **Closed**. Submissions keep their status, and **Applications** still shows their role and employer.
- **Read-only:** an archive cannot be analyzed, edited or sent. You can copy its text, download its PDFs, record a submission and, under **Details for recording a previous application**, enter the role and company.
- **Returning listings.** If Joonow returns the listing again, the job is restored with fresh data and its match is invalidated. If you import the same URL by hand, an unsubmitted archive comes back to **Review** as a manual import with your new text, and the earlier text stays under **Previous saved description**. A submitted archive refuses the import with a warning.
- **When it runs.** The dashboard, backups and PDF downloads always show the expired view without changing stored data. The 30-second timer, each search and each import store it. A job in **Sending** is never expired mid-send.

Other housekeeping:

- **Closing** happens only for GitHub boards with complete lists and for fetched Greenhouse boards ([Job sources](#job-sources)). A closed job cannot be analyzed or emailed, but you can mark it as submitted. If the listing returns, the job reopens and goes through the rules again.
- **Backups** (**Settings → Local data → Backup**) contain everything except saved credentials, with expired Joonow data already applied.
- **Restore** validates the file, replaces all local data, removes saved credentials, pauses automation, turns live and automatic sending off and sets the schedule to **Manual**. Jobs saved as **Sending** become **Verify delivery**.

## Concurrency and recovery

- **One task at a time.** The app tracks a running search (searching, matching or sending), a manual send or analysis, and a credential save. A search does nothing while any of them runs. **Analyze with DeepSeek** is refused during a search. **Send** and **Analyze** are refused while another manual task or a credential save runs. Saving a new credential is refused during a manual task or an automatic send. Restore, clear and **Stop app** are refused while any of them runs (**Task in progress. Try again shortly.**). A manual **Send** is allowed during a search, and the shared reservation keeps both within the daily limit.
- **Atomic source updates.** Each source's merge, rules and closing happen in one database transaction with no waiting inside it.
- **Revisions.** Every saved change to a job increments its revision. Actions from the dashboard must name the current revision, so two windows cannot overwrite each other.
- **Reservation before sending.** The final check and the reservation happen with nothing in between, so the same job cannot be sent twice and two sends cannot exceed the daily limit.
- **Credentials.** The DeepSeek key and SMTP password are encrypted with Windows DPAPI for your Windows account. They pass to PowerShell through standard input, never on the command line, and run without blocking the service. If a credential changes while it is being read, the read is refused.
- **Local-only API.** The service accepts requests only for its own `127.0.0.1` address and origin. Every change needs the session token the dashboard receives.

## Settings reference

The server validates every save: text fields hold at most 50,000 characters and numbers must be finite and not negative.

| Setting                                                                             | Where                        | Default                                                                               | Accepted values                                              |
| ----------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Shared query                                                                        | Search and sources           | `desenvolvedor`                                                                       | Text                                                         |
| Search frequency                                                                    | Search and sources           | Manual                                                                                | Manual, or 30 minutes and up. The menu offers 30 min to 24 h |
| Enabled sources                                                                     | Search and sources           | All seven                                                                             | Any combination                                              |
| Greenhouse boards                                                                   | Search and sources           | `stone`                                                                               | Up to 12 codes: letters, digits, `_`, `-`                    |
| Lever boards                                                                        | Search and sources           | `ciandt`                                                                              | Up to 12 codes: letters, digits, `_`, `-`                    |
| Model                                                                               | DeepSeek API                 | `deepseek-flash`                                                                      | `deepseek-flash`, `deepseek-v4-pro`                          |
| Daily budget (USD)                                                                  | DeepSeek API                 | 0.50                                                                                  | 0 or more. 0 blocks AI requests                              |
| SMTP host, port, username                                                           | Email delivery               | empty, 465, empty                                                                     | Port 465 or 587                                              |
| Daily send limit                                                                    | Email delivery               | 3                                                                                     | Whole number up to 100. At least 1 for live delivery         |
| Approved automatic recipients                                                       | Email delivery               | empty                                                                                 | Addresses separated by commas, semicolons or lines           |
| Enable live email delivery                                                          | Email delivery               | off                                                                                   | Needs a host, a sender email and a limit                     |
| Auto-send to approved recipients                                                    | Email delivery               | off                                                                                   | Also needs live delivery                                     |
| Accepted titles, required and preferred skills, excluded terms, seniority, location | Profile → Search preferences | Titles as listed in [Local eligibility rules](#local-eligibility-rules), others empty | Terms separated by commas, semicolons or lines               |
| Remote only                                                                         | Profile → Search preferences | off                                                                                   | On or off                                                    |
| Contract                                                                            | Profile → Search preferences | Any                                                                                   | Any, CLT, PJ                                                 |
| Preferred pay, currency, period                                                     | Profile → Search preferences | 0, BRL, monthly                                                                       | Currency BRL, USD or EUR. Period monthly or yearly           |
| Minimum automation score (%)                                                        | Profile → Search preferences | 80                                                                                    | 0 to 100                                                     |
| Profile confirmation                                                                | Profile                      | off                                                                                   | Needs a name and at least one career fact                    |

## Messages and error codes

| Message                                                          | Code                     | Usual cause                                                                                   |
| ---------------------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------- |
| Automation paused                                                | `paused`                 | A search was requested while paused                                                           |
| Verify your profile first.                                       | `profile`                | Matching without a confirmed profile, name or career fact                                     |
| Add the DeepSeek key in Settings.                                | `key`                    | Matching without a saved key                                                                  |
| Daily AI budget reached.                                         | `budget`                 | The next request would pass the daily budget                                                  |
| AI output could not be verified.                                 | `evidence`               | The model's answer failed a check                                                             |
| `DeepSeek HTTP <code>`                                           | —                        | DeepSeek refused the request, for example an invalid key                                      |
| Windows vault unavailable.                                       | `vault`                  | DPAPI could not encrypt or decrypt a credential                                               |
| Check permissions, limits, listing freshness and email settings. | `blocked`                | A send or action failed a gate                                                                |
| Data changed. Reopen the job.                                    | `stale`                  | The job or a credential changed during the action                                             |
| Task in progress. Try again shortly.                             | `busy`                   | Another task is running                                                                       |
| Verify delivery                                                  | `uncertain`              | The SMTP result is unknown. See [Uncertain results](#uncertain-results)                       |
| Possible duplicate. Check history.                               | `duplicate`              | The job already had a send attempt                                                            |
| Review fields and limits before saving.                          | `settings`               | A setting is outside the accepted values                                                      |
| Record missing.                                                  | `missing`                | The job no longer exists, for example after Joonow expiry                                     |
| Check employer board names.                                      | `board`                  | Missing or invalid board code                                                                 |
| Check format and link.                                           | `format`                 | A source answered in an unexpected format, or an imported link is invalid                     |
| Connection or data error. Please retry.                          | `connection`             | Network failure, SMTP login failure or another unexpected error                               |
| Failed (beside a source on the dashboard)                        | `HTTP <code>` and others | The source request failed. **Settings → Search and sources** shows the code beside the source |

## How the automation is tested

`npm test` runs every automated test offline, with in-memory databases, simulated sources, synthetic AI answers and in-memory email.

| File                     | Covers                                                                                                                                                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tests/core.test.ts`     | Brazil eligibility, pay, preferences, URL identity, grounded facts, source parsing, restart recovery, single delivery claim                                                                                                                |
| `tests/safety.test.ts`   | Automatic delivery gates, region exclusions, DPAPI round trip, stale approvals, manual enrichment, verbatim evidence, translated numbers                                                                                                   |
| `tests/workflow.test.ts` | The exact SMTP message, isolated source failures, pause, portal jobs, cached analysis                                                                                                                                                      |
| `tests/api.test.ts`      | Local API protection, secret-free backups, minimal AI payload, budget gating                                                                                                                                                               |
| `tests/review.test.ts`   | Manual holds across settings, scans and refreshes; source completeness and board closing; deadlines; failed-answer caching; Joonow expiry and reimports; bilingual row alignment; repeat recipients; SMTP verification and uncertain sends |

Two opt-in scripts touch real services:

- `npm run smoke` reads every source with the default settings and prints how many listings and application links each returned. It stores nothing.
- `npm run test:deepseek` makes billable DeepSeek requests with fictional career data and never sends email. It reads the key from `DEEPSEEK_API_KEY` or a hidden prompt.
