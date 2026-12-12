export function splitAmounts(amount: string, people: number): string[] {
  if (!Number.isInteger(people) || people < 2 || people > 6) throw new Error('Choose between 2 and 6 people.')
  const cents = Math.round(Number(amount) * 100)
  if (!/^\d+(\.\d{0,2})?$/.test(amount) || !Number.isSafeInteger(cents))
    throw new Error('Enter a bill amount with up to two decimal places.')
  if (cents < people) throw new Error('Each share needs at least one cent.')
  const each = Math.floor(cents / people)
  return Array.from({ length: people }, (_, i) => ((each + (i < cents % people ? 1 : 0)) / 100).toFixed(2))
}
