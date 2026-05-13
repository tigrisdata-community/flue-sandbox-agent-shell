import type { FlueContext } from '@flue/sdk/client';
import { TigrisShell } from '@tigrisdata/agent-shell';
import * as v from 'valibot';
import { agentShell } from '../connectors/agent-shell';

export const triggers = { webhook: true };

export default async function ({ init, payload }: FlueContext) {
  const shell = new TigrisShell({
    accessKeyId: process.env.TIGRIS_STORAGE_ACCESS_KEY_ID,
    secretAccessKey: process.env.TIGRIS_STORAGE_SECRET_ACCESS_KEY,
    bucket: process.env.TIGRIS_STORAGE_BUCKET,
  });

  const harness = await init({
    sandbox: agentShell(shell),
    model: 'zohar/qwen3.6',
  });
  const session = await harness.session();

  try {
    const { data } = await session.prompt(
      `You have a bash shell with /workspace auto-mounted on a Tigris bucket.
Standard unix tools (cat, grep, jq, sed, awk, ...) work as usual; the
tigris-specific commands presign, snapshot, fork, and forks are also
available for sharing files, checkpointing, and branching the bucket.

Use the shell to satisfy this request, writing any artifacts under
/workspace so they persist after flush.

Request: ${payload.task}`,
      {
        schema: v.object({
          summary: v.string(),
          artifacts: v.array(v.string()),
        }),
      },
    );
    return data;
  } finally {
    await shell.flush();
  }
}
