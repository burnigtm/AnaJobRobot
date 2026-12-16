import { z } from 'zod'
import { profileRows, norm, type Settings, type Posting } from './core'
export const mask = (s: string) =>
  s.replace(/[\w.+-]+@[\w.-]+|https?:\/\/\S+|(?:\+?\d[ ()-]*){10,}/gi, '[redacted]')
export const matchSchema = z.object({
  translations: z
    .array(z.object({ index: z.number().int().nonnegative(), text: z.string().min(1).max(1500) }))
    .optional(),
  score: z.number().min(0).max(100),
  reason: z.string().max(1400),
  facts: z.array(z.number().int().nonnegative()).min(1),
  evidence: z.array(z.string().min(2)).min(1),
  missing: z.array(z.string()),
  questions: z.array(z.object({ question: z.string(), answer: z.number().int() })),
  language: z.enum(['pt', 'en']),
})
export type Match = z.infer<typeof matchSchema>
export function validateMatch(input: unknown, c: Settings, j: Posting) {
  const m = matchSchema.parse(input)
  const facts = profileRows(c.facts)
  if (
    !c.verified ||
    m.facts.some(
      (i) =>
        !facts[i] ||
        (m.language === 'pt' && !facts[i].pt && !m.translations?.some((t) => t.index === i)),
    ) ||
    m.evidence.some(
      (x) =>
        ![mask(j.title), mask(j.description.slice(0, 10000)), mask(j.location)].some(
          (field) => norm(field).includes(norm(x)) && norm(x).length >= 2,
        ),
    )
  )
    throw Error('evidence')
  for (const { index, text } of m.translations || []) {
    const fact = facts[index]?.pt || facts[index]?.en
    const numbers = (s: string) => JSON.stringify(s.match(/\d+/g) || [])
    if (!m.facts.includes(index) || !fact || numbers(fact) !== numbers(text)) throw Error('evidence')
  }
  return m
}
