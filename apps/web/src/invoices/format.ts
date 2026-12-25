export function formatMoney(value: string): string {
  const [whole, fraction = '00'] = value.split('.');
  const grouped = (whole ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${grouped},${fraction} €`;
}

export function formatQuantity(value: string): string {
  return value.replace('.', ',');
}
