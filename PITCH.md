# StatusPulse: 5-minute pitch script

Target: 5:00 max. Speak naturally and use this as bullets, not a script to read. Items marked **[FILL IN]** need your real numbers. Do not invent them.

## 1. Who you are (0:00 to 0:45)
- "I'm [name], a Principal Software Engineer and delivery leader at Dell Technologies, based in India."
- 23+ years in enterprise technology, 15+ of them running programs, releases and Agile delivery.
- The pain, in your words: "Every week I and every program manager I know spends hours turning scattered notes, tickets and meetings into a status report that is stale by the time it's sent."
- "So I built StatusPulse."

## 2. Your best work (0:45 to 1:15)
One proof point from your career. **[FILL IN]** Pick the strongest and show a number on screen:
- "Led [program] across [N] teams / [N] releases, delivered [X]% faster / [N] on-time releases / $[X] saved."
- Say one line on why it matters here: you have lived the status-reporting problem at scale.

## 3. Why this business wins (1:15 to 2:15)
- **Who:** program managers, delivery leads, PMOs, consultants and agencies who report status to stakeholders every week.
- **Problem:** the reporting work is judgment and writing (Claude is great at it), but the result needs a home: a live link stakeholders can open, a human who can correct it, history over time.
- **Why not just Claude?** A chat answer disappears into a thread. It can't be shared as one link that updates, edited by a teammate, kept as history, or hidden or published on demand. StatusPulse is the part that stays online after the chat ends.
- **Why it's cheap to run:** no AI inside. The customer's own Claude plan does the reading and writing, so my cost per customer is close to zero.

## 4. Demo (2:15 to 4:15), rehearse this twice
1. Open Claude with the StatusPulse connector enabled. Have your raw notes ready to paste (a messy 10-line meeting dump).
2. Type: *"Here are my notes from today's program review: [paste]. Create a status page for the Payments Migration program. Mark it amber, pull out milestones and risks."*
3. Show Claude calling `create_program` and replying with two links.
4. Click the **edit link**: the program is in the dashboard (summary, RAG, milestones, risks, update).
5. **Edit as a human:** change a milestone to Done, bump progress, flip RAG to Red.
6. Open the **public share link** in a private window (no login): show it live and updated.
7. Back in Claude: *"Post an update that cutover is complete and mark the cutover milestone done."* Refresh the public page and it changes.
- Fallback: if Claude is slow, keep a pre-created program open and narrate.

## 5. The money (4:15 to 5:00)
State these as plan and assumptions:
- **Cost to run:** one small server with a disk for all customers (about $7 to $10 per month on a basic plan, **confirm current price**). Marginal cost per customer is cents, since pages are tiny and there are zero AI calls.
- **Price (proposal):** free for 1 program with a "Powered by StatusPulse" footer; paid ~$15 per month per workspace for unlimited programs, custom branding and history. Test it with first users.
- **First 100 customers:** your LinkedIn network of delivery and program leaders, PMO and Agile communities, a short "turn your meeting notes into a status page" demo video, and the free tier's footer as built-in referral.
- **Year 1 goal:** a few hundred workspaces, add OAuth, Jira/Slack publishing and weekly email digests. **Year 3 goal:** the default status layer for Claude-using delivery teams, with team plans and integrations. These are targets, not forecasts.
