# AnaJobRobot

A private Windows x64 web app for developers seeking Brazilian and international remote work from Brazil. [Guia em português](GUIA.md).

**First time here?** Follow the [illustrated walkthrough](docs/first-search.md) or [passo a passo em português](docs/primeira-busca.md). Try three sample jobs without a DeepSeek key, email account or live application. The examples show why a listing can be open and still need review.

| I want to…                                 | Start here                                                             |
| ------------------------------------------ | ---------------------------------------------------------------------- |
| Run the source code from GitHub            | [Windows setup](#start)                                                |
| See what the dashboard counts mean         | [Three sample jobs](docs/first-search.md#try-three-listings)           |
| Set up paid matching and check a CV        | [DeepSeek and documents](docs/first-search.md#prepare-one-application) |
| Decide when an application can leave my PC | [Delivery controls](docs/first-search.md#choose-how-to-apply)          |
| Fix a problem or restore a backup          | [Troubleshooting](docs/first-search.md#troubleshooting)                |
| Know exactly what runs without a click     | [How automation works](docs/automation.md)                             |

## Start

If you have a **portable Windows build**, extract the whole folder and open **Start AnaJobRobot.cmd**. The package includes Node and its production dependencies. GitHub’s **Code → Download ZIP** contains source code and needs the build steps below.

The launcher opens http://127.0.0.1:4381 in the default browser. A second launch reopens the dashboard. Closing the tab leaves the scheduler running. Stop it in Settings before replacing the application folder.

For a source checkout on Windows x64, use Node 22.18 or a newer Node 22 build and npm. The project .npmrc targets Windows x64. The app uses the system certificate authorities.

```powershell
npm ci
npm run build
npm start
```

Open http://127.0.0.1:4381. Press Ctrl+C in the terminal to stop a foreground run. Run **npm run package** to build a portable folder in release/AnaJobRobot. Packaging downloads the matching Node license. Keep that folder intact. For a fresh release use a clean checkout to avoid stale assets.

## First run

1. Change PT-BR to English in the header if needed. Use **Search jobs** for a free search before configuring AI. Search from the dashboard contacts enabled sources. Searches repeat only after you select a frequency in Settings. A sleeping or powered-off PC cannot run tasks.
2. In **Profile**, import a text PDF, DOCX or TXT under 6 MB, or paste verified career facts. Check extraction, remove personal identifiers and put each complete fact on its own line. Scanned images need manual transcription. Use Portuguese and English on one line, separated by two vertical bars. For example, “Desenvolvi APIs REST || Built REST APIs”. Add contract-specific approved answers and set title, stack, location, seniority, contract and salary rules. Confirm the facts and save.
3. In **Settings**, enter a fresh [DeepSeek key](https://platform.deepseek.com/). The default [deepseek-flash alias](https://api-docs.deepseek.com/) served V4.1-Flash-1214 at release. The provider may change its alias. The UI also supports V4 Pro. [Prices](https://api-docs.deepseek.com/quick_start/pricing) are estimated using uncached peak rates. A conservative estimate reserves capacity before each call. Failures without usage data keep the reservation for the day. This is a local throttle, not a provider spending guarantee.
4. Import a listing, open its details and choose **Analyze with DeepSeek**, or run a search to assess eligible jobs. Once credentials and profile are ready, a search may make multiple paid calls within the budget. Jobs without descriptions accept pasted text. Paid AI requires internet and a funded key. A blank profile, missing key or exhausted budget still permits discovery.
5. Inspect reasons and source instructions in **Review**. Download the tailored CV or letter, copy individual answers or edit the draft. The model selects relevant verified facts and ranks them. The app composes the documents locally and flags generated translations for review. Editing an answer or letter does not silently rewrite the email body. Check the email separately. Unsupported PDF characters may render as question marks. Review exported files before relying on them.
6. **Email sending starts disabled.** Configure an authorized SMTP mailbox, authenticated user and app password. Port 465 uses implicit TLS and 587 requires STARTTLS. The profile email is the sender. OAuth-only mailboxes need a different SMTP service. Use your own test mailbox first. A manually confirmed email attaches the CV PDF. No email is sent by clicking an external link.

## What can be automated

- [Backend Brasil](https://github.com/backend-br/vagas) and [Front-End Brasil](https://github.com/frontendbr/vagas) provide up to 40 recent open issues per search. [Joonow](https://www.joonow.com/pt-br/desenvolvedores) supplies Brazilian and international results through two queries. [Joonow terms](https://www.joonow.com/pt-br/termos-da-api) require attribution, original URLs and refresh within 24 hours. Unrefreshed Joonow listings expire. Keep the application personal.
- [Greenhouse](https://docs.greenhouse.io/job-board.html) and [Lever](https://github.com/lever/postings-api) read employer boards. Change the comma-separated board identifiers in Settings, up to 12 per service. Starter boards are stone and ciandt. Lever requests up to 80 listings per board. A search is a sample, not a complete market index.
- [Gupy](https://portal.gupy.io/) and [Sólides](https://vagas.solides.com.br/) use official candidate search tools. If a source fails, check Settings for its status, use its portal link and import the description. LinkedIn and other portals support manual paste. Using an employer website still requires the applicant to complete its form. No employer API credentials or automated portal clicks are used.
- To enable automatic email, separately turn on live sending and automatic sends, add exact permitted addresses and set a daily cap. Only freshly collected listings less than seven days old with explicit email instructions, an exact approved address and no review flag qualify. Unknown residence rules, contract conflicts, possible duplicates, special instructions and missing answers require review. Automated screening uses heuristics and can make mistakes. Keep preview mode until the rules work for your searches.
- **Pause** stops future work. It cannot recall a request already sent. The app preserves uncertain deliveries for reconciliation with the mailbox before marking them sent. SMTP acceptance is not proof of inbox delivery. Mark a portal submission only after the portal confirms it. Record interviews, offers and rejections under Applications.

## Privacy and recovery

Local SQLite data and startup logs live under %LOCALAPPDATA%\AnaJobRobot. Windows DPAPI encrypts saved keys and app passwords for the current Windows login. Profile and job data are ordinary local files. Use a trusted PC. The dashboard binds to loopback and expects a local session for changes. Keep ports 4381 and 4382 private. The app does not provide multiuser access control.

DeepSeek receives job content, preferences, career facts and saved answers for matching. The app masks common contact patterns and adds profile contact fields locally. Redaction cannot catch every identifier. Remove sensitive content yourself before confirming a profile. Job services receive search requests. Only the configured submission method receives application materials.

Export a backup before updates. Backups contain personal data and exclude stored secrets. Restore only your own trusted copy. Restoring replaces the database contents, pauses automation and requires reconnecting credentials. An old backup cannot know about more recent sends. Check your sent folder before resuming. Settings also offers local data deletion. Remove exported copies separately.

## Development and verification

- **npm test** runs local tests with synthetic data. **npm run build** type-checks and builds both bundles.
- **npm run smoke** makes read-only searches against all seven sources. Counts vary. **npm run test:deepseek** makes two billable calls with fictional data and checks PDF text. It reads DEEPSEEK_API_KEY from the process or a hidden terminal prompt. Never put keys in files committed to Git.
- Use ANA_HOME and ANA_PORT for an isolated test instance. The adjacent port is reserved for single-instance control. ANA_NO_BROWSER=1 suppresses the browser on launch.
- src/sources.ts owns feed translation, src/core.ts the local policy, src/ai.ts and validation.ts the model boundary, src/delivery.ts mail, src/store.ts persistence and src/app.ts scheduling and local HTTP. src/ui contains React, local fonts and illustrations. Add a source parser fixture, test failure isolation and run a live read before enabling a new integration.
- To upgrade, stop the app, export a backup first, replace the portable folder and reopen it. For source installs, rerun npm ci and npm run build. To recover, use the previous build and its matching backup. Never run multiple instances against one database.

The local source-module approach draws on [Vaga Radar](https://github.com/mmaxjr/vaga-radar). This implementation uses public feeds, candidate tools and manual imports.
