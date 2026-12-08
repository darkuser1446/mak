export type UserRole = 'mr' | 'admin';

export type VisitType = 'Chemist' | 'Doctor' | 'Stockist' | 'Hospital';

export type DayStatus = 'open' | 'closed';

export type AdminMRStatus = 'Working' | 'Day closed' | 'Absent';

export interface Profile {
  id: string;
  company_id: string | null;
  role: UserRole;
  name: string;
  phone: string | null;
  email: string;
  hq_id: string | null;
  hq_name?: string | null;
  is_active: boolean;
  failed_pin_attempts: number;
  locked_until: string | null;
  created_at: string;
  updated_at: string;
}

export interface HQ {
  id: string;
  name: string;
  is_active: boolean;
}

export interface WorkingArea {
  id: string;
  name: string;
  hq_id: string | null;
  is_active: boolean;
}

export interface DayLog {
  id: string;
  mr_id: string;
  log_date: string; // YYYY-MM-DD in IST
  hq_name: string;
  working_areas: string[];
  joint_working: string | null;
  selfie_path: string | null;
  start_time: string;
  start_lat: number | null;
  start_lng: number | null;
  start_accuracy_m: number | null;
  start_location_label: string;
  start_location_captured: boolean;
  end_time: string | null;
  end_lat: number | null;
  end_lng: number | null;
  end_accuracy_m: number | null;
  end_location_label: string | null;
  remarks: string | null;
  status: DayStatus;
  auto_closed: boolean;
  created_at: string;
  updated_at: string;
}

export interface Visit {
  id: string;
  client_id: string;
  day_log_id: string;
  mr_id: string;
  log_date: string;
  photo_path: string | null;
  photo_url?: string | null; // short-lived signed URL resolved on server
  person_met: string;
  firm_name: string;
  place: string;
  visit_type: VisitType;
  is_productive: boolean;
  order_value: number;
  notes: string | null;
  client_time: string;
  server_time: string;
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  location_label: string;
  location_captured: boolean;
  created_at: string;
  updated_at: string;
  pending_sync?: boolean;
}

export interface DayTotals {
  tc: number; // Total Calls
  pc: number; // Productive Calls
  pob: number; // Product Order Booking ₹
}

export interface PendingOfflineVisit {
  client_id: string;
  day_log_id: string;
  mr_id: string;
  log_date: string;
  person_met: string;
  firm_name: string;
  place: string;
  visit_type: VisitType;
  is_productive: boolean;
  order_value: number;
  notes: string | null;
  client_time: string;
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  location_label: string;
  location_captured: boolean;
  photo_blob: Blob | null;
  photo_preview_data_url: string | null;
  sync_attempts: number;
  last_error: string | null;
}

export interface AuditLog {
  id: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  entity_type: string;
  entity_id: string;
  action: string;
  field_name: string;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
}
