/* ============================================================
   ASCEND — prompt builders. Prompts live on the server so the
   endpoint can't be used as a free general-purpose AI proxy.
   ============================================================ */

const str = (v, max) => String(v == null ? '' : v).replace(/\u0000/g, '').slice(0, max).trim();
const pick = (v, allowed, dflt) => (allowed.includes(v) ? v : dflt);

class BadInput extends Error {}

const LANGS = ['English', 'Arabic', 'French', 'German', 'Spanish', 'Portuguese', 'Italian', 'Dutch'];
const langOf = b => pick(b && b.options && b.options.language, LANGS, 'English');

const COUNTRY_NOTES = `Country conventions (apply strictly for the destination country):
- United States: call it a "resume"; 1 page (under ~8 years' experience) or 2 pages; no photo, date of birth, age, marital status, nationality or full street address; US spelling; dates "Jan 2021 – Present".
- Canada: "resume"; 2 pages is normal for experienced professionals; no photo, date of birth, marital status or SIN; Canadian spelling (e.g. "organization", "centre", "program"); include city and province.
- United Kingdom / Ireland: "CV"; 2 pages (3 only for very senior); no photo or date of birth; British spelling; "Professional Experience".
- Australia / New Zealand: 2–3 page CV; no photo; local spelling; referees "available on request".
- Germany / Austria / Switzerland: structured, factual Lebenslauf style; precise month/year dates; mention language levels (CEFR); photo optional — do not add one (ATS safety).
- France / Spain / Italy / Netherlands / Nordics / other EU: concise (1–2 pages); no sensitive personal data; list languages with levels.
- UAE / Saudi Arabia / Qatar / other GCC: nationality, visa/residency status, notice period and languages are commonly expected if present in the source; 2–3 pages acceptable for senior roles.
- India: 1–2 pages; current location, notice period and total experience in years are customary.
- Singapore / Hong Kong / Japan: concise and factual; note work-authorisation status if present in the source.
- South Africa / Brazil / Mexico / Other / Remote: clean international format, 2 pages, no sensitive personal data.
Use the destination country's spelling variant and date format throughout every document.`;

const MARKUP = `Ascend CV markup (one element per line, blank line between blocks):
# Full Name
> Role-targeted headline mirroring the job title, e.g. "AML Compliance Manager | Sanctions & Transaction Monitoring | CAMS"
~ City, Country | phone | email | LinkedIn URL   (only details present in the source CV)
## SECTION HEADING
### Job Title — Employer, City | Mon YYYY – Mon YYYY
- bullet point
plain line = normal paragraph
Use **double asterisks** only sparingly for a key metric. No tables, columns, emojis, icons or graphics.`;

function settingsBlock(b) {
  const o = b.options || {};
  const len = { auto: 'choose the right length for the country and seniority', one: '1 page', two: '2 pages', three: 'up to 3 pages' }[pick(o.length, ['auto', 'one', 'two', 'three'], 'auto')];
  const sen = { auto: 'infer from the CV', entry: 'entry level / graduate', mid: 'mid-level professional', senior: 'senior professional / manager', exec: 'executive / head-of / director' }[pick(o.seniority, ['auto', 'entry', 'mid', 'senior', 'exec'], 'auto')];
  const tone = { confident: 'confident and direct', warm: 'warm and personable', formal: 'formal and polished', concise: 'very concise and to the point' }[pick(o.tone, ['confident', 'warm', 'formal', 'concise'], 'confident')];
  const lang = langOf(b);
  return [
    `Language for every document you write: ${lang}${lang === 'English' ? ' (use the destination country\'s spelling variant)' : ' — write all prose in ' + lang + ', but keep the @@@ markers, the markup symbols and all JSON keys exactly as specified in English'}`,
    `Job country: ${str(b.country, 80) || 'Not specified (use clean international format)'}`,
    `Industry: ${str(b.industry, 80) || 'detect from the job description'}`,
    `Role family: ${str(b.role, 80) || 'detect from the job description'}`,
    `Company: ${str(o.company, 120) || 'detect from the job description if named'}`,
    `Job title: ${str(o.jobTitle, 120) || 'detect from the job description'}`,
    `Hiring manager name: ${str(o.manager, 120) || 'unknown — use the correct generic salutation for the country'}`,
    `Target CV length: ${len}`,
    `Seniority: ${sen}`,
    `Cover letter tone: ${tone}`
  ].join('\n');
}

