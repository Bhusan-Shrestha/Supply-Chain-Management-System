import { createRequire } from 'node:module';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { pool } from '../db/postgres.js';
import { rupees } from '../utils/money.js';
import { RELEASED_TO_SELLER } from '../utils/order-visibility.js';

// pdfmake ships no TypeScript types and is a CommonJS singleton.
const require = createRequire(import.meta.url);
const pdfmake = require('pdfmake') as {
  setFonts(fonts: Record<string, Record<string, string>>): void;
  createPdf(definition: unknown): { getBuffer(): Promise<Buffer> };
};
const fontDir = path.join(path.dirname(require.resolve('pdfmake/package.json')), 'fonts', 'Roboto');
pdfmake.setFonts({
  Roboto: {
    normal: path.join(fontDir, 'Roboto-Regular.ttf'),
    bold: path.join(fontDir, 'Roboto-Medium.ttf'),
    italics: path.join(fontDir, 'Roboto-Italic.ttf'),
    bolditalics: path.join(fontDir, 'Roboto-MediumItalic.ttf'),
  },
});

export type ReportType = 'orders' | 'inventory';
export type ReportFormat = 'pdf' | 'excel';

interface Table {
  title: string;
  columns: Array<{ header: string; key: string; width: number; align?: 'right' }>;
  rows: Array<Record<string, string | number>>;
}

const npr = rupees;
const day = (value: unknown) => (value ? new Date(value as string).toISOString().slice(0, 10) : '');

async function loadTable(type: ReportType, orgId: string): Promise<Table> {
  if (type === 'orders') {
    const result = await pool.query(
      `SELECT o.order_number, o.created_at, o.status,
              CASE WHEN o.seller_organization_id = $1 THEN 'Sold' ELSE 'Bought' END AS direction,
              seller.name AS seller, buyer.name AS buyer, o.subtotal, o.vat_amount, o.total
       FROM orders o
       LEFT JOIN organizations seller ON seller.id = o.seller_organization_id
       LEFT JOIN organizations buyer ON buyer.id = o.buyer_organization_id
       WHERE (o.seller_organization_id = $1 AND o.${RELEASED_TO_SELLER}) OR o.buyer_organization_id = $1
       ORDER BY o.created_at DESC
       LIMIT 5000`,
      [orgId],
    );
    return {
      title: 'Orders report',
      columns: [
        { header: 'Order', key: 'order', width: 14 },
        { header: 'Date', key: 'date', width: 12 },
        { header: 'Status', key: 'status', width: 12 },
        { header: 'Direction', key: 'direction', width: 10 },
        { header: 'Seller', key: 'seller', width: 24 },
        { header: 'Buyer', key: 'buyer', width: 24 },
        { header: 'Subtotal (NPR)', key: 'subtotal', width: 16, align: 'right' },
        { header: 'VAT (NPR)', key: 'vat', width: 12, align: 'right' },
        { header: 'Total (NPR)', key: 'total', width: 16, align: 'right' },
      ],
      rows: result.rows.map((r) => ({
        order: r.order_number, date: day(r.created_at), status: r.status, direction: r.direction,
        seller: r.seller ?? '', buyer: r.buyer ?? '', subtotal: npr(r.subtotal), vat: npr(r.vat_amount), total: npr(r.total),
      })),
    };
  }

  const result = await pool.query(
    `SELECT p.sku, p.name, p.item_type, p.unit, p.price, p.expiry_date,
            COALESCE(sb.on_hand, 0) AS on_hand, COALESCE(sb.reserved, 0) AS reserved,
            COALESCE(sb.available, 0) AS available
     FROM products p
     LEFT JOIN stock_balances sb ON sb.product_id = p.id
     WHERE p.organization_id = $1
     ORDER BY p.name
     LIMIT 5000`,
    [orgId],
  );
  return {
    title: 'Inventory report',
    columns: [
      { header: 'SKU', key: 'sku', width: 16 },
      { header: 'Product', key: 'name', width: 28 },
      { header: 'Type', key: 'type', width: 12 },
      { header: 'Unit', key: 'unit', width: 8 },
      { header: 'Price (NPR)', key: 'price', width: 14, align: 'right' },
      { header: 'On hand', key: 'onHand', width: 10, align: 'right' },
      { header: 'Reserved', key: 'reserved', width: 10, align: 'right' },
      { header: 'Available', key: 'available', width: 10, align: 'right' },
      { header: 'Expiry', key: 'expiry', width: 12 },
    ],
    rows: result.rows.map((r) => ({
      sku: r.sku, name: r.name, type: r.item_type, unit: r.unit, price: npr(r.price),
      onHand: Number(r.on_hand), reserved: Number(r.reserved), available: Number(r.available), expiry: day(r.expiry_date),
    })),
  };
}

async function toExcel(table: Table): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  const sheet = workbook.addWorksheet(table.title.slice(0, 31));
  sheet.columns = table.columns.map((c) => ({
    header: c.header, key: c.key, width: c.width, style: c.align ? { alignment: { horizontal: 'right' } } : {},
  }));
  sheet.addRows(table.rows);
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

async function toPdf(table: Table, organizationName: string): Promise<Buffer> {
  const body = [
    table.columns.map((c) => ({ text: c.header, bold: true, fillColor: '#eeeeee', alignment: c.align ?? 'left' })),
    ...table.rows.map((row) => table.columns.map((c) => ({ text: String(row[c.key] ?? ''), alignment: c.align ?? 'left' }))),
  ];
  const definition = {
    pageOrientation: 'landscape',
    pageMargins: [28, 40, 28, 40],
    defaultStyle: { font: 'Roboto', fontSize: 8 },
    content: [
      { text: table.title, fontSize: 16, bold: true },
      { text: `${organizationName} - generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, margin: [0, 2, 0, 10], color: '#555555' },
      table.rows.length === 0
        ? { text: 'No data yet.' }
        : { table: { headerRows: 1, widths: table.columns.map((c) => (c.width > 20 ? '*' : 'auto')), body }, layout: 'lightHorizontalLines' },
    ],
    footer: (page: number, pages: number) => ({ text: `Page ${page} of ${pages}`, alignment: 'center', fontSize: 7 }),
  };
  return pdfmake.createPdf(definition).getBuffer();
}

/** Build one report file for an organization. */
export async function buildReport(type: ReportType, format: ReportFormat, orgId: string) {
  const [table, org] = await Promise.all([
    loadTable(type, orgId),
    pool.query<{ name: string }>('SELECT name FROM organizations WHERE id = $1', [orgId]),
  ]);
  const buffer = format === 'excel' ? await toExcel(table) : await toPdf(table, org.rows[0]?.name ?? '');
  return {
    buffer,
    extension: format === 'excel' ? 'xlsx' : 'pdf',
    contentType: format === 'excel'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'application/pdf',
  };
}
