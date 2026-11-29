import assert from 'node:assert/strict'
import {
  detectLocale,
  isMessage,
  localizeText,
  translate,
} from '../../../src/i18n/messages.ts'

export { detectLocale, isMessage, localizeText }

function interpolateFallback(template, locale, values) {
  if (!values || typeof template !== 'string') return template
  return template.replace(/\{(\w+)\}/g, (token, key) => {
    const value = values[key]
    if (value === undefined) return token
    return typeof value === 'number'
      ? value.toLocaleString(locale)
      : String(value)
  })
}

export function t(locale, key, params) {
  if (!isMessage(key)) {
    throw new Error(`Unknown i18n message key: "${key}"`)
  }
  return translate(locale, key, params)
}

export function safeT(locale, key, params, fallback = key) {
  if (isMessage(key)) {
    return translate(locale, key, params)
  }
  if (fallback === null || fallback === undefined) return fallback
  return interpolateFallback(fallback, locale, params)
}

const INFORMAL_FR_PRONOUNS = /\b(tu|ton|ta|tes|toi)\b/i
const INFORMAL_FR_ELISION = /\bt['’](?=[a-zàâäéèêëîïôöùûüç])/i
const INFORMAL_FR_UNAMBIGUOUS_IMPERATIVES =
  /\b(reconnecte-toi|choisis|saisis)\b/i
const INFORMAL_FR_SENTENCE_IMPERATIVES =
  /(?:^|[.!?]\s+|,\s*)(Réessaie|Choisis|Vérifie|Ajoute|Actualise|Relance|Ouvre|Essaie|Appuie)\b/

export function assertFormalFrenchVous(text, contextLabel = 'FR text') {
  assert.equal(
    typeof text,
    'string',
    `${contextLabel}: expected string, got ${typeof text}`,
  )
  const pronounMatch = text.match(INFORMAL_FR_PRONOUNS)
  if (pronounMatch) {
    assert.fail(
      `${contextLabel}: informal French pronoun "${pronounMatch[0]}" found in "${text}"`,
    )
  }
  const elisionMatch = text.match(INFORMAL_FR_ELISION)
  if (elisionMatch) {
    assert.fail(
      `${contextLabel}: informal French elision "${elisionMatch[0]}" found in "${text}"`,
    )
  }
  const unambiguousMatch = text.match(INFORMAL_FR_UNAMBIGUOUS_IMPERATIVES)
  if (unambiguousMatch) {
    assert.fail(
      `${contextLabel}: informal French imperative "${unambiguousMatch[0]}" found in "${text}"`,
    )
  }
  const sentenceMatch = text.match(INFORMAL_FR_SENTENCE_IMPERATIVES)
  if (sentenceMatch) {
    assert.fail(
      `${contextLabel}: informal French imperative "${sentenceMatch[1]}" found in "${text}"`,
    )
  }
  return { ok: true }
}

export function assertFrenchSpacing(text, contextLabel = 'FR typography') {
  assert.equal(
    typeof text,
    'string',
    `${contextLabel}: expected string, got ${typeof text}`,
  )
  const cleaned = text
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '')

  const asciiSpaceBefore = cleaned.match(/ [;:!?%»]/)
  if (asciiSpaceBefore) {
    assert.fail(
      `${contextLabel}: expected NBSP/NNBSP instead of ASCII space before "${asciiSpaceBefore[0].trim()}" in "${text}"`,
    )
  }

  const asciiSpaceAfterOpenQuote = cleaned.match(/« /)
  if (asciiSpaceAfterOpenQuote) {
    assert.fail(
      `${contextLabel}: expected NBSP/NNBSP instead of ASCII space after "«" in "${text}"`,
    )
  }

  const missingSpaceBeforeHigh = cleaned.match(
    /[A-Za-zÀ-ÖØ-öø-ÿ0-9)\]"»][;!?%»]/,
  )
  if (missingSpaceBeforeHigh) {
    assert.fail(
      `${contextLabel}: missing NBSP/NNBSP before "${missingSpaceBeforeHigh[0].slice(-1)}" in "${text}"`,
    )
  }

  const missingSpaceBeforeColon = cleaned.match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9)\]"»]:/)
  if (missingSpaceBeforeColon) {
    assert.fail(`${contextLabel}: missing NBSP before ":" in "${text}"`)
  }

  const missingSpaceAfterOpenQuote = cleaned.match(/«[^\s\u00A0\u202F]/)
  if (missingSpaceAfterOpenQuote) {
    assert.fail(`${contextLabel}: missing NBSP/NNBSP after "«" in "${text}"`)
  }

  return { ok: true }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function assertFrenchZeroSingular(
  text,
  nounSingular,
  contextLabel = 'FR zero singular',
) {
  assert.equal(
    typeof text,
    'string',
    `${contextLabel}: expected string, got ${typeof text}`,
  )
  const escaped = escapeRegExp(nounSingular)
  const pluralPattern = new RegExp(
    `\\b0[\\s\\u00A0\\u202F]+${escaped}[sx]\\b`,
    'i',
  )
  const pluralMatch = text.match(pluralPattern)
  if (pluralMatch) {
    assert.fail(
      `${contextLabel}: expected singular after 0, found plural "${pluralMatch[0]}" in "${text}"`,
    )
  }
  const singularPattern = new RegExp(
    `\\b0[\\s\\u00A0\\u202F]+${escaped}\\b`,
    'i',
  )
  if (!singularPattern.test(text)) {
    assert.fail(`${contextLabel}: expected "0 ${nounSingular}" in "${text}"`)
  }
  return { ok: true }
}

export function assertZhTerminology(text, contextLabel = 'ZH terminology') {
  assert.equal(
    typeof text,
    'string',
    `${contextLabel}: expected string, got ${typeof text}`,
  )
  const forbidden = [
    { token: '您', reason: 'use 你 instead of 您' },
    { token: '目录', reason: 'use 片库/媒体库 instead of 目录' },
    { token: '会员', reason: 'use 成员 instead of 会员' },
    { token: '帐号', reason: 'use 账户 instead of 帐号' },
  ]
  for (const rule of forbidden) {
    if (text.includes(rule.token)) {
      assert.fail(
        `${contextLabel}: forbidden ZH term "${rule.token}" (${rule.reason}) in "${text}"`,
      )
    }
  }
  if (/[\u4e00-\u9fff]\.\s*$/.test(text)) {
    assert.fail(
      `${contextLabel}: trailing ASCII "." on Chinese text/heading in "${text}"`,
    )
  }
  return { ok: true }
}

const BRITISH_ENGLISH_PATTERN =
  /\b(programmes?|cancelled|favourites?|catalogue|colour|behaviour|theatre)\b/i

export function assertUsEnglish(text, contextLabel = 'EN US spelling') {
  assert.equal(
    typeof text,
    'string',
    `${contextLabel}: expected string, got ${typeof text}`,
  )
  const match = text.match(BRITISH_ENGLISH_PATTERN)
  if (match) {
    assert.fail(
      `${contextLabel}: non-US English spelling "${match[0]}" found in "${text}"`,
    )
  }
  return { ok: true }
}
