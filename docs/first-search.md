# From your first search to an application

[Português do Brasil](primeira-busca.md) · [How automation works](automation.md) · [Project overview](../README.md)

Try the three fictional jobs below to learn how the app handles eligibility, duplicate listings and manual review. This exercise needs no CV, API key, mailbox or employer account. All example links use `example.org`. They do not lead to real vacancies.

## Start on Windows

**Portable package.** Extract the entire folder on Windows x64. Open **Start AnaJobRobot.cmd** beside `node.exe`. Keep the bundled folders together. Visit [the local dashboard](http://127.0.0.1:4381/) if the browser does not open. A second launch reuses the running instance.

**GitHub source.** Use a PowerShell window on Windows x64 with Git, npm and Node.js 22.18 or a later 22.x release. Authenticate with an account that has access to this private repository. If you already downloaded the source ZIP, extract it, open PowerShell in the folder containing `package.json` and start at `npm ci`.

```powershell
git clone https://github.com/burnigtm/AnaJobRobot.git
Set-Location AnaJobRobot
npm ci
npm run build
npm start
```

Open [the dashboard](http://127.0.0.1:4381/). Leave the terminal running. Use **Ctrl+C** to stop the foreground app. For a portable build, run `npm run package` from the checkout and copy the whole `release/AnaJobRobot` folder. Packaging needs internet access for the Node license.

<details open>
<summary>Already have a profile? Run this exercise with a separate, empty database.</summary>

After the build, open a **new** PowerShell window in the project folder. Pick two unused adjacent ports. This example reserves 4451 and 4452. Run these commands instead of starting the normal instance.

```powershell
$env:ANA_HOME = Join-Path $env:TEMP ("AnaJobRobot-demo-" + [guid]::NewGuid())
$env:ANA_PORT = "4451"
npm start
```

Visit [the isolated dashboard](http://127.0.0.1:4451/). Check that the job counts are zero and the sidebar says **Modo de prévia** or **Preview mode**. After the exercise, press **Ctrl+C** and close this terminal. The temporary database stays in the folder named by `ANA_HOME`. Start the normal app from another terminal or its launcher.

</details>

## Try three listings

Click **PT-BR** in the header to switch to English. Leave the default filters unchanged. Keep the schedule on **Manual** and email delivery off. Use **Import job** three times. Copy each column into a separate form, choose **Import**, then close the details panel with **Esc**.

| Field                        | Brazil                                                                                                  | Country unclear                                      | US residents only                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------- |
| Role                         | React Developer                                                                                         | Backend Developer                                    | Software Engineer                  |
| Company                      | Estúdio Exemplo                                                                                         | Example Labs                                         | Example West                       |
| Location and work mode       | Remoto · Brasil                                                                                         | Remote                                               | Remote · US only                   |
| URL                          | `https://example.org/jobs/react-br`                                                                     | `https://example.org/jobs/backend`                   | `https://example.org/jobs/us`      |
| Pay and period               | R$ 12.000 por mês                                                                                       | USD 80,000 per year                                  | Leave blank                        |
| Job language                 | Português                                                                                               | English                                              | English                            |
| Description and instructions | Vaga CLT para desenvolvimento de interfaces com React e TypeScript. Candidatura pelo portal da empresa. | Build APIs in Node.js. Apply on the company website. | US only. Experience building APIs. |
| Expected status              | **New**                                                                                                 | **Review**                                           | **Skipped**                        |

![English dashboard showing two open jobs, one awaiting review and zero sent](images/guide-home.png)

The **two open jobs** include the one awaiting review. The third job appears under **Jobs → Skipped**. On the dashboard, a dash (—) means there is no search result yet for that source. After a search, zero means the source returned no listings. **Sent today** should still read zero.

Open **Backend Developer**. Its description does not establish whether a resident of Brazil can apply. Check the employer’s eligibility requirements before proceeding. If the employer excludes Brazil, choose **Skip**.

![Review panel with the Check Brazil eligibility message and a separate Mark as submitted button](images/guide-review.png)

**Test duplicate detection.** Repeat the first import with `https://example.org/jobs/react-br?utm_source=guide`. Keep the other fields unchanged. The app strips this tracking parameter when comparing URLs. You should still have three records in **Jobs**. Distinct URLs can still refer to the same role, so check the history when you see a possible duplicate.

**Before connecting DeepSeek**, leave the isolated test instance and return to your normal one. If you used your regular database, open each fictional listing in **Jobs** and choose **Skip**. For a sample the filters already skipped, choose **Reopen** and then **Skip** to record your own decision. Confirm that all three show **Skipped**. Otherwise, a later search can spend API credits analyzing manual imports even though they cannot be emailed automatically.

## Search real sources

All seven sources start enabled. To check discovery alone, run **Search jobs** before adding a DeepSeek key. With a verified profile and a saved key, a search can trigger multiple paid analyses. With live automation enabled, it can also send eligible emails.

| Where to look                       | What to change in Settings                                                                       | What to expect                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend Brasil and Front-End Brasil | Disable either board if you do not want its results                                              | Each board returns up to 40 open items, including pull requests that the app filters out. Check the original application instructions.                                                                                                                                                                                                        |
| Joonow                              | Change the search term, initially `desenvolvedor`                                                | Brazil and international remote queries. Open the original listing if the description is absent, then paste it into the job panel. After 24 hours without a refresh, the cached listing expires. Find pasted descriptions and saved drafts in **Jobs → Closed** under Joonow. You can copy them, but you cannot send from an expired listing. |
| Greenhouse and Lever                | The app searches `stone` and `ciandt` by default. Replace or extend these board lists as needed. | These are selected company boards. Supply up to 12 comma-separated codes per service. Lever requests up to 80 results per board.                                                                                                                                                                                                              |
| Gupy and Sólides                    | Adjust the shared query or use **Portal** beside the service                                     | Candidate searches return links to the employer’s application flow.                                                                                                                                                                                                                                                                           |
| LinkedIn and other sites            | Choose **Import job** and paste the full description and link                                    | The URL alone does not fetch the vacancy. Manual imports never qualify for automatic email.                                                                                                                                                                                                                                                   |

The dashboard shows the latest source counts. They can include listings that the local rules skip or merge. A failure on one source leaves the others available. Open **Jobs** to narrow the current list by text, source, status, work mode or language. Change **Profile** to affect future decisions.

## Prepare one application

**Save edits before changing settings.** Changes to the profile, filters, threshold, model or listing can invalidate a match. The app may replace unedited drafts. Your saved edits stay in **Review**. Check the recipient and every field, then choose **Confirm draft** to allow manual sending. Confirmation itself sends nothing. Saving unchanged settings keeps a current draft valid.

**Upgrading from the original build?** Leave auto-send off, copy important drafts and back up your data before updating. The old build could discard saved edits after a change and clear a review decision when a version was missing. Check your queue before enabling automation.

1. **Profile → Professional details.** Enter your name, sender email and links. Import a text PDF, DOCX or TXT of up to 6,000,000 bytes. PDF extraction reads the first 15 pages. Pasting text also works. Check for duplicated lines after another import. Remove identifiers and contact details from career facts.
2. Put one complete, verified fact on each line. Separate Portuguese and English versions with `||`. Use the following examples only if they are true for you.

   ```text
   Desenvolvi APIs em TypeScript || Built APIs in TypeScript
   Criei testes de interface com Playwright || Built UI tests with Playwright
   ```

3. Enter answers you authorize the app to use, one per line. Specify the contract, amount, currency and period for any salary answer. A preferred salary is a filter only. Confirm the facts and save. Editing personal details requires confirming them again.
4. **Profile → Search preferences.** Use comma-separated terms. A title needs one accepted term. An excluded term can skip a job. A required technology that the posting never mentions calls for review. Preferred skills help rank matches. Compare CLT and PJ terms separately. The app does not convert currencies or annual pay to monthly pay.
5. **Settings → DeepSeek API.** Enter a [key from your own account](https://platform.deepseek.com/), choose the model and save. The default model identifier is `deepseek-flash`. The provider controls which version serves this alias. The default daily estimate is USD 0.50. Set it to zero to block new AI requests. The estimate reserves capacity before calling the service. Provider billing is authoritative.
6. For one listing, choose **Analyze with DeepSeek**. The app sends up to the first 10,000 characters of the description, plus the job title, location, required technologies, preferences, career facts and reusable answers for analysis. It adds profile contact details locally. Masking has limits, so remove sensitive content before confirming your profile. The interface language and the requested document language may differ.
7. Inspect the quoted evidence, gaps and score. The default automatic threshold is 80%. A score alone cannot trigger delivery. Check every fact, translation and missing answer. Edit the CV, letter, answers and email separately. Choose **Save draft** and inspect the downloaded PDFs. Edits to answers or the letter do not update the email body automatically.

## Choose how to apply

| Method          | Action                                                                                                    | How to verify                                                                                          |
| --------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Employer portal | Choose **Open job**, finish the form and submit on the employer’s site.                                   | After the portal confirms receipt, choose **Mark as submitted**. This button records an event locally. |
| Manual email    | Configure a mailbox below. Check the exact recipient, subject, body and PDF. Choose **Send** and confirm. | The SMTP server’s acceptance is logged. It cannot prove inbox delivery.                                |
| Automatic email | Enable both email switches and list exact permitted addresses.                                            | Check **Applications** for accepted messages. Look in **Review** or **Jobs** for uncertain attempts.   |

**Already applied when the listing closed?** Open **Jobs → Closed**, select the job and choose **Mark as submitted**. This records the application locally and protects it against repeat delivery if the job returns. You cannot analyze, edit or send a closed listing. Record interviews and offers in **Applications**.

**Joonow history.** After 24 hours without a refresh, the app removes the cached listing and its links. Your application history keeps the role and employer recorded when you marked the job as submitted or attempted delivery. If you are recording an earlier submission from a saved archive, expand **Details for recording a previous application** to enter the role and company. Older archives without those details show the saved subject or a short identifier.

**To reuse an expired job**, first verify that the employer is still accepting applications. Choose **Import job**, enter the same URL and paste the current description. An unsubmitted archive returns to **Review** as a manual import. Open **Previous saved description** to compare the earlier paste if it changed. Check any saved draft before confirming it. An existing submission or unresolved email attempt blocks a second import and leaves your text in the form.

**Test email with an inbox you control.** A test sends a real email and the attached CV. Use fictional content and your own recipient address.

1. Keep the search schedule on **Manual**. In **Settings → Email delivery**, set your provider’s SMTP host, username and app password. Use port 465 for implicit TLS or 587 for STARTTLS as directed by the provider. The profile email is the sender. If the provider only permits OAuth, use a different supported mailbox or apply manually.
2. Set the daily limit to one. Leave **Auto-send to approved recipients** off and the address list empty. Select **Enable live email delivery**, confirm and save. If you made a separate demo instance, use its own profile and credentials.
3. In a fresh test draft, enter your own recipient address, save and recheck the body. Send once. The app attaches `CV.pdf`. If a separate cover letter file is required, download it and use a channel that accepts the extra file.
4. Check the message and attachment in your mailbox. Switch live delivery off and save when finished.

**Automatic email requires all conditions.** The app must be running, unpaused, configured for live and automatic sending, and under the daily limit. The job must come from a source refreshed during the current search with a posting date less than seven days old, seen within 24 hours. It must be **Ready**, with a current draft, no review flags, no possible duplicate and no prior attempt. The description must invite email applications and identify one address that exactly matches an approved entry. An edited draft needs manual review. The default cap is three attempts per local day, including uncertain attempts.

**If the address was used recently**, another attempt to that recipient in the last 30 days flags a possible duplicate. Check the job and your history. For a distinct role, use **Send** in **Review**. A failed SMTP connection or login check uses no attempt. Check the settings before retrying.

Use **Applications** to record **Interview**, **Offer** or **Rejected**. Find **Verify delivery** in **Review** or **Jobs**. These attempts have no confirmed submission time and stay out of **Applications** until you confirm them. Check the mailbox and any provider receipt before recording a submission. The app blocks automatic retries on that record.

## Troubleshooting

| Symptom                               | Next check                                                                                                                                                             |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No jobs appear                        | Check enabled sources, the selected boards and the **Skipped** filter. Clear the search box. Review employer title terms in **Profile**.                               |
| AI output could not be verified       | The app skips automatic retries for the same inputs. Check the job and profile. Choose **Analyze with DeepSeek** for a new paid attempt.                               |
| No draft appears                      | Check profile confirmation, job description, API key, remaining budget and the original job rules. A skipped listing may still fail a mandatory rule after reopening.  |
| A high score still shows Review       | Read the flags. A portal step, salary question, translation, conflicting location or special instruction can require your attention.                                   |
| The Send button is missing or blocked | Confirm live delivery, mailbox password, valid sender and recipient, saved draft, job freshness, pause state and daily limit. Do not bypass a previous attempt.        |
| The browser tab closed                | Reopen the local URL. **Pause** prevents new scheduled work and email delivery. An in-flight request can finish. **Settings → Stop app** shuts down the local service. |
| The launcher fails                    | Check `%LOCALAPPDATA%\AnaJobRobot\startup.log`. The default ports are 4381 and 4382. Run only one instance per database.                                               |

**Before upgrading**, choose **Settings → Local data → Backup** and protect the exported JSON as personal data. Stop the app, replace the portable folder or rebuild the source and reopen it. The database lives outside the build folder under `%LOCALAPPDATA%\AnaJobRobot` unless you set `ANA_HOME`.

**Restore** replaces the active data. Use only a trusted export. Restore pauses automation, resets scheduling to manual and disables sending. Reconnect credentials, reconcile applications sent since the backup, and check the filters before choosing **Resume**. Keep a separate copy of the original backup until you verify the restored history.
