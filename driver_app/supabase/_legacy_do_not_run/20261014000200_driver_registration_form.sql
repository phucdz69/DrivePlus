alter table public.drivers
  add column if not exists date_of_birth date,
  add column if not exists gender text,
  add column if not exists national_id_number text,
  add column if not exists national_id_issue_date date,
  add column if not exists national_id_issued_by text,
  add column if not exists permanent_address text,
  add column if not exists current_address text,
  add column if not exists driver_license_number text,
  add column if not exists driver_license_class text,
  add column if not exists driver_license_passed_at date,
  add column if not exists criminal_record_number text,
  add column if not exists criminal_record_issue_date date,
  add column if not exists criminal_record_appointment_date date,
  add column if not exists criminal_record_mode text,
  add column if not exists health_check_hospital text,
  add column if not exists drug_test_result text,
  add column if not exists uses_company_vehicle boolean not null default false,
  add column if not exists vehicle_owner_name text,
  add column if not exists vehicle_owner_relationship text,
  add column if not exists insurance_policy_number text,
  add column if not exists insurance_expiry date,
  add column if not exists bank_account_number text,
  add column if not exists bank_account_holder text,
  add column if not exists bank_name text,
  add column if not exists bank_branch text;

alter table public.drivers
  drop constraint if exists drivers_vehicle_type_check;

alter table public.drivers
  add constraint drivers_vehicle_type_check
  check (vehicle_type in ('bike_2', 'car_4', 'car_7'));

grant update (
  full_name,
  phone,
  vehicle_plate,
  vehicle_type,
  date_of_birth,
  gender,
  national_id_number,
  national_id_issue_date,
  national_id_issued_by,
  permanent_address,
  current_address,
  driver_license_number,
  driver_license_class,
  driver_license_passed_at,
  criminal_record_number,
  criminal_record_issue_date,
  criminal_record_appointment_date,
  criminal_record_mode,
  health_check_hospital,
  drug_test_result,
  uses_company_vehicle,
  vehicle_owner_name,
  vehicle_owner_relationship,
  insurance_policy_number,
  insurance_expiry,
  bank_account_number,
  bank_account_holder,
  bank_name,
  bank_branch,
  document_paths,
  face_photo_path
) on public.drivers to authenticated;
