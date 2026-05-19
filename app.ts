import { flue, registerProvider } from '@flue/sdk/app';
import { Hono } from 'hono';

const app = new Hono();
app.route('/', flue());

export default app;
