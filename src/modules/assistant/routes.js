const AppError = require('../../common/errors/app-error');
const { windows } = require('../observability/validators/query');
const { createProvider } = require('./provider');
const { createKnowledge } = require('./knowledge');
const { observe, nodeIds } = require('./observations');
const { createAnswer } = require('./answer');

function inputFor(input) {
  const question = input?.question;
  const history = input?.history ?? [];
  const node = input?.node ?? null;
  const range = input?.range ?? '1h';
  if (!input || Object.getPrototypeOf(input) !== Object.prototype ||
    Object.keys(input).some((key) => !['question', 'history', 'node', 'range'].includes(key)) ||
    typeof question !== 'string' || !question.trim() || question.length > 700 ||
    !Array.isArray(history) || history.length > 4 || history.some((text) => typeof text !== 'string' || text.length > 700) ||
    node !== null && !nodeIds.has(node) || typeof range !== 'string' || !Object.hasOwn(windows, range)) {
    throw new AppError('Invalid assistant question or context', 400);
  }
  return { question: question.trim(), history, node, range };
}

function registerAssistant(router, answer = createAnswer(createProvider(), createKnowledge(), observe)) {
  const usage = new Map();
  const active = new Set();
  router.post('/assistant', async (req, res, next) => {
    try {
      if (Object.keys(req.query).length) throw new AppError('Unexpected assistant query parameters', 400);
      const input = inputFor(req.body);
      const actor = req.auth.userId;
      const now = Date.now();
      for (const [id, ticket] of usage) if (ticket.until <= now) usage.delete(id);
      const ticket = usage.get(actor) || { count: 0, until: now + 60_000 };
      if (active.has(actor) || active.size >= 4 || ticket.count >= 10 || !usage.has(actor) && usage.size >= 500) {
        throw new AppError('The assistant is busy. Try again shortly.', 429);
      }
      active.add(actor);
      ticket.count++;
      usage.set(actor, ticket);
      const close = new AbortController();
      const signal = AbortSignal.any([close.signal, AbortSignal.timeout(26_000)]);
      res.once('close', () => close.abort());
      res.set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'private, no-store, no-transform', 'X-Accel-Buffering': 'no' });
      const send = (part) => {
        if (close.signal.aborted || res.writableEnded) return;
        res.write(JSON.stringify(part) + '\n');
        res.flush?.();
      };
      try {
        res.flushHeaders();
        await answer(input, { actor, signal, disconnected: () => close.signal.aborted }, send);
      } catch {
        send({ type: 'error', text: 'Evidence could not be collected. Try again shortly.' });
      } finally {
        active.delete(actor);
        if (!res.destroyed) res.end();
      }
    } catch (error) { next(error); }
  });
}

module.exports = { inputFor, registerAssistant };
