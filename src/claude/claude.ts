import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { partialParse } from '@anthropic-ai/sdk/_vendor/partial-json-parser/parser'
import { BUILDER, DIRECTOR, Plan } from './prompts'
import { Spent, type Purse } from './purse'

// Sonnet decides what to make and draws the screens, all at once. The app never uses Opus: the owner doesn't want it.
const PLANNER = 'claude-sonnet-5-6', MAKER = 'claude-sonnet-5-6'
/** Dollars per million tokens. */
const PRICES: Record<string, { in: number; out: number; read: number; write: number }> = {
  'claude-sonnet-5-6': { in: 2, out: 10, read: 0.1, write: 2.5 },
}
/** An answer that was cut off doesn't say what it cost. It is taken to have been written this fast, in tokens a second, from a full question. */
const FASTEST = 110, QUESTION = 0.02
// Only the schema: the helper would also parse the answer, and throw on one that stops half way, as a refusal does.
const FORMAT = { type: 'json_schema' as const, schema: zodOutputFormat(Plan).schema }
/** Named, because `default` picks a model by itself. */
const FALLBACK = { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: [{ model: 'claude-sonnet-5-5' as const }] }
/** With no word from Claude for this long, the line is taken for dead. */
const SILENCE = 60_000

export type Send = (line: object) => void
export interface Claude {
  /** Decides what to do about a message: a plan, passed on a screen at a time, or a question. */
  plan(body: any, send: Send, signal: AbortSignal): Promise<object>
  /** Writes one screen, or changes one. */
  screen(body: any, send: Send, signal: AbortSignal): Promise<object>
}

interface Options {
  key: string
  planner?: string
  maker?: string
  fetch?: typeof fetch
  /** What there is to spend. Without one there is no limit. */
  purse?: Purse
  /** Told what each answer took and cost. */
  log?: (line: string) => void
}

/** What the person is told. The detail goes to the log only. */
export function plain(e: unknown) {
  if (e instanceof Spent) return e.message
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return 'The API key was refused.'
  // One that comes after the answer has begun has a type but no status.
  if (e instanceof Anthropic.APIError && (e.status === 429 || e.status === 529 || e.type === 'overloaded_error' || e.type === 'rate_limit_error')) return 'Claude is busy. Wait a moment and send it again.'
  if (isLost(e)) return 'Can’t reach Claude. Check the connection and send it again.'
  if (e instanceof Anthropic.APIError && /credit|billing/i.test(e.message)) return 'The API account is out of credit.'
  return 'That didn’t work. Send it again.'
}

/** The line broke, rather than Claude saying no. */
export const isLost = (e: unknown) =>
  e instanceof Anthropic.APIConnectionError || (e instanceof Anthropic.AnthropicError && !(e instanceof Anthropic.APIError))

type Block = Anthropic.Beta.BetaContentBlock

