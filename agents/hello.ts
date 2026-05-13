import type { FlueContext } from '@flue/sdk/client';
import * as v from 'valibot';

export const triggers = { webhook: true };

export default async function ({ init, payload }: FlueContext) {
  const harness = await init({ model: 'zohar/qwen3.6' });
  const session = await harness.session();

  const { data } = await session.prompt(
    `Say hello to ${payload.name ?? 'world'} in one short, warm sentence.`,
    {
      schema: v.object({
        greeting: v.string(),
      }),
    },
  );

  return data;
}
