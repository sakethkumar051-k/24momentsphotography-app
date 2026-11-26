import type { ServiceRequirements, CoverageSide } from '../lib/shoot-catalogue';
import { Timestamp } from 'firebase/firestore';

export type UserRole =
  | 'admin'
  | 'team_lead'
  | 'photographer'
  | 'videographer'
  | 'editor'
  | 'customer';

export type BookingStatus =
  | 'pending'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'delivered'
  | 'declined'
  /** Set when the studio approves a customer's cancellation request. */
  | 'cancelled';

export type PaymentStatus = 'unpaid' | 'requested' | 'paid' | 'failed';

export type DeliveryStatus = 'pending' | 'uploaded' | 'released';

export type ProgressStage =
  | 'preparing'
  | 'crew_dispatched'
  | 'on_site'
  | 'shoot_in_progress'
  | 'shoot_complete'
  | 'data_first_copy'
  | 'data_copied'
  | 'sent_to_editing'
  | 'editing'
  | 'review_ready'
  | 'delivered';

export interface ProgressHistoryEntry {
  stage: ProgressStage;
  at: Timestamp;
  byUid: string;
  note?: string;
}

export interface Progress {
  stage: ProgressStage;
  history: ProgressHistoryEntry[];
  updatedAt: Timestamp | null;
}

export const PROGRESS_STAGE_ORDER: ProgressStage[] = [
  'preparing',
  'crew_dispatched',
  'on_site',
  'shoot_in_progress',
  'shoot_complete',
  'data_first_copy',
  'data_copied',
  'sent_to_editing',
  'editing',
  'review_ready',
  'delivered',
];

export const PROGRESS_STAGE_LABELS: Record<ProgressStage, string> = {
  preparing: 'Preparing',
  crew_dispatched: 'Crew dispatched',
  on_site: 'On site',
  shoot_in_progress: 'Shoot in progress',
  shoot_complete: 'Shoot complete',
  data_first_copy: 'First copy completed',
  data_copied: 'Data copied',
  sent_to_editing: 'Sent to editing',
  editing: 'Editing in progress',
  review_ready: 'Ready for review',
  delivered: 'Delivered',
};

// ─── Album lifecycle ──────────────────────────────────────────
export type AlbumStage =
  | 'not_started'
  | 'photos_selecting'
  | 'photos_selected'
  | 'design_in_progress'
  | 'printing'
  | 'shipped'
  | 'delivered';

export const ALBUM_STAGE_ORDER: AlbumStage[] = [
  'not_started',
  'photos_selecting',
  'photos_selected',
  'design_in_progress',
  'printing',
  'shipped',
  'delivered',
];

export const ALBUM_STAGE_LABELS: Record<AlbumStage, string> = {
  not_started: 'Not started',
  photos_selecting: 'Customer selecting photos',
  photos_selected: 'Photos selected',
  design_in_progress: 'Album design in progress',
  printing: 'Printing',
  shipped: 'Shipped',
  delivered: 'Delivered',
};

// ─── Hard-disk delivery lifecycle ─────────────────────────────
export type DiskDeliveryStage =
  | 'in_studio'
  | 'queued_for_dispatch'
  | 'in_transit'
  | 'delivered_to_customer'
  | 'returned';

export const DISK_DELIVERY_STAGE_ORDER: DiskDeliveryStage[] = [
  'in_studio',
  'queued_for_dispatch',
  'in_transit',
  'delivered_to_customer',
];

export const DISK_DELIVERY_STAGE_LABELS: Record<DiskDeliveryStage, string> = {
  in_studio: 'At studio',
  queued_for_dispatch: 'Queued for dispatch',
  in_transit: 'In transit',
  delivered_to_customer: 'Delivered to customer',
  returned: 'Returned to studio',
};

export interface LifecycleHistoryEntry<S extends string = string> {
  stage: S;
  at: Timestamp;
  byUid: string;
  note?: string;
}

export interface AlbumLifecycle {
  stage: AlbumStage;
  history: LifecycleHistoryEntry<AlbumStage>[];
  updatedAt: Timestamp | null;
  trackingNumber?: string | null;
}

export interface DiskDeliveryLifecycle {
  stage: DiskDeliveryStage;
  history: LifecycleHistoryEntry<DiskDeliveryStage>[];
  updatedAt: Timestamp | null;
  trackingNumber?: string | null;
}

export type ServiceType =
  | 'birthday_pre_shoot'
  | 'birthday_shoot'
  | 'cradle_shoot'
  | 'wedding'
  | 'portrait'
  | 'event'
  | 'corporate'
  | 'maternity'
  | 'newborn'
  | 'other';

