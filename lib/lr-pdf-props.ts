// BAGDROP — one mapping from an `lrs` row (as returned by GET /api/admin/lrs/[id],
// i.e. with booking_pickup_date / booking_delivery_date added) to LRPDF's props.
//
// Shared by the website's LR page (client-side Download PDF) and
// GET /api/admin/lrs/[id]/pdf (server-side bytes for the phone admin app), so
// the PDF a phone shares and the PDF the website downloads can't drift apart.

import type { LRPDFProps } from '@/components/admin/LRPDF'
import { LR_CHARGE_FIELDS } from '@/lib/lr-constants'
import { lrFileBase } from '@/lib/lr-filename'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lrPdfProps(lr: Record<string, any>, extra: { stampSrc?: string } = {}): LRPDFProps {
  const charges: Record<string, number> = {}
  for (const f of LR_CHARGE_FIELDS) charges[f.key] = Number(lr[f.key]) || 0

  return {
    lrNumber: lr.lr_number, lrDate: lr.lr_date, status: lr.status,
    bookingOffice: lr.booking_office, vehicleNumber: lr.vehicle_number,
    fromCity: lr.from_city, toCity: lr.to_city, mode: lr.mode,
    consignorName: lr.consignor_name, consignorAddress: lr.consignor_address,
    consignorMobile: lr.consignor_mobile, consignorGstin: lr.consignor_gstin,
    consigneeName: lr.consignee_name, consigneeAddress: lr.consignee_address,
    consigneeMobile: lr.consignee_mobile, consigneeGstin: lr.consignee_gstin,
    billedToName: lr.billed_to_name, billedToGstin: lr.billed_to_gstin,
    deliveryAddress: lr.delivery_address,
    invoiceNumber: lr.invoice_number, invoiceValue: lr.invoice_value, ewayBillNumber: lr.eway_bill_number,
    totalBags: lr.total_bags, contentDescription: lr.content_description,
    actualWeight: lr.actual_weight, chargeableWeight: lr.chargeable_weight,
    sizeL: lr.size_l, sizeW: lr.size_w, sizeH: lr.size_h, privateMark: lr.private_mark, tiTag: lr.ti_tag,
    charges, subTotal: lr.sub_total, igstAmount: lr.igst_amount,
    cgstAmount: lr.cgst_amount, sgstAmount: lr.sgst_amount, totalAmount: lr.total_amount,
    insuranceByCustomer: lr.insurance_by_customer, gstPayableBy: lr.gst_payable_by,
    paymentTerms: lr.payment_terms, lrType: lr.lr_type, deliveryAt: lr.delivery_at,
    remarks: lr.remarks, preparedBy: lr.prepared_by,
    branchName: lr.branch_name, branchAddress: lr.branch_address,
    branchGstNumber: lr.branch_gst_number, branchContactNumber: lr.branch_contact_number,
    branchEmail: lr.branch_email,
    pickupDate: lr.booking_pickup_date ?? lr.lr_date ?? null, deliveryDate: lr.booking_delivery_date ?? null,
    docTitle: lrFileBase(lr),
    ...(extra.stampSrc ? { stampSrc: extra.stampSrc } : {}),
  }
}