export function createClaude({ key, planner = PLANNER, maker = MAKER, fetch: get, purse, log = () => {} }: Options): Claude {
  const client = new Anthropic({ apiKey: key, timeout: 45_000, streamIdleTimeout: SILENCE, maxRetries: 2, dangerouslyAllowBrowser: true, ...(get ? { fetch: get } : {}) })
  const meter = (what: string, model: string, t0: number, u: Anthropic.Beta.BetaUsage, pay?: (cost: number) => void) => {
    const price = PRICES[model] ?? PRICES[PLANNER]!, took = `${what}: ${((performance.now() - t0) / 1000).toFixed(1)} s`
    const cost = (u.input_tokens * price.in + u.output_tokens * price.out + (u.cache_read_input_tokens ?? 0) * price.read + (u.cache_creation_input_tokens ?? 0) * price.write) / 1e6
    pay?.(cost)
    log(`${took}, ${u.output_tokens} tokens out, $${cost.toFixed(3)}${purse ? ` (total $${purse.spent.toFixed(2)})` : ''}`)
  }

  /** Runs one request on what is left to spend. One that breaks off is paid for too. */
  async function paid(what: string, model: string, ask: () => Promise<Anthropic.Beta.BetaMessage>) {
    const pay = purse?.open(), t0 = performance.now()
    try {
      const res = await ask()
      meter(what, model, t0, res.usage, pay)
      return res
    } catch (e) {
      // One that Claude turned down at once costs nothing.
      const isFree = e instanceof Anthropic.APIError && e.status !== undefined
      pay?.(isFree ? 0 : QUESTION + (performance.now() - t0) / 1000 * FASTEST * PRICES[PLANNER]!.out / 1e6)
      throw e
    }
  }

  /** Waits for a whole answer. `onText` hears it as it comes. */
  function listen(stream: ReturnType<typeof client.beta.messages.stream>, send: Send, onText: (piece: string) => void) {
    let hasBegun = false
    stream.on('text', (piece: string) => {
      if (!hasBegun) send({ begun: true })
      hasBegun = true
      onText(piece)
    })
    return stream.finalMessage()
  }

  return {
    async plan(b, send, signal) {
      // Earlier turns go back as plain text; the app as it stands is only in the newest message.
      const messages: Anthropic.Beta.BetaMessageParam[] = (b.talk ?? []).slice(-16).map((m: any) => ({ role: m.who === 'me' ? 'user' : 'assistant', content: String(m.text).slice(0, 1500) || '(done)' }))
      while (messages[0]?.role === 'assistant') messages.shift()
      messages.push({ role: 'user', content: `<app>\n${JSON.stringify(b.app)}\n</app>\n<used_lately>\n${JSON.stringify(b.uses ?? [])}\n</used_lately>\n<other_apps>\n${JSON.stringify(b.others ?? [])}\n</other_apps>\n<person>${JSON.stringify(b.person ?? '')}</person>\n<questions_asked_already>${Number(b.asked) || 0}</questions_asked_already>\n\n${b.message}` })
      for (let attempt = 0; ; attempt++) {
        // Each screen is passed on as soon as the next one starts, so building doesn't wait for the whole plan.
        let sofar = '', ready = 0, read = 0, isNamed = false
        const res = await paid('plan', planner, () => listen(client.beta.messages.stream({
          model: planner, max_tokens: 16000, ...FALLBACK,
          output_config: { effort: 'low', format: FORMAT },
          system: [{ type: 'text', text: DIRECTOR, cache_control: { type: 'ephemeral' } }],
          messages,
        }, { signal }), send, (piece) => {
          sofar += piece
          // Reading it all again for every few letters would make a phone stutter.
          const now = performance.now()
          if (now - read < 250) return
          read = now
          let p: any
          try {
            p = partialParse(sofar)
          } catch {
            return
          }
          const n = Array.isArray(p?.screens) ? p.screens.length - ('order' in p ? 0 : 1) : 0
          // The name is whole once the next thing has begun.
          if (!isNamed && !p?.question && p?.appName && 'look' in p) {
            isNamed = true
            if (n <= ready) send({ sofar: { appName: p.appName, screens: [] } })
          }
          if (n > ready && !p.question) {
            ready = n
            send({ sofar: { ...p, screens: p.screens.slice(0, n), order: null } })
          }
        }))
        if (res.stop_reason === 'refusal') return { plan: null, say: 'I can’t help with that one.' }
        const text = res.content.filter((x: Block) => x.type === 'text').at(-1)
        if (res.stop_reason === 'end_turn' && text?.type === 'text') {
          const p = Plan.safeParse(JSON.parse(text.text))
          if (p.success) return { plan: p.data }
        }
        if (attempt) throw new Error(`plan stopped with ${res.stop_reason}`)
      }
    },

    async screen(b, send, signal) {
      const s = b.screen
      let text = '', sent = 0, at = 0
      const res = await paid(`${s.code ? 'edit' : 'build'} ${s.id}`, maker, () => listen(client.beta.messages.stream({
        model: maker, max_tokens: 40000, ...FALLBACK,
        output_config: { effort: 'low' },
        system: [{ type: 'text', text: BUILDER, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: [
          `<app name=${JSON.stringify(b.app.name)}>`, `<look>${b.app.look}</look>`, `<data>${JSON.stringify(b.app.data)}</data>`,
          `<screens>${JSON.stringify(b.app.screens)}</screens>`, '</app>',
          `<your_screen id="${s.id}" name="${s.name}">`, `light: ${JSON.stringify(s.light)} dark: ${JSON.stringify(s.dark)}`, '</your_screen>',
          s.code ? `<current_code>\n${s.code}\n</current_code>\n<change>${b.brief}</change>` : `<brief>${b.brief}</brief>`,
          b.problem ? `<problem>${b.problem}</problem>` : '',
        ].join('\n') }],
      }, { signal }), send, (piece) => {
        text += piece
        const now = performance.now()
        if (now - at > 160) {
          at = now
          send({ more: text.slice(sent) })
          sent = text.length
        }
      }))
      if (res.stop_reason !== 'end_turn') throw new Error(`screen stopped with ${res.stop_reason}`)
      return { code: res.content.map((x: Block) => (x.type === 'text' ? x.text : '')).join('') }
    },
  }
}