export interface UserDocument {
  uid: string;
  role: UserRole;
  name: string;
  email: string;
  phone: string;
  fcmToken: string | null;
  isActive: boolean;
  /** Assignment skills supplement the primary access role. */
  capabilities?: Array<'photographer' | 'videographer' | 'editor' | 'team_lead'>;
  profilePhotoUrl: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type QuotationStatus =
  | 'draft'
  | 'sent'
  | 'accepted'
  | 'rejected'
  | 'revised';

export type AdvanceStatus = 'not_requested' | 'requested' | 'paid';

export interface BookingQuotationLineItem {
  label: string;
  amount: number; // paise
}

export interface BookingQuotation {
  status: QuotationStatus;
  totalAmount: number | null; // paise
  lineItems: BookingQuotationLineItem[];
  notes: string;
  version: number;
  sentAt: Timestamp | null;
  acceptedAt: Timestamp | null;
}

export interface BookingAdvance {
  status: AdvanceStatus;
  percentage: number | null; // 10–50
  amount: number | null; // paise
  paidAmount: number | null; // paise
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  requestedAt: Timestamp | null;
  paidAt: Timestamp | null;
}

export interface BookingDocument {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  serviceType: ServiceType;
  customLabel?: string | null;
  serviceRequirements?: ServiceRequirements;
  coverageSide?: CoverageSide;
  cameraCount: number; // 1–10
  eventDate: Timestamp;
  eventLocation: string;
  eventLocationCoords: { lat: number; lng: number } | null;
  notes: string;
  status: BookingStatus;
  assignedPhotographerId: string | null;
  assignedPhotographerName: string | null;
  price: number | null; // total / final amount, paise
  paymentStatus: PaymentStatus; // refers to BALANCE (post-advance) payment
  paymentOrderId: string | null;
  paymentId: string | null;
  quotation: BookingQuotation;
  advance: BookingAdvance;
  totalInstallments: number;
  paidInstallmentsCount: number;
  deliveryStatus: DeliveryStatus;
  progress?: Progress;
  album?: AlbumLifecycle;
  diskDelivery?: DiskDeliveryLifecycle;
  adminNotes: string;
  /** Set when the studio declines a pending request — shown to the customer. */
  declineReason?: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PaymentDocument {
  id: string;
  bookingId: string;
  customerId: string;
  amount: number;
  currency: 'INR';
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  razorpaySignature: string | null;
  status: 'created' | 'paid' | 'failed' | 'refunded';
  failureReason: string | null;
  createdAt: Timestamp;
  paidAt: Timestamp | null;
}

export interface WorkLogDocument {
  id: string;
  bookingId?: string;
  parentType?: 'booking' | 'weddingEvent';
  parentId?: string;
  weddingId?: string;
  weddingEventId?: string;
  assignmentId?: string;
  photographerId?: string;
  submittedByUid: string;
  submittedByRole?: 'photographer' | 'editor' | 'videographer' | 'team_lead';
  kind?: 'photographer' | 'editor' | 'videographer';
  hoursWorked: number;
  gpsLog?: Array<{ lat: number; lng: number; timestamp: Timestamp }>;
  notes: string;
  submittedAt: Timestamp;
}

export type WorkAssignmentStatus = 'pending' | 'in_progress' | 'done' | 'blocked';

export interface WorkAssignmentDocument {
  id: string;
  parentType: 'booking' | 'weddingEvent';
  parentId: string;
  weddingId?: string;
  weddingEventId?: string;
  bookingId?: string;
  parentLabel: string;
  assigneeUid: string;
  assigneeName: string;
  assigneeRole: 'photographer' | 'editor' | 'videographer' | 'team_lead';
  title: string;
  description: string;
  workDate: Timestamp;
  status: WorkAssignmentStatus;
  startedAt: Timestamp | null;
  completedAt: Timestamp | null;
  blockedReason: string | null;
  createdByAdminId: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface DeliveryDocument {
  id: string;
  bookingId?: string;
  weddingId?: string;
  weddingEventId?: string;
  parentType?: 'booking' | 'weddingEvent';
  parentId?: string;
  photoUrls: string[];
  thumbnailUrls: string[];
  videoUrls?: string[];
  r2Keys: string[];
  photoCount: number;
  totalSizeBytes: number;
  released: boolean;
  uploadedAt: Timestamp;
  releasedAt: Timestamp | null;
  uploadedByAdminId: string;
  selectedPhotoUrls?: string[];
  selectionSubmittedAt?: Timestamp | null;
  selectionSubmittedByUid?: string | null;
}

export interface StorageRecordDocument {
  id: string;
  bookingId?: string | null;
  parentType?: 'booking' | 'weddingEvent';
  parentId?: string;
  weddingId?: string | null;
  weddingEventId?: string | null;
  bookingRef: string;
  diskName: string;
  driveNumber: string;
  physicalLocation: string;
  folderPath: string;
  notes: string;
  createdByAdminId: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface MessageDocument {
  id: string;
  bookingId: string;
  senderId: string;
  senderRole: 'admin' | 'photographer';
  senderName: string;
  text: string;
  readByAdmin: boolean;
  readByPhotographer: boolean;
  sentAt: Timestamp;
}

export interface RatingDocument {
  id: string;
  bookingId?: string;
  weddingId?: string;
  weddingEventId?: string;
  parentType?: 'booking' | 'weddingEvent';
  parentId?: string;
  customerId: string;
  photographerId?: string;
  stars: 1 | 2 | 3 | 4 | 5;
  albumStars?: 1 | 2 | 3 | 4 | 5;
  deliveryStars?: 1 | 2 | 3 | 4 | 5;
  feedback: string;
  feedbackAreas?: {
    coverage?: string;
    editing?: string;
    communication?: string;
    album?: string;
    delivery?: string;
  };
  submittedAt: Timestamp;
}

export interface NotificationData {
  type: keyof typeof NotificationType;
  bookingId?: string;
  amount?: string;
}

export const NotificationType = {
  booking_confirmed: 'booking_confirmed',
  booking_created: 'booking_created',
  photographer_assigned: 'photographer_assigned',
  payment_request: 'payment_request',
  payment_confirmed: 'payment_confirmed',
  payment_received: 'payment_received',
  job_assigned: 'job_assigned',
  event_assigned: 'event_assigned',
  photos_ready: 'photos_ready',
  certificate_ready: 'certificate_ready',
  quotation_sent: 'quotation_sent',
  quotation_accepted: 'quotation_accepted',
  advance_requested: 'advance_requested',
  advance_paid: 'advance_paid',
  installment_requested: 'installment_requested',
  installment_paid: 'installment_paid',
} as const;

// ─── Weddings ────────────────────────────────────────────────

export type WeddingEventType =
  | 'pre_wedding_shoot'
  | 'bachelor_party'
  | 'bride_to_be'
  | 'groom_to_be'
  | 'formalities'
  | 'pre_reception'
  | 'vratham'
  | 'engagement'
  | 'haldi'
  | 'mehendi'
  | 'sangeet'
  | 'wedding'
  | 'reception'
  | 'post_wedding_shoot'
  | 'other';

export type WeddingEventStatus =
  | 'scheduled'
  | 'team_assigned'
  | 'in_progress'
  | 'completed'
  | 'delivered';

export type WeddingStatus =
  | 'inquiry'
  | 'quotation_sent'
  | 'quotation_accepted'
  | 'advance_pending'
  | 'active'
  | 'completed'
  | 'delivered'
  /** Set when the studio approves a customer's cancellation request. */
  | 'cancelled';

export type WeddingSide = 'bride' | 'groom';

export interface WeddingQuotation {
  status: QuotationStatus;
  totalAmount: number | null;
  lineItems?: Array<{ label: string; amount: number }>;
  notes: string;
  createdAt: Timestamp | null;
  sentAt: Timestamp | null;
  acceptedAt: Timestamp | null;
  version: number;
}

export interface WeddingAdvance {
  status: AdvanceStatus;
  amount: number | null;
  paidAmount: number | null;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  requestedAt: Timestamp | null;
  paidAt: Timestamp | null;
}

export interface WeddingDeliverables {
  cameras: number;
  photos: boolean;
  videos: boolean;
  album: boolean;
  droneShots: boolean;
  cinematicFilm: boolean;
}

export interface WeddingDocument {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;

