const amountFormatters = new Map<string, Intl.NumberFormat>()

function amountFormatter(locale: string): Intl.NumberFormat {
  const cached = amountFormatters.get(locale)
  if (cached) return cached
  const formatter = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  amountFormatters.set(locale, formatter)
  return formatter
}

export function formatAmount(
  amount: number | null | undefined,
  locale: string,
  fallback: string,
): string {
  if (amount == null || !Number.isFinite(amount)) return fallback
  return `¥${amountFormatter(locale).format(amount / 100)}`
}
