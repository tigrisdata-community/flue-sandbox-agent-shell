import type { FlueContext } from '@flue/sdk/client';
import { TigrisAdapter } from '@tigrisdata/agent-shell/fs';
import { Bash } from 'just-bash';
import * as v from 'valibot';

export const triggers = { webhook: true };

export default async function ({ init, payload }: FlueContext) {
  const fs = new TigrisAdapter(
    {
      accessKeyId: process.env.TIGRIS_STORAGE_ACCESS_KEY_ID,
      secretAccessKey: process.env.TIGRIS_STORAGE_SECRET_ACCESS_KEY,
    },
    process.env.TIGRIS_STORAGE_BUCKET!,
  );

  const harness = await init({
    sandbox: () => new Bash({ fs, cwd: '/workspace' }),
    model: 'zohar/qwen3.6',
  });
  const session = await harness.session();

  try {
    const { data } = await session.prompt(
      `You have a bash shell with a /workspace mounted on durable Tigris object storage.
Use it to satisfy this request, writing any artifacts under /workspace so they persist.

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
    await fs.flush();
  }
}
