// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import * as fs from 'fs';
import { existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import { pool } from '../db/postgres.js';
import { camelizeRows } from '../utils/camel.js';
import * as exceljs from 'exceljs';
import { getMinioClient } from '../models/file.model.js';
import { config } from '../config/index.js';

type PdfFonts = {
  pdfMake: { vfs: Record<string, unknown> };
};

type PdfMake = {
  vfs: Record<string, unknown>;
  createPdf(definition: Record<string, unknown>): { getBuffer(callback: (buffer: Buffer) => void): void };
};

let pdfmake: PdfMake | null = null;
let pdfFonts: PdfFonts | null = null;

async function loadPdfMake() {
  if (!pdfmake) {
    const pdfmakeMod = await import('pdfmake/build/pdfmake');
    const pdfFontsMod = await import('pdfmake/build/vfs_fonts');
    pdfmake = pdfmakeMod.default as PdfMake;
    pdfFonts = pdfFontsMod.default as PdfFonts;
    pdfmake.vfs = pdfFonts.pdfMake.vfs;
  }
}

const EXPORT_DIR = join(process.cwd(), 'exports');
const EXPIRY_HOURS = 24;
const MAX_ROWS = 100_000;

if (!existsSync(EXPORT_DIR)) {
  mkdirSync(EXPORT_DIR, { recursive: true });
}

/**
 * Export service: generates PDF and Excel files for export jobs.
 * Stores files locally and returns a signed download URL valid for 24 hours.
 * Enforces a 100k row cap.
 */

export const exportService = {
  /** Generate an export file for a given report type. */
  async generateExport(jobId: string, orgId: string | null, type: 'pdf' | 'excel', reportType: 'orders' | 'inventory' | 'customers' | 'payments') {
    const data = await this.fetchReportData(reportType, orgId);
    const truncated = data.length > MAX_ROWS;
    const rows = data.slice(0, MAX_ROWS);

    const fileName = `${jobId}.${type === 'pdf' ? 'pdf' : 'xlsx'}`;
    const filePath = join(EXPORT_DIR, fileName);

    if (type === 'pdf') {
      await this.generatePdf(filePath, reportType, rows, truncated);
    } else {
      await this.generateExcel(filePath, reportType, rows, truncated);
    }

    // Upload to MinIO and get a presigned URL (24-hour expiry)
    const minio = getMinioClient();
    const objectName = `exports/${orgId ?? 'platform'}/${fileName}`;
    await minio.fPutObject(config.MINIO_BUCKET, objectName, filePath, {
      'Content-Type': type === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const downloadUrl = await minio.presignedGetObject(config.MINIO_BUCKET, objectName, EXPIRY_HOURS * 60 * 60);

    // Clean up local file
    try {
      if (existsSync(filePath)) {
        (await import('fs')).unlinkSync(filePath);
      }
    } catch {
      // ignore cleanup errors
    }

    return {
      downloadUrl,
      expiresAt: new Date(Date.now() + EXPIRY_HOURS * 60 * 60 * 1000).toISOString(),
      rowCount: rows.length,
      truncated,
      totalRows: data.length,
    };
  },

  /** Fetch report data from source tables. */
  async fetchReportData(reportType: string, orgId: string | null) {
    switch (reportType) {
      case 'orders': {
        const params: unknown[] = [];
        let where = 'WHERE 1=1';
        if (orgId) {
          where += ` AND organization_id = $${params.length + 1}`;
          params.push(orgId);
        }
        const result = await pool.query(`
          SELECT o.order_number, o.status, o.payment_term, o.payment_status,
                 o.subtotal, o.vat_amount, o.total, o.created_at, o.updated_at,
                 o.seller_organization_id, o.buyer_organization_id
          FROM orders o ${where}
          ORDER BY o.created_at DESC
        `, params);
        return camelizeRows(result.rows);
      }
      case 'inventory': {
        const params: unknown[] = [];
        let where = 'WHERE 1=1';
        if (orgId) {
          where += ` AND organization_id = $${params.length + 1}`;
          params.push(orgId);
        }
        const result = await pool.query(`
          SELECT sm.product_id, sm.warehouse_id, sm.type, sm.quantity,
                 sm.reference, sm.reason, sm.created_at
          FROM stock_movements sm ${where}
          ORDER BY sm.created_at DESC
        `, params);
        return camelizeRows(result.rows);
      }
      case 'customers': {
        const params: unknown[] = [];
        let where = 'WHERE kind = $${params.length + 1}';
        params.push('customer');
        if (orgId) {
          where += ` AND organization_id = $${params.length + 1}`;
          params.push(orgId);
        }
        const result = await pool.query(`
          SELECT id, name, email, kind, organization_id, approved, verified, active, created_at
          FROM users ${where}
          ORDER BY created_at DESC
        `, params);
        return camelizeRows(result.rows);
      }
      case 'payments': {
        const params: unknown[] = [];
        let where = 'WHERE 1=1';
        if (orgId) {
          where += ` AND organization_id = $${params.length + 1}`;
          params.push(orgId);
        }
        const result = await pool.query(`
          SELECT p.id, p.order_id, p.organization_id, p.amount, p.payment_method,
                 p.proof_submitted, p.proof_verified, p.created_at
          FROM payments p ${where}
          ORDER BY p.created_at DESC
        `, params);
        return camelizeRows(result.rows);
      }
      default:
        throw new Error(`Unknown report type: ${reportType}`);
    }
  },

  /** Generate a PDF report. */
  async generatePdf(filePath: string, reportType: string, rows: unknown[], truncated: boolean) {
    const title = this.getReportTitle(reportType);
    const columns = this.getReportColumns(reportType);
    const data = rows.map((row) => columns.map((col: string) => {
      const val = (row as Record<string, unknown>)[col] ?? '';
      return typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean' ? String(val) : JSON.stringify(val);
    }));

    const docDefinition: Record<string, unknown> = {
      pageSize: 'A4',
      pageOrientation: 'landscape',
      header: {
        text: `${title} - Generated ${new Date().toISOString()}`,
        style: 'header',
        margin: [20, 20, 20, 0],
      },
      footer: {
        text: (currentPage: number, pageCount: number) => `Page ${currentPage} of ${pageCount}`,
        style: 'footer',
        margin: [20, 0, 20, 20],
      },
      content: [
        { text: title, style: 'title', margin: [0, 0, 0, 10] },
        truncated
          ? { text: `Note: Results truncated to ${MAX_ROWS} rows (${data.length} shown of ${data.length} total)`, style: 'warning', margin: [0, 0, 0, 10] }
          : '',
        {
          style: 'table',
          table: {
            headerRows: 1,
            widths: columns.map(() => '*'),
            body: [
              columns.map((c) => ({ text: c, bold: true, fillColor: '#f0f0f0' })),
              ...data.map((row) => row.map((cell: string) => ({ text: cell }))),
            ],
          },
          layout: 'lightHorizontalLines',
        },
      ],
      styles: {
        title: { fontSize: 18, bold: true, color: '#120309', margin: [0, 0, 0, 10] },
        header: { fontSize: 10, bold: true, color: '#120309' },
        footer: { fontSize: 8, color: '#666' },
        warning: { fontSize: 10, color: '#b30000', italics: true, margin: [0, 0, 0, 10] },
      },
    };

    await loadPdfMake();
    if (!pdfmake) throw new Error('Failed to load pdfmake');
    const pdfDoc = pdfmake.createPdf(docDefinition);
    return new Promise<void>((resolve, reject) => {
      pdfDoc.getBuffer((buffer: Buffer) => {
        try {
          fs.writeFileSync(filePath, buffer);
          resolve();
        } catch (error) {
          reject(new Error(String(error)));
        }
      });
    });
  },

  /** Generate an Excel report. */
  async generateExcel(filePath: string, reportType: string, rows: unknown[], truncated: boolean) {
    const workbook = new exceljs.Workbook();
    const worksheet = workbook.addWorksheet(reportType);
    const columns = this.getReportColumns(reportType);

    worksheet.columns = columns.map((c: string) => ({ header: c, key: c, width: 20 }));

    for (const row of rows) {
      const rowData: Record<string, unknown> = {};
      const rowAny = row as Record<string, unknown>;
      for (const col of columns) {
        rowData[col] = rowAny[col] ?? '';
      }
      worksheet.addRow(rowData);
    }

    if (truncated) {
      worksheet.addRow([]);
      worksheet.addRow({ A: `Note: Results truncated to ${MAX_ROWS} rows (${rows.length} shown of ${rows.length} total)` });
    }

    await workbook.xlsx.writeFile(filePath);
  },

  /** Get report title. */
  getReportTitle(reportType: string): string {
    const titles: Record<string, string> = {
      orders: 'Orders Report',
      inventory: 'Inventory Report',
      customers: 'Customers Report',
      payments: 'Payments Report',
    };
    return titles[reportType] ?? 'Report';
  },

  /** Get report columns. */
  getReportColumns(reportType: string): string[] {
    const columns: Record<string, string[]> = {
      orders: ['orderNumber', 'status', 'paymentTerm', 'paymentStatus', 'subtotal', 'vatAmount', 'total', 'createdAt'],
      inventory: ['productId', 'warehouseId', 'type', 'quantity', 'reference', 'reason', 'createdAt'],
      customers: ['id', 'name', 'email', 'kind', 'organizationId', 'approved', 'verified', 'active', 'createdAt'],
      payments: ['id', 'orderId', 'organizationId', 'amount', 'paymentMethod', 'proofSubmitted', 'proofVerified', 'createdAt'],
    };
    return columns[reportType] ?? ['id', 'createdAt'];
  },
};

