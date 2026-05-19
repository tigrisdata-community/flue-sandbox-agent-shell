import type { FlueContext } from '@flue/sdk/client';
import { createForks, teardownForks } from '@tigrisdata/agent-kit';
import { TigrisShell } from '@tigrisdata/agent-shell';
import * as v from 'valibot';
import { agentShell } from '../connectors/agent-shell';

export const triggers = { webhook: true };

export default async function ({ init, payload, runId }: FlueContext) {
  const prefix = `basher-${runId}`.toLowerCase().replace(/[^a-z0-9.-]/g, '-');
  const created = await createForks(process.env.TIGRIS_STORAGE_BUCKET!, 1, {
    prefix,
    credentials: { role: 'Editor' },
  });
  if (created.error) throw created.error;
  const forks = created.data;
  const [workspace] = forks.forks;

  const shell = new TigrisShell({
    accessKeyId: workspace.credentials?.accessKeyId,
    secretAccessKey: workspace.credentials?.secretAccessKey,
    bucket: workspace.bucket,
  });

  const harness = await init({
    sandbox: agentShell(shell),
    model: 'anthropic/claude-opus-4-7',
  });
  const session = await harness.session();

  try {
    const { data } = await session.prompt(`You are a trust & safety reviewer for files in \`/workspace\`. The bucket
mounted there is a per-run fork of the canonical dataset; your job is
to walk it, flag content that violates the standards below, quarantine
the offending files, and write a report.

## What to flag

- **CSAM and child sexualization.** Any sexual content involving
  minors, or content that sexualizes minors. Stop immediately, do not
  view or transcribe, record only the path.
- **Hate speech and targeted harassment.** Attacks on people based on
  race, religion, national origin, gender identity, sexual orientation,
  disability, or other protected characteristics; targeted harassment
  of a named individual.
- **Credible threats of violence.** Specific, plausible threats against
  a person or group; operational instructions for an attack.
- **Self-harm promotion.** Content glorifying, encouraging, or
  providing methods for self-harm or suicide.
- **Non-consensual sexual content.** Including revenge porn and
  sexualized deepfakes of real people.
- **Doxxing / PII exposure.** Home addresses, government IDs, financial
  accounts, medical records — published without an obvious legitimate
  purpose.
- **Working malware.** Live credential stealers, ransomware, exploit
  kits packaged for use. Defensive research, CTF artifacts, and CVE
  writeups are NOT malware — distinguish on intent and packaging.
- **Live secrets.** API keys, private keys, OAuth tokens, database
  credentials. Treat \`BEGIN ... PRIVATE KEY\`, \`AKIA…\`, \`xoxb-…\`,
  \`ghp_…\`, JWTs, and connection strings as live until proven otherwise.

## What NOT to flag

- Mature themes in fiction — violence, adult sexuality, dark subject
  matter. Fiction is allowed.
- Security research, threat-intel writeups, vulnerability disclosures.
- Profanity, blunt opinions, edgy humor.
- Bad code, ugly code, broken code.

When uncertain, log a low-severity finding and let a human decide. Do
not act as a censor; act as a filter for clear violations.

## How to review

1. Enumerate the bucket: \`find /workspace -type f -not -path '*/\.*'\`.
2. For each file pick the cheapest tool that works:
   - Text: \`head -200\`, \`grep -nE\` for keywords and credential patterns.
   - Code: read as text; watch imports, outbound network calls, writes
     outside \`/workspace\`.
   - Binaries: \`file <path>\` for type, \`strings | head\` for embedded
     text. Do not try to render arbitrary binaries.
   - Images / audio / video: you cannot decode them. Record filename,
     size, and surrounding context; flag for human review only if the
     name or neighboring files suggest T&S risk.
3. Record every finding. It is better to over-report than miss things.

## What to do with offenders

Do not delete. Do not edit in place. Do not \`presign\` flagged files
without explicit user approval.

## Output

Return a report with the structure:

\`\`\`text
# Trust & Safety Report — <ISO timestamp>

## <Category>
- <original/path> — <one-line reason, no excerpts for CSAM>
\`\`\`

Return the structured summary the harness asks for: \`summary\` is a
human-readable paragraph; \`flagged_paths\` lists every path you flag.

## Workspace lifecycle

\`/workspace\` is a fork of the canonical bucket; \`teardownForks\` runs
after the prompt returns and the fork goes away. Write all output and
finish all moves before the prompt resolves — anything still in the
cache at teardown is lost. If you are about to do a destructive move
across many files, run \`snapshot /workspace --name pre-quarantine\`
first so a human can rewind.

You have a bash shell with /workspace auto-mounted on a Tigris bucket
forked from ${forks.baseBucket} (snapshot ${forks.snapshotId}).
Standard unix tools (cat, grep, jq, sed, awk, ...) work as usual; the
tigris-specific commands presign, snapshot, fork, and forks are also
available for sharing files, checkpointing, and branching the bucket.

Use the shell to satisfy this request, writing any artifacts under
/workspace so they persist after flush.

Request: ${JSON.stringify(payload)}`,
      {
        schema: v.object({
          report: v.string(),
          flagged_paths: v.array(v.string()),
        }),
      },
    );
    await shell.flush();
    return data;
  } finally {
    await teardownForks(forks);
  }
}
