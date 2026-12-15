import type { InvoiceParties } from '@hp/shared';
import type { PricedLine } from './invoice-rules';

/** Profil EN 16931. Dieselbe Kennung wie in der OIM-Ausstellungsstrecke. */
export const FACTURX_EN16931_GUIDELINE = 'urn:cen.eu:en16931:2017';

const EXEMPT_TREATMENT = 'Heilbehandlung nach § 4 Nr. 14 Buchst. a UStG';
const EXEMPT_SMALL = 'Kein Ausweis der Umsatzsteuer gemäß § 19 UStG';

export type FacturXInput = {
  number: string;
  issuedOn: string;
  dueOn: string;
  parties: InvoiceParties;
  lines: PricedLine[];
  exemptNet: string;
  taxableNet: string;
  vatAmount: string;
  grossAmount: string;
  smallBusiness: boolean;
  iban: string | null;
  bic: string | null;
  accountHolder: string | null;
  vatId: string | null;
};

export function buildFacturX(input: FacturXInput): { xml: string; problems: string[] } {
  const problems: string[] = [];
  const practice = input.parties.practice;
  const patient = input.parties.patient;
  if (!practice.street.trim() || !practice.postalCode.trim() || !practice.city.trim()) {
    problems.push('Die Anschrift der Praxis fehlt.');
  }
  if (!patient.street.trim() || !patient.postalCode.trim() || !patient.city.trim()) {
    problems.push('Die Anschrift des Patienten fehlt.');
  }
  if (problems.length > 0) return { xml: '', problems };
  return { xml: serialize(input), problems: [] };
}

function serialize(input: FacturXInput): string {
  const practice = input.parties.practice;
  const patient = input.parties.patient;
  const buyerLine = [patient.street, patient.houseNumber].filter((part) => part.trim()).join(' ');
  const exemptReason = input.smallBusiness ? EXEMPT_SMALL : EXEMPT_TREATMENT;
  const taxes = [
    money(input.exemptNet) !== '0.00'
      ? taxXml({
          amount: '0.00',
          basis: input.exemptNet,
          category: 'E',
          rate: '0.00',
          reason: exemptReason,
        })
      : '',
    money(input.taxableNet) !== '0.00'
      ? taxXml({
          amount: input.vatAmount,
          basis: input.taxableNet,
          category: 'S',
          rate: '19.00',
          reason: null,
        })
      : '',
  ].join('');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">',
    '<rsm:ExchangedDocumentContext>',
    `<ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>${FACTURX_EN16931_GUIDELINE}</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>`,
    '</rsm:ExchangedDocumentContext>',
    '<rsm:ExchangedDocument>',
    `<ram:ID>${escapeXml(input.number)}</ram:ID>`,
    '<ram:TypeCode>380</ram:TypeCode>',
    `<ram:IssueDateTime><udt:DateTimeString format="102">${compact(input.issuedOn)}</udt:DateTimeString></ram:IssueDateTime>`,
    '</rsm:ExchangedDocument>',
    '<rsm:SupplyChainTradeTransaction>',
    ...input.lines.map((line, index) => lineXml(line, index + 1)),
    '<ram:ApplicableHeaderTradeAgreement>',
    partyXml(
      'SellerTradeParty',
      practice.name,
      practice.street,
      practice.postalCode,
      practice.city,
      input.vatId,
    ),
    partyXml('BuyerTradeParty', patient.name, buyerLine, patient.postalCode, patient.city, null),
    '</ram:ApplicableHeaderTradeAgreement>',
    '<ram:ApplicableHeaderTradeDelivery/>',
    '<ram:ApplicableHeaderTradeSettlement>',
    `<ram:PaymentReference>${escapeXml(input.number)}</ram:PaymentReference>`,
    '<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>',
    paymentXml(input),
    taxes,
    '<ram:SpecifiedTradePaymentTerms>',
    `<ram:DueDateDateTime><udt:DateTimeString format="102">${compact(input.dueOn)}</udt:DateTimeString></ram:DueDateDateTime>`,
    '</ram:SpecifiedTradePaymentTerms>',
    '<ram:SpecifiedTradeSettlementHeaderMonetarySummation>',
    `<ram:LineTotalAmount>${addMoney(input.exemptNet, input.taxableNet)}</ram:LineTotalAmount>`,
    `<ram:TaxBasisTotalAmount>${addMoney(input.exemptNet, input.taxableNet)}</ram:TaxBasisTotalAmount>`,
    `<ram:TaxTotalAmount currencyID="EUR">${input.vatAmount}</ram:TaxTotalAmount>`,
    `<ram:GrandTotalAmount>${input.grossAmount}</ram:GrandTotalAmount>`,
    `<ram:DuePayableAmount>${input.grossAmount}</ram:DuePayableAmount>`,
    '</ram:SpecifiedTradeSettlementHeaderMonetarySummation>',
    '</ram:ApplicableHeaderTradeSettlement>',
    '</rsm:SupplyChainTradeTransaction>',
    '</rsm:CrossIndustryInvoice>',
  ].join('');
}