  brideName: string;
  groomName: string;
  brideSideContact: string | null;
  groomSideContact: string | null;

  weddingDate: Timestamp;
  primaryLocation: string;

  status: WeddingStatus;

  quotation: WeddingQuotation;
  advance: WeddingAdvance;

  totalInstallments: number;
  paidInstallmentsCount: number;

  deliverables: WeddingDeliverables;

  notes: string;
  /** Studio notes; the customer app does not display them. */
  adminNotes?: string;
  requestedEvents?: Array<{ eventType: WeddingEventType; customLabel?: string | null; serviceRequirements?: ServiceRequirements; coverageSide?: CoverageSide; eventDate: Timestamp | null; location: string }>;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface WeddingEventSideTeam {
  teamLeadId: string | null;
  teamLeadName: string | null;
  photographerIds: string[];
  photographerNames: string[];
  videographerIds: string[];
  videographerNames: string[];
}

export interface WeddingEventDocument {
  id: string;
  weddingId: string;
  eventType: WeddingEventType;
  serviceRequirements?: ServiceRequirements;
  coverageSide?: CoverageSide;
  customLabel: string | null;

  eventDate: Timestamp;
  startTime: string;
  endTime: string;
  location: string;
  locationCoords: { lat: number; lng: number } | null;

  status: WeddingEventStatus;

