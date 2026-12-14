import test from 'node:test'
import assert from 'node:assert/strict'
import { translateStrings, SUPPORTED_LANGUAGES } from './translationService.js'
import { generateXCStrings } from '../utils/xcstringsParser.js'

// Intercept every request: these tests never contact a provider or use real keys.
const config = { provider: 'openai', apiKey: 'test-only', model: 'test-only' }
const localized = value => ({ stringUnit: { state: 'translated', value } })
const completion = translations => new Response(JSON.stringify({
  choices: [{ message: { content: JSON.stringify(translations) } }],
}), { headers: { 'Content-Type': 'application/json' } })

test('German source text drives concurrent batches, including English targets', async t => {
  const data = { sourceLanguage: 'de', version: '1.0', strings: {
    'Hallo %@ – MyAppName': {},
    'save.button': { comment: 'Save button', localizations: { de: localized('Speichern') } },
  } }
  const before = JSON.stringify(data)
  const requests = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const request = JSON.parse(options.body)
    requests.push(request)
    return completion({ '0': { en: 'English result %@ – MyAppName', fr: 'French result', de: 'Do not overwrite' } })
  })
  const progress = []
  const result = await translateStrings(data, ['de', 'en', 'fr'], config, ['MyAppName'], info => progress.push(info), 2, 1)
  assert.equal(requests.length, 2)
  for (const request of requests) {
    assert.match(request.messages[0].content, /Translate multiple German \(de\) texts/)
    assert.match(request.messages[1].content, /to: en \(English\), fr \(French\)/)
    assert.doesNotMatch(request.messages[1].content, /to:.*de \(German\)/)
    assert.match(request.messages[0].content, /MyAppName/)
  }
  assert.match(requests[0].messages[1].content, /Hallo %@ – MyAppName/)
  assert.match(requests[0].messages[1].content, /preserve: %@/)
  assert.match(requests[1].messages[1].content, /Speichern/)
  assert.equal(result.strings['save.button'].localizations.de.stringUnit.value, 'Speichern')
  assert.equal(result.strings['Hallo %@ – MyAppName'].localizations.de, undefined)
  assert.equal(result.strings['save.button'].localizations.en.stringUnit.value, 'English result %@ – MyAppName')
  assert.equal(result.sourceLanguage, 'de')
  assert.equal(JSON.stringify(data), before)
  assert.equal(progress.at(-1).current, 2)
  assert.equal(progress.at(-1).total, 2)
  assert.equal(JSON.parse(generateXCStrings(result)).sourceLanguage, 'de')
})

test('existing English translations are neither used as source nor overwritten', async t => {
  const data = { sourceLanguage: 'de', strings: {
    title: { localizations: { de: localized('Willkommen'), en: localized('Welcome') } },
  } }
  const requests = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    requests.push(JSON.parse(options.body))
    return completion({ '0': { fr: 'Bienvenue', en: 'Wrong replacement' } })
  })
  const result = await translateStrings(data, ['en', 'fr'], config, [], () => {})
  assert.match(requests[0].messages[1].content, /Willkommen/)
  assert.doesNotMatch(requests[0].messages[1].content, /Welcome/)
  assert.equal(result.strings.title.localizations.en.stringUnit.value, 'Welcome')
  assert.equal(result.strings.title.localizations.fr.stringUnit.value, 'Bienvenue')
})

test('translating German to French does not insert German text into English', async t => {
  const data = { sourceLanguage: 'de', strings: { 'Speichern': {} } }
  t.mock.method(globalThis, 'fetch', async () => completion({ '0': { fr: 'Enregistrer', en: 'Unexpected' } }))
  const result = await translateStrings(data, ['fr'], config, [], () => {})
  assert.deepEqual(result.strings['Speichern'].localizations, { fr: localized('Enregistrer') })
})

test('requesting only the source language makes no API calls', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected network call') })
  const data = { sourceLanguage: 'de', strings: { 'Speichern': {} } }
  assert.deepEqual(await translateStrings(data, ['de'], config, [], () => {}), data)
  assert.equal(fetch.mock.callCount(), 0)
})

test('failed batches preserve the catalog and report their error', async t => {
  t.mock.method(console, 'error', () => {})
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ error: { message: 'Test failure' } })))
  const data = { sourceLanguage: 'de', strings: { 'Speichern': {} } }
  const progress = []
  const result = await translateStrings(data, ['en'], config, [], info => progress.push(info))
  assert.deepEqual(result, data)
  assert.equal(progress.at(-1).logType, 'error')
  assert.match(progress.at(-1).log, /Test failure/)
})

test('English source catalogs still translate using English prompts', async t => {
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.match(JSON.parse(options.body).messages[0].content, /English \(en\)/)
    return completion({ '0': { de: 'Speichern' } })
  })
  const data = { sourceLanguage: 'en', strings: { 'Save': {} } }
  const result = await translateStrings(data, ['de'], config, [], () => {})
  assert.equal(result.strings.Save.localizations.de.stringUnit.value, 'Speichern')
  assert.equal(result.sourceLanguage, 'en')
  assert.ok(SUPPORTED_LANGUAGES.some(lang => lang.code === 'en'))
})
