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
    model: 'zohar/qwen3.6',
  });
  const session = await harness.session();

  try {
    const { data } = await session.prompt(
      `You have a bash shell with /workspace auto-mounted on a Tigris bucket
forked from ${forks.baseBucket} (snapshot ${forks.snapshotId}).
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
    await shell.flush();
    return data;
  } finally {
    await teardownForks(forks);
  }
}