  brideSide: WeddingEventSideTeam;
  groomSide: WeddingEventSideTeam;

  // Denormalized from the parent wedding so rostered crew (who cannot read
  // the wedding doc) can still see who they're shooting and contact the
  // customer. Stamped by the admin editor / inquiry flow.
  brideName?: string | null;
  groomName?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;

  quotedPrice: number | null;

  photosDelivered: boolean;
  videosDelivered: boolean;

  progress?: Progress;
  album?: AlbumLifecycle;
  diskDelivery?: DiskDeliveryLifecycle;

  notes: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface InstallmentDocument {
  id: string;
  weddingId?: string;
  bookingId?: string;
  parentType?: 'booking' | 'wedding';
  parentId?: string;
  installmentNumber: number;
  amount: number;
  dueDate: Timestamp | null;
  status: 'pending' | 'requested' | 'paid';
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  paidAt: Timestamp | null;
  createdAt: Timestamp;
}

export const WEDDING_EVENT_LABELS: Record<WeddingEventType, string> = {
  pre_wedding_shoot: 'Pre-wedding', bachelor_party: 'Bachelor party', bride_to_be: 'Bride-to-be', groom_to_be: 'Groom-to-be', formalities: 'Formalities', pre_reception: 'Pre-reception', vratham: 'Vratham',
  engagement: 'Engagement',
  haldi: 'Haldi',
  mehendi: 'Mehendi',
  sangeet: 'Sangeet',
  wedding: 'Wedding',
  reception: 'Reception',
  post_wedding_shoot: 'Post-Wedding Shoot',
  other: 'Other',
};

// ─── Gear inventory ──────────────────────────────────────────
export type GearAssetKind =
  | 'camera'
  | 'lens'
  | 'drone'
  | 'light'
  | 'audio'
  | 'tripod'
  | 'disk'
  | 'other';

export type GearAssetStatus =
  | 'in_studio'
  | 'checked_out'
  | 'maintenance'
  | 'retired';

export interface GearAssetDocument {
  id: string;
  name: string;
  kind: GearAssetKind;
  serialNumber?: string;
  status: GearAssetStatus;
  notes?: string;
  createdByAdminId: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type GearCheckoutStatus = 'out' | 'returned' | 'missing' | 'damaged';

export interface GearCheckoutDocument {
  id: string;
  assetId: string;
  assetName: string;
  assetKind: GearAssetKind;
  parentType: 'booking' | 'weddingEvent';
  parentId: string;
  weddingId?: string | null;
  weddingEventId?: string | null;
  bookingId?: string | null;
  checkedOutByUid: string;
  checkedOutByName: string;
  checkedOutAt: Timestamp;
  returnedAt?: Timestamp | null;
  returnedByUid?: string | null;
  conditionOut?: string;
  conditionIn?: string;
  notes?: string;
  status: GearCheckoutStatus;
}

export type InvoiceTaxMode = 'exclusive' | 'inclusive';
export type InvoiceSupplyType = 'intra' | 'inter';
export type InvoicePaymentStatus = 'unpaid' | 'partial' | 'paid';

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unitRatePaise: number;
  amountPaise: number;
}

export interface InvoiceDocument {
  id: string;
  invoiceNumber: string;
  sequence: number;
  issuedOn: Timestamp;
  parentType: 'booking' | 'wedding';
  parentId: string;
  taxMode: InvoiceTaxMode;
  supplyType: InvoiceSupplyType;
  gstRate: number;
  studio: {
    legalName: string;
    address: string;
    gstin: string;
    state: string;
    stateCode: string;
  };
  client: {
    name: string;
    phone: string;
    billingAddress: string;
    gstin: string;
    state: string;
    stateCode: string;
  };
  lineItems: InvoiceLineItem[];
  inputtedPaise: number;
  baseSubtotalPaise: number;
  gstPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  grandTotalPaise: number;
  paymentStatus: InvoicePaymentStatus;
  customerId?: string | null;
  createdByUid: string;
  createdAt: Timestamp;
}