function lineXml(line: PricedLine, position: number): string {
  const category = line.vat ? 'S' : 'E';
  const rate = line.vat ? '19.00' : '0.00';
  return [
    '<ram:IncludedSupplyChainTradeLineItem>',
    `<ram:AssociatedDocumentLineDocument><ram:LineID>${position}</ram:LineID></ram:AssociatedDocumentLineDocument>`,
    `<ram:SpecifiedTradeProduct><ram:Name>${escapeXml(line.text)}</ram:Name></ram:SpecifiedTradeProduct>`,
    '<ram:SpecifiedLineTradeAgreement>',
    `<ram:NetPriceProductTradePrice><ram:ChargeAmount>${line.unitPrice}</ram:ChargeAmount></ram:NetPriceProductTradePrice>`,
    '</ram:SpecifiedLineTradeAgreement>',
    `<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${unitCode(line.unit)}">${escapeXml(line.quantity)}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>`,
    '<ram:SpecifiedLineTradeSettlement>',
    '<ram:ApplicableTradeTax>',
    '<ram:TypeCode>VAT</ram:TypeCode>',
    `<ram:CategoryCode>${category}</ram:CategoryCode>`,
    `<ram:RateApplicablePercent>${rate}</ram:RateApplicablePercent>`,
    '</ram:ApplicableTradeTax>',
    `<ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${line.lineNet}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>`,
    '</ram:SpecifiedLineTradeSettlement>',
    '</ram:IncludedSupplyChainTradeLineItem>',
  ].join('');
}

function taxXml(group: {
  amount: string;
  basis: string;
  category: 'E' | 'S';
  rate: string;
  reason: string | null;
}): string {
  return [
    '<ram:ApplicableTradeTax>',
    `<ram:CalculatedAmount>${group.amount}</ram:CalculatedAmount>`,
    '<ram:TypeCode>VAT</ram:TypeCode>',
    group.reason ? `<ram:ExemptionReason>${escapeXml(group.reason)}</ram:ExemptionReason>` : '',
    `<ram:BasisAmount>${group.basis}</ram:BasisAmount>`,
    `<ram:CategoryCode>${group.category}</ram:CategoryCode>`,
    `<ram:RateApplicablePercent>${group.rate}</ram:RateApplicablePercent>`,
    '</ram:ApplicableTradeTax>',
  ].join('');
}

function partyXml(
  tag: string,
  name: string,
  line: string,
  postalCode: string,
  city: string,
  vatId: string | null,
): string {
  const tax = vatId
    ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${escapeXml(vatId)}</ram:ID></ram:SpecifiedTaxRegistration>`
    : '';
  return [
    `<ram:${tag}>`,
    `<ram:Name>${escapeXml(name.trim())}</ram:Name>`,
    '<ram:PostalTradeAddress>',
    `<ram:PostcodeCode>${escapeXml(postalCode.trim())}</ram:PostcodeCode>`,
    `<ram:LineOne>${escapeXml(line.trim())}</ram:LineOne>`,
    `<ram:CityName>${escapeXml(city.trim())}</ram:CityName>`,
    '<ram:CountryID>DE</ram:CountryID>',
    '</ram:PostalTradeAddress>',
    tax,
    `</ram:${tag}>`,
  ].join('');
}

function paymentXml(input: FacturXInput): string {
  const iban = (input.iban ?? '').replace(/\s+/g, '').toUpperCase();
  const bic = (input.bic ?? '').replace(/\s+/g, '').toUpperCase();
  if (!iban) {
    return '<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>1</ram:TypeCode></ram:SpecifiedTradeSettlementPaymentMeans>';
  }
  const holder = (input.accountHolder ?? input.parties.practice.name).trim();
  return [
    '<ram:SpecifiedTradeSettlementPaymentMeans>',
    '<ram:TypeCode>58</ram:TypeCode>',
    '<ram:PayeePartyCreditorFinancialAccount>',
    `<ram:IBANID>${escapeXml(iban)}</ram:IBANID>`,
    `<ram:AccountName>${escapeXml(holder)}</ram:AccountName>`,
    '</ram:PayeePartyCreditorFinancialAccount>',
    bic
      ? `<ram:PayeeSpecifiedCreditorFinancialInstitution><ram:BICID>${escapeXml(bic)}</ram:BICID></ram:PayeeSpecifiedCreditorFinancialInstitution>`
      : '',
    '</ram:SpecifiedTradeSettlementPaymentMeans>',
  ].join('');
}

function unitCode(unit: string): string {
  const normalized = unit.trim().toLowerCase();
  if (normalized === 'min.' || normalized === 'min' || normalized === 'minuten') return 'MIN';
  if (
    normalized === 'h' ||
    normalized === 'std.' ||
    normalized === 'stunde' ||
    normalized === 'stunden'
  ) {
    return 'HUR';
  }
  return 'C62';
}

function compact(iso: string): string {
  return iso.replaceAll('-', '');
}

function money(value: string): string {
  return value;
}

function addMoney(left: string, right: string): string {
  const cents = toCents(left) + toCents(right);
  const whole = cents / 100n;
  const fraction = (cents % 100n).toString().padStart(2, '0');
  return `${whole}.${fraction}`;
}

function toCents(value: string): bigint {
  const [whole, fraction = '00'] = value.split('.');
  return BigInt(whole || '0') * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
