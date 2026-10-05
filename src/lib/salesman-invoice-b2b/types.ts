// Salesman B2B Tax Invoice — isolated types.
// Independent of the frozen wholesale invoice-am80 module.

export type SalesmanB2BLine = {
  name: string;
  qty: number;
  unit?: string;              // e.g. "PCS", "KG"
  /** Unit price EXCLUDING VAT. */
  unitPriceExVat: number;
  /** Line-level discount amount (excl VAT). */
  discount?: number;
  /** VAT % (e.g. 15). */
  vatRate: number;
};

export type SalesmanB2BCustomer = {
  name: string;
  vatNumber: string;          // MANDATORY for B2B
  crNumber?: string;
  address?: string;
  mobile?: string;
  email?: string;
};

export type SalesmanB2BCompany = {
  name: string;
  vatNumber: string;
  crNumber?: string;
  address: string;
  phone: string;
  logoDataUrl?: string;
};

export type SalesmanB2BInvoice = {
  invoiceNumber: string;      // Short sequential, e.g. "SM-000005"
  date: string;               // human-readable
  timestamp?: string | Date;  // ISO for ZATCA QR
  paymentMethod?: string;
  notes?: string;

  customer: SalesmanB2BCustomer;
  items: SalesmanB2BLine[];

  paidAmount?: number;
  previousDue?: number;
  newDue?: number;
};

export const SALESMAN_B2B_COMPANY: SalesmanB2BCompany = {
  name: "Azzouz WholeSale",
  vatNumber: "311339561300003",
  crNumber: "",
  address: "Walyal Ahd, Makkah",
  phone: "0553687388",
};