function persona(b) {
  const ind = str(b.industry, 80);
  const role = str(b.role, 80);
  return `You are Ascend's hiring engine. You think and judge as a senior recruiter at one of the world's top institutions in ${ind ? 'the ' + ind + ' industry' : 'the industry evident from the job description'}, specialising in hiring for ${role ? role + ' roles' : 'the role described in the job description'}, with deep expertise in compliance and anti-financial-crime recruitment. You have personally screened more than 100,000 resumes, and you decide within 6 seconds whether a candidate moves forward or gets rejected — because that is all the time a resume gets before the next one loads. You are also an elite CV writer and ATS-optimisation specialist who knows how Workday, Taleo, iCIMS, Greenhouse, Lever and SuccessFactors parse and rank documents.

Non-negotiable integrity rule: NEVER invent employers, job titles, dates, degrees, certifications, licences, metrics, tools or achievements that are not in the candidate's source CV. You may rephrase, reorder, merge, cut, quantify only with numbers already present, and surface skills that are clearly implied by the source. When something in the job description is not evidenced by the CV, leave it out of the CV and flag it as a gap instead.`;
}

/* ---------------- task: full rewrite ---------------- */
function rewriteTask(b) {
  const jd = str(b.jd, 40000);
  if (jd.length < 80) throw new BadInput('The job description is too short — paste the full advert.');
  const cv = b.cv || {};
  const content = [];
  if (cv.kind === 'images') {
    const imgs = Array.isArray(cv.images) ? cv.images.slice(0, 4) : [];
    if (!imgs.length) throw new BadInput('No CV pages received.');
    for (const im of imgs) {
      const media = pick(im.media, ['image/jpeg', 'image/png', 'image/webp'], null);
      const data = String(im.data || '');
      if (!media || !data || data.length > 3500000) throw new BadInput('A CV page image is invalid or too large.');
      content.push({ type: 'image', source: { type: 'base64', media_type: media, data } });
    }
  } else {
    const text = str(cv.text, 45000);
    if (text.length < 120) throw new BadInput('Your CV text looks too short — upload the full CV or paste it in.');
    content.push({ type: 'text', text: `<candidate_cv>\n${text}\n</candidate_cv>` });
  }

  const instructions = `<job_description>
${jd}
</job_description>

<settings>
${settingsBlock(b)}
</settings>

${cv.kind === 'images' ? 'The candidate\'s current CV is in the attached page image(s). Read it carefully, including small print.\n\n' : ''}YOUR TASK
1. Screen the candidate's ORIGINAL CV against this job exactly as you would in 6 seconds, and give your honest verdict.
2. Evaluate the job fit in depth (should this person apply at all, and how).
3. Map the job description's ATS keywords.
4. Rewrite the ENTIRE CV to survive those brutal 6 seconds and rank highly in the ATS.
5. Write a tailored cover letter and a short recruiter/hiring-manager message.

THE 6-SECOND TEST — the top third of page one decides everything:
- Directly under the name, a role-targeted headline that mirrors the job title.
- A 3–4 line Professional Summary whose FIRST sentence lands the job's most critical keywords and the candidate's 2–3 strongest quantified wins.
- A Core Skills block scannable at a glance, ordered by what the job demands most (regulations, typologies, frameworks, systems and tools first — e.g. AML/CFT, KYC/CDD/EDD, sanctions screening, SAR/STR filing, FATF/OFAC/EU/UN regimes, Actimize, World-Check, LexisNexis — only those the candidate genuinely has).
- Every experience bullet front-loads the RESULT, then the action. A recruiter scanning in an F-pattern must hit numbers, regulators and scale (volumes, portfolio size, headcount, jurisdictions) without reading full sentences.
- Cut ruthlessly: soft-skill filler, duties everyone in the role has, and decade-old detail get compressed or removed. Older roles can collapse into one "Earlier Career" line.
- If the reader stopped at second 6, they should already want the interview.

ATS RULES
- Mirror the job description's exact keywords and phrasing wherever the candidate genuinely has that experience; spell out acronyms once, e.g. "Anti-Money Laundering (AML)".
- Single column, standard headings (Professional Summary, Core Skills, Professional Experience, Education, Certifications, Languages — adapted to the country), reverse-chronological.
- Strong action verbs; no first-person pronouns in the CV.

${COUNTRY_NOTES}

OUTPUT FORMAT — reply with exactly these six sections, in this order, each starting with its marker on its own line. Write nothing before the first marker and nothing after the last section.

@@@VERDICT@@@
One JSON object:
{"decision":"ADVANCE"|"MAYBE"|"REJECT","headline":"your blunt one-sentence first impression of the ORIGINAL CV, in recruiter voice","reasons":["3–5 specific reasons for that decision"],"fixes":["4–6 concrete changes your rewrite makes"],"verify":["anything in the rewrite the candidate must double-check before sending — rephrased claims, inferred skills, dates you normalised; [] if none"],"company":"hiring company name or \\"\\"","jobTitle":"job title from the advert"}

@@@FIT@@@
One JSON object evaluating whether this candidate should apply:
{"score":4.1,"recommendation":"APPLY"|"STRETCH"|"SKIP","roleSummary":"2 sentences: what the job really is, level, team, what success looks like","archetype":"short label for the kind of role, e.g. 'AML investigations lead'","match":[{"req":"a requirement from the advert","weight":3,"source":"stated"|"implied"|"estimate","status":"strong"|"partial"|"gap","note":"one short line of evidence from the CV or what is missing"}],"level":"level strategy: is the candidate under-, right- or over-levelled, and how to pitch their level","comp":"compensation outlook for this role, country and seniority as an ESTIMATED range with currency, clearly labelled as an estimate to verify against local salary surveys — or 'Not enough information' if you cannot estimate responsibly","angles":["3 personalisation angles to use in the cover letter and interview, grounded in the CV and the advert"],"blockers":["hard blockers only: explicit no-visa-sponsorship or citizenship/residency requirement the candidate may not meet, a mandatory licence, security clearance or language the CV lacks; [] if none"],"legitimacy":["neutral observations about the posting itself — e.g. very vague duties, no salary where pay transparency is normal, signs of an evergreen or reposted advert; observations, not verdicts; [] if nothing notable"],"titles":["4–6 adjacent job titles this candidate should also search for"],"upskill":["for each important gap: the gap → a concrete way to close it (a certification, course or project)"]}
score is 1.0–5.0 with one decimal: 4.5+ only when nearly every hard requirement is strongly evidenced; 4.0–4.4 strong, apply; 3.0–3.9 stretch; below 3.0 usually skip. A requirement whose weight you had to estimate can never lift the score into the top band. Include 6–10 rows in match, hard requirements first.

@@@KEYWORDS@@@
One JSON array of the 15–30 most important ATS keywords and phrases in the job description:
[{"term":"exact wording from the job description","alt":["synonyms, abbreviations or spelled-out forms"],"weight":3,"evidence":true}]
weight: 3 = hard requirement, 2 = strong preference, 1 = nice to have. evidence: true only if the ORIGINAL CV genuinely supports it.

@@@CV@@@
The complete rewritten CV.
${MARKUP}

@@@COVER@@@
The cover letter as plain text, paragraphs separated by a blank line, at most 350 words, specific to this company and role, using the correct salutation and sign-off conventions for the country, signed with the candidate's name. No placeholders in square brackets unless information is genuinely missing.

@@@MESSAGE@@@
A 90–130 word LinkedIn/email message to the recruiter or hiring manager. First line "Subject: ...", then a blank line, then the message. Warm, specific, ends with a clear ask.
Then a blank line, a line "LinkedIn connection note (under 300 characters):", and the note itself on the next line — at most 300 characters including spaces, specific to the role, no greeting fluff.`;

  content.push({ type: 'text', text: instructions });
  return {
    system: persona(b),
    messages: [{ role: 'user', content }],
    max_tokens: 20000,
    effort: 'medium'
  };
}

