import { flue, registerProvider } from '@flue/sdk/app';
import { Hono } from 'hono';

registerProvider('zohar', {
  api: 'openai-completions',
  baseUrl: 'https://zohar.automuse.art/v1',
  apiKey: process.env.ZOHAR_API_KEY,
});

const app = new Hono();
app.route('/', flue());

export default app;
