import assert from 'node:assert/strict'
import test from 'node:test'
import {
  hasLocaleDictionary,
  isMessage,
  loadLocaleDictionary,
  localizeText,
  translate,
} from '../src/i18n/messages-runtime.ts'

test('localizeText translates messages when zh-Hans is the sole loaded dictionary', async () => {
  assert.equal(hasLocaleDictionary('en'), false)
  assert.equal(hasLocaleDictionary('zh-Hans'), false)

  await loadLocaleDictionary('zh-Hans')

  assert.equal(hasLocaleDictionary('zh-Hans'), true)
  assert.equal(hasLocaleDictionary('en'), false)
  assert.equal(isMessage('La connexion Google a échoué. Réessayez.'), true)
  assert.equal(isMessage('Unknown error message'), false)

  const t = (message: Parameters<typeof translate>[1]) =>
    translate('zh-Hans', message)

  assert.equal(
    localizeText(t, 'La connexion Google a échoué. Réessayez.'),
    'Google 登录失败，请重试。',
  )
  assert.equal(
    localizeText(t, 'Unknown error message', 'La demande a échoué. Réessayez.'),
    '请求失败，请重试。',
  )
})