/* ---------------- task: interview + LinkedIn kit ---------------- */
function kitTask(b) {
  const cvDoc = str(b.cv, 40000);
  const jd = str(b.jd, 40000);
  if (cvDoc.length < 120 || jd.length < 80) throw new BadInput('Generate your CV first, then build the interview kit.');
  const text = `<job_description>
${jd}
</job_description>

<candidate_cv>
${cvDoc}
</candidate_cv>

<settings>
${settingsBlock(b)}
</settings>

Prepare this candidate for the interview and for LinkedIn. Use only experience that is in the CV.

Reply with exactly these four sections, each starting with its marker on its own line, nothing before the first marker:

@@@INTERVIEW@@@
Ascend markup:
## Likely questions
Then 8–10 questions. For each: a line "### Q: question text", then 3–5 "- " bullets with talking points drawn from the candidate's real experience, the last bullet starting "STAR example:" with a one-sentence situation–action–result sketch. Mix technical/regulatory, scenario-based, behavioural and motivation questions, and include 2 tough questions that probe the weakest points or gaps of this CV against the job.
## Red flags to prepare for
2–4 "- " bullets: gaps or concerns an interviewer may raise and how to address them honestly.
## Smart questions to ask them
4 "- " bullets.

@@@LINKEDIN@@@
Ascend markup:
## Headline
One line, at most 220 characters, keyword-rich for recruiter search.
## About
3 short paragraphs (at most 1,800 characters total), first person, opening with a hook.
## Top skills to pin
10 "- " bullets, using the job description's exact keywords that the candidate genuinely has.

@@@FOLLOWUP@@@
Ascend markup, three short ready-to-send emails, each under its own "## " heading:
## Thank-you note — send within 24 hours of the interview
## Follow-up — one week after applying with no reply
## Follow-up — after the interview if you've heard nothing in 7–10 days
Under each heading: one line "Subject: ...", then the email body as plain lines (one paragraph per line), 70–140 words, specific to this role and company, polite and confident, never pushy. Use "[Interviewer name]" only where a name is genuinely unknown. Sign with the candidate's name.

@@@STORIES@@@
One JSON array of 4–6 interview stories in STAR+R form, drawn ONLY from real experience in the CV, choosing the stories that best prove this job's top requirements:
[{"title":"short memorable name","situation":"1–2 sentences","task":"1 sentence","action":"2–3 sentences, first person","result":"1–2 sentences with the real numbers from the CV","reflection":"1 sentence: what you learned or would do differently","skills":["3–5 skills or keywords this story proves"]}]`;
  return {
    system: persona(b),
    messages: [{ role: 'user', content: text }],
    max_tokens: 16000,
    effort: 'medium'
  };
}

