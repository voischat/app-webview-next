export function needsIntlPolyfill(locales: readonly string[]): boolean {
  if (!Intl.DisplayNames || !Intl.Locale) return true

  return locales.some(displayNamesLacksIcuData)
}

function displayNamesLacksIcuData(locale: string): boolean {
  try {
    const names = (type: 'language' | 'region' | 'script') =>
      new Intl.DisplayNames([locale], { type })

    return (
      names('language').of('fr') === 'fr' ||
      names('region').of('CA') === 'CA' ||
      names('script').of('Hant') === 'Hant'
    )
  } catch {
    return true
  }
}
