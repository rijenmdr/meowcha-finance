import { create } from "zustand";
import type { DialogKind } from "@/enums/dialog-kind";
import type { Customer } from "@/models/customer";
import type { GalleryFolder } from "@/models/gallery";
import type { Invoice } from "@/models/invoice";
import type { PaymentTarget } from "@/models/order";
import type { PathaoLinkTarget } from "@/models/pathao";
import type { NamedRef } from "@/models/picker";
import type { Transaction } from "@/models/transaction";
import type { TxnType } from "@/enums/txn-type";

// The records being edited come from the row that opened the dialog, because
// customers, transactions and invoices aren't in the lookups.
interface OpenDetails {
  editId?: string;
  txnFormType?: TxnType;
  editingTxn?: Transaction;
  editingInvoice?: Invoice;
  editingCustomer?: Customer;
  galleryFolder?: GalleryFolder;
  initialCustomer?: NamedRef | null; // the edited record's customer, named by the row
  paymentTarget?: PaymentTarget;
  pathaoLinkTarget?: PathaoLinkTarget;
}

interface DialogState {
  dialog: DialogKind | null;
  editId: string | null;
  // The transaction dialog's type toggle, and the default type for new categories and channels.
  txnFormType: TxnType;
  editingTxn: Transaction | null;
  editingInvoice: Invoice | null;
  editingCustomer: Customer | null;
  galleryFolder: GalleryFolder | null;
  initialCustomer: NamedRef | null;
  paymentTarget: PaymentTarget | null;
  pathaoLinkTarget: PathaoLinkTarget | null;
  open: (dialog: DialogKind, details?: OpenDetails) => void;
  close: () => void;
  setTxnFormType: (type: TxnType) => void;
}

const CLOSED = {
  dialog: null,
  editId: null,
  editingTxn: null,
  editingInvoice: null,
  editingCustomer: null,
  galleryFolder: null,
  initialCustomer: null,
  paymentTarget: null,
  pathaoLinkTarget: null,
} as const;

export const useDialogStore = create<DialogState>((set) => ({
  ...CLOSED,
  txnFormType: "expense",
  open: (dialog, details = {}) =>
    set((current) => ({
      ...CLOSED,
      dialog,
      editId: details.editId ?? null,
      txnFormType: details.txnFormType ?? current.txnFormType,
      editingTxn: details.editingTxn ?? null,
      editingInvoice: details.editingInvoice ?? null,
      editingCustomer: details.editingCustomer ?? null,
      galleryFolder: details.galleryFolder ?? null,
      initialCustomer: details.initialCustomer ?? null,
      paymentTarget: details.paymentTarget ?? null,
      pathaoLinkTarget: details.pathaoLinkTarget ?? null,
    })),
  close: () => set(CLOSED),
  setTxnFormType: (type) => set({ txnFormType: type }),
}));