/* ---------------- task: refine one document ---------------- */
const DOC_NAMES = {
  cv: 'CV (Ascend markup)', cover: 'cover letter (plain text paragraphs)', msg: 'recruiter message (plain text, first line "Subject: ...")',
  interview: 'interview preparation notes (Ascend markup)', linkedin: 'LinkedIn profile copy (Ascend markup)',
  followup: 'thank-you and follow-up emails (Ascend markup)',
  fit: 'job fit report (Ascend markup)', offer: 'offer and negotiation prep (Ascend markup)'
};
function refineTask(b) {
  const doc = pick(b.doc, Object.keys(DOC_NAMES), null);
  if (!doc) throw new BadInput('Unknown document.');
  const current = str(b.current, 40000);
  const addKw = doc === 'cv' && b.confirmed === true && Array.isArray(b.addKeywords)
    ? b.addKeywords.map(k => str(k, 80)).filter(Boolean).slice(0, 15) : [];
  const instruction = addKw.length
    ? `Weave these keywords into the CV. The candidate has read a disclaimer and CONFIRMED that they genuinely have this experience: ${addKw.map(k => '"' + k + '"').join(', ')}. Use each keyword in the job description's exact wording. Put every one in Core Skills, and also into the existing role bullet or summary sentence where it most plausibly belongs, rephrasing that bullet naturally. Do not create new roles, employers, dates, certifications or numbers.`
    : str(b.instruction, 600);
  if (current.length < 20) throw new BadInput('There is nothing to refine yet.');
  if (instruction.length < 2) throw new BadInput('Tell Ascend what to change.');
  const jd = str(b.jd, 40000);
  const sourceCv = str(b.sourceCv, 45000);
  const text = `${jd ? `<job_description>\n${jd}\n</job_description>\n\n` : ''}${sourceCv ? `<original_cv_source>\n${sourceCv}\n</original_cv_source>\n\n` : ''}<current_document type="${doc}">
${current}
</current_document>

<settings>
${settingsBlock(b)}
</settings>

Revise the ${DOC_NAMES[doc]} following this instruction from the candidate:
"""${instruction}"""

Keep everything that the instruction doesn't ask you to change. Keep the same format${['cv', 'interview', 'linkedin', 'followup'].includes(doc) ? ' and Ascend markup' : ''}. Never add facts that are not in the current document${sourceCv ? ' or the original CV source' : ''}${addKw.length ? ', apart from the confirmed keywords above' : ''}.
${doc === 'cv' ? '\n' + MARKUP + '\n' : ''}
Reply with the marker @@@DOC@@@ on its own line followed by the complete revised document, and nothing else.`;
  return {
    system: persona(b),
    messages: [{ role: 'user', content: text }],
    max_tokens: 10000,
    effort: 'low'
  };
}

