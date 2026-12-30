export function formatMoney(value: string): string {
  const [whole, fraction = '00'] = value.split('.');
  const grouped = (whole ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${grouped},${fraction}\u00a0€`;
}

export function formatQuantity(value: string, unit?: string): string {
  if (unit === 'Std.') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed.toFixed(2).replace('.', ',');
  }
  return value.replace('.', ',');
}
