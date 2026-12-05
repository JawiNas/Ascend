# Ascend — CV screening & rebuild

Ascend screens a CV the way a senior compliance and financial-crime recruiter does in six seconds, then rebuilds it for a specific job: ATS-ready, correct for the destination country, and never padded with experience the candidate doesn't have.

## What it does

**CV Studio**
- Upload a CV (Word, PDF, scanned PDF, photos, or pasted text) and paste the job advert
- Pick the country (40+), industry and role family; optionally company, job title, hiring manager, length, seniority, tone and output language (English, Arabic, French, German, Spanish, Portuguese, Italian, Dutch)
- Get a recruiter's **six-second verdict** (Advance / Maybe / Reject) on the original CV, with reasons
- **ATS keyword match** score before and after, plus the honest ceiling given real experience
- Rebuilt **CV**, **cover letter** and **recruiter message**, streamed live
- **Interview kit**: likely questions with talking points, LinkedIn headline/About/skills, and thank-you and follow-up emails
- **Before / after** view with matched keywords highlighted
- Three ATS-safe **CV templates** (Classic, Modern, Compact)
- Edit any document in place, or ask Ascend for a change ("make it shorter"), with undo and reset
- Export to **PDF** or **Word**; copy to clipboard
- **Load a sample** to try it without a real CV

**Applications tracker**
- Every tailored application is saved on the device with its documents
- Status (Drafted, Applied, Interviewing, Offer, Rejected, Withdrawn), applied date, follow-up date and notes
- Follow-up reminders flag applications that have gone quiet
- Search, filter, and export to CSV

**PDF merger**
- Combine PDFs and images in any order into one PDF, optionally on A4
- Shrink to a quality level or to a size limit (e.g. 2 MB) for email or portals
- Runs entirely in the browser

## Project layout

```
public/index.html        page markup
public/assets/app.css    styles
public/assets/app.js     app logic (runs in the browser)
public/vendor/           PDF/Word libraries, self-hosted (CDN fallback)
api/generate.js          POST /api/generate — builds the prompt, streams Claude's reply
api/health.js            GET  /api/health   — tells the page whether a server key is set
api/_prompts.js          all prompts live on the server
api/_lib.js              shared helpers: key handling, rate limits, error messages
vercel.json              function time limits and security headers
```

## Deploying on Vercel

The project is connected to GitHub, so **every push to `main` deploys automatically**.

Environment variables (Vercel → Project → Settings → Environment Variables):

| Name | Required | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Your key from console.anthropic.com. Stays on the server. |
| `ACCESS_CODE` | No | If set, visitors must enter this code in Settings before generating. Use it to stop strangers spending your credit. |
| `ASCEND_MODEL` | No | Override the Claude model (default `claude-sonnet-5-5`). |

After changing a variable, redeploy (Deployments → ⋯ → Redeploy).

Built-in protections: per-visitor hourly limit (25 generations), prompts kept server-side so the endpoint can't be used as a general AI proxy, generation stops if the visitor closes the tab.

### Deploy from the command line instead

```
npx vercel          # first time: link the folder to the project
npx vercel --prod   # deploy to production
```

## Privacy

CVs are read in the browser. The CV text and job advert are sent to the AI only when the visitor presses the button; nothing is stored on the server. Saved applications live in the visitor's own browser storage.