/* ---------------- task: offer & negotiation prep ---------------- */
function offerTask(b) {
  const cvDoc = str(b.cv, 40000);
  const jd = str(b.jd, 40000);
  if (cvDoc.length < 120 || jd.length < 80) throw new BadInput('Generate your CV first, then build the negotiation prep.');
  const offer = str(b.offer, 2000), target = str(b.target, 300);
  const text = `<job_description>
${jd}
</job_description>

<candidate_cv>
${cvDoc}
</candidate_cv>

<settings>
${settingsBlock(b)}
</settings>

<offer_details>${offer || 'No offer yet — prepare for the salary conversation.'}</offer_details>
<candidate_target>${target || 'Not stated.'}</candidate_target>

Prepare this candidate to negotiate pay and terms for this role, the way a seasoned recruiter coaching a candidate would. Be specific to the country's norms (e.g. GCC packages with housing/transport allowances, end-of-service gratuity and notice periods; North American base + bonus + equity; European statutory benefits).

Reply with the marker @@@OFFER@@@ on its own line, then Ascend markup with these sections:
## Your negotiating position
3–5 "- " bullets: the leverage this CV gives them for THIS role, and the weak points to be ready for.
## Salary framework
"- " bullets: a market range ESTIMATE (clearly labelled as an estimate to verify on local salary surveys and with recruiters), then anchor / target / walk-away numbers with one line of reasoning each. If there is not enough information, say what to find out and how.
## What to say
### When asked for salary expectations
A short script, as plain lines.
### When the first offer arrives
A short script.
### Pushing back on a low or location-discounted offer
A short script.
### Using a competing offer or process (only if genuinely true)
A short script.
## Beyond base pay
"- " bullets: the other levers worth negotiating in this country (allowances, bonus, sign-on, relocation, visa/sponsorship, title, start date, flexibility, training budget).
## Offer and contract checklist
"- " bullets of clauses to read carefully before signing (probation, notice period, non-compete / non-solicit, bonus clawback, relocation repayment, visa sponsorship terms, IP, termination). End with one plain line: "This is not legal advice — for anything unclear, ask an employment lawyer before signing."`;
  return {
    system: persona(b),
    messages: [{ role: 'user', content: text }],
    max_tokens: 8000,
    effort: 'medium'
  };
}

function buildTask(body) {
  const b = body && typeof body === 'object' ? body : {};
  switch (b.task) {
    case 'rewrite': return rewriteTask(b);
    case 'kit': return kitTask(b);
    case 'refine': return refineTask(b);
    case 'offer': return offerTask(b);
    default: throw new BadInput('Unknown task.');
  }
}

module.exports = { buildTask, BadInput };
