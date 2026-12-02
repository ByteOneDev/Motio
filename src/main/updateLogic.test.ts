import { describe, expect, it } from 'vitest'
import { compareVersions, expectedHash, installBlocker, isNewer, parseManifest, pickMacZip, releaseVersion, summarizeNotes, type ReleaseAsset } from './updateLogic'

const asset = (name: string, extra: Partial<ReleaseAsset> = {}): ReleaseAsset => ({ name, browser_download_url: `https://example.test/${name}`, size: 1, ...extra })

describe('versions', () => {
  it('compare les numéros dans l’ordre', () => {
    expect(compareVersions('0.2.0', '0.1.9')).toBeGreaterThan(0)
    expect(compareVersions('v1.10.0', '1.9.3')).toBeGreaterThan(0)
    expect(compareVersions('1.0.0', 'v1.0.0')).toBe(0)
    expect(compareVersions('1.0.0', '1.0.1')).toBeLessThan(0)
  })

  it('place les préversions avant la version finale', () => {
    expect(compareVersions('1.0.0-beta.2', '1.0.0')).toBeLessThan(0)
    expect(compareVersions('1.0.0-beta.2', '1.0.0-beta.10')).toBeLessThan(0)
    expect(compareVersions('1.0.0-alpha', '1.0.0-beta')).toBeLessThan(0)
    expect(compareVersions('1.0.0-beta', '1.0.0-beta.1')).toBeLessThan(0)
  })

  it('ignore les étiquettes qui ne sont pas des versions', () => {
    expect(isNewer('nightly', '0.1.0')).toBe(false)
    expect(releaseVersion({ tag_name: 'v0.3.1' })).toBe('0.3.1')
    expect(releaseVersion({ tag_name: 'build-42' })).toBeNull()
  })
})

describe('choix de l’archive', () => {
  const assets = [asset('Motio-0.2.0-arm64.dmg'), asset('Motio-0.2.0-arm64-mac.zip'), asset('Motio-0.2.0-mac.zip'), asset('latest-mac.yml')]

  it('prend l’archive de l’architecture du Mac', () => {
    expect(pickMacZip(assets, 'arm64')?.name).toBe('Motio-0.2.0-arm64-mac.zip')
    expect(pickMacZip(assets, 'x64')?.name).toBe('Motio-0.2.0-mac.zip')
  })

  it('se rabat sur une archive universelle, jamais sur une autre architecture', () => {
    expect(pickMacZip([asset('Motio-0.2.0-universal-mac.zip')], 'arm64')?.name).toBe('Motio-0.2.0-universal-mac.zip')
    expect(pickMacZip([asset('Motio-0.2.0-arm64-mac.zip')], 'x64')).toBeNull()
    expect(pickMacZip([asset('Motio-0.2.0-arm64.dmg')], 'arm64')).toBeNull()
  })
})

describe('manifeste latest-mac.yml', () => {
  const yml = `version: 0.2.0
files:
  - url: Motio-0.2.0-arm64-mac.zip
    sha512: AAAA+bbb/ccc==
    size: 104857600
  - url: Motio-0.2.0-arm64.dmg
    sha512: 'DDDD=='
    size: 99
path: Motio-0.2.0-arm64-mac.zip
sha512: AAAA+bbb/ccc==
releaseDate: '2026-11-15T10:00:00.000Z'
`

  it('lit la version et les fichiers', () => {
    const m = parseManifest(yml)
    expect(m.version).toBe('0.2.0')
    expect(m.files).toEqual([
      { url: 'Motio-0.2.0-arm64-mac.zip', sha512: 'AAAA+bbb/ccc==', size: 104857600 },
      { url: 'Motio-0.2.0-arm64.dmg', sha512: 'DDDD==', size: 99 },
    ])
  })

  it('donne l’empreinte attendue, sinon celle de GitHub', () => {
    const files = parseManifest(yml).files
    expect(expectedHash(asset('Motio-0.2.0-arm64-mac.zip'), files)).toEqual({ algorithm: 'sha512', value: 'AAAA+bbb/ccc==', encoding: 'base64' })
    const digest = `sha256:${'ab'.repeat(32)}`
    expect(expectedHash(asset('Autre.zip', { digest }), files)).toEqual({ algorithm: 'sha256', value: 'ab'.repeat(32), encoding: 'hex' })
    expect(expectedHash(asset('Autre.zip'), files)).toBeNull()
  })
})

describe('installation', () => {
  it('refuse les emplacements où l’application ne peut pas se remplacer', () => {
    expect(installBlocker('/Applications/Motio.app', true)).toBeNull()
    expect(installBlocker('/Volumes/Motio/Motio.app', true)).toMatch(/Applications/)
    expect(installBlocker('/private/var/folders/x/AppTranslocation/1234/d/Motio.app', true)).toMatch(/Applications/)
    expect(installBlocker('/Applications/Motio.app', false)).toMatch(/lecture seule/)
    expect(installBlocker('/usr/lib/electron', true)).not.toBeNull()
  })
})

describe('notes de version', () => {
  it('simplifie le Markdown et raccourcit', () => {
    expect(summarizeNotes('## Nouveautés\n\n- **Écran Projets**\n- Voir [la doc](https://x.test)\n<!-- caché -->')).toBe('Nouveautés\n\n• Écran Projets\n• Voir la doc')
    expect(summarizeNotes('x'.repeat(50), 10)).toBe(`${'x'.repeat(10)}…`)
    expect(summarizeNotes(null)).toBe('')
  })
})
