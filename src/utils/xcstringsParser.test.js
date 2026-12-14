import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseXCStrings, generateXCStrings, getSourceLanguage, getSourceText,
  getTranslationStats, getMissingTranslations,
} from './xcstringsParser.js'

test('German source values take precedence over English translations', () => {
  const data = parseXCStrings(JSON.stringify({
    sourceLanguage: 'de',
    strings: {
      'welcome.title': { localizations: {
        de: { stringUnit: { value: 'Willkommen' } },
        en: { stringUnit: { value: 'Welcome' } },
      } },
    },
  }))
  assert.equal(getSourceLanguage(data), 'de')
  assert.equal(getSourceText(data, 'welcome.title'), 'Willkommen')
  assert.deepEqual(getMissingTranslations(data, ['de', 'en', 'fr']), {
    'welcome.title': { sourceText: 'Willkommen', missingLanguages: ['fr'] },
  })
})

test('German keys are implicit source values and count as translated', () => {
  const data = { sourceLanguage: 'de', strings: { 'Guten Tag': {}, 'Speichern': {} } }
  assert.equal(getSourceText(data, 'Guten Tag'), 'Guten Tag')
  const stats = getTranslationStats(data, ['de', 'en'])
  assert.deepEqual(stats.languages, ['de'])
  assert.equal(stats.translationCounts.de, 2)
  assert.equal(stats.missingCounts.de, 0)
  assert.equal(stats.missingCounts.en, 2)
  assert.deepEqual(getMissingTranslations(data, ['de', 'en'])['Speichern'], {
    sourceText: 'Speichern', missingLanguages: ['en'],
  })
})

test('regional source locales and empty source values remain intact on export', () => {
  const data = { sourceLanguage: 'de-DE', version: '1.0', strings: {
    'greeting': { localizations: { 'de-DE': { stringUnit: { value: 'Grüß dich' } } } },
    'intentionally.empty': { localizations: { 'de-DE': { stringUnit: { value: '' } } } },
  } }
  assert.equal(getSourceText(data, 'greeting'), 'Grüß dich')
  assert.equal(getSourceText(data, 'intentionally.empty'), '')
  assert.deepEqual(parseXCStrings(generateXCStrings(data)), data)
})

test('files without sourceLanguage retain the existing English default', () => {
  const data = parseXCStrings('{"strings":{"Hello":{}}}')
  assert.equal(getSourceLanguage(data), 'en')
  assert.equal(getSourceText(data, 'Hello'), 'Hello')
  assert.equal(getTranslationStats(data).translationCounts.en, 1)
})
