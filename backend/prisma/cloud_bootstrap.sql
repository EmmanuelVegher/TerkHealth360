-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'NURSE', 'PHARMACIST', 'LAB_TECHNICIAN', 'RECEPTIONIST', 'PATIENT', 'STAFF');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'OTHER', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "MaritalStatus" AS ENUM ('SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED', 'SEPARATED');

-- CreateEnum
CREATE TYPE "BloodGroup" AS ENUM ('A_POSITIVE', 'A_NEGATIVE', 'B_POSITIVE', 'B_NEGATIVE', 'AB_POSITIVE', 'AB_NEGATIVE', 'O_POSITIVE', 'O_NEGATIVE');

-- CreateEnum
CREATE TYPE "TelecomSystem" AS ENUM ('phone', 'fax', 'email', 'pager', 'url', 'sms', 'other');

-- CreateEnum
CREATE TYPE "TelecomUse" AS ENUM ('home', 'work', 'temp', 'old', 'mobile');

-- CreateEnum
CREATE TYPE "AddressUse" AS ENUM ('home', 'work', 'temp', 'old', 'billing');

-- CreateEnum
CREATE TYPE "AddressType" AS ENUM ('postal', 'physical', 'both');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('BOOKED', 'FULFILLED', 'CANCELLED', 'NOSHOW', 'ENTERED_IN_ERROR', 'PENDING', 'WAITLIST');

-- CreateEnum
CREATE TYPE "EncounterStatus" AS ENUM ('PLANNED', 'ARRIVED', 'TRIAGED', 'IN_PROGRESS', 'ONLEAVE', 'FINISHED', 'CANCELLED', 'ENTERED_IN_ERROR', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "EncounterClass" AS ENUM ('AMBULATORY', 'EMERGENCY', 'FIELD', 'INPATIENT', 'VIRTUAL');

-- CreateEnum
CREATE TYPE "ObservationStatus" AS ENUM ('REGISTERED', 'PRELIMINARY', 'FINAL', 'AMENDED', 'CORRECTED', 'CANCELLED', 'ENTERED_IN_ERROR', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "ClinicalStatus" AS ENUM ('ACTIVE', 'RECURRENCE', 'RELAPSE', 'INACTIVE', 'RESOLVED', 'REMISSION');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('UNCONFIRMED', 'PROVISIONAL', 'DIFFERENTIAL', 'CONFIRMED', 'REFUTED', 'ENTERED_IN_ERROR');

-- CreateEnum
CREATE TYPE "MedicationRequestStatus" AS ENUM ('ACTIVE', 'ON_HOLD', 'CANCELLED', 'COMPLETED', 'ENTERED_IN_ERROR', 'STOPPED', 'DRAFT', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "MedicationRequestIntent" AS ENUM ('PROPOSAL', 'PLAN', 'ORDER', 'ORIGINAL_ORDER', 'REFLEX_ORDER', 'FILLER_ORDER', 'INSTANCE_ORDER', 'OPTION');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'PATIENT',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "twoFactorEnabled" BOOLEAN NOT NULL DEFAULT false,
    "twoFactorSecret" TEXT,
    "twoFactorType" TEXT NOT NULL DEFAULT 'NONE',
    "emailOtpCode" TEXT,
    "emailOtpExpiresAt" TIMESTAMP(3),
    "passwordExpiresAt" TIMESTAMP(3),
    "passwordChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isTemporaryPassword" BOOLEAN NOT NULL DEFAULT false,
    "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "profilePicture" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" TEXT NOT NULL,
    "token" VARCHAR(512) NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" TEXT NOT NULL,
    "fhirId" TEXT,
    "userId" TEXT NOT NULL,
    "patientNumber" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "middleName" TEXT,
    "maidenName" TEXT,
    "birthDate" TIMESTAMP(3),
    "gender" "Gender" NOT NULL,
    "maritalStatus" "MaritalStatus",
    "bloodGroup" "BloodGroup",
    "genotype" TEXT,
    "nationality" TEXT,
    "stateOfOrigin" TEXT,
    "lga" TEXT,
    "occupation" TEXT,
    "religion" TEXT,
    "spokenLanguage" TEXT,
    "nin" TEXT,
    "photoUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "identification" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "openmrsUuid" TEXT,
    "moniepointCustomerId" TEXT,
    "walletBalance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "amountOwed" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "familyAccountId" TEXT,
    "familyRelationship" TEXT,
    "nokName" TEXT,
    "nokRelationship" TEXT,
    "nokPhone" TEXT,
    "nokAddress" TEXT,
    "emergencyName" TEXT,
    "emergencyPhone" TEXT,
    "emergencyRelationship" TEXT,
    "emergencyAddress" TEXT,
    "createdById" TEXT,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_identifiers" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "system" TEXT,
    "value" TEXT NOT NULL,
    "typeCode" TEXT,
    "typeDisplay" TEXT,

    CONSTRAINT "patient_identifiers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monnify_virtual_accounts" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "accountReference" TEXT NOT NULL,
    "accountName" TEXT NOT NULL,
    "accountNumber" TEXT,
    "bankName" TEXT,
    "bankCode" TEXT,
    "reservationReference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,

    CONSTRAINT "monnify_virtual_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monnify_wallet_transactions" (
    "id" TEXT NOT NULL,
    "virtualAccountId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "transactionRef" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "narration" TEXT,
    "channel" TEXT,
    "bankName" TEXT,
    "sourceAccountName" TEXT,
    "method" TEXT NOT NULL DEFAULT 'MONNIFY',
    "balanceBefore" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "balanceAfter" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "notes" TEXT,

    CONSTRAINT "monnify_wallet_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_telecoms" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "system" "TelecomSystem" NOT NULL DEFAULT 'phone',
    "value" TEXT NOT NULL,
    "use" "TelecomUse",
    "rank" INTEGER,

    CONSTRAINT "patient_telecoms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_addresses" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "line" TEXT,
    "city" TEXT,
    "district" TEXT,
    "state" TEXT,
    "postalCode" TEXT,
    "country" TEXT,
    "use" "AddressUse",
    "type" "AddressType",

    CONSTRAINT "patient_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "department" TEXT,
    "designation" TEXT,
    "qualification" TEXT,
    "specialization" TEXT,
    "licenseNumber" TEXT,
    "mdcn_folio_number" TEXT,
    "nmcn_number" TEXT,
    "pcn_number" TEXT,
    "mlscn_number" TEXT,
    "national_provider_id" TEXT,
    "regulatory_council" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" TEXT NOT NULL,
    "fhirId" TEXT,
    "patientId" TEXT NOT NULL,
    "staffId" TEXT,
    "serviceType" TEXT,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'BOOKED',
    "start" TIMESTAMP(3) NOT NULL,
    "end" TIMESTAMP(3) NOT NULL,
    "reasonText" TEXT,
    "comment" TEXT,
    "appointmentNumber" TEXT,
    "appointmentType" TEXT,
    "visitType" TEXT,
    "duration" INTEGER NOT NULL DEFAULT 15,
    "statusReason" TEXT,
    "isRecurring" BOOLEAN NOT NULL DEFAULT false,
    "recurrencePattern" TEXT,
    "parentAppointmentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "encounters" (
    "id" TEXT NOT NULL,
    "fhirId" TEXT,
    "patientId" TEXT NOT NULL,
    "staffId" TEXT,
    "visitId" TEXT,
    "status" "EncounterStatus" NOT NULL DEFAULT 'PLANNED',
    "class" "EncounterClass" NOT NULL DEFAULT 'AMBULATORY',
    "type" TEXT,
    "serviceType" TEXT,
    "start" TIMESTAMP(3),
    "end" TIMESTAMP(3),
    "reasonText" TEXT,
    "diagnosis" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "approvalSignature" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,

    CONSTRAINT "encounters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "observations" (
    "id" TEXT NOT NULL,
    "fhirId" TEXT,
    "patientId" TEXT NOT NULL,
    "staffId" TEXT,
    "encounterId" TEXT,
    "status" "ObservationStatus" NOT NULL DEFAULT 'FINAL',
    "category" TEXT,
    "code" TEXT NOT NULL,
    "display" TEXT NOT NULL,
    "valueQuantity" JSONB,
    "valueString" TEXT,
    "valueDateTime" TIMESTAMP(3),
    "effectiveDateTime" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conditions" (
    "id" TEXT NOT NULL,
    "fhirId" TEXT,
    "patientId" TEXT NOT NULL,
    "staffId" TEXT,
    "encounterId" TEXT,
    "clinicalStatus" "ClinicalStatus" NOT NULL DEFAULT 'ACTIVE',
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'CONFIRMED',
    "category" TEXT,
    "code" TEXT NOT NULL,
    "display" TEXT NOT NULL,
    "onsetDateTime" TIMESTAMP(3),
    "abatementDateTime" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "conditions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medication_requests" (
    "id" TEXT NOT NULL,
    "fhirId" TEXT,
    "patientId" TEXT NOT NULL,
    "staffId" TEXT,
    "encounterId" TEXT,
    "status" "MedicationRequestStatus" NOT NULL DEFAULT 'ACTIVE',
    "intent" "MedicationRequestIntent" NOT NULL DEFAULT 'ORDER',
    "medicationCode" TEXT,
    "medicationDisplay" TEXT,
    "dosageText" TEXT,
    "note" TEXT,
    "authoredOn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "medication_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "changes" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" TEXT NOT NULL,
    "fhirId" TEXT,
    "patientId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "total" DOUBLE PRECISION NOT NULL,
    "amountPaid" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reasonText" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "module" TEXT NOT NULL,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "roleId" TEXT NOT NULL,
    "permissionId" TEXT NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("roleId","permissionId")
);

-- CreateTable
CREATE TABLE "user_role_mappings" (
    "userId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,

    CONSTRAINT "user_role_mappings_pkey" PRIMARY KEY ("userId","roleId")
);

-- CreateTable
CREATE TABLE "departments" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "headStaffId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_departments" (
    "userId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_departments_pkey" PRIMARY KEY ("userId","departmentId")
);

-- CreateTable
CREATE TABLE "department_histories" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "oldDepartmentId" TEXT,
    "newDepartmentId" TEXT NOT NULL,
    "transferredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "justification" TEXT,

    CONSTRAINT "department_histories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_histories" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_histories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "break_glass_logs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "patient_id" TEXT,
    "reason" TEXT NOT NULL,
    "action_performed" TEXT NOT NULL,
    "accessed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_address" TEXT,
    "user_role" TEXT,
    "severity" TEXT NOT NULL DEFAULT 'EMERGENCY',
    "reviewed_by_dpo" BOOLEAN NOT NULL DEFAULT false,
    "reviewed_at" TIMESTAMP(3),
    "reviewed_by_id" TEXT,
    "dpo_notes" TEXT,
    "dpo_action" TEXT,

    CONSTRAINT "break_glass_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_consents" (
    "id" TEXT NOT NULL,
    "fhirId" TEXT,
    "patient_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "scope" TEXT NOT NULL DEFAULT 'PATIENT_PRIVACY',
    "category" TEXT NOT NULL DEFAULT 'DATA_PROCESSING',
    "provision_type" TEXT NOT NULL DEFAULT 'PERMIT',
    "purpose_of_use" TEXT NOT NULL,
    "data_classes_allowed" TEXT,
    "data_classes_restricted" TEXT,
    "consenting_party_name" TEXT,
    "consenting_party_rel" TEXT NOT NULL DEFAULT 'SELF',
    "signature_type" TEXT NOT NULL DEFAULT 'DIGITAL',
    "signature_ref" TEXT,
    "valid_from" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "valid_to" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "revoked_reason" TEXT,
    "witness_staff_id" TEXT,
    "dpo_reviewed" BOOLEAN NOT NULL DEFAULT true,
    "ndpc_lawful_basis" TEXT NOT NULL DEFAULT 'EXPLICIT_CONSENT',
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_card_reprints" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "reprintedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reprintedBy" TEXT NOT NULL,
    "reason" TEXT,

    CONSTRAINT "patient_card_reprints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_accounts" (
    "id" TEXT NOT NULL,
    "familyNumber" TEXT NOT NULL,
    "headPatientId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "family_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visits" (
    "id" TEXT NOT NULL,
    "visitNumber" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "visitType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REGISTERED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT,
    "chiefComplaint" TEXT,
    "consultationServiceId" TEXT,

    CONSTRAINT "visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_templates" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "visitType" TEXT NOT NULL,
    "description" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workflow_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_steps" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "stepOrder" INTEGER NOT NULL,
    "statusCode" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "isOptional" BOOLEAN NOT NULL DEFAULT false,
    "isBillingGate" BOOLEAN NOT NULL DEFAULT false,
    "skipForEmergency" BOOLEAN NOT NULL DEFAULT false,
    "assignedRole" TEXT,
    "module" TEXT,
    "moduleRoute" TEXT,

    CONSTRAINT "workflow_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visit_workflow_states" (
    "id" TEXT NOT NULL,
    "visitId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "currentStepOrder" INTEGER NOT NULL DEFAULT 1,
    "currentStatus" TEXT NOT NULL DEFAULT 'REGISTERED',
    "completedSteps" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "visit_workflow_states_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consultation_services" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "description" TEXT,
    "duration" INTEGER NOT NULL DEFAULT 15,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "requiresDoctor" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consultation_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insurance_benefit_catalog" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "serviceCode" TEXT NOT NULL,
    "serviceName" TEXT NOT NULL,
    "serviceCategory" TEXT NOT NULL,
    "coverageType" TEXT NOT NULL,
    "coveragePct" DOUBLE PRECISION NOT NULL DEFAULT 100,
    "maxAmount" DECIMAL(12,2),
    "requiresPreAuth" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "insurance_benefit_catalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wards" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "capacity" INTEGER NOT NULL DEFAULT 0,
    "color" TEXT,
    "description" TEXT,
    "gender" TEXT,
    "wardCategory" TEXT NOT NULL DEFAULT 'GENERAL',

    CONSTRAINT "wards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beds" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "wardId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "bedType" TEXT NOT NULL DEFAULT 'STANDARD',

    CONSTRAINT "beds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admissions" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "bedId" TEXT NOT NULL,
    "admittingStaffId" TEXT,
    "admittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dischargedAt" TIMESTAMP(3),
    "dischargeReason" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ADMITTED',
    "clinicalCondition" TEXT NOT NULL DEFAULT 'STABLE',
    "clinicalDesignation" TEXT,

    CONSTRAINT "admissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ward_transfers" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "fromWardId" TEXT NOT NULL,
    "toWardId" TEXT NOT NULL,
    "fromBedId" TEXT NOT NULL,
    "toBedId" TEXT NOT NULL,
    "transferredById" TEXT,
    "transferReason" TEXT NOT NULL,
    "transferType" TEXT NOT NULL,
    "clinicalDesignation" TEXT,
    "isOverflow" BOOLEAN NOT NULL DEFAULT false,
    "transferredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,

    CONSTRAINT "ward_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ward_nurse_roster" (
    "id" TEXT NOT NULL,
    "wardId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "shift" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ward_nurse_roster_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referrals" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "referringStaffId" TEXT NOT NULL,
    "receivingDept" TEXT,
    "receivingHospital" TEXT,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referrals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insurance_providers" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "contactDetails" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "insurance_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insurance_benefit_plans" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "coverageDetails" JSONB,
    "copayPercentage" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "coverageNotes" TEXT,
    "deductibleAmount" DECIMAL(12,2),
    "maxAnnualLimit" DECIMAL(12,2),

    CONSTRAINT "insurance_benefit_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_insurance_policies" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "membershipNumber" TEXT NOT NULL,
    "enrolleeNumber" TEXT,
    "effectiveDate" TIMESTAMP(3) NOT NULL,
    "expiryDate" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isPrimary" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "patient_insurance_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claims" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "encounterId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "approvedAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medical_histories" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "lmp" TIMESTAMP(3),
    "edd" TIMESTAMP(3),
    "gravida" INTEGER,
    "para" INTEGER,
    "abortions" INTEGER,
    "livingChildren" INTEGER,
    "tobaccoUse" TEXT,
    "alcoholUse" TEXT,
    "lifestyleNotes" TEXT,
    "pastSurgicalNotes" TEXT,
    "familyHereditaryNotes" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,

    CONSTRAINT "medical_histories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "allergies" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "allergen" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "reaction" TEXT,
    "onset" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "allergies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_alerts" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clinical_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consultation_notes" (
    "id" TEXT NOT NULL,
    "visitId" TEXT,
    "encounterId" TEXT,
    "patientId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "subjective" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "assessment" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "signature" TEXT,
    "signedAt" TIMESTAMP(3),
    "isFinalized" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consultation_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consultation_note_amendments" (
    "id" TEXT NOT NULL,
    "noteId" TEXT NOT NULL,
    "amendedBy" TEXT NOT NULL,
    "amendedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "oldSubjective" TEXT NOT NULL,
    "oldObjective" TEXT NOT NULL,
    "oldAssessment" TEXT NOT NULL,
    "oldPlan" TEXT NOT NULL,
    "justification" TEXT NOT NULL,

    CONSTRAINT "consultation_note_amendments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_attachments" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "uploader" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clinical_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_calendar_blocks" (
    "id" TEXT NOT NULL,
    "staffId" TEXT,
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "provider_calendar_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_queues" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "visitId" TEXT,
    "tokenNumber" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'WAITING',
    "priority" INTEGER NOT NULL DEFAULT 0,
    "priorityReason" TEXT,
    "calledAt" TIMESTAMP(3),
    "serviceStartedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "assignedDoctorId" TEXT,
    "assignedDoctorName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_queues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_feedbacks" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "feedbackText" TEXT,
    "category" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patient_feedbacks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_accounts" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "verificationOtp" TEXT,
    "otpExpiresAt" TIMESTAMP(3),
    "lastLogin" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nurse_assignments" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "shiftId" TEXT,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,

    CONSTRAINT "nurse_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nurse_shifts" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "shiftType" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ASSIGNED',
    "changedToStaffId" TEXT,

    CONSTRAINT "nurse_shifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_handovers" (
    "id" TEXT NOT NULL,
    "outgoingNurseId" TEXT NOT NULL,
    "incomingNurseId" TEXT NOT NULL,
    "shiftDate" TIMESTAMP(3) NOT NULL,
    "patientId" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "outstandingTasks" TEXT,
    "medicationsDue" TEXT,
    "pendingInvestigations" TEXT,
    "clinicalConcerns" TEXT,
    "risks" TEXT,
    "isAcknowledged" BOOLEAN NOT NULL DEFAULT false,
    "acknowledgedAt" TIMESTAMP(3),

    CONSTRAINT "shift_handovers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nursing_tasks" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'ROUTINE',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "assignedNurseId" TEXT NOT NULL,
    "completedNurseId" TEXT,
    "completedAt" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3) NOT NULL,
    "deferredReason" TEXT,

    CONSTRAINT "nursing_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "triage_records" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "encounterId" TEXT,
    "triageType" TEXT NOT NULL DEFAULT 'OUTPATIENT',
    "systolic" DOUBLE PRECISION NOT NULL,
    "diastolic" DOUBLE PRECISION NOT NULL,
    "temperature" DOUBLE PRECISION NOT NULL,
    "pulseRate" DOUBLE PRECISION NOT NULL,
    "respiratoryRate" DOUBLE PRECISION NOT NULL,
    "spo2" DOUBLE PRECISION NOT NULL,
    "weight" DOUBLE PRECISION,
    "height" DOUBLE PRECISION,
    "bmi" DOUBLE PRECISION,
    "presentingComplaints" TEXT NOT NULL,
    "painScore" INTEGER NOT NULL DEFAULT 0,
    "consciousnessLevel" TEXT NOT NULL DEFAULT 'ALERT',
    "mobility" TEXT,
    "hydration" TEXT,
    "nutrition" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'STANDARD',
    "news2Score" INTEGER NOT NULL DEFAULT 0,
    "news2Risk" TEXT NOT NULL DEFAULT 'LOW',
    "triageStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "triageEnd" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "triage_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nursing_care_plans" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "nursingDiagnosis" TEXT NOT NULL,
    "goals" TEXT NOT NULL,
    "expectedOutcomes" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nursing_care_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nursing_interventions" (
    "id" TEXT NOT NULL,
    "carePlanId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "missedReason" TEXT,
    "performedById" TEXT NOT NULL,
    "performedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nursing_interventions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emar_records" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "medicationName" TEXT NOT NULL,
    "dosage" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "site" TEXT,
    "scheduledTime" TIMESTAMP(3) NOT NULL,
    "administeredTime" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "administeredById" TEXT,
    "omittedReason" TEXT,
    "notes" TEXT,

    CONSTRAINT "emar_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pregnancy_records" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "gestationNumber" INTEGER NOT NULL DEFAULT 1,
    "lmpDate" TIMESTAMP(3) NOT NULL,
    "eddDate" TIMESTAMP(3) NOT NULL,
    "isHighRisk" BOOLEAN NOT NULL DEFAULT false,
    "highRiskReason" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "customFields" TEXT,

    CONSTRAINT "pregnancy_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "antenatal_visits" (
    "id" TEXT NOT NULL,
    "pregnancyId" TEXT NOT NULL,
    "visitDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "gestationalWeeks" INTEGER NOT NULL,
    "weight" DOUBLE PRECISION,
    "systolic" DOUBLE PRECISION,
    "diastolic" DOUBLE PRECISION,
    "urineProtein" TEXT,
    "urineGlucose" TEXT,
    "fundalHeight" DOUBLE PRECISION,
    "fetalPresentation" TEXT,
    "fetalLie" TEXT,
    "fetalHeartRate" DOUBLE PRECISION,
    "fetalMovement" TEXT,
    "dangerSigns" TEXT,
    "educationTopics" TEXT,
    "nextVisitDate" TIMESTAMP(3),

    CONSTRAINT "antenatal_visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "labour_records" (
    "id" TEXT NOT NULL,
    "pregnancyId" TEXT NOT NULL,
    "admittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "membranesStatus" TEXT NOT NULL DEFAULT 'INTACT',
    "cervicalDilatation" DOUBLE PRECISION NOT NULL,
    "contractionsFrequency" INTEGER NOT NULL,
    "fetalHeartRate" DOUBLE PRECISION NOT NULL,
    "maternalPulse" DOUBLE PRECISION NOT NULL,
    "maternalBp" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "partographData" TEXT,

    CONSTRAINT "labour_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_records" (
    "id" TEXT NOT NULL,
    "pregnancyId" TEXT NOT NULL,
    "motherId" TEXT NOT NULL,
    "deliveryType" TEXT NOT NULL DEFAULT 'VAGINAL',
    "birthTimestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bloodLossMl" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "complications" TEXT,
    "placentaCondition" TEXT,
    "birthAttendantId" TEXT NOT NULL,

    CONSTRAINT "delivery_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "neonatal_records" (
    "id" TEXT NOT NULL,
    "deliveryRecordId" TEXT NOT NULL,
    "motherId" TEXT NOT NULL,
    "babyName" TEXT NOT NULL,
    "birthWeight" DOUBLE PRECISION NOT NULL,
    "birthLength" DOUBLE PRECISION,
    "headCircumference" DOUBLE PRECISION,
    "sex" TEXT NOT NULL DEFAULT 'MALE',
    "apgar1Min" INTEGER NOT NULL,
    "apgar5Min" INTEGER NOT NULL,
    "examinationNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "neonatal_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_discussions" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clinical_discussions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_discussion_comments" (
    "id" TEXT NOT NULL,
    "discussionId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "comment" TEXT NOT NULL,
    "isRecommendation" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clinical_discussion_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mdt_meetings" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "agenda" TEXT NOT NULL,
    "casesJson" TEXT,
    "minutes" TEXT,
    "decisionsJson" TEXT,
    "attendanceJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mdt_meetings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "telemedicine_sessions" (
    "id" TEXT NOT NULL,
    "appointmentId" TEXT,
    "patientId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "roomName" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "hasConsent" BOOLEAN NOT NULL DEFAULT true,
    "recordingConsentText" TEXT,
    "isRecorded" BOOLEAN NOT NULL DEFAULT false,
    "recordingUrl" TEXT,
    "sessionStart" TIMESTAMP(3),
    "sessionEnd" TIMESTAMP(3),
    "notes" TEXT,

    CONSTRAINT "telemedicine_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_messages" (
    "id" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "patientId" TEXT,
    "body" TEXT NOT NULL,
    "attachmentUrl" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'ROUTINE',
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clinical_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_test_catalog" (
    "id" TEXT NOT NULL,
    "testCode" TEXT NOT NULL,
    "testName" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "subCategory" TEXT,
    "specimenType" TEXT NOT NULL,
    "specimenVolume" TEXT,
    "containerType" TEXT,
    "turnaroundHours" INTEGER NOT NULL DEFAULT 24,
    "referenceRange" TEXT,
    "unit" TEXT,
    "price" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "requiresFasting" BOOLEAN NOT NULL DEFAULT false,
    "criticalLow" DOUBLE PRECISION,
    "criticalHigh" DOUBLE PRECISION,
    "loincCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_test_catalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_orders" (
    "id" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "visitId" TEXT,
    "department" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'ROUTINE',
    "clinicalNotes" TEXT,
    "diagnosis" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "paymentStatus" TEXT NOT NULL DEFAULT 'UNPAID',
    "insurancePolicyNo" TEXT,
    "totalAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "orderedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_order_items" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "price" DECIMAL(12,2) NOT NULL,
    "worksheetId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lab_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_specimens" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "barcodeId" TEXT NOT NULL,
    "specimenType" TEXT NOT NULL,
    "containerType" TEXT,
    "collectedAt" TIMESTAMP(3),
    "collectedBy" TEXT,
    "receivedAt" TIMESTAMP(3),
    "receivedBy" TEXT,
    "volume" TEXT,
    "condition" TEXT NOT NULL DEFAULT 'ACCEPTABLE',
    "rejectionReason" TEXT,
    "storageLocation" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING_COLLECTION',
    "chainOfCustody" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_specimens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_worksheets" (
    "id" TEXT NOT NULL,
    "worksheetNo" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "technicianId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_worksheets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_results" (
    "id" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "worksheetId" TEXT,
    "resultValue" TEXT,
    "resultUnit" TEXT,
    "referenceRange" TEXT,
    "interpretation" TEXT,
    "resultText" TEXT,
    "isCritical" BOOLEAN NOT NULL DEFAULT false,
    "criticalNotified" BOOLEAN NOT NULL DEFAULT false,
    "criticalNotifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "validatedById" TEXT,
    "validatedAt" TIMESTAMP(3),
    "resultedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "amendmentReason" TEXT,
    "isAmended" BOOLEAN NOT NULL DEFAULT false,
    "previousValue" TEXT,
    "attachmentUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_qc_records" (
    "id" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "analyzerName" TEXT NOT NULL,
    "controlName" TEXT NOT NULL,
    "lotNumber" TEXT,
    "expiryDate" TIMESTAMP(3),
    "testName" TEXT NOT NULL,
    "expectedRange" TEXT NOT NULL,
    "measuredValue" TEXT NOT NULL,
    "isWithinRange" BOOLEAN NOT NULL,
    "runDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "performedBy" TEXT NOT NULL,
    "comments" TEXT,
    "correctionTaken" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lab_qc_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_inventory_items" (
    "id" TEXT NOT NULL,
    "itemCode" TEXT NOT NULL,
    "itemName" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "currentStock" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "minimumStock" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "reorderLevel" DOUBLE PRECISION NOT NULL DEFAULT 20,
    "unitCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "supplier" TEXT,
    "storageCondition" TEXT,
    "expiryDate" TIMESTAMP(3),
    "lotNumber" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_inventory_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_inventory_transactions" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "balance" DOUBLE PRECISION NOT NULL,
    "reference" TEXT,
    "performedBy" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lab_inventory_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_equipment" (
    "id" TEXT NOT NULL,
    "equipmentName" TEXT NOT NULL,
    "model" TEXT,
    "serialNumber" TEXT,
    "department" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPERATIONAL',
    "lastCalibrated" TIMESTAMP(3),
    "nextCalibration" TIMESTAMP(3),
    "lastServiced" TIMESTAMP(3),
    "nextService" TIMESTAMP(3),
    "installDate" TIMESTAMP(3),
    "warrantyExpiry" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_critical_alerts" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "resultId" TEXT NOT NULL,
    "testName" TEXT NOT NULL,
    "criticalValue" TEXT NOT NULL,
    "notifiedTo" TEXT NOT NULL,
    "notifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledgedAt" TIMESTAMP(3),
    "responseAction" TEXT,
    "channel" TEXT NOT NULL DEFAULT 'SYSTEM',

    CONSTRAINT "lab_critical_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_referrals" (
    "id" TEXT NOT NULL,
    "referralNumber" TEXT NOT NULL,
    "orderId" TEXT,
    "patientName" TEXT NOT NULL,
    "mrn" TEXT NOT NULL,
    "testRequested" TEXT NOT NULL,
    "referredTo" TEXT NOT NULL,
    "referralDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resultReceived" BOOLEAN NOT NULL DEFAULT false,
    "resultDate" TIMESTAMP(3),
    "resultSummary" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_referrals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_inventory_items" (
    "id" TEXT NOT NULL,
    "itemCode" TEXT NOT NULL,
    "genericName" TEXT NOT NULL,
    "brandName" TEXT NOT NULL,
    "dosageForm" TEXT NOT NULL,
    "strength" TEXT NOT NULL,
    "manufacturer" TEXT,
    "supplierPreferred" TEXT,
    "storageRequirements" TEXT,
    "unitOfMeasure" TEXT NOT NULL,
    "units_per_pack" INTEGER NOT NULL DEFAULT 1,
    "allow_split_dispensing" BOOLEAN NOT NULL DEFAULT false,
    "base_dispensing_unit" TEXT NOT NULL DEFAULT 'Unit',
    "classification" TEXT NOT NULL DEFAULT 'PRESCRIPTION',
    "price" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "requiresFasting" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "loincCode" TEXT,
    "atc_code" TEXT,
    "atc_name" TEXT,
    "therapeutic_class" TEXT,
    "moniepointProductId" TEXT,
    "stockLeft" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pharmacy_inventory_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_stock_batches" (
    "id" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "expiryDate" TIMESTAMP(3) NOT NULL,
    "manufacturerDate" TIMESTAMP(3),
    "purchaseCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "receivedQuantity" INTEGER NOT NULL,
    "currentQuantity" INTEGER NOT NULL,
    "supplierId" TEXT,
    "lotNumber" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "warehouseId" TEXT,

    CONSTRAINT "pharmacy_stock_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_prescriptions" (
    "id" TEXT NOT NULL,
    "prescriptionNumber" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "prescribedById" TEXT NOT NULL,
    "verifiedById" TEXT,
    "visitId" TEXT,
    "encounterId" TEXT,
    "department" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'ROUTINE',
    "clinicalNotes" TEXT,
    "diagnosis" TEXT,
    "openmrsUuid" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "paymentStatus" TEXT NOT NULL DEFAULT 'UNPAID',
    "insurancePolicyNo" TEXT,
    "totalAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "orderedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "allergyCheckDone" BOOLEAN NOT NULL DEFAULT false,
    "interactionCheckDone" BOOLEAN NOT NULL DEFAULT false,
    "duplicateCheckDone" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pharmacy_prescriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_prescription_items" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "medicationId" TEXT NOT NULL,
    "strength" TEXT NOT NULL,
    "dosageForm" TEXT NOT NULL,
    "dose" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "duration" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "quantityPrescribed" INTEGER NOT NULL,
    "quantityDispensed" INTEGER NOT NULL DEFAULT 0,
    "refillsAllowed" INTEGER NOT NULL DEFAULT 0,
    "refillsRemaining" INTEGER NOT NULL DEFAULT 0,
    "clinicalIndication" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmacy_prescription_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_dispensing_records" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "prescriptionItemId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "quantityDispensed" INTEGER NOT NULL,
    "dispensedById" TEXT NOT NULL,
    "dispensedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "barcodeVerified" BOOLEAN NOT NULL DEFAULT false,
    "barcodeScanned" TEXT,
    "insuranceStatus" TEXT NOT NULL DEFAULT 'PATIENT_PAY',
    "coPaymentAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "claimId" TEXT,
    "counsellingDone" BOOLEAN NOT NULL DEFAULT false,
    "counsellingNotes" TEXT,
    "counsellingPrecautions" TEXT,
    "patientAcknowledge" BOOLEAN NOT NULL DEFAULT false,
    "moniepointSaleId" TEXT,
    "paymentMethod" TEXT NOT NULL DEFAULT 'Cash',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmacy_dispensing_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_controlled_substance_logs" (
    "id" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "transactionType" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "recordedBy" TEXT NOT NULL,
    "authorizedBy" TEXT,
    "verificationDetails" TEXT,
    "patientName" TEXT,
    "prescriptionNo" TEXT,
    "comments" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmacy_controlled_substance_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_suppliers" (
    "id" TEXT NOT NULL,
    "supplierName" TEXT NOT NULL,
    "contactPerson" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "licenseInfo" TEXT,
    "licenseExpiry" TIMESTAMP(3),
    "certifications" TEXT,
    "paymentTerms" TEXT,
    "deliveryTimeDays" INTEGER NOT NULL DEFAULT 7,
    "orderAccuracyPct" DOUBLE PRECISION NOT NULL DEFAULT 100.0,
    "qualityIncidents" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "contracts" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pharmacy_suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_purchase_orders" (
    "id" TEXT NOT NULL,
    "poNumber" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "totalAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "deliverySchedule" TEXT,
    "approvalWorkflow" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "orderedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pharmacy_purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_purchase_order_items" (
    "id" TEXT NOT NULL,
    "poId" TEXT NOT NULL,
    "medicationId" TEXT NOT NULL,
    "quantityOrdered" INTEGER NOT NULL,
    "quantityReceived" INTEGER NOT NULL DEFAULT 0,
    "unitCost" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmacy_purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_grns" (
    "id" TEXT NOT NULL,
    "grnNumber" TEXT NOT NULL,
    "poId" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receivedBy" TEXT NOT NULL,
    "supplierInvoiceNo" TEXT,
    "discrepanciesCount" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pharmacy_grns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_grn_items" (
    "id" TEXT NOT NULL,
    "grnId" TEXT NOT NULL,
    "medicationId" TEXT NOT NULL,
    "quantityReceived" INTEGER NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "expiryDate" TIMESTAMP(3) NOT NULL,
    "unitCost" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmacy_grn_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_stock_adjustments" (
    "id" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "physicalCount" INTEGER NOT NULL,
    "systemBalance" INTEGER NOT NULL,
    "discrepancy" INTEGER NOT NULL,
    "adjustmentReason" TEXT NOT NULL,
    "authorizedById" TEXT NOT NULL,
    "adjustedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "warehouseId" TEXT,

    CONSTRAINT "pharmacy_stock_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_ades" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "medicationName" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "causality" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "eventDescription" TEXT NOT NULL,
    "laboratoryResults" TEXT,
    "clinicalNotes" TEXT,
    "reportedBy" TEXT NOT NULL,
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmacy_ades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_clinical_interventions" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "pharmacistId" TEXT NOT NULL,
    "prescriberId" TEXT NOT NULL,
    "recommendation" TEXT NOT NULL,
    "prescriberAction" TEXT NOT NULL DEFAULT 'PENDING',
    "actionRationale" TEXT,
    "clinicalOutcome" TEXT,
    "documentedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmacy_clinical_interventions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_antimicrobial_records" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "clinicalIndication" TEXT NOT NULL,
    "intendedDurationDays" INTEGER NOT NULL,
    "plannedReviewDate" TIMESTAMP(3) NOT NULL,
    "reviewStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "stewardshipNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmacy_antimicrobial_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_sync_logs" (
    "id" TEXT NOT NULL,
    "system" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmacy_sync_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "radiology_imaging_catalog" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "modality" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 15,
    "prepInstructions" TEXT,
    "radiationCategory" TEXT,
    "price" DECIMAL(12,2) NOT NULL,
    "insuranceCovered" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "radiology_imaging_catalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "radiology_orders" (
    "id" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "catalogItemId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "encounterId" TEXT,
    "clinicalHistory" TEXT,
    "provisionalDiagnosis" TEXT,
    "allergies" TEXT,
    "pregnancyStatus" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "priority" TEXT NOT NULL DEFAULT 'ROUTINE',
    "status" TEXT NOT NULL DEFAULT 'ORDERED',
    "insuranceStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "preAuthCode" TEXT,
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "radiology_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "radiology_order_histories" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "notes" TEXT,
    "changedBy" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "radiology_order_histories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "radiology_schedules" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "scheduledDate" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 20,
    "roomId" TEXT,
    "technicianId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "radiology_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "radiology_pacs_studies" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "studyInstanceUID" TEXT NOT NULL,
    "modality" TEXT NOT NULL,
    "seriesCount" INTEGER NOT NULL DEFAULT 0,
    "imageCount" INTEGER NOT NULL DEFAULT 0,
    "pacsUrl" TEXT,
    "storageSizeMB" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "radiationDose" DECIMAL(10,3),
    "acquiredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "radiology_pacs_studies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "radiology_reports" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "verifierId" TEXT,
    "technique" TEXT,
    "findings" TEXT NOT NULL,
    "impression" TEXT NOT NULL,
    "recommendations" TEXT,
    "criticalLevel" TEXT NOT NULL DEFAULT 'ROUTINE',
    "criticalNotified" BOOLEAN NOT NULL DEFAULT false,
    "criticalAcknowledge" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "amendedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),

    CONSTRAINT "radiology_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "radiology_equipment" (
    "id" TEXT NOT NULL,
    "assetNumber" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "manufacturer" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "modality" TEXT NOT NULL,
    "installationDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "radiology_equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "radiology_equipment_qa" (
    "id" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "checkDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkOutcome" TEXT NOT NULL DEFAULT 'PASSED',
    "details" TEXT NOT NULL,
    "checkedBy" TEXT NOT NULL,

    CONSTRAINT "radiology_equipment_qa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "radiology_equipment_maintenance" (
    "id" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "scheduledDate" TIMESTAMP(3) NOT NULL,
    "completedDate" TIMESTAMP(3),
    "type" TEXT NOT NULL DEFAULT 'PREVENTIVE',
    "cost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "outcomeDetails" TEXT,
    "performedBy" TEXT NOT NULL,

    CONSTRAINT "radiology_equipment_maintenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "radiology_incidents" (
    "id" TEXT NOT NULL,
    "incidentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "patientId" TEXT,
    "reportedById" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'LOW',
    "description" TEXT NOT NULL,
    "rootCause" TEXT,
    "capaActions" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "radiology_incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "radiology_audit_trails" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "orderId" TEXT,
    "studyId" TEXT,
    "userId" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "loggedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "radiology_audit_trails_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blood_donors" (
    "id" TEXT NOT NULL,
    "donorNumber" TEXT NOT NULL,
    "patientId" TEXT,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "birthDate" TIMESTAMP(3) NOT NULL,
    "gender" TEXT NOT NULL,
    "bloodGroup" TEXT NOT NULL,
    "rhStatus" TEXT NOT NULL,
    "donorCategory" TEXT NOT NULL DEFAULT 'VOLUNTARY',
    "consentSigned" BOOLEAN NOT NULL DEFAULT false,
    "deferralStatus" TEXT NOT NULL DEFAULT 'ELIGIBLE',
    "deferralReason" TEXT,
    "deferralExpiry" TIMESTAMP(3),
    "lastDonationDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blood_donors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blood_donations" (
    "id" TEXT NOT NULL,
    "donationUnitNo" TEXT NOT NULL,
    "donorId" TEXT NOT NULL,
    "collectionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "collectionSite" TEXT NOT NULL DEFAULT 'MAIN_BANK',
    "phlebotomistId" TEXT NOT NULL,
    "anticoagulantType" TEXT NOT NULL DEFAULT 'CPD',
    "volumeML" INTEGER NOT NULL DEFAULT 450,
    "adverseReaction" TEXT,
    "status" TEXT NOT NULL DEFAULT 'COLLECTED',

    CONSTRAINT "blood_donations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blood_components" (
    "id" TEXT NOT NULL,
    "donationId" TEXT NOT NULL,
    "componentCode" TEXT NOT NULL,
    "componentType" TEXT NOT NULL,
    "volumeML" INTEGER NOT NULL,
    "expiryDate" TIMESTAMP(3) NOT NULL,
    "storageLocation" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUARANTINED',
    "reservedForId" TEXT,
    "processedById" TEXT NOT NULL,

    CONSTRAINT "blood_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blood_test_results" (
    "id" TEXT NOT NULL,
    "donationId" TEXT NOT NULL,
    "testType" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "details" TEXT,
    "testedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blood_test_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blood_transfusion_requests" (
    "id" TEXT NOT NULL,
    "requestNumber" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "urgency" TEXT NOT NULL DEFAULT 'ROUTINE',
    "componentType" TEXT NOT NULL,
    "quantityUnits" INTEGER NOT NULL DEFAULT 1,
    "clinicalIndication" TEXT NOT NULL,
    "intendedDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blood_transfusion_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blood_compatibility_tests" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "crossmatchDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "method" TEXT NOT NULL DEFAULT 'GEL_COLUMN',
    "result" TEXT NOT NULL DEFAULT 'COMPATIBLE',
    "scientistId" TEXT NOT NULL,

    CONSTRAINT "blood_compatibility_tests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blood_transfusion_records" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "administeredById" TEXT NOT NULL,
    "wristbandScanned" BOOLEAN NOT NULL DEFAULT false,
    "bagLabelScanned" BOOLEAN NOT NULL DEFAULT false,
    "doubleCheckedBy" TEXT NOT NULL,
    "vitalsBaseline" TEXT,
    "vitalsMidpoint" TEXT,
    "vitalsCompletion" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "suspectedReaction" BOOLEAN NOT NULL DEFAULT false,
    "reactionSeverity" TEXT,
    "reactionDetails" TEXT,
    "investigationOutcome" TEXT,

    CONSTRAINT "blood_transfusion_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blood_bank_equipment" (
    "id" TEXT NOT NULL,
    "equipmentCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "componentType" TEXT NOT NULL,
    "minTempLimit" DECIMAL(4,2) NOT NULL,
    "maxTempLimit" DECIMAL(4,2) NOT NULL,
    "currentTemp" DECIMAL(4,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NORMAL',
    "lastCheckDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blood_bank_equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "surgical_requests" (
    "id" TEXT NOT NULL,
    "requestNumber" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "surgeonId" TEXT NOT NULL,
    "diagnosis" TEXT NOT NULL,
    "proposedProcedure" TEXT NOT NULL,
    "urgency" TEXT NOT NULL DEFAULT 'ELECTIVE',
    "estimatedDurationMin" INTEGER NOT NULL DEFAULT 60,
    "anaesthesiaReqs" TEXT,
    "preferredDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "surgical_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "surgical_bookings" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "surgeonId" TEXT NOT NULL,
    "anaesthetistId" TEXT,
    "operatingRoom" TEXT NOT NULL,
    "scheduledStart" TIMESTAMP(3) NOT NULL,
    "scheduledEnd" TIMESTAMP(3) NOT NULL,
    "implantReserved" BOOLEAN NOT NULL DEFAULT false,
    "bloodProductsReserved" BOOLEAN NOT NULL DEFAULT false,
    "sterileKitsReserved" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'BOOKED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "surgical_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pre_op_assessments" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "clinicianId" TEXT NOT NULL,
    "fastingHours" INTEGER NOT NULL DEFAULT 8,
    "medicalHistory" TEXT NOT NULL,
    "allergies" TEXT NOT NULL,
    "vitalsSigns" TEXT NOT NULL,
    "investigationStatus" TEXT NOT NULL DEFAULT 'COMPLETE',
    "status" TEXT NOT NULL DEFAULT 'APPROVED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pre_op_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pre_anaesthetic_assessments" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "clinicianId" TEXT NOT NULL,
    "airwayEvaluation" TEXT NOT NULL,
    "asaClassification" TEXT NOT NULL DEFAULT 'ASA_I',
    "anestheticRisks" TEXT NOT NULL,
    "plannedAnaesthesia" TEXT NOT NULL,
    "clearanceStatus" TEXT NOT NULL DEFAULT 'CLEARED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pre_anaesthetic_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "surgical_consents" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "consentCode" TEXT NOT NULL,
    "benefitsExplained" BOOLEAN NOT NULL DEFAULT true,
    "risksExplained" BOOLEAN NOT NULL DEFAULT true,
    "signaturePatient" BOOLEAN NOT NULL DEFAULT false,
    "signatureSurgeon" BOOLEAN NOT NULL DEFAULT false,
    "signerName" TEXT,
    "relationship" TEXT,
    "signatureImage" TEXT,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "surgical_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "who_surgical_safety_checks" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "signInComplete" BOOLEAN NOT NULL DEFAULT false,
    "signInTime" TIMESTAMP(3),
    "timeoutComplete" BOOLEAN NOT NULL DEFAULT false,
    "timeoutTime" TIMESTAMP(3),
    "signoutComplete" BOOLEAN NOT NULL DEFAULT false,
    "signoutTime" TIMESTAMP(3),
    "completedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "who_surgical_safety_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intra_op_records" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "anaesthesiaStart" TIMESTAMP(3),
    "anaesthesiaEnd" TIMESTAMP(3),
    "surgicalIncision" TIMESTAMP(3),
    "surgicalClosure" TIMESTAMP(3),
    "initialInstrumentCount" INTEGER NOT NULL,
    "closureInstrumentCount" INTEGER NOT NULL,
    "instrumentReconciled" BOOLEAN NOT NULL DEFAULT false,
    "initialSwabCount" INTEGER NOT NULL,
    "closureSwabCount" INTEGER NOT NULL,
    "swabsReconciled" BOOLEAN NOT NULL DEFAULT false,
    "estimatedBloodLossML" INTEGER NOT NULL DEFAULT 0,
    "primaryProcedureNotes" TEXT NOT NULL,

    CONSTRAINT "intra_op_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "surgical_implants" (
    "id" TEXT NOT NULL,
    "intraOpRecordId" TEXT NOT NULL,
    "implantType" TEXT NOT NULL,
    "manufacturer" TEXT NOT NULL,
    "modelNumber" TEXT NOT NULL,
    "lotNumber" TEXT NOT NULL,
    "serialNumber" TEXT,
    "recallStatus" TEXT NOT NULL DEFAULT 'NORMAL',

    CONSTRAINT "surgical_implants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "surgical_specimens" (
    "id" TEXT NOT NULL,
    "intraOpRecordId" TEXT NOT NULL,
    "anatomicalSource" TEXT NOT NULL,
    "specimenLabelCode" TEXT NOT NULL,
    "collectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receivedAtLims" TIMESTAMP(3),
    "chainOfCustodyLogs" TEXT NOT NULL,

    CONSTRAINT "surgical_specimens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pacu_recovery_records" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "clinicianId" TEXT NOT NULL,
    "admissionTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dischargeTime" TIMESTAMP(3),
    "vitalsLog" TEXT NOT NULL,
    "painScore" INTEGER NOT NULL DEFAULT 0,
    "aldreteScore" INTEGER NOT NULL DEFAULT 10,
    "dischargeAuthorized" BOOLEAN NOT NULL DEFAULT false,
    "dischargeNotes" TEXT,

    CONSTRAINT "pacu_recovery_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cssd_sterilization_cycles" (
    "id" TEXT NOT NULL,
    "sterilizerCode" TEXT NOT NULL,
    "kitIdentifierCode" TEXT NOT NULL,
    "cycleNumber" TEXT NOT NULL,
    "temperatureCelsius" DECIMAL(5,2) NOT NULL,
    "pressurePsi" DECIMAL(4,2) NOT NULL,
    "exposureDurationMin" INTEGER NOT NULL,
    "cycleOutcomeStatus" TEXT NOT NULL DEFAULT 'PASSED',
    "officerId" TEXT NOT NULL,
    "sterilizedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cssd_sterilization_cycles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_beds" (
    "id" TEXT NOT NULL,
    "bedCode" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'ICU',
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "isolationRules" TEXT,

    CONSTRAINT "icu_beds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_admissions" (
    "id" TEXT NOT NULL,
    "admissionCode" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "admittingStaffId" TEXT NOT NULL,
    "bedId" TEXT,
    "diagnosis" TEXT NOT NULL,
    "severityScore" INTEGER NOT NULL DEFAULT 0,
    "indication" TEXT NOT NULL,
    "urgency" TEXT NOT NULL DEFAULT 'URGENT',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "admittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dischargedAt" TIMESTAMP(3),

    CONSTRAINT "icu_admissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_care_plan_goals" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "discipline" TEXT NOT NULL,
    "targetDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',

    CONSTRAINT "icu_care_plan_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_equipment_assignments" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "equipmentType" TEXT NOT NULL,
    "equipmentCode" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "maintenanceStatus" TEXT NOT NULL DEFAULT 'VERIFIED',

    CONSTRAINT "icu_equipment_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_physiological_observations" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "observerId" TEXT NOT NULL,
    "heartRate" INTEGER NOT NULL,
    "bpSystolic" INTEGER NOT NULL,
    "bpDiastolic" INTEGER NOT NULL,
    "respirationRate" INTEGER NOT NULL,
    "spo2" INTEGER NOT NULL,
    "temperature" DECIMAL(4,2) NOT NULL,
    "centralVenousPressure" INTEGER,
    "arterialPressure" INTEGER,
    "intracranialPressure" INTEGER,
    "cardiacOutput" DECIMAL(4,2),
    "loggedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icu_physiological_observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_device_integration_logs" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "deviceType" TEXT NOT NULL,
    "rawData" TEXT NOT NULL,
    "loggedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icu_device_integration_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_ventilator_settings" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "tidalVolumeML" INTEGER NOT NULL,
    "respirationRate" INTEGER NOT NULL,
    "fio2Percentage" INTEGER NOT NULL,
    "peepH2O" INTEGER NOT NULL,
    "supportPressureH2O" INTEGER NOT NULL,
    "pressureInspiratoryH2O" INTEGER NOT NULL,
    "weaningStatus" TEXT NOT NULL DEFAULT 'ONGOING',
    "extubationReadiness" TEXT,
    "loggedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icu_ventilator_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_infusion_therapies" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "medicationName" TEXT NOT NULL,
    "concentration" TEXT NOT NULL,
    "doseRate" TEXT NOT NULL,
    "route" TEXT NOT NULL DEFAULT 'IV',
    "initialClinicianId" TEXT NOT NULL,
    "verifiedClinicianId" TEXT,
    "isHighAlert" BOOLEAN NOT NULL DEFAULT false,
    "startAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endAt" TIMESTAMP(3),

    CONSTRAINT "icu_infusion_therapies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_dialysis_life_supports" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "dialysisType" TEXT NOT NULL,
    "ultrafiltrationRateMLHr" DECIMAL(5,2) NOT NULL,
    "heparinDoseUnits" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icu_dialysis_life_supports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_neurological_observations" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "clinicianId" TEXT NOT NULL,
    "gcsEye" INTEGER NOT NULL,
    "gcsVerbal" INTEGER NOT NULL,
    "gcsMotor" INTEGER NOT NULL,
    "pupilReactivity" TEXT NOT NULL,
    "limbMovementGrading" TEXT NOT NULL,
    "rassScore" INTEGER NOT NULL DEFAULT 0,
    "loggedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icu_neurological_observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_early_warning_alerts" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "newsScore" INTEGER NOT NULL,
    "abnormalTriggers" TEXT NOT NULL,
    "responderNotes" TEXT,
    "escalationLevel" TEXT NOT NULL DEFAULT 'NONE',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "triggeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icu_early_warning_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_progress_notes" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "assessments" TEXT NOT NULL,
    "loggedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icu_progress_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_infection_prevention_checks" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "vapCompliance" BOOLEAN NOT NULL DEFAULT true,
    "clabsiCompliance" BOOLEAN NOT NULL DEFAULT true,
    "cautiCompliance" BOOLEAN NOT NULL DEFAULT true,
    "handHygieneCompliance" BOOLEAN NOT NULL DEFAULT true,
    "auditDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icu_infection_prevention_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_clinical_pathway_compliance" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "pathwayName" TEXT NOT NULL,
    "compliancePercentage" INTEGER NOT NULL,
    "checklistsJson" TEXT NOT NULL,
    "overridesJson" TEXT,
    "auditedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icu_clinical_pathway_compliance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_discharge_handovers" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "clinicianId" TEXT NOT NULL,
    "targetWard" TEXT NOT NULL,
    "currentDiagnosis" TEXT NOT NULL,
    "medicationsActive" TEXT NOT NULL,
    "outstandingCare" TEXT NOT NULL,
    "receivingClinicianSignoff" BOOLEAN NOT NULL DEFAULT false,
    "handoverDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icu_discharge_handovers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_incident_records" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "incidentType" TEXT NOT NULL,
    "severityGrading" TEXT NOT NULL,
    "rcaFindings" TEXT NOT NULL,
    "capaDetails" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icu_incident_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icu_staffing_shifts" (
    "id" TEXT NOT NULL,
    "clinicianId" TEXT NOT NULL,
    "shiftName" TEXT NOT NULL,
    "patientRatio" INTEGER NOT NULL,
    "acuityWorkloadScore" INTEGER NOT NULL DEFAULT 10,
    "shiftDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icu_staffing_shifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_arrivals" (
    "id" TEXT NOT NULL,
    "arrivalCode" TEXT NOT NULL,
    "patientId" TEXT,
    "tempPatientName" TEXT,
    "arrivalMethod" TEXT NOT NULL DEFAULT 'WALK_IN',
    "presentingComplaint" TEXT NOT NULL,
    "arrivalTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'ARRIVED',
    "bedId" TEXT,

    CONSTRAINT "emergency_arrivals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ambulance_pre_arrivals" (
    "id" TEXT NOT NULL,
    "arrivalId" TEXT NOT NULL,
    "dispatchTime" TIMESTAMP(3),
    "departureTime" TIMESTAMP(3),
    "arrivalTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "crewDetails" TEXT NOT NULL,
    "preHospitalVitals" TEXT,
    "preHospitalNotes" TEXT,
    "turnaroundTimeMin" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ambulance_pre_arrivals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_triages" (
    "id" TEXT NOT NULL,
    "arrivalId" TEXT NOT NULL,
    "triageCategory" TEXT NOT NULL DEFAULT 'BLUE',
    "presentingComplaint" TEXT NOT NULL,
    "heartRate" INTEGER NOT NULL,
    "bpSystolic" INTEGER NOT NULL,
    "bpDiastolic" INTEGER NOT NULL,
    "respirationRate" INTEGER NOT NULL,
    "spo2" INTEGER NOT NULL,
    "temperature" DECIMAL(4,2) NOT NULL,
    "painScore" INTEGER NOT NULL DEFAULT 0,
    "gcsScore" INTEGER NOT NULL DEFAULT 15,
    "allergies" TEXT NOT NULL DEFAULT 'NKDA',
    "pregnancyStatus" TEXT,
    "triageNurseName" TEXT NOT NULL,
    "triageTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reassessmentDate" TIMESTAMP(3),

    CONSTRAINT "emergency_triages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_beds" (
    "id" TEXT NOT NULL,
    "bedCode" TEXT NOT NULL,
    "bedType" TEXT NOT NULL DEFAULT 'TREATMENT_CUBICLE',
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',

    CONSTRAINT "emergency_beds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_resuscitations" (
    "id" TEXT NOT NULL,
    "arrivalId" TEXT NOT NULL,
    "airwayNotes" TEXT NOT NULL,
    "circulationNotes" TEXT NOT NULL,
    "drugsAdministered" TEXT NOT NULL,
    "defibrillationShocks" INTEGER NOT NULL DEFAULT 0,
    "cprDurationMin" INTEGER NOT NULL DEFAULT 0,
    "outcomeStatus" TEXT NOT NULL DEFAULT 'ROSC',
    "resusStartTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resusEndTime" TIMESTAMP(3),

    CONSTRAINT "emergency_resuscitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_trauma_teams" (
    "id" TEXT NOT NULL,
    "arrivalId" TEXT NOT NULL,
    "teamLeaderId" TEXT NOT NULL,
    "surgeonId" TEXT,
    "activationTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mechanismOfInjury" TEXT NOT NULL,
    "injuryLocation" TEXT NOT NULL,
    "traumaScoreRTS" DECIMAL(3,2) NOT NULL,

    CONSTRAINT "emergency_trauma_teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_procedures" (
    "id" TEXT NOT NULL,
    "arrivalId" TEXT NOT NULL,
    "clinicianId" TEXT NOT NULL,
    "procedureType" TEXT NOT NULL,
    "indication" TEXT NOT NULL,
    "complications" TEXT,
    "outcomeStatus" TEXT NOT NULL DEFAULT 'SUCCESS',
    "performedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "emergency_procedures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_observation_logs" (
    "id" TEXT NOT NULL,
    "arrivalId" TEXT NOT NULL,
    "nurseId" TEXT NOT NULL,
    "reasonForObservation" TEXT NOT NULL,
    "expectedDurationHrs" INTEGER NOT NULL DEFAULT 24,
    "treatmentNotes" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "emergency_observation_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_discharge_handovers" (
    "id" TEXT NOT NULL,
    "arrivalId" TEXT NOT NULL,
    "targetWard" TEXT NOT NULL,
    "currentDiagnosis" TEXT NOT NULL,
    "medicationsActive" TEXT NOT NULL,
    "outstandingCare" TEXT NOT NULL,
    "receivingClinicianSignoff" BOOLEAN NOT NULL DEFAULT false,
    "handoverDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "emergency_discharge_handovers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_disaster_incidents" (
    "id" TEXT NOT NULL,
    "disasterName" TEXT NOT NULL,
    "activationTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "commanderId" TEXT NOT NULL,
    "resourceShortages" TEXT,
    "incidentStatus" TEXT NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "emergency_disaster_incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_incident_records" (
    "id" TEXT NOT NULL,
    "arrivalId" TEXT NOT NULL,
    "patientId" TEXT,
    "reporterId" TEXT NOT NULL,
    "incidentType" TEXT NOT NULL,
    "severityGrading" TEXT NOT NULL,
    "rcaFindings" TEXT NOT NULL,
    "capaDetails" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "emergency_incident_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_staffing_shifts" (
    "id" TEXT NOT NULL,
    "clinicianId" TEXT NOT NULL,
    "shiftName" TEXT NOT NULL,
    "patientLoad" INTEGER NOT NULL,
    "acuityWorkloadScore" INTEGER NOT NULL DEFAULT 10,
    "shiftDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "emergency_staffing_shifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maternity_profiles" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "ageAtRegistration" INTEGER,
    "gravidity" INTEGER NOT NULL DEFAULT 1,
    "parity" INTEGER NOT NULL DEFAULT 0,
    "abortions" INTEGER NOT NULL DEFAULT 0,
    "livingChildren" INTEGER NOT NULL DEFAULT 0,
    "bloodGroup" TEXT,
    "rhesusStatus" TEXT,
    "hivStatus" TEXT,
    "hivTestDate" TIMESTAMP(3),
    "pmtctEnrolled" BOOLEAN NOT NULL DEFAULT false,
    "pmtctArv" TEXT,
    "syphilisStatus" TEXT,
    "hepatitisBStatus" TEXT,
    "malariaStatus" TEXT,
    "ttDoseCount" INTEGER NOT NULL DEFAULT 0,
    "ironFolateSupplied" BOOLEAN NOT NULL DEFAULT false,
    "insuranceScheme" TEXT,
    "referralSource" TEXT,
    "bookingDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nigeriaObstetricScore" TEXT,
    "openMrsPatientUuid" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "customFields" TEXT,

    CONSTRAINT "maternity_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maternal_risk_assessments" (
    "id" TEXT NOT NULL,
    "maternityProfileId" TEXT NOT NULL,
    "assessmentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assessorId" TEXT NOT NULL,
    "riskCategory" TEXT NOT NULL DEFAULT 'LOW',
    "riskFactors" TEXT NOT NULL,
    "recommendedCare" TEXT,
    "referralRequired" BOOLEAN NOT NULL DEFAULT false,
    "referralReason" TEXT,
    "referralFacility" TEXT,
    "actionPlan" TEXT,
    "nextReviewDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maternal_risk_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fetal_surveillance" (
    "id" TEXT NOT NULL,
    "maternityProfileId" TEXT NOT NULL,
    "pregnancyId" TEXT,
    "surveillanceType" TEXT NOT NULL,
    "performedDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "gestationalAgeWeeks" INTEGER,
    "biparietal" DOUBLE PRECISION,
    "fetalLength" DOUBLE PRECISION,
    "abdominalCirc" DOUBLE PRECISION,
    "estimatedFetalWeight" DOUBLE PRECISION,
    "amnioticFluidIndex" DOUBLE PRECISION,
    "placentaGrade" TEXT,
    "placentaLocation" TEXT,
    "cervicalLength" DOUBLE PRECISION,
    "fetalHeartRate" DOUBLE PRECISION,
    "kicksPerHour" INTEGER,
    "biophysicalScore" INTEGER,
    "dopplerFindings" TEXT,
    "anomaliesDetected" BOOLEAN NOT NULL DEFAULT false,
    "anomalyDetails" TEXT,
    "reportNotes" TEXT,
    "reportedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fetal_surveillance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maternal_complications" (
    "id" TEXT NOT NULL,
    "maternityProfileId" TEXT NOT NULL,
    "pregnancyId" TEXT,
    "complicationType" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'MILD',
    "onsetDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "managementNotes" TEXT,
    "drugsAdministered" TEXT,
    "outcome" TEXT,
    "resolvedDate" TIMESTAMP(3),
    "recordedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maternal_complications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "labour_monitoring_entries" (
    "id" TEXT NOT NULL,
    "labourRecordId" TEXT NOT NULL,
    "entryTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cervicalDilatation" DOUBLE PRECISION NOT NULL,
    "fetalStationLevel" TEXT,
    "fetalPresentation" TEXT,
    "fetalHeartRate" DOUBLE PRECISION NOT NULL,
    "uterineContractions" INTEGER NOT NULL,
    "contractionDuration" INTEGER,
    "contractionStrength" TEXT,
    "membranesStatus" TEXT,
    "liquidourColour" TEXT,
    "maternalPulse" DOUBLE PRECISION,
    "maternalBp" TEXT,
    "maternalTemp" DOUBLE PRECISION,
    "urineOutput" DOUBLE PRECISION,
    "oxytocin" TEXT,
    "epiduralGiven" BOOLEAN NOT NULL DEFAULT false,
    "alertLine" BOOLEAN NOT NULL DEFAULT false,
    "actionLine" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "enteredBy" TEXT,

    CONSTRAINT "labour_monitoring_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "birth_notifications" (
    "id" TEXT NOT NULL,
    "neonatalRecordId" TEXT NOT NULL,
    "notificationDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notificationRef" TEXT,
    "facilityCode" TEXT,
    "nhisSubmitted" BOOLEAN NOT NULL DEFAULT false,
    "nhisRef" TEXT,
    "nhmisSubmitted" BOOLEAN NOT NULL DEFAULT false,
    "nhmisRef" TEXT,
    "crvsSubmitted" BOOLEAN NOT NULL DEFAULT false,
    "crvsRef" TEXT,
    "birthCertRequested" BOOLEAN NOT NULL DEFAULT false,
    "birthCertNumber" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',

    CONSTRAINT "birth_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "postnatal_visits" (
    "id" TEXT NOT NULL,
    "maternityProfileId" TEXT NOT NULL,
    "neonatalRecordId" TEXT,
    "visitDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "visitType" TEXT NOT NULL DEFAULT 'ROUTINE',
    "dayPostDelivery" INTEGER,
    "motherVitalsBp" TEXT,
    "motherPulse" DOUBLE PRECISION,
    "motherTemp" DOUBLE PRECISION,
    "uterineInvolution" TEXT,
    "lochiaCharacter" TEXT,
    "perinealHealing" TEXT,
    "breastfeedingStatus" TEXT,
    "epsychologicalScreen" TEXT,
    "maternalDepression" BOOLEAN NOT NULL DEFAULT false,
    "babyWeight" DOUBLE PRECISION,
    "babyTemperature" DOUBLE PRECISION,
    "babyBreathing" TEXT,
    "cordHealingStatus" TEXT,
    "jaundicePresent" BOOLEAN NOT NULL DEFAULT false,
    "immunizationsGiven" TEXT,
    "vitaminKGiven" BOOLEAN NOT NULL DEFAULT false,
    "vaccinesGiven" TEXT,
    "clinicianNotes" TEXT,
    "nextVisitDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "postnatal_visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gynaecology_consultations" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "consultDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clinicianId" TEXT NOT NULL,
    "consultationType" TEXT NOT NULL,
    "chiefComplaint" TEXT,
    "menstrualHistory" TEXT,
    "obstetricHistory" TEXT,
    "contraceptiveHistory" TEXT,
    "clinicalFindings" TEXT,
    "investigationsOrdered" TEXT,
    "diagnosis" TEXT,
    "icdCode" TEXT,
    "managementPlan" TEXT,
    "proceduresPlanned" TEXT,
    "referralRequired" BOOLEAN NOT NULL DEFAULT false,
    "referralTo" TEXT,
    "followUpDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gynaecology_consultations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gynaecology_procedures" (
    "id" TEXT NOT NULL,
    "consultationId" TEXT,
    "patientId" TEXT NOT NULL,
    "procedureType" TEXT NOT NULL,
    "scheduledDate" TIMESTAMP(3),
    "performedDate" TIMESTAMP(3),
    "theatreId" TEXT,
    "surgeonId" TEXT,
    "anaesthesiaType" TEXT,
    "indication" TEXT,
    "procedureNotes" TEXT,
    "findings" TEXT,
    "complications" TEXT,
    "specimenSent" BOOLEAN NOT NULL DEFAULT false,
    "specimenRef" TEXT,
    "histologyResult" TEXT,
    "followUpRequired" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gynaecology_procedures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cervical_cancer_screenings" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "screeningDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "screeningMethod" TEXT NOT NULL,
    "screeningResult" TEXT NOT NULL,
    "via_result" TEXT,
    "pap_result" TEXT,
    "hpv_genotype" TEXT,
    "referralForColposcopy" BOOLEAN NOT NULL DEFAULT false,
    "colposcopyDate" TIMESTAMP(3),
    "treatmentGiven" TEXT,
    "treatmentDate" TIMESTAMP(3),
    "followUpDate" TIMESTAMP(3),
    "screenedBy" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cervical_cancer_screenings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_planning_enrollments" (
    "id" TEXT NOT NULL,
    "maternityProfileId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "enrollmentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "counsellorId" TEXT,
    "methodChosen" TEXT NOT NULL,
    "methodStartDate" TIMESTAMP(3),
    "methodEndDate" TIMESTAMP(3),
    "reasonForMethod" TEXT,
    "sideEffectsReported" TEXT,
    "switchReason" TEXT,
    "previousMethod" TEXT,
    "isPostpartum" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "nextAppointment" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_planning_enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pmtct_follow_ups" (
    "id" TEXT NOT NULL,
    "maternityProfileId" TEXT NOT NULL,
    "followUpDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "infantAge" TEXT,
    "infantArvProphylaxis" TEXT,
    "infantEidTest" BOOLEAN NOT NULL DEFAULT false,
    "infantEidResult" TEXT,
    "infantEidDate" TIMESTAMP(3),
    "breastfeedingStatus" TEXT,
    "motherArvAdherence" TEXT,
    "motherVlMonitoring" BOOLEAN NOT NULL DEFAULT false,
    "motherVlResult" DOUBLE PRECISION,
    "motherVlDate" TIMESTAMP(3),
    "cotrimoxazoleProphylaxis" BOOLEAN NOT NULL DEFAULT false,
    "openMrsEncounterUuid" TEXT,
    "clinicianNotes" TEXT,
    "nextFollowUp" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pmtct_follow_ups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "neonatal_care_entries" (
    "id" TEXT NOT NULL,
    "neonatalRecordId" TEXT NOT NULL,
    "admissionReason" TEXT NOT NULL,
    "admissionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "gestationalAgeWeeks" DOUBLE PRECISION,
    "birthWeightKg" DOUBLE PRECISION,
    "phototherapy" BOOLEAN NOT NULL DEFAULT false,
    "oxygen" BOOLEAN NOT NULL DEFAULT false,
    "ivFluids" BOOLEAN NOT NULL DEFAULT false,
    "antibiotics" BOOLEAN NOT NULL DEFAULT false,
    "surfactant" BOOLEAN NOT NULL DEFAULT false,
    "kangarooCare" BOOLEAN NOT NULL DEFAULT false,
    "enteral_feeding" BOOLEAN NOT NULL DEFAULT false,
    "totalParenteral" BOOLEAN NOT NULL DEFAULT false,
    "dayOfDischarge" TIMESTAMP(3),
    "dischargeWeight" DOUBLE PRECISION,
    "dischargeCondition" TEXT,
    "deathDate" TIMESTAMP(3),
    "causeOfDeath" TEXT,

    CONSTRAINT "neonatal_care_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maternal_death_reviews" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "deathDate" TIMESTAMP(3) NOT NULL,
    "deathLocation" TEXT NOT NULL,
    "deathCause" TEXT NOT NULL,
    "isMDDR" BOOLEAN NOT NULL DEFAULT false,
    "avoidability" TEXT,
    "delay1" BOOLEAN NOT NULL DEFAULT false,
    "delay2" BOOLEAN NOT NULL DEFAULT false,
    "delay3" BOOLEAN NOT NULL DEFAULT false,
    "reviewDate" TIMESTAMP(3),
    "reviewCommittee" TEXT,
    "findingsSummary" TEXT,
    "recommendations" TEXT,
    "reportSubmitted" BOOLEAN NOT NULL DEFAULT false,
    "nhmisRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maternal_death_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fertility_assessments" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "partnerId" TEXT,
    "assessmentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clinicianId" TEXT,
    "durationInfertility" TEXT,
    "infertilityType" TEXT,
    "femaleInvestigations" TEXT,
    "maleInvestigations" TEXT,
    "diagnosisFemal" TEXT,
    "diagnosisMale" TEXT,
    "treatmentPlan" TEXT,
    "artRecommended" BOOLEAN NOT NULL DEFAULT false,
    "artType" TEXT,
    "referralFacility" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fertility_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_queue" (
    "id" TEXT NOT NULL,
    "table_name" TEXT NOT NULL,
    "record_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "synced_at" TIMESTAMP(3),

    CONSTRAINT "sync_queue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_records" (
    "id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "clock_in" TIMESTAMP(3) NOT NULL,
    "clock_out" TIMESTAMP(3),
    "shift_date" DATE NOT NULL,
    "capture_mode" TEXT NOT NULL DEFAULT 'ONLINE',
    "device_id" TEXT,
    "device_type" TEXT,
    "gps_lat" DOUBLE PRECISION,
    "gps_lng" DOUBLE PRECISION,
    "geofence_status" TEXT,
    "photo_url" TEXT,
    "biometric_score" DOUBLE PRECISION,
    "verified_by" TEXT,
    "sync_status" TEXT NOT NULL DEFAULT 'SYNCED',
    "synced_at" TIMESTAMP(3),
    "conflict_note" TEXT,
    "is_manual_entry" BOOLEAN NOT NULL DEFAULT false,
    "supervisor_id" TEXT,
    "supervisor_note" TEXT,
    "approved_at" TIMESTAMP(3),
    "cloud_fallback" BOOLEAN NOT NULL DEFAULT false,
    "exception_flag" BOOLEAN NOT NULL DEFAULT false,
    "audit_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_events" (
    "id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "from_layer" TEXT,
    "to_layer" TEXT,
    "description" TEXT NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "banks" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "type" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "banks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacyWarehouse" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "location" TEXT,
    "capacity" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PharmacyWarehouse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacyIoTDevice" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "deviceSerial" TEXT NOT NULL,
    "deviceType" TEXT NOT NULL DEFAULT 'WIFI_IOT_PROBE',
    "warehouseId" TEXT NOT NULL,
    "storageUnit" TEXT NOT NULL,
    "minTemp" DECIMAL(5,2) NOT NULL DEFAULT 2.00,
    "maxTemp" DECIMAL(5,2) NOT NULL DEFAULT 8.00,
    "isConnected" BOOLEAN NOT NULL DEFAULT true,
    "lastTemperature" DECIMAL(5,2),
    "lastHumidity" DECIMAL(5,2),
    "lastPingAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PharmacyIoTDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacyRequisition" (
    "id" TEXT NOT NULL,
    "requisitionNo" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'ROUTINE',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "requesterId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PharmacyRequisition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacyTransfer" (
    "id" TEXT NOT NULL,
    "transferNo" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "destinationId" TEXT NOT NULL,
    "medicationId" TEXT NOT NULL,
    "batchNo" TEXT,
    "quantity" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_TRANSIT',
    "dispatchedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PharmacyTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacyColdChainLog" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "temperature" DECIMAL(5,2) NOT NULL,
    "humidity" DECIMAL(5,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NORMAL',
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PharmacyColdChainLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacySCMRisk" (
    "id" TEXT NOT NULL,
    "riskId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "impact" TEXT NOT NULL DEFAULT 'LOW',
    "mitigation" TEXT,
    "status" TEXT NOT NULL DEFAULT 'IDENTIFIED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PharmacySCMRisk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacyFraudAlert" (
    "id" TEXT NOT NULL,
    "alertId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'LOW',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "value" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "entityRef" TEXT,
    "investigatorNotes" TEXT,
    "capaAction" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PharmacyFraudAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hospital_config" (
    "id" TEXT NOT NULL,
    "moduleKey" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hospital_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "terminology_concepts" (
    "id" TEXT NOT NULL,
    "system" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "display" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT,
    "systemUri" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "terminology_concepts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "code_mappings" (
    "id" TEXT NOT NULL,
    "localItemType" TEXT NOT NULL,
    "localItemId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "code_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_chat_conversations" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "userRole" TEXT NOT NULL,
    "title" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_chat_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_chat_turns" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "intent" TEXT,
    "toolsExecuted" TEXT[],
    "cardPayload" JSONB,
    "patientContext" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_chat_turns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_config" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dental_encounters" (
    "id" TEXT NOT NULL,
    "encounterNumber" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "dentistId" TEXT NOT NULL,
    "dentistName" TEXT,
    "visitId" TEXT,
    "chiefComplaint" TEXT,
    "clinicalNotes" TEXT,
    "periodontalNotes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "chartingType" TEXT NOT NULL DEFAULT 'ADULT_FDI',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dental_encounters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dental_tooth_findings" (
    "id" TEXT NOT NULL,
    "dentalEncounterId" TEXT NOT NULL,
    "toothNumber" INTEGER NOT NULL,
    "toothSystem" TEXT NOT NULL DEFAULT 'FDI',
    "surfaceMesial" TEXT,
    "surfaceDistal" TEXT,
    "surfaceOcclusal" TEXT,
    "surfaceBuccal" TEXT,
    "surfaceLingual" TEXT,
    "wholeToothStatus" TEXT,
    "diagnosis" TEXT,
    "notes" TEXT,
    "cdtCode" TEXT,
    "cost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'EXISTING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dental_tooth_findings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dental_perio_measurements" (
    "id" TEXT NOT NULL,
    "dentalEncounterId" TEXT NOT NULL,
    "toothNumber" INTEGER NOT NULL,
    "site" TEXT NOT NULL,
    "probingDepthMM" INTEGER NOT NULL DEFAULT 2,
    "gingivalMarginMM" INTEGER NOT NULL DEFAULT 0,
    "calMM" INTEGER NOT NULL DEFAULT 2,
    "bleedingOnProbing" BOOLEAN NOT NULL DEFAULT false,
    "suppuration" BOOLEAN NOT NULL DEFAULT false,
    "furcationGrade" INTEGER,
    "mobilityClass" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dental_perio_measurements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dental_lab_orders" (
    "id" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "dentalEncounterId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "labName" TEXT NOT NULL,
    "restorationType" TEXT NOT NULL,
    "toothNumbers" TEXT NOT NULL,
    "shadeVita" TEXT NOT NULL,
    "shadeStump" TEXT,
    "instructions" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ORDERED',
    "turnaroundDays" INTEGER NOT NULL DEFAULT 5,
    "expectedDueDate" TIMESTAMP(3),
    "cost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dental_lab_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dental_treatment_plan_items" (
    "id" TEXT NOT NULL,
    "dentalEncounterId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "phase" INTEGER NOT NULL DEFAULT 1,
    "procedureName" TEXT NOT NULL,
    "cdtCode" TEXT,
    "toothNumbers" TEXT,
    "cost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "isApprovedByPatient" BOOLEAN NOT NULL DEFAULT false,
    "isBilled" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dental_treatment_plan_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dental_consents" (
    "id" TEXT NOT NULL,
    "consentNumber" TEXT NOT NULL,
    "dentalEncounterId" TEXT,
    "patientId" TEXT NOT NULL,
    "consentType" TEXT NOT NULL DEFAULT 'GENERAL_TREATMENT',
    "title" TEXT NOT NULL DEFAULT 'Chairside Digital Informed Consent & Treatment Agreement',
    "procedureNames" TEXT,
    "toothNumbers" TEXT,
    "treatmentDescription" TEXT,
    "risksDisclosed" TEXT,
    "alternativesDiscussed" TEXT,
    "estimatedCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "signerName" TEXT NOT NULL,
    "signerRelationship" TEXT NOT NULL DEFAULT 'PATIENT',
    "signerPhone" TEXT,
    "signatureData" TEXT NOT NULL,
    "witnessName" TEXT,
    "clinicianId" TEXT,
    "clinicianName" TEXT,
    "termsAgreed" BOOLEAN NOT NULL DEFAULT true,
    "anesthesiaConsent" BOOLEAN NOT NULL DEFAULT true,
    "radiographConsent" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'SIGNED',
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dental_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eye_encounters" (
    "id" TEXT NOT NULL,
    "encounterNumber" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "ophthalmologistId" TEXT NOT NULL,
    "ophthalmologistName" TEXT,
    "visitId" TEXT,
    "chiefComplaint" TEXT,
    "historyOfPresentIllness" TEXT,
    "generalExam" TEXT,
    "anteriorSegmentOD" TEXT,
    "anteriorSegmentOS" TEXT,
    "posteriorFundusOD" TEXT,
    "posteriorFundusOS" TEXT,
    "cupToDiscRatioOD" DECIMAL(3,2),
    "cupToDiscRatioOS" DECIMAL(3,2),
    "diagnosisOD" TEXT,
    "diagnosisOS" TEXT,
    "clinicalManagementPlan" TEXT,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "eye_encounters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eye_refraction_exams" (
    "id" TEXT NOT NULL,
    "eyeEncounterId" TEXT NOT NULL,
    "examType" TEXT NOT NULL DEFAULT 'MANIFEST',
    "vaDistanceOD" TEXT,
    "vaNearOD" TEXT,
    "sphereOD" DECIMAL(4,2),
    "cylinderOD" DECIMAL(4,2),
    "axisOD" INTEGER,
    "addOD" DECIMAL(4,2),
    "bcvaOD" TEXT,
    "vaDistanceOS" TEXT,
    "vaNearOS" TEXT,
    "sphereOS" DECIMAL(4,2),
    "cylinderOS" DECIMAL(4,2),
    "axisOS" INTEGER,
    "addOS" DECIMAL(4,2),
    "bcvaOS" TEXT,
    "vaDistanceOU" TEXT,
    "pupillaryDistanceMM" INTEGER,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eye_refraction_exams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eye_iop_measurements" (
    "id" TEXT NOT NULL,
    "eyeEncounterId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'GOLDMANN',
    "iopOD" DECIMAL(4,1) NOT NULL,
    "iopOS" DECIMAL(4,1) NOT NULL,
    "pachymetryOD" INTEGER,
    "pachymetryOS" INTEGER,
    "timeMeasured" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "antiGlaucomaMeds" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eye_iop_measurements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eye_anatomical_drawings" (
    "id" TEXT NOT NULL,
    "eyeEncounterId" TEXT NOT NULL,
    "eyeSide" TEXT NOT NULL DEFAULT 'OD',
    "anatomicZone" TEXT NOT NULL DEFAULT 'RETINA_FUNDUS',
    "canvasSvgJson" TEXT NOT NULL,
    "pngDataUrl" TEXT,
    "annotations" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eye_anatomical_drawings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eye_optical_prescriptions" (
    "id" TEXT NOT NULL,
    "rxNumber" TEXT NOT NULL,
    "prescriptionNumber" TEXT,
    "eyeEncounterId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "prescribedById" TEXT NOT NULL,
    "lensType" TEXT NOT NULL DEFAULT 'PROGRESSIVE',
    "lensMaterial" TEXT NOT NULL DEFAULT 'POLYCARBONATE_159',
    "coatings" TEXT[],
    "sphereOD" DECIMAL(4,2) NOT NULL,
    "cylinderOD" DECIMAL(4,2) NOT NULL DEFAULT 0,
    "axisOD" INTEGER NOT NULL DEFAULT 0,
    "addOD" DECIMAL(4,2) NOT NULL DEFAULT 0,
    "sphereOS" DECIMAL(4,2) NOT NULL,
    "cylinderOS" DECIMAL(4,2) NOT NULL DEFAULT 0,
    "axisOS" INTEGER NOT NULL DEFAULT 0,
    "addOS" DECIMAL(4,2) NOT NULL DEFAULT 0,
    "pdDistanceMM" INTEGER NOT NULL DEFAULT 64,
    "pdNearMM" INTEGER,
    "usageAdvice" TEXT,
    "expiryDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "eye_optical_prescriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eye_telemetry_scans" (
    "id" TEXT NOT NULL,
    "scanNumber" TEXT NOT NULL,
    "eyeEncounterId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "deviceModel" TEXT NOT NULL DEFAULT 'Spectralis OCT Plus (Heidelberg)',
    "deviceSerial" TEXT,
    "modality" TEXT NOT NULL DEFAULT 'OCT_MACULA',
    "eyeSide" TEXT NOT NULL DEFAULT 'OU',
    "centralThickness" INTEGER,
    "rnflAverage" INTEGER,
    "cupDiscRatio" DECIMAL(3,2),
    "signalQuality" INTEGER DEFAULT 9,
    "findingsSummary" TEXT NOT NULL,
    "clinicalNotes" TEXT,
    "imageUrl" TEXT,
    "dicomMetadata" JSONB,
    "clinicianId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'FINAL_INTERPRETED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "eye_telemetry_scans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grant_tranche_categories" (
    "id" TEXT NOT NULL,
    "category_name" TEXT NOT NULL,
    "category_type" TEXT,
    "grant_id" TEXT,
    "description" TEXT,
    "display_order" INTEGER,
    "is_active" BOOLEAN DEFAULT true,
    "created_at" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),

    CONSTRAINT "grant_tranche_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_filings" (
    "id" TEXT NOT NULL,
    "tax_type" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "tax_amount" DECIMAL(15,2) NOT NULL,
    "taxable_base" DECIMAL(15,2),
    "tax_rate" DECIMAL(6,3),
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "filing_date" DATE,
    "due_date" DATE,
    "reference_no" TEXT,
    "tin_no" TEXT,
    "tax_authority" TEXT,
    "gl_account" TEXT,
    "bank_account" TEXT,
    "notes" TEXT,
    "created_by" TEXT,
    "approved_by" TEXT,
    "filed_by" TEXT,
    "created_at" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),

    CONSTRAINT "tax_filings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nmrs_configs" (
    "id" TEXT NOT NULL,
    "openmrs_base_url" TEXT NOT NULL DEFAULT 'http://localhost:8080/openmrs',
    "openmrs_username" TEXT NOT NULL DEFAULT 'admin',
    "openmrs_password" TEXT NOT NULL DEFAULT 'Admin123',
    "facility_name" TEXT NOT NULL DEFAULT 'Faith Foundation Specialist Hospital',
    "facility_datim_code" TEXT NOT NULL DEFAULT 'DATIM-NIG-7821',
    "facility_dhprs_code" TEXT DEFAULT 'DHPRS-FCT-0482',
    "facility_nhfr_code" TEXT DEFAULT 'NHFR-2489-01',
    "nhtdao_registered" BOOLEAN NOT NULL DEFAULT true,
    "state_name" TEXT NOT NULL DEFAULT 'Benue',
    "lga_name" TEXT NOT NULL DEFAULT 'Makurdi',
    "auto_sync_enabled" BOOLEAN NOT NULL DEFAULT true,
    "ndr_version" TEXT NOT NULL DEFAULT '1.6',
    "mysql_host" TEXT,
    "mysql_port" INTEGER,
    "mysql_user" TEXT,
    "mysql_password" TEXT,
    "mysql_database" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nmrs_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nmrs_patient_mappings" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "openmrs_uuid" TEXT,
    "pepfar_id" TEXT,
    "hospital_number" TEXT,
    "national_id" TEXT,
    "enrollment_date" TIMESTAMP(3),
    "art_start_date" TIMESTAMP(3),
    "current_regimen" TEXT,
    "last_viral_load" DECIMAL(10,2),
    "last_vl_date" TIMESTAMP(3),
    "last_cd4_count" DECIMAL(10,2),
    "sync_status" TEXT NOT NULL DEFAULT 'SYNCED',
    "last_synced_at" TIMESTAMP(3),
    "error_message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nmrs_patient_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nmrs_form_schemas" (
    "id" TEXT NOT NULL,
    "form_code" TEXT NOT NULL,
    "form_name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL DEFAULT 'HIV_PROGRAM',
    "version" TEXT NOT NULL DEFAULT '1.0.0',
    "openmrs_form_uuid" TEXT,
    "schema_json" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nmrs_form_schemas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nmrs_encounter_records" (
    "id" TEXT NOT NULL,
    "encounter_number" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "form_schema_id" TEXT NOT NULL,
    "encounter_type" TEXT NOT NULL,
    "encounter_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clinician_name" TEXT,
    "clinician_id" TEXT,
    "form_data" JSONB NOT NULL,
    "openmrs_encounter_uuid" TEXT,
    "sync_status" TEXT NOT NULL DEFAULT 'SYNCED',
    "synced_at" TIMESTAMP(3),
    "sync_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nmrs_encounter_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nmrs_concept_maps" (
    "id" TEXT NOT NULL,
    "local_concept_key" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "ciel_concept_id" INTEGER NOT NULL,
    "openmrs_uuid" TEXT,
    "datatype" TEXT NOT NULL DEFAULT 'Numeric',
    "category" TEXT NOT NULL DEFAULT 'GENERAL',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nmrs_concept_maps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nmrs_sync_queues" (
    "id" TEXT NOT NULL,
    "job_type" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "patient_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "payload" JSONB NOT NULL,
    "response_payload" JSONB,
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "max_retries" INTEGER NOT NULL DEFAULT 3,
    "error_message" TEXT,
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nmrs_sync_queues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dhis2_configs" (
    "id" TEXT NOT NULL,
    "base_url" TEXT NOT NULL DEFAULT 'https://dhis2nigeria.org.ng/dhis',
    "auth_type" TEXT NOT NULL DEFAULT 'BASIC',
    "username" TEXT,
    "password" TEXT,
    "personal_access_token" TEXT,
    "org_unit_uid" TEXT,
    "data_set_uid" TEXT,
    "attribute_option_combo_uid" TEXT,
    "period_type" TEXT NOT NULL DEFAULT 'Monthly',
    "auto_submit_enabled" BOOLEAN NOT NULL DEFAULT false,
    "submission_day_of_month" INTEGER NOT NULL DEFAULT 5,
    "openhexa_feed_enabled" BOOLEAN NOT NULL DEFAULT false,
    "openhexa_api_key" TEXT,
    "last_connection_status" TEXT,
    "last_connection_at" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dhis2_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dhis2_data_element_mappings" (
    "id" TEXT NOT NULL,
    "indicator_key" TEXT NOT NULL,
    "data_element_uid" TEXT,
    "category_option_combo_uid" TEXT,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dhis2_data_element_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dhis2_submissions" (
    "id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "data_set_uid" TEXT,
    "org_unit_uid" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "dry_run" BOOLEAN NOT NULL DEFAULT false,
    "trigger" TEXT NOT NULL DEFAULT 'MANUAL',
    "payload" JSONB NOT NULL,
    "import_summary" JSONB,
    "imported_count" INTEGER NOT NULL DEFAULT 0,
    "updated_count" INTEGER NOT NULL DEFAULT 0,
    "ignored_count" INTEGER NOT NULL DEFAULT 0,
    "error_message" TEXT,
    "submitted_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dhis2_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "federal_health_facilities" (
    "id" TEXT NOT NULL,
    "registry_id" TEXT,
    "unique_id" TEXT NOT NULL,
    "state_unique_id" TEXT,
    "registration_no" TEXT,
    "facility_name" TEXT NOT NULL,
    "alt_facility_name" TEXT,
    "state_id" TEXT,
    "state_name" TEXT NOT NULL,
    "lga_id" TEXT,
    "lga_name" TEXT NOT NULL,
    "ward_id" TEXT,
    "ward_name" TEXT NOT NULL,
    "facility_level_name" TEXT,
    "ownership_name" TEXT,
    "ownership_type" TEXT,
    "physical_location" TEXT,
    "postal_address" TEXT,
    "longitude" DOUBLE PRECISION,
    "latitude" DOUBLE PRECISION,
    "phone_number" TEXT,
    "alternate_number" TEXT,
    "email_address" TEXT,
    "website" TEXT,
    "operational_days" TEXT,
    "operational_hours" TEXT,
    "operational_status" TEXT,
    "registration_status" TEXT,
    "license_status" TEXT,
    "outpatient" TEXT,
    "inpatient" TEXT,
    "doctors" INTEGER,
    "pharmacists" INTEGER,
    "dentist" INTEGER,
    "pharmacy_technicians" INTEGER,
    "nurses" INTEGER,
    "lab_scientists" INTEGER,
    "midwifes" INTEGER,
    "lab_technicians" INTEGER,
    "nurse_midwife" INTEGER,
    "him_officers" INTEGER,
    "community_health_officer" INTEGER,
    "community_extension_workers" INTEGER,
    "jun_community_extension_worker" INTEGER,
    "dental_technicians" INTEGER,
    "env_health_officers" INTEGER,
    "attendants" INTEGER,
    "beds" INTEGER,
    "onsite_laboratory" TEXT,
    "onsite_imaging" TEXT,
    "onsite_pharmacy" TEXT,
    "mortuary_services" TEXT,
    "ambulance_services" TEXT,
    "dhis2_synced" TEXT,
    "raw_metadata" JSONB,
    "is_selected_hospital" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "federal_health_facilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dms_documents" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'POLICY_SOP',
    "mime_type" TEXT NOT NULL DEFAULT 'application/pdf',
    "file_size" BIGINT DEFAULT 1048576,
    "file_url" TEXT,
    "file_path" TEXT,
    "department" TEXT NOT NULL DEFAULT 'Administration',
    "creator" TEXT NOT NULL DEFAULT 'System Admin',
    "creator_id" TEXT,
    "version" TEXT NOT NULL DEFAULT '1.0',
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "classification" TEXT NOT NULL DEFAULT 'INTERNAL',
    "retention_period_years" INTEGER NOT NULL DEFAULT 7,
    "is_legal_hold" BOOLEAN NOT NULL DEFAULT false,
    "legal_hold_reason" TEXT,
    "legal_hold_date" TIMESTAMP(3),
    "ocr_text" TEXT,
    "tags" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dms_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dms_digital_forms" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "department" TEXT NOT NULL DEFAULT 'Administration',
    "creator" TEXT NOT NULL DEFAULT 'Quality Assurance Officer',
    "creator_id" TEXT,
    "version" TEXT NOT NULL DEFAULT '1.0',
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "inputs_count" INTEGER NOT NULL DEFAULT 10,
    "fields_schema" JSONB,
    "submissions_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dms_digital_forms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dms_form_submissions" (
    "id" TEXT NOT NULL,
    "form_id" TEXT NOT NULL,
    "submitted_by" TEXT NOT NULL DEFAULT 'Anonymous Staff',
    "submitter_id" TEXT,
    "department" TEXT,
    "submission_data" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dms_form_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dms_workflows" (
    "id" TEXT NOT NULL,
    "doc_id" TEXT NOT NULL,
    "doc_name" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'MEDICAL_DIRECTOR_REVIEW',
    "status" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
    "assignee" TEXT NOT NULL DEFAULT 'Medical Director',
    "assignee_id" TEXT,
    "comments" TEXT,
    "review_notes" TEXT,
    "date_initiated" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "date_completed" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dms_workflows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dms_signatures" (
    "id" TEXT NOT NULL,
    "doc_id" TEXT NOT NULL,
    "doc_name" TEXT,
    "workflow_id" TEXT,
    "signer" TEXT NOT NULL,
    "signer_id" TEXT,
    "role" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hash" TEXT NOT NULL,
    "certificate_details" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dms_signatures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "security_devices" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'DESKTOP',
    "os" TEXT NOT NULL DEFAULT 'Windows 11 Enterprise',
    "ip_address" TEXT,
    "mac_address" TEXT,
    "trust_status" TEXT NOT NULL DEFAULT 'TRUSTED',
    "last_patch_date" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "encryption_active" BOOLEAN NOT NULL DEFAULT true,
    "enrolled_by" TEXT DEFAULT 'System Security Admin',
    "department" TEXT DEFAULT 'Administration',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "security_incidents" (
    "id" TEXT NOT NULL,
    "source_ip" TEXT NOT NULL,
    "event_name" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'MEDIUM',
    "target_user" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'FLAGGED',
    "mitigation" TEXT,
    "resolved_by" TEXT,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_certifications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "username" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "reviewer" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
    "date_reviewed" TIMESTAMP(3),
    "campaign_name" TEXT DEFAULT 'Q4 2026 Statutory Privilege Audit',
    "comments" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "access_certifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE INDEX "users_isActive_idx" ON "users"("isActive");

-- CreateIndex
CREATE INDEX "users_createdAt_idx" ON "users"("createdAt");

-- CreateIndex
CREATE INDEX "users_updatedAt_idx" ON "users"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_key" ON "refresh_tokens"("token");

-- CreateIndex
CREATE INDEX "refresh_tokens_userId_idx" ON "refresh_tokens"("userId");

-- CreateIndex
CREATE INDEX "refresh_tokens_createdAt_idx" ON "refresh_tokens"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "patients_fhirId_key" ON "patients"("fhirId");

-- CreateIndex
CREATE UNIQUE INDEX "patients_userId_key" ON "patients"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "patients_patientNumber_key" ON "patients"("patientNumber");

-- CreateIndex
CREATE UNIQUE INDEX "patients_nin_key" ON "patients"("nin");

-- CreateIndex
CREATE INDEX "patients_familyAccountId_idx" ON "patients"("familyAccountId");

-- CreateIndex
CREATE INDEX "patients_lastName_firstName_idx" ON "patients"("lastName", "firstName");

-- CreateIndex
CREATE INDEX "patients_firstName_idx" ON "patients"("firstName");

-- CreateIndex
CREATE INDEX "patients_lastName_idx" ON "patients"("lastName");

-- CreateIndex
CREATE INDEX "patients_walletBalance_idx" ON "patients"("walletBalance");

-- CreateIndex
CREATE INDEX "patients_amountOwed_idx" ON "patients"("amountOwed");

-- CreateIndex
CREATE INDEX "patients_createdAt_idx" ON "patients"("createdAt");

-- CreateIndex
CREATE INDEX "patients_status_idx" ON "patients"("status");

-- CreateIndex
CREATE INDEX "patients_status_isActive_idx" ON "patients"("status", "isActive");

-- CreateIndex
CREATE INDEX "patients_createdById_idx" ON "patients"("createdById");

-- CreateIndex
CREATE INDEX "patients_isActive_idx" ON "patients"("isActive");

-- CreateIndex
CREATE INDEX "patients_updatedAt_idx" ON "patients"("updatedAt");

-- CreateIndex
CREATE INDEX "patient_identifiers_patientId_idx" ON "patient_identifiers"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "patient_identifiers_patientId_system_value_key" ON "patient_identifiers"("patientId", "system", "value");

-- CreateIndex
CREATE UNIQUE INDEX "monnify_virtual_accounts_accountReference_key" ON "monnify_virtual_accounts"("accountReference");

-- CreateIndex
CREATE INDEX "monnify_virtual_accounts_patientId_idx" ON "monnify_virtual_accounts"("patientId");

-- CreateIndex
CREATE INDEX "monnify_virtual_accounts_status_idx" ON "monnify_virtual_accounts"("status");

-- CreateIndex
CREATE INDEX "monnify_virtual_accounts_createdAt_idx" ON "monnify_virtual_accounts"("createdAt");

-- CreateIndex
CREATE INDEX "monnify_virtual_accounts_updatedAt_idx" ON "monnify_virtual_accounts"("updatedAt");

-- CreateIndex
CREATE INDEX "monnify_virtual_accounts_patientId_status_idx" ON "monnify_virtual_accounts"("patientId", "status");

-- CreateIndex
CREATE INDEX "monnify_virtual_accounts_patientId_createdAt_idx" ON "monnify_virtual_accounts"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "monnify_wallet_transactions_transactionRef_key" ON "monnify_wallet_transactions"("transactionRef");

-- CreateIndex
CREATE INDEX "monnify_wallet_transactions_patientId_idx" ON "monnify_wallet_transactions"("patientId");

-- CreateIndex
CREATE INDEX "monnify_wallet_transactions_virtualAccountId_idx" ON "monnify_wallet_transactions"("virtualAccountId");

-- CreateIndex
CREATE INDEX "monnify_wallet_transactions_status_idx" ON "monnify_wallet_transactions"("status");

-- CreateIndex
CREATE INDEX "monnify_wallet_transactions_createdAt_idx" ON "monnify_wallet_transactions"("createdAt");

-- CreateIndex
CREATE INDEX "monnify_wallet_transactions_patientId_status_idx" ON "monnify_wallet_transactions"("patientId", "status");

-- CreateIndex
CREATE INDEX "monnify_wallet_transactions_patientId_createdAt_idx" ON "monnify_wallet_transactions"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "patient_telecoms_patientId_idx" ON "patient_telecoms"("patientId");

-- CreateIndex
CREATE INDEX "patient_addresses_patientId_idx" ON "patient_addresses"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "staff_userId_key" ON "staff"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "staff_employeeId_key" ON "staff"("employeeId");

-- CreateIndex
CREATE INDEX "staff_isActive_idx" ON "staff"("isActive");

-- CreateIndex
CREATE INDEX "staff_createdAt_idx" ON "staff"("createdAt");

-- CreateIndex
CREATE INDEX "staff_updatedAt_idx" ON "staff"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_fhirId_key" ON "appointments"("fhirId");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_appointmentNumber_key" ON "appointments"("appointmentNumber");

-- CreateIndex
CREATE INDEX "appointments_patientId_idx" ON "appointments"("patientId");

-- CreateIndex
CREATE INDEX "appointments_staffId_idx" ON "appointments"("staffId");

-- CreateIndex
CREATE INDEX "appointments_status_idx" ON "appointments"("status");

-- CreateIndex
CREATE INDEX "appointments_start_idx" ON "appointments"("start");

-- CreateIndex
CREATE INDEX "appointments_createdAt_idx" ON "appointments"("createdAt");

-- CreateIndex
CREATE INDEX "appointments_updatedAt_idx" ON "appointments"("updatedAt");

-- CreateIndex
CREATE INDEX "appointments_patientId_status_idx" ON "appointments"("patientId", "status");

-- CreateIndex
CREATE INDEX "appointments_patientId_createdAt_idx" ON "appointments"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "encounters_fhirId_key" ON "encounters"("fhirId");

-- CreateIndex
CREATE INDEX "encounters_approvedById_idx" ON "encounters"("approvedById");

-- CreateIndex
CREATE INDEX "encounters_patientId_idx" ON "encounters"("patientId");

-- CreateIndex
CREATE INDEX "encounters_staffId_idx" ON "encounters"("staffId");

-- CreateIndex
CREATE INDEX "encounters_visitId_idx" ON "encounters"("visitId");

-- CreateIndex
CREATE INDEX "encounters_status_idx" ON "encounters"("status");

-- CreateIndex
CREATE INDEX "encounters_createdAt_idx" ON "encounters"("createdAt");

-- CreateIndex
CREATE INDEX "encounters_updatedAt_idx" ON "encounters"("updatedAt");

-- CreateIndex
CREATE INDEX "encounters_patientId_status_idx" ON "encounters"("patientId", "status");

-- CreateIndex
CREATE INDEX "encounters_patientId_createdAt_idx" ON "encounters"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "encounters_visitId_status_idx" ON "encounters"("visitId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "observations_fhirId_key" ON "observations"("fhirId");

-- CreateIndex
CREATE INDEX "observations_patientId_idx" ON "observations"("patientId");

-- CreateIndex
CREATE INDEX "observations_staffId_idx" ON "observations"("staffId");

-- CreateIndex
CREATE INDEX "observations_status_idx" ON "observations"("status");

-- CreateIndex
CREATE INDEX "observations_createdAt_idx" ON "observations"("createdAt");

-- CreateIndex
CREATE INDEX "observations_updatedAt_idx" ON "observations"("updatedAt");

-- CreateIndex
CREATE INDEX "observations_code_idx" ON "observations"("code");

-- CreateIndex
CREATE INDEX "observations_category_idx" ON "observations"("category");

-- CreateIndex
CREATE INDEX "observations_patientId_status_idx" ON "observations"("patientId", "status");

-- CreateIndex
CREATE INDEX "observations_patientId_createdAt_idx" ON "observations"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "observations_encounterId_status_idx" ON "observations"("encounterId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "conditions_fhirId_key" ON "conditions"("fhirId");

-- CreateIndex
CREATE INDEX "conditions_patientId_idx" ON "conditions"("patientId");

-- CreateIndex
CREATE INDEX "conditions_staffId_idx" ON "conditions"("staffId");

-- CreateIndex
CREATE INDEX "conditions_createdAt_idx" ON "conditions"("createdAt");

-- CreateIndex
CREATE INDEX "conditions_updatedAt_idx" ON "conditions"("updatedAt");

-- CreateIndex
CREATE INDEX "conditions_code_idx" ON "conditions"("code");

-- CreateIndex
CREATE INDEX "conditions_category_idx" ON "conditions"("category");

-- CreateIndex
CREATE INDEX "conditions_patientId_createdAt_idx" ON "conditions"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "medication_requests_fhirId_key" ON "medication_requests"("fhirId");

-- CreateIndex
CREATE INDEX "medication_requests_patientId_idx" ON "medication_requests"("patientId");

-- CreateIndex
CREATE INDEX "medication_requests_staffId_idx" ON "medication_requests"("staffId");

-- CreateIndex
CREATE INDEX "medication_requests_status_idx" ON "medication_requests"("status");

-- CreateIndex
CREATE INDEX "medication_requests_createdAt_idx" ON "medication_requests"("createdAt");

-- CreateIndex
CREATE INDEX "medication_requests_updatedAt_idx" ON "medication_requests"("updatedAt");

-- CreateIndex
CREATE INDEX "medication_requests_patientId_status_idx" ON "medication_requests"("patientId", "status");

-- CreateIndex
CREATE INDEX "medication_requests_patientId_createdAt_idx" ON "medication_requests"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "medication_requests_encounterId_status_idx" ON "medication_requests"("encounterId", "status");

-- CreateIndex
CREATE INDEX "audit_logs_userId_idx" ON "audit_logs"("userId");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_fhirId_key" ON "invoices"("fhirId");

-- CreateIndex
CREATE INDEX "invoices_patientId_idx" ON "invoices"("patientId");

-- CreateIndex
CREATE INDEX "invoices_status_idx" ON "invoices"("status");

-- CreateIndex
CREATE INDEX "invoices_createdAt_idx" ON "invoices"("createdAt");

-- CreateIndex
CREATE INDEX "invoices_updatedAt_idx" ON "invoices"("updatedAt");

-- CreateIndex
CREATE INDEX "invoices_patientId_status_idx" ON "invoices"("patientId", "status");

-- CreateIndex
CREATE INDEX "invoices_patientId_createdAt_idx" ON "invoices"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE INDEX "roles_isActive_idx" ON "roles"("isActive");

-- CreateIndex
CREATE INDEX "roles_createdAt_idx" ON "roles"("createdAt");

-- CreateIndex
CREATE INDEX "roles_updatedAt_idx" ON "roles"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE INDEX "role_permissions_permissionId_idx" ON "role_permissions"("permissionId");

-- CreateIndex
CREATE INDEX "role_permissions_roleId_idx" ON "role_permissions"("roleId");

-- CreateIndex
CREATE INDEX "user_role_mappings_roleId_idx" ON "user_role_mappings"("roleId");

-- CreateIndex
CREATE INDEX "user_role_mappings_userId_idx" ON "user_role_mappings"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "departments_code_key" ON "departments"("code");

-- CreateIndex
CREATE INDEX "departments_isActive_idx" ON "departments"("isActive");

-- CreateIndex
CREATE INDEX "departments_createdAt_idx" ON "departments"("createdAt");

-- CreateIndex
CREATE INDEX "departments_updatedAt_idx" ON "departments"("updatedAt");

-- CreateIndex
CREATE INDEX "user_departments_departmentId_idx" ON "user_departments"("departmentId");

-- CreateIndex
CREATE INDEX "user_departments_userId_idx" ON "user_departments"("userId");

-- CreateIndex
CREATE INDEX "department_histories_newDepartmentId_idx" ON "department_histories"("newDepartmentId");

-- CreateIndex
CREATE INDEX "department_histories_userId_idx" ON "department_histories"("userId");

-- CreateIndex
CREATE INDEX "password_histories_userId_idx" ON "password_histories"("userId");

-- CreateIndex
CREATE INDEX "password_histories_createdAt_idx" ON "password_histories"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_token_key" ON "password_reset_tokens"("token");

-- CreateIndex
CREATE INDEX "password_reset_tokens_userId_idx" ON "password_reset_tokens"("userId");

-- CreateIndex
CREATE INDEX "password_reset_tokens_createdAt_idx" ON "password_reset_tokens"("createdAt");

-- CreateIndex
CREATE INDEX "break_glass_logs_userId_idx" ON "break_glass_logs"("userId");

-- CreateIndex
CREATE INDEX "break_glass_logs_patient_id_idx" ON "break_glass_logs"("patient_id");

-- CreateIndex
CREATE INDEX "break_glass_logs_reviewed_by_dpo_idx" ON "break_glass_logs"("reviewed_by_dpo");

-- CreateIndex
CREATE INDEX "break_glass_logs_accessed_at_idx" ON "break_glass_logs"("accessed_at");

-- CreateIndex
CREATE UNIQUE INDEX "patient_consents_fhirId_key" ON "patient_consents"("fhirId");

-- CreateIndex
CREATE INDEX "patient_consents_patient_id_status_idx" ON "patient_consents"("patient_id", "status");

-- CreateIndex
CREATE INDEX "patient_consents_scope_status_idx" ON "patient_consents"("scope", "status");

-- CreateIndex
CREATE INDEX "patient_consents_created_at_idx" ON "patient_consents"("created_at");

-- CreateIndex
CREATE INDEX "patient_card_reprints_patientId_idx" ON "patient_card_reprints"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "family_accounts_familyNumber_key" ON "family_accounts"("familyNumber");

-- CreateIndex
CREATE UNIQUE INDEX "family_accounts_headPatientId_key" ON "family_accounts"("headPatientId");

-- CreateIndex
CREATE INDEX "family_accounts_createdAt_idx" ON "family_accounts"("createdAt");

-- CreateIndex
CREATE INDEX "family_accounts_updatedAt_idx" ON "family_accounts"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "visits_visitNumber_key" ON "visits"("visitNumber");

-- CreateIndex
CREATE INDEX "visits_patientId_idx" ON "visits"("patientId");

-- CreateIndex
CREATE INDEX "visits_status_idx" ON "visits"("status");

-- CreateIndex
CREATE INDEX "visits_consultationServiceId_idx" ON "visits"("consultationServiceId");

-- CreateIndex
CREATE INDEX "visits_createdAt_idx" ON "visits"("createdAt");

-- CreateIndex
CREATE INDEX "visits_updatedAt_idx" ON "visits"("updatedAt");

-- CreateIndex
CREATE INDEX "visits_patientId_status_idx" ON "visits"("patientId", "status");

-- CreateIndex
CREATE INDEX "visits_patientId_createdAt_idx" ON "visits"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_templates_name_key" ON "workflow_templates"("name");

-- CreateIndex
CREATE INDEX "workflow_templates_isActive_idx" ON "workflow_templates"("isActive");

-- CreateIndex
CREATE INDEX "workflow_templates_createdAt_idx" ON "workflow_templates"("createdAt");

-- CreateIndex
CREATE INDEX "workflow_templates_updatedAt_idx" ON "workflow_templates"("updatedAt");

-- CreateIndex
CREATE INDEX "workflow_templates_isDefault_idx" ON "workflow_templates"("isDefault");

-- CreateIndex
CREATE INDEX "workflow_steps_templateId_idx" ON "workflow_steps"("templateId");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_steps_templateId_stepOrder_key" ON "workflow_steps"("templateId", "stepOrder");

-- CreateIndex
CREATE UNIQUE INDEX "visit_workflow_states_visitId_key" ON "visit_workflow_states"("visitId");

-- CreateIndex
CREATE INDEX "visit_workflow_states_updatedAt_idx" ON "visit_workflow_states"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "consultation_services_code_key" ON "consultation_services"("code");

-- CreateIndex
CREATE INDEX "consultation_services_isActive_idx" ON "consultation_services"("isActive");

-- CreateIndex
CREATE INDEX "consultation_services_createdAt_idx" ON "consultation_services"("createdAt");

-- CreateIndex
CREATE INDEX "consultation_services_updatedAt_idx" ON "consultation_services"("updatedAt");

-- CreateIndex
CREATE INDEX "consultation_services_category_idx" ON "consultation_services"("category");

-- CreateIndex
CREATE INDEX "insurance_benefit_catalog_planId_idx" ON "insurance_benefit_catalog"("planId");

-- CreateIndex
CREATE INDEX "insurance_benefit_catalog_createdAt_idx" ON "insurance_benefit_catalog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "insurance_benefit_catalog_planId_serviceCode_key" ON "insurance_benefit_catalog"("planId", "serviceCode");

-- CreateIndex
CREATE UNIQUE INDEX "wards_name_key" ON "wards"("name");

-- CreateIndex
CREATE INDEX "wards_isActive_idx" ON "wards"("isActive");

-- CreateIndex
CREATE INDEX "beds_wardId_idx" ON "beds"("wardId");

-- CreateIndex
CREATE INDEX "beds_status_idx" ON "beds"("status");

-- CreateIndex
CREATE UNIQUE INDEX "beds_wardId_number_key" ON "beds"("wardId", "number");

-- CreateIndex
CREATE INDEX "admissions_bedId_idx" ON "admissions"("bedId");

-- CreateIndex
CREATE INDEX "admissions_patientId_idx" ON "admissions"("patientId");

-- CreateIndex
CREATE INDEX "admissions_status_idx" ON "admissions"("status");

-- CreateIndex
CREATE INDEX "admissions_patientId_status_idx" ON "admissions"("patientId", "status");

-- CreateIndex
CREATE INDEX "ward_transfers_admissionId_idx" ON "ward_transfers"("admissionId");

-- CreateIndex
CREATE INDEX "ward_transfers_fromWardId_idx" ON "ward_transfers"("fromWardId");

-- CreateIndex
CREATE INDEX "ward_transfers_toWardId_idx" ON "ward_transfers"("toWardId");

-- CreateIndex
CREATE INDEX "ward_nurse_roster_staffId_idx" ON "ward_nurse_roster"("staffId");

-- CreateIndex
CREATE INDEX "ward_nurse_roster_wardId_idx" ON "ward_nurse_roster"("wardId");

-- CreateIndex
CREATE INDEX "ward_nurse_roster_createdAt_idx" ON "ward_nurse_roster"("createdAt");

-- CreateIndex
CREATE INDEX "referrals_patientId_idx" ON "referrals"("patientId");

-- CreateIndex
CREATE INDEX "referrals_status_idx" ON "referrals"("status");

-- CreateIndex
CREATE INDEX "referrals_createdAt_idx" ON "referrals"("createdAt");

-- CreateIndex
CREATE INDEX "referrals_patientId_status_idx" ON "referrals"("patientId", "status");

-- CreateIndex
CREATE INDEX "referrals_patientId_createdAt_idx" ON "referrals"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "insurance_providers_name_key" ON "insurance_providers"("name");

-- CreateIndex
CREATE UNIQUE INDEX "insurance_providers_code_key" ON "insurance_providers"("code");

-- CreateIndex
CREATE INDEX "insurance_providers_isActive_idx" ON "insurance_providers"("isActive");

-- CreateIndex
CREATE INDEX "insurance_benefit_plans_providerId_idx" ON "insurance_benefit_plans"("providerId");

-- CreateIndex
CREATE INDEX "patient_insurance_policies_patientId_idx" ON "patient_insurance_policies"("patientId");

-- CreateIndex
CREATE INDEX "patient_insurance_policies_planId_idx" ON "patient_insurance_policies"("planId");

-- CreateIndex
CREATE INDEX "patient_insurance_policies_providerId_idx" ON "patient_insurance_policies"("providerId");

-- CreateIndex
CREATE INDEX "patient_insurance_policies_isActive_idx" ON "patient_insurance_policies"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "patient_insurance_policies_providerId_membershipNumber_key" ON "patient_insurance_policies"("providerId", "membershipNumber");

-- CreateIndex
CREATE INDEX "claims_policyId_idx" ON "claims"("policyId");

-- CreateIndex
CREATE INDEX "claims_status_idx" ON "claims"("status");

-- CreateIndex
CREATE INDEX "claims_createdAt_idx" ON "claims"("createdAt");

-- CreateIndex
CREATE INDEX "claims_patientId_status_idx" ON "claims"("patientId", "status");

-- CreateIndex
CREATE INDEX "claims_patientId_createdAt_idx" ON "claims"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "claims_encounterId_status_idx" ON "claims"("encounterId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "medical_histories_patientId_key" ON "medical_histories"("patientId");

-- CreateIndex
CREATE INDEX "allergies_patientId_idx" ON "allergies"("patientId");

-- CreateIndex
CREATE INDEX "allergies_status_idx" ON "allergies"("status");

-- CreateIndex
CREATE INDEX "allergies_isActive_idx" ON "allergies"("isActive");

-- CreateIndex
CREATE INDEX "allergies_createdAt_idx" ON "allergies"("createdAt");

-- CreateIndex
CREATE INDEX "allergies_updatedAt_idx" ON "allergies"("updatedAt");

-- CreateIndex
CREATE INDEX "allergies_category_idx" ON "allergies"("category");

-- CreateIndex
CREATE INDEX "allergies_patientId_status_idx" ON "allergies"("patientId", "status");

-- CreateIndex
CREATE INDEX "allergies_patientId_createdAt_idx" ON "allergies"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "clinical_alerts_patientId_idx" ON "clinical_alerts"("patientId");

-- CreateIndex
CREATE INDEX "clinical_alerts_isActive_idx" ON "clinical_alerts"("isActive");

-- CreateIndex
CREATE INDEX "clinical_alerts_createdAt_idx" ON "clinical_alerts"("createdAt");

-- CreateIndex
CREATE INDEX "clinical_alerts_updatedAt_idx" ON "clinical_alerts"("updatedAt");

-- CreateIndex
CREATE INDEX "clinical_alerts_patientId_createdAt_idx" ON "clinical_alerts"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "consultation_notes_patientId_idx" ON "consultation_notes"("patientId");

-- CreateIndex
CREATE INDEX "consultation_notes_visitId_idx" ON "consultation_notes"("visitId");

-- CreateIndex
CREATE INDEX "consultation_notes_createdAt_idx" ON "consultation_notes"("createdAt");

-- CreateIndex
CREATE INDEX "consultation_notes_updatedAt_idx" ON "consultation_notes"("updatedAt");

-- CreateIndex
CREATE INDEX "consultation_notes_patientId_createdAt_idx" ON "consultation_notes"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "consultation_note_amendments_noteId_idx" ON "consultation_note_amendments"("noteId");

-- CreateIndex
CREATE INDEX "clinical_attachments_patientId_idx" ON "clinical_attachments"("patientId");

-- CreateIndex
CREATE INDEX "clinical_attachments_createdAt_idx" ON "clinical_attachments"("createdAt");

-- CreateIndex
CREATE INDEX "clinical_attachments_category_idx" ON "clinical_attachments"("category");

-- CreateIndex
CREATE INDEX "clinical_attachments_patientId_createdAt_idx" ON "clinical_attachments"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "provider_calendar_blocks_staffId_idx" ON "provider_calendar_blocks"("staffId");

-- CreateIndex
CREATE INDEX "patient_queues_patientId_idx" ON "patient_queues"("patientId");

-- CreateIndex
CREATE INDEX "patient_queues_visitId_idx" ON "patient_queues"("visitId");

-- CreateIndex
CREATE INDEX "patient_queues_status_idx" ON "patient_queues"("status");

-- CreateIndex
CREATE INDEX "patient_queues_createdAt_idx" ON "patient_queues"("createdAt");

-- CreateIndex
CREATE INDEX "patient_queues_updatedAt_idx" ON "patient_queues"("updatedAt");

-- CreateIndex
CREATE INDEX "patient_queues_priority_idx" ON "patient_queues"("priority");

-- CreateIndex
CREATE INDEX "patient_queues_patientId_status_idx" ON "patient_queues"("patientId", "status");

-- CreateIndex
CREATE INDEX "patient_queues_patientId_createdAt_idx" ON "patient_queues"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "patient_queues_visitId_status_idx" ON "patient_queues"("visitId", "status");

-- CreateIndex
CREATE INDEX "patient_queues_department_status_idx" ON "patient_queues"("department", "status");

-- CreateIndex
CREATE INDEX "patient_feedbacks_patientId_idx" ON "patient_feedbacks"("patientId");

-- CreateIndex
CREATE INDEX "patient_feedbacks_createdAt_idx" ON "patient_feedbacks"("createdAt");

-- CreateIndex
CREATE INDEX "patient_feedbacks_category_idx" ON "patient_feedbacks"("category");

-- CreateIndex
CREATE INDEX "patient_feedbacks_patientId_createdAt_idx" ON "patient_feedbacks"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "portal_accounts_patientId_key" ON "portal_accounts"("patientId");

-- CreateIndex
CREATE INDEX "portal_accounts_createdAt_idx" ON "portal_accounts"("createdAt");

-- CreateIndex
CREATE INDEX "portal_accounts_patientId_createdAt_idx" ON "portal_accounts"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "nurse_assignments_patientId_idx" ON "nurse_assignments"("patientId");

-- CreateIndex
CREATE INDEX "nurse_assignments_staffId_idx" ON "nurse_assignments"("staffId");

-- CreateIndex
CREATE INDEX "nurse_assignments_status_idx" ON "nurse_assignments"("status");

-- CreateIndex
CREATE INDEX "nurse_assignments_patientId_status_idx" ON "nurse_assignments"("patientId", "status");

-- CreateIndex
CREATE INDEX "nurse_shifts_staffId_idx" ON "nurse_shifts"("staffId");

-- CreateIndex
CREATE INDEX "nurse_shifts_status_idx" ON "nurse_shifts"("status");

-- CreateIndex
CREATE INDEX "shift_handovers_incomingNurseId_idx" ON "shift_handovers"("incomingNurseId");

-- CreateIndex
CREATE INDEX "shift_handovers_outgoingNurseId_idx" ON "shift_handovers"("outgoingNurseId");

-- CreateIndex
CREATE INDEX "shift_handovers_patientId_idx" ON "shift_handovers"("patientId");

-- CreateIndex
CREATE INDEX "nursing_tasks_assignedNurseId_idx" ON "nursing_tasks"("assignedNurseId");

-- CreateIndex
CREATE INDEX "nursing_tasks_completedNurseId_idx" ON "nursing_tasks"("completedNurseId");

-- CreateIndex
CREATE INDEX "nursing_tasks_patientId_idx" ON "nursing_tasks"("patientId");

-- CreateIndex
CREATE INDEX "nursing_tasks_status_idx" ON "nursing_tasks"("status");

-- CreateIndex
CREATE INDEX "nursing_tasks_priority_idx" ON "nursing_tasks"("priority");

-- CreateIndex
CREATE INDEX "nursing_tasks_patientId_status_idx" ON "nursing_tasks"("patientId", "status");

-- CreateIndex
CREATE INDEX "triage_records_createdById_idx" ON "triage_records"("createdById");

-- CreateIndex
CREATE INDEX "triage_records_patientId_idx" ON "triage_records"("patientId");

-- CreateIndex
CREATE INDEX "triage_records_createdAt_idx" ON "triage_records"("createdAt");

-- CreateIndex
CREATE INDEX "triage_records_priority_idx" ON "triage_records"("priority");

-- CreateIndex
CREATE INDEX "triage_records_patientId_createdAt_idx" ON "triage_records"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "nursing_care_plans_createdById_idx" ON "nursing_care_plans"("createdById");

-- CreateIndex
CREATE INDEX "nursing_care_plans_patientId_idx" ON "nursing_care_plans"("patientId");

-- CreateIndex
CREATE INDEX "nursing_care_plans_status_idx" ON "nursing_care_plans"("status");

-- CreateIndex
CREATE INDEX "nursing_care_plans_createdAt_idx" ON "nursing_care_plans"("createdAt");

-- CreateIndex
CREATE INDEX "nursing_care_plans_updatedAt_idx" ON "nursing_care_plans"("updatedAt");

-- CreateIndex
CREATE INDEX "nursing_care_plans_patientId_status_idx" ON "nursing_care_plans"("patientId", "status");

-- CreateIndex
CREATE INDEX "nursing_care_plans_patientId_createdAt_idx" ON "nursing_care_plans"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "nursing_interventions_carePlanId_idx" ON "nursing_interventions"("carePlanId");

-- CreateIndex
CREATE INDEX "nursing_interventions_patientId_idx" ON "nursing_interventions"("patientId");

-- CreateIndex
CREATE INDEX "nursing_interventions_performedById_idx" ON "nursing_interventions"("performedById");

-- CreateIndex
CREATE INDEX "nursing_interventions_status_idx" ON "nursing_interventions"("status");

-- CreateIndex
CREATE INDEX "nursing_interventions_patientId_status_idx" ON "nursing_interventions"("patientId", "status");

-- CreateIndex
CREATE INDEX "emar_records_administeredById_idx" ON "emar_records"("administeredById");

-- CreateIndex
CREATE INDEX "emar_records_patientId_idx" ON "emar_records"("patientId");

-- CreateIndex
CREATE INDEX "emar_records_status_idx" ON "emar_records"("status");

-- CreateIndex
CREATE INDEX "emar_records_scheduledTime_idx" ON "emar_records"("scheduledTime");

-- CreateIndex
CREATE INDEX "emar_records_patientId_status_idx" ON "emar_records"("patientId", "status");

-- CreateIndex
CREATE INDEX "pregnancy_records_patientId_idx" ON "pregnancy_records"("patientId");

-- CreateIndex
CREATE INDEX "pregnancy_records_status_idx" ON "pregnancy_records"("status");

-- CreateIndex
CREATE INDEX "pregnancy_records_createdAt_idx" ON "pregnancy_records"("createdAt");

-- CreateIndex
CREATE INDEX "pregnancy_records_patientId_status_idx" ON "pregnancy_records"("patientId", "status");

-- CreateIndex
CREATE INDEX "pregnancy_records_patientId_createdAt_idx" ON "pregnancy_records"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "antenatal_visits_pregnancyId_idx" ON "antenatal_visits"("pregnancyId");

-- CreateIndex
CREATE INDEX "labour_records_pregnancyId_idx" ON "labour_records"("pregnancyId");

-- CreateIndex
CREATE INDEX "labour_records_status_idx" ON "labour_records"("status");

-- CreateIndex
CREATE INDEX "delivery_records_birthAttendantId_idx" ON "delivery_records"("birthAttendantId");

-- CreateIndex
CREATE INDEX "delivery_records_pregnancyId_idx" ON "delivery_records"("pregnancyId");

-- CreateIndex
CREATE INDEX "neonatal_records_deliveryRecordId_idx" ON "neonatal_records"("deliveryRecordId");

-- CreateIndex
CREATE INDEX "neonatal_records_motherId_idx" ON "neonatal_records"("motherId");

-- CreateIndex
CREATE INDEX "neonatal_records_createdAt_idx" ON "neonatal_records"("createdAt");

-- CreateIndex
CREATE INDEX "clinical_discussions_createdById_idx" ON "clinical_discussions"("createdById");

-- CreateIndex
CREATE INDEX "clinical_discussions_patientId_idx" ON "clinical_discussions"("patientId");

-- CreateIndex
CREATE INDEX "clinical_discussions_status_idx" ON "clinical_discussions"("status");

-- CreateIndex
CREATE INDEX "clinical_discussions_createdAt_idx" ON "clinical_discussions"("createdAt");

-- CreateIndex
CREATE INDEX "clinical_discussions_patientId_status_idx" ON "clinical_discussions"("patientId", "status");

-- CreateIndex
CREATE INDEX "clinical_discussions_patientId_createdAt_idx" ON "clinical_discussions"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "clinical_discussion_comments_authorId_idx" ON "clinical_discussion_comments"("authorId");

-- CreateIndex
CREATE INDEX "clinical_discussion_comments_discussionId_idx" ON "clinical_discussion_comments"("discussionId");

-- CreateIndex
CREATE INDEX "clinical_discussion_comments_createdAt_idx" ON "clinical_discussion_comments"("createdAt");

-- CreateIndex
CREATE INDEX "mdt_meetings_status_idx" ON "mdt_meetings"("status");

-- CreateIndex
CREATE INDEX "mdt_meetings_createdAt_idx" ON "mdt_meetings"("createdAt");

-- CreateIndex
CREATE INDEX "telemedicine_sessions_patientId_idx" ON "telemedicine_sessions"("patientId");

-- CreateIndex
CREATE INDEX "telemedicine_sessions_staffId_idx" ON "telemedicine_sessions"("staffId");

-- CreateIndex
CREATE INDEX "telemedicine_sessions_status_idx" ON "telemedicine_sessions"("status");

-- CreateIndex
CREATE INDEX "telemedicine_sessions_patientId_status_idx" ON "telemedicine_sessions"("patientId", "status");

-- CreateIndex
CREATE INDEX "clinical_messages_patientId_idx" ON "clinical_messages"("patientId");

-- CreateIndex
CREATE INDEX "clinical_messages_recipientId_idx" ON "clinical_messages"("recipientId");

-- CreateIndex
CREATE INDEX "clinical_messages_senderId_idx" ON "clinical_messages"("senderId");

-- CreateIndex
CREATE INDEX "clinical_messages_createdAt_idx" ON "clinical_messages"("createdAt");

-- CreateIndex
CREATE INDEX "clinical_messages_priority_idx" ON "clinical_messages"("priority");

-- CreateIndex
CREATE INDEX "clinical_messages_patientId_createdAt_idx" ON "clinical_messages"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "lab_test_catalog_testCode_key" ON "lab_test_catalog"("testCode");

-- CreateIndex
CREATE INDEX "lab_test_catalog_isActive_idx" ON "lab_test_catalog"("isActive");

-- CreateIndex
CREATE INDEX "lab_test_catalog_createdAt_idx" ON "lab_test_catalog"("createdAt");

-- CreateIndex
CREATE INDEX "lab_test_catalog_updatedAt_idx" ON "lab_test_catalog"("updatedAt");

-- CreateIndex
CREATE INDEX "lab_test_catalog_category_idx" ON "lab_test_catalog"("category");

-- CreateIndex
CREATE UNIQUE INDEX "lab_orders_orderNumber_key" ON "lab_orders"("orderNumber");

-- CreateIndex
CREATE INDEX "lab_orders_patientId_idx" ON "lab_orders"("patientId");

-- CreateIndex
CREATE INDEX "lab_orders_requestedById_idx" ON "lab_orders"("requestedById");

-- CreateIndex
CREATE INDEX "lab_orders_status_idx" ON "lab_orders"("status");

-- CreateIndex
CREATE INDEX "lab_orders_createdAt_idx" ON "lab_orders"("createdAt");

-- CreateIndex
CREATE INDEX "lab_orders_updatedAt_idx" ON "lab_orders"("updatedAt");

-- CreateIndex
CREATE INDEX "lab_orders_priority_idx" ON "lab_orders"("priority");

-- CreateIndex
CREATE INDEX "lab_orders_orderedAt_idx" ON "lab_orders"("orderedAt");

-- CreateIndex
CREATE INDEX "lab_orders_patientId_status_idx" ON "lab_orders"("patientId", "status");

-- CreateIndex
CREATE INDEX "lab_orders_patientId_createdAt_idx" ON "lab_orders"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "lab_orders_visitId_status_idx" ON "lab_orders"("visitId", "status");

-- CreateIndex
CREATE INDEX "lab_orders_department_status_idx" ON "lab_orders"("department", "status");

-- CreateIndex
CREATE INDEX "lab_order_items_orderId_idx" ON "lab_order_items"("orderId");

-- CreateIndex
CREATE INDEX "lab_order_items_testId_idx" ON "lab_order_items"("testId");

-- CreateIndex
CREATE INDEX "lab_order_items_worksheetId_idx" ON "lab_order_items"("worksheetId");

-- CreateIndex
CREATE INDEX "lab_order_items_status_idx" ON "lab_order_items"("status");

-- CreateIndex
CREATE INDEX "lab_order_items_createdAt_idx" ON "lab_order_items"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "lab_specimens_barcodeId_key" ON "lab_specimens"("barcodeId");

-- CreateIndex
CREATE INDEX "lab_specimens_orderId_idx" ON "lab_specimens"("orderId");

-- CreateIndex
CREATE INDEX "lab_specimens_status_idx" ON "lab_specimens"("status");

-- CreateIndex
CREATE INDEX "lab_specimens_createdAt_idx" ON "lab_specimens"("createdAt");

-- CreateIndex
CREATE INDEX "lab_specimens_updatedAt_idx" ON "lab_specimens"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "lab_worksheets_worksheetNo_key" ON "lab_worksheets"("worksheetNo");

-- CreateIndex
CREATE INDEX "lab_worksheets_technicianId_idx" ON "lab_worksheets"("technicianId");

-- CreateIndex
CREATE INDEX "lab_worksheets_status_idx" ON "lab_worksheets"("status");

-- CreateIndex
CREATE INDEX "lab_worksheets_createdAt_idx" ON "lab_worksheets"("createdAt");

-- CreateIndex
CREATE INDEX "lab_worksheets_updatedAt_idx" ON "lab_worksheets"("updatedAt");

-- CreateIndex
CREATE INDEX "lab_worksheets_department_status_idx" ON "lab_worksheets"("department", "status");

-- CreateIndex
CREATE UNIQUE INDEX "lab_results_orderItemId_key" ON "lab_results"("orderItemId");

-- CreateIndex
CREATE INDEX "lab_results_validatedById_idx" ON "lab_results"("validatedById");

-- CreateIndex
CREATE INDEX "lab_results_verifiedById_idx" ON "lab_results"("verifiedById");

-- CreateIndex
CREATE INDEX "lab_results_worksheetId_idx" ON "lab_results"("worksheetId");

-- CreateIndex
CREATE INDEX "lab_results_createdAt_idx" ON "lab_results"("createdAt");

-- CreateIndex
CREATE INDEX "lab_results_updatedAt_idx" ON "lab_results"("updatedAt");

-- CreateIndex
CREATE INDEX "lab_results_resultedAt_idx" ON "lab_results"("resultedAt");

-- CreateIndex
CREATE INDEX "lab_results_isCritical_idx" ON "lab_results"("isCritical");

-- CreateIndex
CREATE INDEX "lab_qc_records_createdAt_idx" ON "lab_qc_records"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "lab_inventory_items_itemCode_key" ON "lab_inventory_items"("itemCode");

-- CreateIndex
CREATE INDEX "lab_inventory_items_isActive_idx" ON "lab_inventory_items"("isActive");

-- CreateIndex
CREATE INDEX "lab_inventory_items_createdAt_idx" ON "lab_inventory_items"("createdAt");

-- CreateIndex
CREATE INDEX "lab_inventory_items_updatedAt_idx" ON "lab_inventory_items"("updatedAt");

-- CreateIndex
CREATE INDEX "lab_inventory_items_category_idx" ON "lab_inventory_items"("category");

-- CreateIndex
CREATE INDEX "lab_inventory_transactions_itemId_idx" ON "lab_inventory_transactions"("itemId");

-- CreateIndex
CREATE INDEX "lab_inventory_transactions_createdAt_idx" ON "lab_inventory_transactions"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "lab_equipment_serialNumber_key" ON "lab_equipment"("serialNumber");

-- CreateIndex
CREATE INDEX "lab_equipment_status_idx" ON "lab_equipment"("status");

-- CreateIndex
CREATE INDEX "lab_equipment_createdAt_idx" ON "lab_equipment"("createdAt");

-- CreateIndex
CREATE INDEX "lab_equipment_updatedAt_idx" ON "lab_equipment"("updatedAt");

-- CreateIndex
CREATE INDEX "lab_equipment_department_status_idx" ON "lab_equipment"("department", "status");

-- CreateIndex
CREATE INDEX "lab_critical_alerts_orderId_idx" ON "lab_critical_alerts"("orderId");

-- CreateIndex
CREATE INDEX "lab_critical_alerts_resultId_idx" ON "lab_critical_alerts"("resultId");

-- CreateIndex
CREATE UNIQUE INDEX "lab_referrals_referralNumber_key" ON "lab_referrals"("referralNumber");

-- CreateIndex
CREATE INDEX "lab_referrals_status_idx" ON "lab_referrals"("status");

-- CreateIndex
CREATE INDEX "lab_referrals_createdAt_idx" ON "lab_referrals"("createdAt");

-- CreateIndex
CREATE INDEX "lab_referrals_updatedAt_idx" ON "lab_referrals"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "pharmacy_inventory_items_itemCode_key" ON "pharmacy_inventory_items"("itemCode");

-- CreateIndex
CREATE INDEX "pharmacy_inventory_items_isActive_idx" ON "pharmacy_inventory_items"("isActive");

-- CreateIndex
CREATE INDEX "pharmacy_inventory_items_createdAt_idx" ON "pharmacy_inventory_items"("createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_inventory_items_updatedAt_idx" ON "pharmacy_inventory_items"("updatedAt");

-- CreateIndex
CREATE INDEX "pharmacy_stock_batches_inventoryItemId_idx" ON "pharmacy_stock_batches"("inventoryItemId");

-- CreateIndex
CREATE INDEX "pharmacy_stock_batches_supplierId_idx" ON "pharmacy_stock_batches"("supplierId");

-- CreateIndex
CREATE INDEX "pharmacy_stock_batches_warehouseId_idx" ON "pharmacy_stock_batches"("warehouseId");

-- CreateIndex
CREATE INDEX "pharmacy_stock_batches_createdAt_idx" ON "pharmacy_stock_batches"("createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_stock_batches_updatedAt_idx" ON "pharmacy_stock_batches"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "pharmacy_stock_batches_inventoryItemId_batchNumber_key" ON "pharmacy_stock_batches"("inventoryItemId", "batchNumber");

-- CreateIndex
CREATE UNIQUE INDEX "pharmacy_prescriptions_prescriptionNumber_key" ON "pharmacy_prescriptions"("prescriptionNumber");

-- CreateIndex
CREATE INDEX "pharmacy_prescriptions_patientId_idx" ON "pharmacy_prescriptions"("patientId");

-- CreateIndex
CREATE INDEX "pharmacy_prescriptions_prescribedById_idx" ON "pharmacy_prescriptions"("prescribedById");

-- CreateIndex
CREATE INDEX "pharmacy_prescriptions_verifiedById_idx" ON "pharmacy_prescriptions"("verifiedById");

-- CreateIndex
CREATE INDEX "pharmacy_prescriptions_status_idx" ON "pharmacy_prescriptions"("status");

-- CreateIndex
CREATE INDEX "pharmacy_prescriptions_createdAt_idx" ON "pharmacy_prescriptions"("createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_prescriptions_updatedAt_idx" ON "pharmacy_prescriptions"("updatedAt");

-- CreateIndex
CREATE INDEX "pharmacy_prescriptions_priority_idx" ON "pharmacy_prescriptions"("priority");

-- CreateIndex
CREATE INDEX "pharmacy_prescriptions_orderedAt_idx" ON "pharmacy_prescriptions"("orderedAt");

-- CreateIndex
CREATE INDEX "pharmacy_prescriptions_patientId_status_idx" ON "pharmacy_prescriptions"("patientId", "status");

-- CreateIndex
CREATE INDEX "pharmacy_prescriptions_patientId_createdAt_idx" ON "pharmacy_prescriptions"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_prescriptions_visitId_status_idx" ON "pharmacy_prescriptions"("visitId", "status");

-- CreateIndex
CREATE INDEX "pharmacy_prescriptions_encounterId_status_idx" ON "pharmacy_prescriptions"("encounterId", "status");

-- CreateIndex
CREATE INDEX "pharmacy_prescriptions_department_status_idx" ON "pharmacy_prescriptions"("department", "status");

-- CreateIndex
CREATE INDEX "pharmacy_prescription_items_medicationId_idx" ON "pharmacy_prescription_items"("medicationId");

-- CreateIndex
CREATE INDEX "pharmacy_prescription_items_prescriptionId_idx" ON "pharmacy_prescription_items"("prescriptionId");

-- CreateIndex
CREATE INDEX "pharmacy_prescription_items_status_idx" ON "pharmacy_prescription_items"("status");

-- CreateIndex
CREATE INDEX "pharmacy_prescription_items_createdAt_idx" ON "pharmacy_prescription_items"("createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_dispensing_records_batchId_idx" ON "pharmacy_dispensing_records"("batchId");

-- CreateIndex
CREATE INDEX "pharmacy_dispensing_records_dispensedById_idx" ON "pharmacy_dispensing_records"("dispensedById");

-- CreateIndex
CREATE INDEX "pharmacy_dispensing_records_prescriptionId_idx" ON "pharmacy_dispensing_records"("prescriptionId");

-- CreateIndex
CREATE INDEX "pharmacy_dispensing_records_prescriptionItemId_idx" ON "pharmacy_dispensing_records"("prescriptionItemId");

-- CreateIndex
CREATE INDEX "pharmacy_dispensing_records_createdAt_idx" ON "pharmacy_dispensing_records"("createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_dispensing_records_dispensedAt_idx" ON "pharmacy_dispensing_records"("dispensedAt");

-- CreateIndex
CREATE INDEX "pharmacy_controlled_substance_logs_inventoryItemId_idx" ON "pharmacy_controlled_substance_logs"("inventoryItemId");

-- CreateIndex
CREATE INDEX "pharmacy_controlled_substance_logs_createdAt_idx" ON "pharmacy_controlled_substance_logs"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "pharmacy_suppliers_supplierName_key" ON "pharmacy_suppliers"("supplierName");

-- CreateIndex
CREATE INDEX "pharmacy_suppliers_isActive_idx" ON "pharmacy_suppliers"("isActive");

-- CreateIndex
CREATE INDEX "pharmacy_suppliers_createdAt_idx" ON "pharmacy_suppliers"("createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_suppliers_updatedAt_idx" ON "pharmacy_suppliers"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "pharmacy_purchase_orders_poNumber_key" ON "pharmacy_purchase_orders"("poNumber");

-- CreateIndex
CREATE INDEX "pharmacy_purchase_orders_supplierId_idx" ON "pharmacy_purchase_orders"("supplierId");

-- CreateIndex
CREATE INDEX "pharmacy_purchase_orders_status_idx" ON "pharmacy_purchase_orders"("status");

-- CreateIndex
CREATE INDEX "pharmacy_purchase_orders_createdAt_idx" ON "pharmacy_purchase_orders"("createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_purchase_orders_updatedAt_idx" ON "pharmacy_purchase_orders"("updatedAt");

-- CreateIndex
CREATE INDEX "pharmacy_purchase_orders_orderedAt_idx" ON "pharmacy_purchase_orders"("orderedAt");

-- CreateIndex
CREATE INDEX "pharmacy_purchase_order_items_medicationId_idx" ON "pharmacy_purchase_order_items"("medicationId");

-- CreateIndex
CREATE INDEX "pharmacy_purchase_order_items_poId_idx" ON "pharmacy_purchase_order_items"("poId");

-- CreateIndex
CREATE INDEX "pharmacy_purchase_order_items_createdAt_idx" ON "pharmacy_purchase_order_items"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "pharmacy_grns_grnNumber_key" ON "pharmacy_grns"("grnNumber");

-- CreateIndex
CREATE INDEX "pharmacy_grns_poId_idx" ON "pharmacy_grns"("poId");

-- CreateIndex
CREATE INDEX "pharmacy_grns_createdAt_idx" ON "pharmacy_grns"("createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_grns_updatedAt_idx" ON "pharmacy_grns"("updatedAt");

-- CreateIndex
CREATE INDEX "pharmacy_grn_items_grnId_idx" ON "pharmacy_grn_items"("grnId");

-- CreateIndex
CREATE INDEX "pharmacy_grn_items_medicationId_idx" ON "pharmacy_grn_items"("medicationId");

-- CreateIndex
CREATE INDEX "pharmacy_grn_items_createdAt_idx" ON "pharmacy_grn_items"("createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_stock_adjustments_authorizedById_idx" ON "pharmacy_stock_adjustments"("authorizedById");

-- CreateIndex
CREATE INDEX "pharmacy_stock_adjustments_inventoryItemId_idx" ON "pharmacy_stock_adjustments"("inventoryItemId");

-- CreateIndex
CREATE INDEX "pharmacy_stock_adjustments_warehouseId_idx" ON "pharmacy_stock_adjustments"("warehouseId");

-- CreateIndex
CREATE INDEX "pharmacy_stock_adjustments_createdAt_idx" ON "pharmacy_stock_adjustments"("createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_ades_patientId_idx" ON "pharmacy_ades"("patientId");

-- CreateIndex
CREATE INDEX "pharmacy_ades_status_idx" ON "pharmacy_ades"("status");

-- CreateIndex
CREATE INDEX "pharmacy_ades_createdAt_idx" ON "pharmacy_ades"("createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_ades_patientId_status_idx" ON "pharmacy_ades"("patientId", "status");

-- CreateIndex
CREATE INDEX "pharmacy_ades_patientId_createdAt_idx" ON "pharmacy_ades"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_clinical_interventions_pharmacistId_idx" ON "pharmacy_clinical_interventions"("pharmacistId");

-- CreateIndex
CREATE INDEX "pharmacy_clinical_interventions_prescriberId_idx" ON "pharmacy_clinical_interventions"("prescriberId");

-- CreateIndex
CREATE INDEX "pharmacy_clinical_interventions_prescriptionId_idx" ON "pharmacy_clinical_interventions"("prescriptionId");

-- CreateIndex
CREATE INDEX "pharmacy_clinical_interventions_createdAt_idx" ON "pharmacy_clinical_interventions"("createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_antimicrobial_records_prescriptionId_idx" ON "pharmacy_antimicrobial_records"("prescriptionId");

-- CreateIndex
CREATE INDEX "pharmacy_antimicrobial_records_createdAt_idx" ON "pharmacy_antimicrobial_records"("createdAt");

-- CreateIndex
CREATE INDEX "pharmacy_sync_logs_status_idx" ON "pharmacy_sync_logs"("status");

-- CreateIndex
CREATE UNIQUE INDEX "radiology_imaging_catalog_code_key" ON "radiology_imaging_catalog"("code");

-- CreateIndex
CREATE INDEX "radiology_imaging_catalog_createdAt_idx" ON "radiology_imaging_catalog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "radiology_orders_orderNumber_key" ON "radiology_orders"("orderNumber");

-- CreateIndex
CREATE INDEX "radiology_orders_catalogItemId_idx" ON "radiology_orders"("catalogItemId");

-- CreateIndex
CREATE INDEX "radiology_orders_patientId_idx" ON "radiology_orders"("patientId");

-- CreateIndex
CREATE INDEX "radiology_orders_requestedById_idx" ON "radiology_orders"("requestedById");

-- CreateIndex
CREATE INDEX "radiology_orders_status_idx" ON "radiology_orders"("status");

-- CreateIndex
CREATE INDEX "radiology_orders_createdAt_idx" ON "radiology_orders"("createdAt");

-- CreateIndex
CREATE INDEX "radiology_orders_updatedAt_idx" ON "radiology_orders"("updatedAt");

-- CreateIndex
CREATE INDEX "radiology_orders_priority_idx" ON "radiology_orders"("priority");

-- CreateIndex
CREATE INDEX "radiology_orders_patientId_status_idx" ON "radiology_orders"("patientId", "status");

-- CreateIndex
CREATE INDEX "radiology_orders_patientId_createdAt_idx" ON "radiology_orders"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "radiology_orders_encounterId_status_idx" ON "radiology_orders"("encounterId", "status");

-- CreateIndex
CREATE INDEX "radiology_order_histories_orderId_idx" ON "radiology_order_histories"("orderId");

-- CreateIndex
CREATE INDEX "radiology_order_histories_status_idx" ON "radiology_order_histories"("status");

-- CreateIndex
CREATE INDEX "radiology_schedules_orderId_idx" ON "radiology_schedules"("orderId");

-- CreateIndex
CREATE INDEX "radiology_schedules_technicianId_idx" ON "radiology_schedules"("technicianId");

-- CreateIndex
CREATE INDEX "radiology_schedules_status_idx" ON "radiology_schedules"("status");

-- CreateIndex
CREATE INDEX "radiology_schedules_createdAt_idx" ON "radiology_schedules"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "radiology_pacs_studies_studyInstanceUID_key" ON "radiology_pacs_studies"("studyInstanceUID");

-- CreateIndex
CREATE INDEX "radiology_pacs_studies_orderId_idx" ON "radiology_pacs_studies"("orderId");

-- CreateIndex
CREATE INDEX "radiology_reports_orderId_idx" ON "radiology_reports"("orderId");

-- CreateIndex
CREATE INDEX "radiology_reports_reporterId_idx" ON "radiology_reports"("reporterId");

-- CreateIndex
CREATE INDEX "radiology_reports_verifierId_idx" ON "radiology_reports"("verifierId");

-- CreateIndex
CREATE INDEX "radiology_reports_status_idx" ON "radiology_reports"("status");

-- CreateIndex
CREATE INDEX "radiology_reports_createdAt_idx" ON "radiology_reports"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "radiology_equipment_assetNumber_key" ON "radiology_equipment"("assetNumber");

-- CreateIndex
CREATE INDEX "radiology_equipment_status_idx" ON "radiology_equipment"("status");

-- CreateIndex
CREATE INDEX "radiology_equipment_qa_equipmentId_idx" ON "radiology_equipment_qa"("equipmentId");

-- CreateIndex
CREATE INDEX "radiology_equipment_maintenance_equipmentId_idx" ON "radiology_equipment_maintenance"("equipmentId");

-- CreateIndex
CREATE INDEX "radiology_incidents_patientId_idx" ON "radiology_incidents"("patientId");

-- CreateIndex
CREATE INDEX "radiology_incidents_reportedById_idx" ON "radiology_incidents"("reportedById");

-- CreateIndex
CREATE INDEX "radiology_incidents_status_idx" ON "radiology_incidents"("status");

-- CreateIndex
CREATE INDEX "radiology_incidents_createdAt_idx" ON "radiology_incidents"("createdAt");

-- CreateIndex
CREATE INDEX "radiology_incidents_category_idx" ON "radiology_incidents"("category");

-- CreateIndex
CREATE INDEX "radiology_incidents_patientId_status_idx" ON "radiology_incidents"("patientId", "status");

-- CreateIndex
CREATE INDEX "radiology_incidents_patientId_createdAt_idx" ON "radiology_incidents"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "blood_donors_donorNumber_key" ON "blood_donors"("donorNumber");

-- CreateIndex
CREATE INDEX "blood_donors_patientId_idx" ON "blood_donors"("patientId");

-- CreateIndex
CREATE INDEX "blood_donors_createdAt_idx" ON "blood_donors"("createdAt");

-- CreateIndex
CREATE INDEX "blood_donors_patientId_createdAt_idx" ON "blood_donors"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "blood_donations_donationUnitNo_key" ON "blood_donations"("donationUnitNo");

-- CreateIndex
CREATE INDEX "blood_donations_donorId_idx" ON "blood_donations"("donorId");

-- CreateIndex
CREATE INDEX "blood_donations_phlebotomistId_idx" ON "blood_donations"("phlebotomistId");

-- CreateIndex
CREATE INDEX "blood_donations_status_idx" ON "blood_donations"("status");

-- CreateIndex
CREATE UNIQUE INDEX "blood_components_componentCode_key" ON "blood_components"("componentCode");

-- CreateIndex
CREATE INDEX "blood_components_donationId_idx" ON "blood_components"("donationId");

-- CreateIndex
CREATE INDEX "blood_components_processedById_idx" ON "blood_components"("processedById");

-- CreateIndex
CREATE INDEX "blood_components_status_idx" ON "blood_components"("status");

-- CreateIndex
CREATE INDEX "blood_test_results_donationId_idx" ON "blood_test_results"("donationId");

-- CreateIndex
CREATE UNIQUE INDEX "blood_transfusion_requests_requestNumber_key" ON "blood_transfusion_requests"("requestNumber");

-- CreateIndex
CREATE INDEX "blood_transfusion_requests_patientId_idx" ON "blood_transfusion_requests"("patientId");

-- CreateIndex
CREATE INDEX "blood_transfusion_requests_requesterId_idx" ON "blood_transfusion_requests"("requesterId");

-- CreateIndex
CREATE INDEX "blood_transfusion_requests_status_idx" ON "blood_transfusion_requests"("status");

-- CreateIndex
CREATE INDEX "blood_transfusion_requests_createdAt_idx" ON "blood_transfusion_requests"("createdAt");

-- CreateIndex
CREATE INDEX "blood_transfusion_requests_patientId_status_idx" ON "blood_transfusion_requests"("patientId", "status");

-- CreateIndex
CREATE INDEX "blood_transfusion_requests_patientId_createdAt_idx" ON "blood_transfusion_requests"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "blood_compatibility_tests_componentId_idx" ON "blood_compatibility_tests"("componentId");

-- CreateIndex
CREATE INDEX "blood_compatibility_tests_requestId_idx" ON "blood_compatibility_tests"("requestId");

-- CreateIndex
CREATE INDEX "blood_compatibility_tests_scientistId_idx" ON "blood_compatibility_tests"("scientistId");

-- CreateIndex
CREATE INDEX "blood_transfusion_records_administeredById_idx" ON "blood_transfusion_records"("administeredById");

-- CreateIndex
CREATE INDEX "blood_transfusion_records_componentId_idx" ON "blood_transfusion_records"("componentId");

-- CreateIndex
CREATE INDEX "blood_transfusion_records_patientId_idx" ON "blood_transfusion_records"("patientId");

-- CreateIndex
CREATE INDEX "blood_transfusion_records_requestId_idx" ON "blood_transfusion_records"("requestId");

-- CreateIndex
CREATE INDEX "blood_transfusion_records_status_idx" ON "blood_transfusion_records"("status");

-- CreateIndex
CREATE INDEX "blood_transfusion_records_patientId_status_idx" ON "blood_transfusion_records"("patientId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "blood_bank_equipment_equipmentCode_key" ON "blood_bank_equipment"("equipmentCode");

-- CreateIndex
CREATE INDEX "blood_bank_equipment_status_idx" ON "blood_bank_equipment"("status");

-- CreateIndex
CREATE UNIQUE INDEX "surgical_requests_requestNumber_key" ON "surgical_requests"("requestNumber");

-- CreateIndex
CREATE INDEX "surgical_requests_patientId_idx" ON "surgical_requests"("patientId");

-- CreateIndex
CREATE INDEX "surgical_requests_surgeonId_idx" ON "surgical_requests"("surgeonId");

-- CreateIndex
CREATE INDEX "surgical_requests_status_idx" ON "surgical_requests"("status");

-- CreateIndex
CREATE INDEX "surgical_requests_createdAt_idx" ON "surgical_requests"("createdAt");

-- CreateIndex
CREATE INDEX "surgical_requests_patientId_status_idx" ON "surgical_requests"("patientId", "status");

-- CreateIndex
CREATE INDEX "surgical_requests_patientId_createdAt_idx" ON "surgical_requests"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "surgical_bookings_anaesthetistId_idx" ON "surgical_bookings"("anaesthetistId");

-- CreateIndex
CREATE INDEX "surgical_bookings_patientId_idx" ON "surgical_bookings"("patientId");

-- CreateIndex
CREATE INDEX "surgical_bookings_requestId_idx" ON "surgical_bookings"("requestId");

-- CreateIndex
CREATE INDEX "surgical_bookings_surgeonId_idx" ON "surgical_bookings"("surgeonId");

-- CreateIndex
CREATE INDEX "surgical_bookings_status_idx" ON "surgical_bookings"("status");

-- CreateIndex
CREATE INDEX "surgical_bookings_createdAt_idx" ON "surgical_bookings"("createdAt");

-- CreateIndex
CREATE INDEX "surgical_bookings_patientId_status_idx" ON "surgical_bookings"("patientId", "status");

-- CreateIndex
CREATE INDEX "surgical_bookings_patientId_createdAt_idx" ON "surgical_bookings"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "pre_op_assessments_bookingId_idx" ON "pre_op_assessments"("bookingId");

-- CreateIndex
CREATE INDEX "pre_op_assessments_clinicianId_idx" ON "pre_op_assessments"("clinicianId");

-- CreateIndex
CREATE INDEX "pre_op_assessments_patientId_idx" ON "pre_op_assessments"("patientId");

-- CreateIndex
CREATE INDEX "pre_op_assessments_status_idx" ON "pre_op_assessments"("status");

-- CreateIndex
CREATE INDEX "pre_op_assessments_createdAt_idx" ON "pre_op_assessments"("createdAt");

-- CreateIndex
CREATE INDEX "pre_op_assessments_patientId_status_idx" ON "pre_op_assessments"("patientId", "status");

-- CreateIndex
CREATE INDEX "pre_op_assessments_patientId_createdAt_idx" ON "pre_op_assessments"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "pre_anaesthetic_assessments_bookingId_idx" ON "pre_anaesthetic_assessments"("bookingId");

-- CreateIndex
CREATE INDEX "pre_anaesthetic_assessments_clinicianId_idx" ON "pre_anaesthetic_assessments"("clinicianId");

-- CreateIndex
CREATE INDEX "pre_anaesthetic_assessments_createdAt_idx" ON "pre_anaesthetic_assessments"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "surgical_consents_consentCode_key" ON "surgical_consents"("consentCode");

-- CreateIndex
CREATE INDEX "surgical_consents_bookingId_idx" ON "surgical_consents"("bookingId");

-- CreateIndex
CREATE INDEX "surgical_consents_patientId_idx" ON "surgical_consents"("patientId");

-- CreateIndex
CREATE INDEX "who_surgical_safety_checks_bookingId_idx" ON "who_surgical_safety_checks"("bookingId");

-- CreateIndex
CREATE INDEX "who_surgical_safety_checks_createdAt_idx" ON "who_surgical_safety_checks"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "intra_op_records_bookingId_key" ON "intra_op_records"("bookingId");

-- CreateIndex
CREATE INDEX "surgical_implants_intraOpRecordId_idx" ON "surgical_implants"("intraOpRecordId");

-- CreateIndex
CREATE UNIQUE INDEX "surgical_specimens_specimenLabelCode_key" ON "surgical_specimens"("specimenLabelCode");

-- CreateIndex
CREATE INDEX "surgical_specimens_intraOpRecordId_idx" ON "surgical_specimens"("intraOpRecordId");

-- CreateIndex
CREATE UNIQUE INDEX "pacu_recovery_records_bookingId_key" ON "pacu_recovery_records"("bookingId");

-- CreateIndex
CREATE INDEX "pacu_recovery_records_clinicianId_idx" ON "pacu_recovery_records"("clinicianId");

-- CreateIndex
CREATE INDEX "pacu_recovery_records_patientId_idx" ON "pacu_recovery_records"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "cssd_sterilization_cycles_cycleNumber_key" ON "cssd_sterilization_cycles"("cycleNumber");

-- CreateIndex
CREATE INDEX "cssd_sterilization_cycles_officerId_idx" ON "cssd_sterilization_cycles"("officerId");

-- CreateIndex
CREATE UNIQUE INDEX "icu_beds_bedCode_key" ON "icu_beds"("bedCode");

-- CreateIndex
CREATE INDEX "icu_beds_status_idx" ON "icu_beds"("status");

-- CreateIndex
CREATE UNIQUE INDEX "icu_admissions_admissionCode_key" ON "icu_admissions"("admissionCode");

-- CreateIndex
CREATE INDEX "icu_admissions_admittingStaffId_idx" ON "icu_admissions"("admittingStaffId");

-- CreateIndex
CREATE INDEX "icu_admissions_bedId_idx" ON "icu_admissions"("bedId");

-- CreateIndex
CREATE INDEX "icu_admissions_patientId_idx" ON "icu_admissions"("patientId");

-- CreateIndex
CREATE INDEX "icu_admissions_status_idx" ON "icu_admissions"("status");

-- CreateIndex
CREATE INDEX "icu_admissions_patientId_status_idx" ON "icu_admissions"("patientId", "status");

-- CreateIndex
CREATE INDEX "icu_care_plan_goals_admissionId_idx" ON "icu_care_plan_goals"("admissionId");

-- CreateIndex
CREATE INDEX "icu_care_plan_goals_status_idx" ON "icu_care_plan_goals"("status");

-- CreateIndex
CREATE INDEX "icu_equipment_assignments_admissionId_idx" ON "icu_equipment_assignments"("admissionId");

-- CreateIndex
CREATE INDEX "icu_equipment_assignments_status_idx" ON "icu_equipment_assignments"("status");

-- CreateIndex
CREATE INDEX "icu_physiological_observations_admissionId_idx" ON "icu_physiological_observations"("admissionId");

-- CreateIndex
CREATE INDEX "icu_physiological_observations_observerId_idx" ON "icu_physiological_observations"("observerId");

-- CreateIndex
CREATE INDEX "icu_physiological_observations_patientId_idx" ON "icu_physiological_observations"("patientId");

-- CreateIndex
CREATE INDEX "icu_ventilator_settings_admissionId_idx" ON "icu_ventilator_settings"("admissionId");

-- CreateIndex
CREATE INDEX "icu_infusion_therapies_admissionId_idx" ON "icu_infusion_therapies"("admissionId");

-- CreateIndex
CREATE INDEX "icu_infusion_therapies_patientId_idx" ON "icu_infusion_therapies"("patientId");

-- CreateIndex
CREATE INDEX "icu_dialysis_life_supports_admissionId_idx" ON "icu_dialysis_life_supports"("admissionId");

-- CreateIndex
CREATE INDEX "icu_dialysis_life_supports_patientId_idx" ON "icu_dialysis_life_supports"("patientId");

-- CreateIndex
CREATE INDEX "icu_dialysis_life_supports_status_idx" ON "icu_dialysis_life_supports"("status");

-- CreateIndex
CREATE INDEX "icu_dialysis_life_supports_patientId_status_idx" ON "icu_dialysis_life_supports"("patientId", "status");

-- CreateIndex
CREATE INDEX "icu_neurological_observations_admissionId_idx" ON "icu_neurological_observations"("admissionId");

-- CreateIndex
CREATE INDEX "icu_neurological_observations_clinicianId_idx" ON "icu_neurological_observations"("clinicianId");

-- CreateIndex
CREATE INDEX "icu_neurological_observations_patientId_idx" ON "icu_neurological_observations"("patientId");

-- CreateIndex
CREATE INDEX "icu_early_warning_alerts_admissionId_idx" ON "icu_early_warning_alerts"("admissionId");

-- CreateIndex
CREATE INDEX "icu_early_warning_alerts_patientId_idx" ON "icu_early_warning_alerts"("patientId");

-- CreateIndex
CREATE INDEX "icu_early_warning_alerts_status_idx" ON "icu_early_warning_alerts"("status");

-- CreateIndex
CREATE INDEX "icu_early_warning_alerts_patientId_status_idx" ON "icu_early_warning_alerts"("patientId", "status");

-- CreateIndex
CREATE INDEX "icu_progress_notes_admissionId_idx" ON "icu_progress_notes"("admissionId");

-- CreateIndex
CREATE INDEX "icu_infection_prevention_checks_admissionId_idx" ON "icu_infection_prevention_checks"("admissionId");

-- CreateIndex
CREATE INDEX "icu_clinical_pathway_compliance_admissionId_idx" ON "icu_clinical_pathway_compliance"("admissionId");

-- CreateIndex
CREATE INDEX "icu_discharge_handovers_admissionId_idx" ON "icu_discharge_handovers"("admissionId");

-- CreateIndex
CREATE INDEX "icu_discharge_handovers_clinicianId_idx" ON "icu_discharge_handovers"("clinicianId");

-- CreateIndex
CREATE INDEX "icu_discharge_handovers_patientId_idx" ON "icu_discharge_handovers"("patientId");

-- CreateIndex
CREATE INDEX "icu_incident_records_admissionId_idx" ON "icu_incident_records"("admissionId");

-- CreateIndex
CREATE INDEX "icu_incident_records_patientId_idx" ON "icu_incident_records"("patientId");

-- CreateIndex
CREATE INDEX "icu_incident_records_reporterId_idx" ON "icu_incident_records"("reporterId");

-- CreateIndex
CREATE INDEX "icu_incident_records_status_idx" ON "icu_incident_records"("status");

-- CreateIndex
CREATE INDEX "icu_incident_records_patientId_status_idx" ON "icu_incident_records"("patientId", "status");

-- CreateIndex
CREATE INDEX "icu_staffing_shifts_clinicianId_idx" ON "icu_staffing_shifts"("clinicianId");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_arrivals_arrivalCode_key" ON "emergency_arrivals"("arrivalCode");

-- CreateIndex
CREATE INDEX "emergency_arrivals_bedId_idx" ON "emergency_arrivals"("bedId");

-- CreateIndex
CREATE INDEX "emergency_arrivals_patientId_idx" ON "emergency_arrivals"("patientId");

-- CreateIndex
CREATE INDEX "emergency_arrivals_status_idx" ON "emergency_arrivals"("status");

-- CreateIndex
CREATE INDEX "emergency_arrivals_patientId_status_idx" ON "emergency_arrivals"("patientId", "status");

-- CreateIndex
CREATE INDEX "ambulance_pre_arrivals_arrivalId_idx" ON "ambulance_pre_arrivals"("arrivalId");

-- CreateIndex
CREATE INDEX "emergency_triages_arrivalId_idx" ON "emergency_triages"("arrivalId");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_beds_bedCode_key" ON "emergency_beds"("bedCode");

-- CreateIndex
CREATE INDEX "emergency_beds_status_idx" ON "emergency_beds"("status");

-- CreateIndex
CREATE INDEX "emergency_resuscitations_arrivalId_idx" ON "emergency_resuscitations"("arrivalId");

-- CreateIndex
CREATE INDEX "emergency_trauma_teams_arrivalId_idx" ON "emergency_trauma_teams"("arrivalId");

-- CreateIndex
CREATE INDEX "emergency_trauma_teams_surgeonId_idx" ON "emergency_trauma_teams"("surgeonId");

-- CreateIndex
CREATE INDEX "emergency_trauma_teams_teamLeaderId_idx" ON "emergency_trauma_teams"("teamLeaderId");

-- CreateIndex
CREATE INDEX "emergency_procedures_arrivalId_idx" ON "emergency_procedures"("arrivalId");

-- CreateIndex
CREATE INDEX "emergency_procedures_clinicianId_idx" ON "emergency_procedures"("clinicianId");

-- CreateIndex
CREATE INDEX "emergency_observation_logs_arrivalId_idx" ON "emergency_observation_logs"("arrivalId");

-- CreateIndex
CREATE INDEX "emergency_observation_logs_nurseId_idx" ON "emergency_observation_logs"("nurseId");

-- CreateIndex
CREATE INDEX "emergency_discharge_handovers_arrivalId_idx" ON "emergency_discharge_handovers"("arrivalId");

-- CreateIndex
CREATE INDEX "emergency_incident_records_arrivalId_idx" ON "emergency_incident_records"("arrivalId");

-- CreateIndex
CREATE INDEX "emergency_incident_records_patientId_idx" ON "emergency_incident_records"("patientId");

-- CreateIndex
CREATE INDEX "emergency_incident_records_reporterId_idx" ON "emergency_incident_records"("reporterId");

-- CreateIndex
CREATE INDEX "emergency_incident_records_status_idx" ON "emergency_incident_records"("status");

-- CreateIndex
CREATE INDEX "emergency_incident_records_patientId_status_idx" ON "emergency_incident_records"("patientId", "status");

-- CreateIndex
CREATE INDEX "emergency_staffing_shifts_clinicianId_idx" ON "emergency_staffing_shifts"("clinicianId");

-- CreateIndex
CREATE UNIQUE INDEX "maternity_profiles_patientId_key" ON "maternity_profiles"("patientId");

-- CreateIndex
CREATE INDEX "maternity_profiles_createdAt_idx" ON "maternity_profiles"("createdAt");

-- CreateIndex
CREATE INDEX "maternity_profiles_updatedAt_idx" ON "maternity_profiles"("updatedAt");

-- CreateIndex
CREATE INDEX "maternity_profiles_patientId_createdAt_idx" ON "maternity_profiles"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "maternal_risk_assessments_assessorId_idx" ON "maternal_risk_assessments"("assessorId");

-- CreateIndex
CREATE INDEX "maternal_risk_assessments_maternityProfileId_idx" ON "maternal_risk_assessments"("maternityProfileId");

-- CreateIndex
CREATE INDEX "maternal_risk_assessments_createdAt_idx" ON "maternal_risk_assessments"("createdAt");

-- CreateIndex
CREATE INDEX "fetal_surveillance_maternityProfileId_idx" ON "fetal_surveillance"("maternityProfileId");

-- CreateIndex
CREATE INDEX "fetal_surveillance_createdAt_idx" ON "fetal_surveillance"("createdAt");

-- CreateIndex
CREATE INDEX "maternal_complications_maternityProfileId_idx" ON "maternal_complications"("maternityProfileId");

-- CreateIndex
CREATE INDEX "maternal_complications_createdAt_idx" ON "maternal_complications"("createdAt");

-- CreateIndex
CREATE INDEX "labour_monitoring_entries_labourRecordId_idx" ON "labour_monitoring_entries"("labourRecordId");

-- CreateIndex
CREATE UNIQUE INDEX "birth_notifications_neonatalRecordId_key" ON "birth_notifications"("neonatalRecordId");

-- CreateIndex
CREATE UNIQUE INDEX "birth_notifications_notificationRef_key" ON "birth_notifications"("notificationRef");

-- CreateIndex
CREATE INDEX "birth_notifications_status_idx" ON "birth_notifications"("status");

-- CreateIndex
CREATE INDEX "postnatal_visits_maternityProfileId_idx" ON "postnatal_visits"("maternityProfileId");

-- CreateIndex
CREATE INDEX "postnatal_visits_createdAt_idx" ON "postnatal_visits"("createdAt");

-- CreateIndex
CREATE INDEX "gynaecology_consultations_clinicianId_idx" ON "gynaecology_consultations"("clinicianId");

-- CreateIndex
CREATE INDEX "gynaecology_consultations_patientId_idx" ON "gynaecology_consultations"("patientId");

-- CreateIndex
CREATE INDEX "gynaecology_consultations_createdAt_idx" ON "gynaecology_consultations"("createdAt");

-- CreateIndex
CREATE INDEX "gynaecology_consultations_patientId_createdAt_idx" ON "gynaecology_consultations"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "gynaecology_procedures_patientId_idx" ON "gynaecology_procedures"("patientId");

-- CreateIndex
CREATE INDEX "gynaecology_procedures_status_idx" ON "gynaecology_procedures"("status");

-- CreateIndex
CREATE INDEX "gynaecology_procedures_createdAt_idx" ON "gynaecology_procedures"("createdAt");

-- CreateIndex
CREATE INDEX "gynaecology_procedures_patientId_status_idx" ON "gynaecology_procedures"("patientId", "status");

-- CreateIndex
CREATE INDEX "gynaecology_procedures_patientId_createdAt_idx" ON "gynaecology_procedures"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "cervical_cancer_screenings_patientId_idx" ON "cervical_cancer_screenings"("patientId");

-- CreateIndex
CREATE INDEX "cervical_cancer_screenings_createdAt_idx" ON "cervical_cancer_screenings"("createdAt");

-- CreateIndex
CREATE INDEX "cervical_cancer_screenings_patientId_createdAt_idx" ON "cervical_cancer_screenings"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "family_planning_enrollments_maternityProfileId_idx" ON "family_planning_enrollments"("maternityProfileId");

-- CreateIndex
CREATE INDEX "family_planning_enrollments_patientId_idx" ON "family_planning_enrollments"("patientId");

-- CreateIndex
CREATE INDEX "family_planning_enrollments_status_idx" ON "family_planning_enrollments"("status");

-- CreateIndex
CREATE INDEX "family_planning_enrollments_createdAt_idx" ON "family_planning_enrollments"("createdAt");

-- CreateIndex
CREATE INDEX "family_planning_enrollments_patientId_status_idx" ON "family_planning_enrollments"("patientId", "status");

-- CreateIndex
CREATE INDEX "family_planning_enrollments_patientId_createdAt_idx" ON "family_planning_enrollments"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "pmtct_follow_ups_maternityProfileId_idx" ON "pmtct_follow_ups"("maternityProfileId");

-- CreateIndex
CREATE INDEX "pmtct_follow_ups_createdAt_idx" ON "pmtct_follow_ups"("createdAt");

-- CreateIndex
CREATE INDEX "neonatal_care_entries_neonatalRecordId_idx" ON "neonatal_care_entries"("neonatalRecordId");

-- CreateIndex
CREATE INDEX "maternal_death_reviews_patientId_idx" ON "maternal_death_reviews"("patientId");

-- CreateIndex
CREATE INDEX "maternal_death_reviews_createdAt_idx" ON "maternal_death_reviews"("createdAt");

-- CreateIndex
CREATE INDEX "maternal_death_reviews_patientId_createdAt_idx" ON "maternal_death_reviews"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "fertility_assessments_patientId_idx" ON "fertility_assessments"("patientId");

-- CreateIndex
CREATE INDEX "fertility_assessments_createdAt_idx" ON "fertility_assessments"("createdAt");

-- CreateIndex
CREATE INDEX "fertility_assessments_patientId_createdAt_idx" ON "fertility_assessments"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "sync_queue_status_created_at_idx" ON "sync_queue"("status", "created_at");

-- CreateIndex
CREATE INDEX "sync_queue_status_idx" ON "sync_queue"("status");

-- CreateIndex
CREATE INDEX "sync_queue_created_at_idx" ON "sync_queue"("created_at");

-- CreateIndex
CREATE INDEX "attendance_records_staff_id_shift_date_idx" ON "attendance_records"("staff_id", "shift_date");

-- CreateIndex
CREATE INDEX "attendance_records_sync_status_idx" ON "attendance_records"("sync_status");

-- CreateIndex
CREATE INDEX "attendance_records_capture_mode_idx" ON "attendance_records"("capture_mode");

-- CreateIndex
CREATE INDEX "attendance_records_created_at_idx" ON "attendance_records"("created_at");

-- CreateIndex
CREATE INDEX "attendance_records_updated_at_idx" ON "attendance_records"("updated_at");

-- CreateIndex
CREATE INDEX "system_events_event_type_created_at_idx" ON "system_events"("event_type", "created_at");

-- CreateIndex
CREATE INDEX "system_events_created_at_idx" ON "system_events"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "banks_name_key" ON "banks"("name");

-- CreateIndex
CREATE UNIQUE INDEX "banks_code_key" ON "banks"("code");

-- CreateIndex
CREATE INDEX "banks_created_at_idx" ON "banks"("created_at");

-- CreateIndex
CREATE INDEX "banks_updated_at_idx" ON "banks"("updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacyWarehouse_code_key" ON "PharmacyWarehouse"("code");

-- CreateIndex
CREATE INDEX "PharmacyWarehouse_status_idx" ON "PharmacyWarehouse"("status");

-- CreateIndex
CREATE INDEX "PharmacyWarehouse_createdAt_idx" ON "PharmacyWarehouse"("createdAt");

-- CreateIndex
CREATE INDEX "PharmacyWarehouse_updatedAt_idx" ON "PharmacyWarehouse"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacyIoTDevice_deviceId_key" ON "PharmacyIoTDevice"("deviceId");

-- CreateIndex
CREATE INDEX "PharmacyIoTDevice_warehouseId_idx" ON "PharmacyIoTDevice"("warehouseId");

-- CreateIndex
CREATE INDEX "PharmacyIoTDevice_createdAt_idx" ON "PharmacyIoTDevice"("createdAt");

-- CreateIndex
CREATE INDEX "PharmacyIoTDevice_updatedAt_idx" ON "PharmacyIoTDevice"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacyRequisition_requisitionNo_key" ON "PharmacyRequisition"("requisitionNo");

-- CreateIndex
CREATE INDEX "PharmacyRequisition_requesterId_idx" ON "PharmacyRequisition"("requesterId");

-- CreateIndex
CREATE INDEX "PharmacyRequisition_status_idx" ON "PharmacyRequisition"("status");

-- CreateIndex
CREATE INDEX "PharmacyRequisition_createdAt_idx" ON "PharmacyRequisition"("createdAt");

-- CreateIndex
CREATE INDEX "PharmacyRequisition_updatedAt_idx" ON "PharmacyRequisition"("updatedAt");

-- CreateIndex
CREATE INDEX "PharmacyRequisition_priority_idx" ON "PharmacyRequisition"("priority");

-- CreateIndex
CREATE INDEX "PharmacyRequisition_department_status_idx" ON "PharmacyRequisition"("department", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacyTransfer_transferNo_key" ON "PharmacyTransfer"("transferNo");

-- CreateIndex
CREATE INDEX "PharmacyTransfer_destinationId_idx" ON "PharmacyTransfer"("destinationId");

-- CreateIndex
CREATE INDEX "PharmacyTransfer_medicationId_idx" ON "PharmacyTransfer"("medicationId");

-- CreateIndex
CREATE INDEX "PharmacyTransfer_sourceId_idx" ON "PharmacyTransfer"("sourceId");

-- CreateIndex
CREATE INDEX "PharmacyTransfer_status_idx" ON "PharmacyTransfer"("status");

-- CreateIndex
CREATE INDEX "PharmacyTransfer_createdAt_idx" ON "PharmacyTransfer"("createdAt");

-- CreateIndex
CREATE INDEX "PharmacyTransfer_updatedAt_idx" ON "PharmacyTransfer"("updatedAt");

-- CreateIndex
CREATE INDEX "PharmacyColdChainLog_batchId_idx" ON "PharmacyColdChainLog"("batchId");

-- CreateIndex
CREATE INDEX "PharmacyColdChainLog_status_idx" ON "PharmacyColdChainLog"("status");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacySCMRisk_riskId_key" ON "PharmacySCMRisk"("riskId");

-- CreateIndex
CREATE INDEX "PharmacySCMRisk_status_idx" ON "PharmacySCMRisk"("status");

-- CreateIndex
CREATE INDEX "PharmacySCMRisk_createdAt_idx" ON "PharmacySCMRisk"("createdAt");

-- CreateIndex
CREATE INDEX "PharmacySCMRisk_updatedAt_idx" ON "PharmacySCMRisk"("updatedAt");

-- CreateIndex
CREATE INDEX "PharmacySCMRisk_category_idx" ON "PharmacySCMRisk"("category");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacyFraudAlert_alertId_key" ON "PharmacyFraudAlert"("alertId");

-- CreateIndex
CREATE INDEX "PharmacyFraudAlert_status_idx" ON "PharmacyFraudAlert"("status");

-- CreateIndex
CREATE INDEX "PharmacyFraudAlert_createdAt_idx" ON "PharmacyFraudAlert"("createdAt");

-- CreateIndex
CREATE INDEX "PharmacyFraudAlert_updatedAt_idx" ON "PharmacyFraudAlert"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "hospital_config_moduleKey_key" ON "hospital_config"("moduleKey");

-- CreateIndex
CREATE INDEX "hospital_config_isActive_idx" ON "hospital_config"("isActive");

-- CreateIndex
CREATE INDEX "hospital_config_updatedAt_idx" ON "hospital_config"("updatedAt");

-- CreateIndex
CREATE INDEX "terminology_concepts_system_code_idx" ON "terminology_concepts"("system", "code");

-- CreateIndex
CREATE INDEX "terminology_concepts_system_idx" ON "terminology_concepts"("system");

-- CreateIndex
CREATE INDEX "terminology_concepts_code_idx" ON "terminology_concepts"("code");

-- CreateIndex
CREATE INDEX "terminology_concepts_display_idx" ON "terminology_concepts"("display");

-- CreateIndex
CREATE INDEX "terminology_concepts_category_idx" ON "terminology_concepts"("category");

-- CreateIndex
CREATE INDEX "terminology_concepts_system_category_idx" ON "terminology_concepts"("system", "category");

-- CreateIndex
CREATE INDEX "terminology_concepts_system_isActive_idx" ON "terminology_concepts"("system", "isActive");

-- CreateIndex
CREATE INDEX "terminology_concepts_isActive_idx" ON "terminology_concepts"("isActive");

-- CreateIndex
CREATE INDEX "terminology_concepts_createdAt_idx" ON "terminology_concepts"("createdAt");

-- CreateIndex
CREATE INDEX "terminology_concepts_updatedAt_idx" ON "terminology_concepts"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "terminology_concepts_system_code_key" ON "terminology_concepts"("system", "code");

-- CreateIndex
CREATE INDEX "code_mappings_conceptId_idx" ON "code_mappings"("conceptId");

-- CreateIndex
CREATE INDEX "code_mappings_localItemType_localItemId_idx" ON "code_mappings"("localItemType", "localItemId");

-- CreateIndex
CREATE INDEX "code_mappings_createdAt_idx" ON "code_mappings"("createdAt");

-- CreateIndex
CREATE INDEX "ai_chat_conversations_userId_idx" ON "ai_chat_conversations"("userId");

-- CreateIndex
CREATE INDEX "ai_chat_conversations_userId_isActive_idx" ON "ai_chat_conversations"("userId", "isActive");

-- CreateIndex
CREATE INDEX "ai_chat_conversations_isActive_idx" ON "ai_chat_conversations"("isActive");

-- CreateIndex
CREATE INDEX "ai_chat_conversations_createdAt_idx" ON "ai_chat_conversations"("createdAt");

-- CreateIndex
CREATE INDEX "ai_chat_conversations_updatedAt_idx" ON "ai_chat_conversations"("updatedAt");

-- CreateIndex
CREATE INDEX "ai_chat_turns_conversationId_idx" ON "ai_chat_turns"("conversationId");

-- CreateIndex
CREATE INDEX "ai_chat_turns_createdAt_idx" ON "ai_chat_turns"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "system_config_key_key" ON "system_config"("key");

-- CreateIndex
CREATE INDEX "system_config_createdAt_idx" ON "system_config"("createdAt");

-- CreateIndex
CREATE INDEX "system_config_updatedAt_idx" ON "system_config"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "dental_encounters_encounterNumber_key" ON "dental_encounters"("encounterNumber");

-- CreateIndex
CREATE INDEX "dental_encounters_patientId_idx" ON "dental_encounters"("patientId");

-- CreateIndex
CREATE INDEX "dental_encounters_status_idx" ON "dental_encounters"("status");

-- CreateIndex
CREATE INDEX "dental_encounters_createdAt_idx" ON "dental_encounters"("createdAt");

-- CreateIndex
CREATE INDEX "dental_encounters_updatedAt_idx" ON "dental_encounters"("updatedAt");

-- CreateIndex
CREATE INDEX "dental_encounters_patientId_status_idx" ON "dental_encounters"("patientId", "status");

-- CreateIndex
CREATE INDEX "dental_encounters_patientId_createdAt_idx" ON "dental_encounters"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "dental_encounters_visitId_status_idx" ON "dental_encounters"("visitId", "status");

-- CreateIndex
CREATE INDEX "dental_tooth_findings_dentalEncounterId_idx" ON "dental_tooth_findings"("dentalEncounterId");

-- CreateIndex
CREATE INDEX "dental_tooth_findings_status_idx" ON "dental_tooth_findings"("status");

-- CreateIndex
CREATE INDEX "dental_tooth_findings_createdAt_idx" ON "dental_tooth_findings"("createdAt");

-- CreateIndex
CREATE INDEX "dental_tooth_findings_updatedAt_idx" ON "dental_tooth_findings"("updatedAt");

-- CreateIndex
CREATE INDEX "dental_perio_measurements_dentalEncounterId_idx" ON "dental_perio_measurements"("dentalEncounterId");

-- CreateIndex
CREATE INDEX "dental_perio_measurements_createdAt_idx" ON "dental_perio_measurements"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "dental_lab_orders_orderNumber_key" ON "dental_lab_orders"("orderNumber");

-- CreateIndex
CREATE INDEX "dental_lab_orders_dentalEncounterId_idx" ON "dental_lab_orders"("dentalEncounterId");

-- CreateIndex
CREATE INDEX "dental_lab_orders_status_idx" ON "dental_lab_orders"("status");

-- CreateIndex
CREATE INDEX "dental_lab_orders_createdAt_idx" ON "dental_lab_orders"("createdAt");

-- CreateIndex
CREATE INDEX "dental_lab_orders_updatedAt_idx" ON "dental_lab_orders"("updatedAt");

-- CreateIndex
CREATE INDEX "dental_lab_orders_patientId_status_idx" ON "dental_lab_orders"("patientId", "status");

-- CreateIndex
CREATE INDEX "dental_lab_orders_patientId_createdAt_idx" ON "dental_lab_orders"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "dental_treatment_plan_items_dentalEncounterId_idx" ON "dental_treatment_plan_items"("dentalEncounterId");

-- CreateIndex
CREATE INDEX "dental_treatment_plan_items_status_idx" ON "dental_treatment_plan_items"("status");

-- CreateIndex
CREATE INDEX "dental_treatment_plan_items_createdAt_idx" ON "dental_treatment_plan_items"("createdAt");

-- CreateIndex
CREATE INDEX "dental_treatment_plan_items_updatedAt_idx" ON "dental_treatment_plan_items"("updatedAt");

-- CreateIndex
CREATE INDEX "dental_treatment_plan_items_patientId_status_idx" ON "dental_treatment_plan_items"("patientId", "status");

-- CreateIndex
CREATE INDEX "dental_treatment_plan_items_patientId_createdAt_idx" ON "dental_treatment_plan_items"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "dental_consents_consentNumber_key" ON "dental_consents"("consentNumber");

-- CreateIndex
CREATE INDEX "dental_consents_patientId_idx" ON "dental_consents"("patientId");

-- CreateIndex
CREATE INDEX "dental_consents_dentalEncounterId_idx" ON "dental_consents"("dentalEncounterId");

-- CreateIndex
CREATE INDEX "dental_consents_consentType_idx" ON "dental_consents"("consentType");

-- CreateIndex
CREATE INDEX "dental_consents_status_idx" ON "dental_consents"("status");

-- CreateIndex
CREATE INDEX "dental_consents_createdAt_idx" ON "dental_consents"("createdAt");

-- CreateIndex
CREATE INDEX "dental_consents_patientId_status_idx" ON "dental_consents"("patientId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "eye_encounters_encounterNumber_key" ON "eye_encounters"("encounterNumber");

-- CreateIndex
CREATE INDEX "eye_encounters_patientId_idx" ON "eye_encounters"("patientId");

-- CreateIndex
CREATE INDEX "eye_encounters_status_idx" ON "eye_encounters"("status");

-- CreateIndex
CREATE INDEX "eye_encounters_createdAt_idx" ON "eye_encounters"("createdAt");

-- CreateIndex
CREATE INDEX "eye_encounters_updatedAt_idx" ON "eye_encounters"("updatedAt");

-- CreateIndex
CREATE INDEX "eye_encounters_patientId_status_idx" ON "eye_encounters"("patientId", "status");

-- CreateIndex
CREATE INDEX "eye_encounters_patientId_createdAt_idx" ON "eye_encounters"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "eye_encounters_visitId_status_idx" ON "eye_encounters"("visitId", "status");

-- CreateIndex
CREATE INDEX "eye_refraction_exams_eyeEncounterId_idx" ON "eye_refraction_exams"("eyeEncounterId");

-- CreateIndex
CREATE INDEX "eye_refraction_exams_createdAt_idx" ON "eye_refraction_exams"("createdAt");

-- CreateIndex
CREATE INDEX "eye_iop_measurements_eyeEncounterId_idx" ON "eye_iop_measurements"("eyeEncounterId");

-- CreateIndex
CREATE INDEX "eye_iop_measurements_patientId_idx" ON "eye_iop_measurements"("patientId");

-- CreateIndex
CREATE INDEX "eye_iop_measurements_createdAt_idx" ON "eye_iop_measurements"("createdAt");

-- CreateIndex
CREATE INDEX "eye_iop_measurements_patientId_createdAt_idx" ON "eye_iop_measurements"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "eye_anatomical_drawings_eyeEncounterId_idx" ON "eye_anatomical_drawings"("eyeEncounterId");

-- CreateIndex
CREATE INDEX "eye_anatomical_drawings_createdAt_idx" ON "eye_anatomical_drawings"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "eye_optical_prescriptions_rxNumber_key" ON "eye_optical_prescriptions"("rxNumber");

-- CreateIndex
CREATE INDEX "eye_optical_prescriptions_eyeEncounterId_idx" ON "eye_optical_prescriptions"("eyeEncounterId");

-- CreateIndex
CREATE INDEX "eye_optical_prescriptions_status_idx" ON "eye_optical_prescriptions"("status");

-- CreateIndex
CREATE INDEX "eye_optical_prescriptions_createdAt_idx" ON "eye_optical_prescriptions"("createdAt");

-- CreateIndex
CREATE INDEX "eye_optical_prescriptions_updatedAt_idx" ON "eye_optical_prescriptions"("updatedAt");

-- CreateIndex
CREATE INDEX "eye_optical_prescriptions_patientId_status_idx" ON "eye_optical_prescriptions"("patientId", "status");

-- CreateIndex
CREATE INDEX "eye_optical_prescriptions_patientId_createdAt_idx" ON "eye_optical_prescriptions"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "eye_telemetry_scans_scanNumber_key" ON "eye_telemetry_scans"("scanNumber");

-- CreateIndex
CREATE INDEX "eye_telemetry_scans_eyeEncounterId_idx" ON "eye_telemetry_scans"("eyeEncounterId");

-- CreateIndex
CREATE INDEX "eye_telemetry_scans_patientId_modality_idx" ON "eye_telemetry_scans"("patientId", "modality");

-- CreateIndex
CREATE INDEX "eye_telemetry_scans_patientId_createdAt_idx" ON "eye_telemetry_scans"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "nmrs_patient_mappings_patient_id_key" ON "nmrs_patient_mappings"("patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "nmrs_patient_mappings_openmrs_uuid_key" ON "nmrs_patient_mappings"("openmrs_uuid");

-- CreateIndex
CREATE UNIQUE INDEX "nmrs_patient_mappings_pepfar_id_key" ON "nmrs_patient_mappings"("pepfar_id");

-- CreateIndex
CREATE INDEX "nmrs_patient_mappings_pepfar_id_idx" ON "nmrs_patient_mappings"("pepfar_id");

-- CreateIndex
CREATE INDEX "nmrs_patient_mappings_sync_status_idx" ON "nmrs_patient_mappings"("sync_status");

-- CreateIndex
CREATE UNIQUE INDEX "nmrs_form_schemas_form_code_key" ON "nmrs_form_schemas"("form_code");

-- CreateIndex
CREATE UNIQUE INDEX "nmrs_encounter_records_encounter_number_key" ON "nmrs_encounter_records"("encounter_number");

-- CreateIndex
CREATE INDEX "nmrs_encounter_records_patient_id_encounter_date_idx" ON "nmrs_encounter_records"("patient_id", "encounter_date");

-- CreateIndex
CREATE INDEX "nmrs_encounter_records_sync_status_idx" ON "nmrs_encounter_records"("sync_status");

-- CreateIndex
CREATE UNIQUE INDEX "nmrs_concept_maps_local_concept_key_key" ON "nmrs_concept_maps"("local_concept_key");

-- CreateIndex
CREATE INDEX "nmrs_sync_queues_status_created_at_idx" ON "nmrs_sync_queues"("status", "created_at");

-- CreateIndex
CREATE INDEX "nmrs_sync_queues_entity_type_entity_id_idx" ON "nmrs_sync_queues"("entity_type", "entity_id");

-- CreateIndex
CREATE UNIQUE INDEX "dhis2_data_element_mappings_indicator_key_key" ON "dhis2_data_element_mappings"("indicator_key");

-- CreateIndex
CREATE INDEX "dhis2_submissions_period_idx" ON "dhis2_submissions"("period");

-- CreateIndex
CREATE INDEX "dhis2_submissions_status_created_at_idx" ON "dhis2_submissions"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "federal_health_facilities_unique_id_key" ON "federal_health_facilities"("unique_id");

-- CreateIndex
CREATE INDEX "federal_health_facilities_state_name_idx" ON "federal_health_facilities"("state_name");

-- CreateIndex
CREATE INDEX "federal_health_facilities_lga_name_idx" ON "federal_health_facilities"("lga_name");

-- CreateIndex
CREATE INDEX "federal_health_facilities_ward_name_idx" ON "federal_health_facilities"("ward_name");

-- CreateIndex
CREATE INDEX "federal_health_facilities_facility_name_idx" ON "federal_health_facilities"("facility_name");

-- CreateIndex
CREATE INDEX "federal_health_facilities_state_name_lga_name_ward_name_idx" ON "federal_health_facilities"("state_name", "lga_name", "ward_name");

-- CreateIndex
CREATE INDEX "federal_health_facilities_is_selected_hospital_idx" ON "federal_health_facilities"("is_selected_hospital");

-- CreateIndex
CREATE INDEX "dms_documents_category_idx" ON "dms_documents"("category");

-- CreateIndex
CREATE INDEX "dms_documents_department_idx" ON "dms_documents"("department");

-- CreateIndex
CREATE INDEX "dms_documents_status_idx" ON "dms_documents"("status");

-- CreateIndex
CREATE INDEX "dms_documents_is_legal_hold_idx" ON "dms_documents"("is_legal_hold");

-- CreateIndex
CREATE INDEX "dms_documents_created_at_idx" ON "dms_documents"("created_at");

-- CreateIndex
CREATE INDEX "dms_digital_forms_department_idx" ON "dms_digital_forms"("department");

-- CreateIndex
CREATE INDEX "dms_digital_forms_status_idx" ON "dms_digital_forms"("status");

-- CreateIndex
CREATE INDEX "dms_form_submissions_form_id_idx" ON "dms_form_submissions"("form_id");

-- CreateIndex
CREATE INDEX "dms_form_submissions_created_at_idx" ON "dms_form_submissions"("created_at");

-- CreateIndex
CREATE INDEX "dms_workflows_doc_id_idx" ON "dms_workflows"("doc_id");

-- CreateIndex
CREATE INDEX "dms_workflows_status_idx" ON "dms_workflows"("status");

-- CreateIndex
CREATE INDEX "dms_signatures_doc_id_idx" ON "dms_signatures"("doc_id");

-- CreateIndex
CREATE INDEX "dms_signatures_hash_idx" ON "dms_signatures"("hash");

-- CreateIndex
CREATE INDEX "security_devices_trust_status_idx" ON "security_devices"("trust_status");

-- CreateIndex
CREATE INDEX "security_devices_type_idx" ON "security_devices"("type");

-- CreateIndex
CREATE INDEX "security_incidents_severity_idx" ON "security_incidents"("severity");

-- CreateIndex
CREATE INDEX "security_incidents_status_idx" ON "security_incidents"("status");

-- CreateIndex
CREATE INDEX "security_incidents_created_at_idx" ON "security_incidents"("created_at");

-- CreateIndex
CREATE INDEX "access_certifications_status_idx" ON "access_certifications"("status");

-- CreateIndex
CREATE INDEX "access_certifications_department_idx" ON "access_certifications"("department");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_familyAccountId_fkey" FOREIGN KEY ("familyAccountId") REFERENCES "family_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_identifiers" ADD CONSTRAINT "patient_identifiers_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monnify_virtual_accounts" ADD CONSTRAINT "monnify_virtual_accounts_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monnify_wallet_transactions" ADD CONSTRAINT "monnify_wallet_transactions_virtualAccountId_fkey" FOREIGN KEY ("virtualAccountId") REFERENCES "monnify_virtual_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_telecoms" ADD CONSTRAINT "patient_telecoms_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_addresses" ADD CONSTRAINT "patient_addresses_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff" ADD CONSTRAINT "staff_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encounters" ADD CONSTRAINT "encounters_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encounters" ADD CONSTRAINT "encounters_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encounters" ADD CONSTRAINT "encounters_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encounters" ADD CONSTRAINT "encounters_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "observations" ADD CONSTRAINT "observations_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "observations" ADD CONSTRAINT "observations_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conditions" ADD CONSTRAINT "conditions_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conditions" ADD CONSTRAINT "conditions_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_requests" ADD CONSTRAINT "medication_requests_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_requests" ADD CONSTRAINT "medication_requests_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_role_mappings" ADD CONSTRAINT "user_role_mappings_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_role_mappings" ADD CONSTRAINT "user_role_mappings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_departments" ADD CONSTRAINT "user_departments_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_departments" ADD CONSTRAINT "user_departments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department_histories" ADD CONSTRAINT "department_histories_newDepartmentId_fkey" FOREIGN KEY ("newDepartmentId") REFERENCES "departments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department_histories" ADD CONSTRAINT "department_histories_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_histories" ADD CONSTRAINT "password_histories_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "break_glass_logs" ADD CONSTRAINT "break_glass_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "break_glass_logs" ADD CONSTRAINT "break_glass_logs_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_consents" ADD CONSTRAINT "patient_consents_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_consents" ADD CONSTRAINT "patient_consents_witness_staff_id_fkey" FOREIGN KEY ("witness_staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_card_reprints" ADD CONSTRAINT "patient_card_reprints_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_consultationServiceId_fkey" FOREIGN KEY ("consultationServiceId") REFERENCES "consultation_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_steps" ADD CONSTRAINT "workflow_steps_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "workflow_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_workflow_states" ADD CONSTRAINT "visit_workflow_states_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurance_benefit_catalog" ADD CONSTRAINT "insurance_benefit_catalog_planId_fkey" FOREIGN KEY ("planId") REFERENCES "insurance_benefit_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beds" ADD CONSTRAINT "beds_wardId_fkey" FOREIGN KEY ("wardId") REFERENCES "wards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "beds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_transfers" ADD CONSTRAINT "ward_transfers_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_transfers" ADD CONSTRAINT "ward_transfers_fromWardId_fkey" FOREIGN KEY ("fromWardId") REFERENCES "wards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_transfers" ADD CONSTRAINT "ward_transfers_toWardId_fkey" FOREIGN KEY ("toWardId") REFERENCES "wards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_nurse_roster" ADD CONSTRAINT "ward_nurse_roster_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ward_nurse_roster" ADD CONSTRAINT "ward_nurse_roster_wardId_fkey" FOREIGN KEY ("wardId") REFERENCES "wards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurance_benefit_plans" ADD CONSTRAINT "insurance_benefit_plans_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "insurance_providers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_insurance_policies" ADD CONSTRAINT "patient_insurance_policies_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_insurance_policies" ADD CONSTRAINT "patient_insurance_policies_planId_fkey" FOREIGN KEY ("planId") REFERENCES "insurance_benefit_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_insurance_policies" ADD CONSTRAINT "patient_insurance_policies_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "insurance_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claims" ADD CONSTRAINT "claims_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "patient_insurance_policies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_histories" ADD CONSTRAINT "medical_histories_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergies" ADD CONSTRAINT "allergies_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_alerts" ADD CONSTRAINT "clinical_alerts_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_notes" ADD CONSTRAINT "consultation_notes_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_notes" ADD CONSTRAINT "consultation_notes_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_note_amendments" ADD CONSTRAINT "consultation_note_amendments_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "consultation_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_attachments" ADD CONSTRAINT "clinical_attachments_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_calendar_blocks" ADD CONSTRAINT "provider_calendar_blocks_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_queues" ADD CONSTRAINT "patient_queues_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_queues" ADD CONSTRAINT "patient_queues_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_feedbacks" ADD CONSTRAINT "patient_feedbacks_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_accounts" ADD CONSTRAINT "portal_accounts_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nurse_assignments" ADD CONSTRAINT "nurse_assignments_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nurse_assignments" ADD CONSTRAINT "nurse_assignments_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nurse_shifts" ADD CONSTRAINT "nurse_shifts_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_handovers" ADD CONSTRAINT "shift_handovers_incomingNurseId_fkey" FOREIGN KEY ("incomingNurseId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_handovers" ADD CONSTRAINT "shift_handovers_outgoingNurseId_fkey" FOREIGN KEY ("outgoingNurseId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_handovers" ADD CONSTRAINT "shift_handovers_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nursing_tasks" ADD CONSTRAINT "nursing_tasks_assignedNurseId_fkey" FOREIGN KEY ("assignedNurseId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nursing_tasks" ADD CONSTRAINT "nursing_tasks_completedNurseId_fkey" FOREIGN KEY ("completedNurseId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nursing_tasks" ADD CONSTRAINT "nursing_tasks_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "triage_records" ADD CONSTRAINT "triage_records_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "triage_records" ADD CONSTRAINT "triage_records_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nursing_care_plans" ADD CONSTRAINT "nursing_care_plans_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nursing_care_plans" ADD CONSTRAINT "nursing_care_plans_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nursing_interventions" ADD CONSTRAINT "nursing_interventions_carePlanId_fkey" FOREIGN KEY ("carePlanId") REFERENCES "nursing_care_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nursing_interventions" ADD CONSTRAINT "nursing_interventions_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nursing_interventions" ADD CONSTRAINT "nursing_interventions_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emar_records" ADD CONSTRAINT "emar_records_administeredById_fkey" FOREIGN KEY ("administeredById") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emar_records" ADD CONSTRAINT "emar_records_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pregnancy_records" ADD CONSTRAINT "pregnancy_records_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "antenatal_visits" ADD CONSTRAINT "antenatal_visits_pregnancyId_fkey" FOREIGN KEY ("pregnancyId") REFERENCES "pregnancy_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "labour_records" ADD CONSTRAINT "labour_records_pregnancyId_fkey" FOREIGN KEY ("pregnancyId") REFERENCES "pregnancy_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_records" ADD CONSTRAINT "delivery_records_birthAttendantId_fkey" FOREIGN KEY ("birthAttendantId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_records" ADD CONSTRAINT "delivery_records_pregnancyId_fkey" FOREIGN KEY ("pregnancyId") REFERENCES "pregnancy_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "neonatal_records" ADD CONSTRAINT "neonatal_records_deliveryRecordId_fkey" FOREIGN KEY ("deliveryRecordId") REFERENCES "delivery_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "neonatal_records" ADD CONSTRAINT "neonatal_records_motherId_fkey" FOREIGN KEY ("motherId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_discussions" ADD CONSTRAINT "clinical_discussions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_discussions" ADD CONSTRAINT "clinical_discussions_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_discussion_comments" ADD CONSTRAINT "clinical_discussion_comments_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_discussion_comments" ADD CONSTRAINT "clinical_discussion_comments_discussionId_fkey" FOREIGN KEY ("discussionId") REFERENCES "clinical_discussions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "telemedicine_sessions" ADD CONSTRAINT "telemedicine_sessions_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "telemedicine_sessions" ADD CONSTRAINT "telemedicine_sessions_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_messages" ADD CONSTRAINT "clinical_messages_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_messages" ADD CONSTRAINT "clinical_messages_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_messages" ADD CONSTRAINT "clinical_messages_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_order_items" ADD CONSTRAINT "lab_order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "lab_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_order_items" ADD CONSTRAINT "lab_order_items_testId_fkey" FOREIGN KEY ("testId") REFERENCES "lab_test_catalog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_order_items" ADD CONSTRAINT "lab_order_items_worksheetId_fkey" FOREIGN KEY ("worksheetId") REFERENCES "lab_worksheets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_specimens" ADD CONSTRAINT "lab_specimens_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "lab_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_worksheets" ADD CONSTRAINT "lab_worksheets_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "lab_order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_validatedById_fkey" FOREIGN KEY ("validatedById") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_worksheetId_fkey" FOREIGN KEY ("worksheetId") REFERENCES "lab_worksheets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_inventory_transactions" ADD CONSTRAINT "lab_inventory_transactions_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "lab_inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_critical_alerts" ADD CONSTRAINT "lab_critical_alerts_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "lab_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_critical_alerts" ADD CONSTRAINT "lab_critical_alerts_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "lab_results"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_stock_batches" ADD CONSTRAINT "pharmacy_stock_batches_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "pharmacy_inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_stock_batches" ADD CONSTRAINT "pharmacy_stock_batches_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "pharmacy_suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_stock_batches" ADD CONSTRAINT "pharmacy_stock_batches_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "PharmacyWarehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_prescriptions" ADD CONSTRAINT "pharmacy_prescriptions_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_prescriptions" ADD CONSTRAINT "pharmacy_prescriptions_prescribedById_fkey" FOREIGN KEY ("prescribedById") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_prescriptions" ADD CONSTRAINT "pharmacy_prescriptions_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_prescription_items" ADD CONSTRAINT "pharmacy_prescription_items_medicationId_fkey" FOREIGN KEY ("medicationId") REFERENCES "pharmacy_inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_prescription_items" ADD CONSTRAINT "pharmacy_prescription_items_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "pharmacy_prescriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_dispensing_records" ADD CONSTRAINT "pharmacy_dispensing_records_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "pharmacy_stock_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_dispensing_records" ADD CONSTRAINT "pharmacy_dispensing_records_dispensedById_fkey" FOREIGN KEY ("dispensedById") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_dispensing_records" ADD CONSTRAINT "pharmacy_dispensing_records_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "pharmacy_prescriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_dispensing_records" ADD CONSTRAINT "pharmacy_dispensing_records_prescriptionItemId_fkey" FOREIGN KEY ("prescriptionItemId") REFERENCES "pharmacy_prescription_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_controlled_substance_logs" ADD CONSTRAINT "pharmacy_controlled_substance_logs_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "pharmacy_inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_purchase_orders" ADD CONSTRAINT "pharmacy_purchase_orders_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "pharmacy_suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_purchase_order_items" ADD CONSTRAINT "pharmacy_purchase_order_items_medicationId_fkey" FOREIGN KEY ("medicationId") REFERENCES "pharmacy_inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_purchase_order_items" ADD CONSTRAINT "pharmacy_purchase_order_items_poId_fkey" FOREIGN KEY ("poId") REFERENCES "pharmacy_purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_grns" ADD CONSTRAINT "pharmacy_grns_poId_fkey" FOREIGN KEY ("poId") REFERENCES "pharmacy_purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_grn_items" ADD CONSTRAINT "pharmacy_grn_items_grnId_fkey" FOREIGN KEY ("grnId") REFERENCES "pharmacy_grns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_grn_items" ADD CONSTRAINT "pharmacy_grn_items_medicationId_fkey" FOREIGN KEY ("medicationId") REFERENCES "pharmacy_inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_stock_adjustments" ADD CONSTRAINT "pharmacy_stock_adjustments_authorizedById_fkey" FOREIGN KEY ("authorizedById") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_stock_adjustments" ADD CONSTRAINT "pharmacy_stock_adjustments_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "pharmacy_inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_stock_adjustments" ADD CONSTRAINT "pharmacy_stock_adjustments_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "PharmacyWarehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_ades" ADD CONSTRAINT "pharmacy_ades_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_clinical_interventions" ADD CONSTRAINT "pharmacy_clinical_interventions_pharmacistId_fkey" FOREIGN KEY ("pharmacistId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_clinical_interventions" ADD CONSTRAINT "pharmacy_clinical_interventions_prescriberId_fkey" FOREIGN KEY ("prescriberId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_clinical_interventions" ADD CONSTRAINT "pharmacy_clinical_interventions_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "pharmacy_prescriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_antimicrobial_records" ADD CONSTRAINT "pharmacy_antimicrobial_records_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "pharmacy_prescriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_orders" ADD CONSTRAINT "radiology_orders_catalogItemId_fkey" FOREIGN KEY ("catalogItemId") REFERENCES "radiology_imaging_catalog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_orders" ADD CONSTRAINT "radiology_orders_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_orders" ADD CONSTRAINT "radiology_orders_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_order_histories" ADD CONSTRAINT "radiology_order_histories_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "radiology_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_schedules" ADD CONSTRAINT "radiology_schedules_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "radiology_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_schedules" ADD CONSTRAINT "radiology_schedules_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_pacs_studies" ADD CONSTRAINT "radiology_pacs_studies_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "radiology_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_reports" ADD CONSTRAINT "radiology_reports_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "radiology_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_reports" ADD CONSTRAINT "radiology_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_reports" ADD CONSTRAINT "radiology_reports_verifierId_fkey" FOREIGN KEY ("verifierId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_equipment_qa" ADD CONSTRAINT "radiology_equipment_qa_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "radiology_equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_equipment_maintenance" ADD CONSTRAINT "radiology_equipment_maintenance_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "radiology_equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_incidents" ADD CONSTRAINT "radiology_incidents_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_incidents" ADD CONSTRAINT "radiology_incidents_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_donors" ADD CONSTRAINT "blood_donors_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_donations" ADD CONSTRAINT "blood_donations_donorId_fkey" FOREIGN KEY ("donorId") REFERENCES "blood_donors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_donations" ADD CONSTRAINT "blood_donations_phlebotomistId_fkey" FOREIGN KEY ("phlebotomistId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_components" ADD CONSTRAINT "blood_components_donationId_fkey" FOREIGN KEY ("donationId") REFERENCES "blood_donations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_components" ADD CONSTRAINT "blood_components_processedById_fkey" FOREIGN KEY ("processedById") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_test_results" ADD CONSTRAINT "blood_test_results_donationId_fkey" FOREIGN KEY ("donationId") REFERENCES "blood_donations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_transfusion_requests" ADD CONSTRAINT "blood_transfusion_requests_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_transfusion_requests" ADD CONSTRAINT "blood_transfusion_requests_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_compatibility_tests" ADD CONSTRAINT "blood_compatibility_tests_componentId_fkey" FOREIGN KEY ("componentId") REFERENCES "blood_components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_compatibility_tests" ADD CONSTRAINT "blood_compatibility_tests_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "blood_transfusion_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_compatibility_tests" ADD CONSTRAINT "blood_compatibility_tests_scientistId_fkey" FOREIGN KEY ("scientistId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_transfusion_records" ADD CONSTRAINT "blood_transfusion_records_administeredById_fkey" FOREIGN KEY ("administeredById") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_transfusion_records" ADD CONSTRAINT "blood_transfusion_records_componentId_fkey" FOREIGN KEY ("componentId") REFERENCES "blood_components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_transfusion_records" ADD CONSTRAINT "blood_transfusion_records_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_transfusion_records" ADD CONSTRAINT "blood_transfusion_records_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "blood_transfusion_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgical_requests" ADD CONSTRAINT "surgical_requests_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgical_requests" ADD CONSTRAINT "surgical_requests_surgeonId_fkey" FOREIGN KEY ("surgeonId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgical_bookings" ADD CONSTRAINT "surgical_bookings_anaesthetistId_fkey" FOREIGN KEY ("anaesthetistId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgical_bookings" ADD CONSTRAINT "surgical_bookings_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgical_bookings" ADD CONSTRAINT "surgical_bookings_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "surgical_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgical_bookings" ADD CONSTRAINT "surgical_bookings_surgeonId_fkey" FOREIGN KEY ("surgeonId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pre_op_assessments" ADD CONSTRAINT "pre_op_assessments_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "surgical_bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pre_op_assessments" ADD CONSTRAINT "pre_op_assessments_clinicianId_fkey" FOREIGN KEY ("clinicianId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pre_op_assessments" ADD CONSTRAINT "pre_op_assessments_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pre_anaesthetic_assessments" ADD CONSTRAINT "pre_anaesthetic_assessments_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "surgical_bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pre_anaesthetic_assessments" ADD CONSTRAINT "pre_anaesthetic_assessments_clinicianId_fkey" FOREIGN KEY ("clinicianId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgical_consents" ADD CONSTRAINT "surgical_consents_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "surgical_bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgical_consents" ADD CONSTRAINT "surgical_consents_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "who_surgical_safety_checks" ADD CONSTRAINT "who_surgical_safety_checks_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "surgical_bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intra_op_records" ADD CONSTRAINT "intra_op_records_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "surgical_bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgical_implants" ADD CONSTRAINT "surgical_implants_intraOpRecordId_fkey" FOREIGN KEY ("intraOpRecordId") REFERENCES "intra_op_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgical_specimens" ADD CONSTRAINT "surgical_specimens_intraOpRecordId_fkey" FOREIGN KEY ("intraOpRecordId") REFERENCES "intra_op_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pacu_recovery_records" ADD CONSTRAINT "pacu_recovery_records_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "surgical_bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pacu_recovery_records" ADD CONSTRAINT "pacu_recovery_records_clinicianId_fkey" FOREIGN KEY ("clinicianId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pacu_recovery_records" ADD CONSTRAINT "pacu_recovery_records_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cssd_sterilization_cycles" ADD CONSTRAINT "cssd_sterilization_cycles_officerId_fkey" FOREIGN KEY ("officerId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_admissions" ADD CONSTRAINT "icu_admissions_admittingStaffId_fkey" FOREIGN KEY ("admittingStaffId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_admissions" ADD CONSTRAINT "icu_admissions_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "icu_beds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_admissions" ADD CONSTRAINT "icu_admissions_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_care_plan_goals" ADD CONSTRAINT "icu_care_plan_goals_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_equipment_assignments" ADD CONSTRAINT "icu_equipment_assignments_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_physiological_observations" ADD CONSTRAINT "icu_physiological_observations_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_physiological_observations" ADD CONSTRAINT "icu_physiological_observations_observerId_fkey" FOREIGN KEY ("observerId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_physiological_observations" ADD CONSTRAINT "icu_physiological_observations_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_ventilator_settings" ADD CONSTRAINT "icu_ventilator_settings_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_infusion_therapies" ADD CONSTRAINT "icu_infusion_therapies_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_infusion_therapies" ADD CONSTRAINT "icu_infusion_therapies_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_dialysis_life_supports" ADD CONSTRAINT "icu_dialysis_life_supports_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_dialysis_life_supports" ADD CONSTRAINT "icu_dialysis_life_supports_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_neurological_observations" ADD CONSTRAINT "icu_neurological_observations_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_neurological_observations" ADD CONSTRAINT "icu_neurological_observations_clinicianId_fkey" FOREIGN KEY ("clinicianId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_neurological_observations" ADD CONSTRAINT "icu_neurological_observations_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_early_warning_alerts" ADD CONSTRAINT "icu_early_warning_alerts_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_early_warning_alerts" ADD CONSTRAINT "icu_early_warning_alerts_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_progress_notes" ADD CONSTRAINT "icu_progress_notes_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_infection_prevention_checks" ADD CONSTRAINT "icu_infection_prevention_checks_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_clinical_pathway_compliance" ADD CONSTRAINT "icu_clinical_pathway_compliance_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_discharge_handovers" ADD CONSTRAINT "icu_discharge_handovers_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_discharge_handovers" ADD CONSTRAINT "icu_discharge_handovers_clinicianId_fkey" FOREIGN KEY ("clinicianId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_discharge_handovers" ADD CONSTRAINT "icu_discharge_handovers_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_incident_records" ADD CONSTRAINT "icu_incident_records_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_incident_records" ADD CONSTRAINT "icu_incident_records_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_incident_records" ADD CONSTRAINT "icu_incident_records_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icu_staffing_shifts" ADD CONSTRAINT "icu_staffing_shifts_clinicianId_fkey" FOREIGN KEY ("clinicianId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_arrivals" ADD CONSTRAINT "emergency_arrivals_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "emergency_beds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_arrivals" ADD CONSTRAINT "emergency_arrivals_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ambulance_pre_arrivals" ADD CONSTRAINT "ambulance_pre_arrivals_arrivalId_fkey" FOREIGN KEY ("arrivalId") REFERENCES "emergency_arrivals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_triages" ADD CONSTRAINT "emergency_triages_arrivalId_fkey" FOREIGN KEY ("arrivalId") REFERENCES "emergency_arrivals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_resuscitations" ADD CONSTRAINT "emergency_resuscitations_arrivalId_fkey" FOREIGN KEY ("arrivalId") REFERENCES "emergency_arrivals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_trauma_teams" ADD CONSTRAINT "emergency_trauma_teams_arrivalId_fkey" FOREIGN KEY ("arrivalId") REFERENCES "emergency_arrivals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_trauma_teams" ADD CONSTRAINT "emergency_trauma_teams_surgeonId_fkey" FOREIGN KEY ("surgeonId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_trauma_teams" ADD CONSTRAINT "emergency_trauma_teams_teamLeaderId_fkey" FOREIGN KEY ("teamLeaderId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_procedures" ADD CONSTRAINT "emergency_procedures_arrivalId_fkey" FOREIGN KEY ("arrivalId") REFERENCES "emergency_arrivals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_procedures" ADD CONSTRAINT "emergency_procedures_clinicianId_fkey" FOREIGN KEY ("clinicianId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_observation_logs" ADD CONSTRAINT "emergency_observation_logs_arrivalId_fkey" FOREIGN KEY ("arrivalId") REFERENCES "emergency_arrivals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_observation_logs" ADD CONSTRAINT "emergency_observation_logs_nurseId_fkey" FOREIGN KEY ("nurseId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_discharge_handovers" ADD CONSTRAINT "emergency_discharge_handovers_arrivalId_fkey" FOREIGN KEY ("arrivalId") REFERENCES "emergency_arrivals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_incident_records" ADD CONSTRAINT "emergency_incident_records_arrivalId_fkey" FOREIGN KEY ("arrivalId") REFERENCES "emergency_arrivals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_incident_records" ADD CONSTRAINT "emergency_incident_records_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_incident_records" ADD CONSTRAINT "emergency_incident_records_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_staffing_shifts" ADD CONSTRAINT "emergency_staffing_shifts_clinicianId_fkey" FOREIGN KEY ("clinicianId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maternity_profiles" ADD CONSTRAINT "maternity_profiles_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maternal_risk_assessments" ADD CONSTRAINT "maternal_risk_assessments_assessorId_fkey" FOREIGN KEY ("assessorId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maternal_risk_assessments" ADD CONSTRAINT "maternal_risk_assessments_maternityProfileId_fkey" FOREIGN KEY ("maternityProfileId") REFERENCES "maternity_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fetal_surveillance" ADD CONSTRAINT "fetal_surveillance_maternityProfileId_fkey" FOREIGN KEY ("maternityProfileId") REFERENCES "maternity_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maternal_complications" ADD CONSTRAINT "maternal_complications_maternityProfileId_fkey" FOREIGN KEY ("maternityProfileId") REFERENCES "maternity_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "labour_monitoring_entries" ADD CONSTRAINT "labour_monitoring_entries_labourRecordId_fkey" FOREIGN KEY ("labourRecordId") REFERENCES "labour_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "birth_notifications" ADD CONSTRAINT "birth_notifications_neonatalRecordId_fkey" FOREIGN KEY ("neonatalRecordId") REFERENCES "neonatal_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "postnatal_visits" ADD CONSTRAINT "postnatal_visits_maternityProfileId_fkey" FOREIGN KEY ("maternityProfileId") REFERENCES "maternity_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gynaecology_consultations" ADD CONSTRAINT "gynaecology_consultations_clinicianId_fkey" FOREIGN KEY ("clinicianId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gynaecology_consultations" ADD CONSTRAINT "gynaecology_consultations_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gynaecology_procedures" ADD CONSTRAINT "gynaecology_procedures_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cervical_cancer_screenings" ADD CONSTRAINT "cervical_cancer_screenings_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_planning_enrollments" ADD CONSTRAINT "family_planning_enrollments_maternityProfileId_fkey" FOREIGN KEY ("maternityProfileId") REFERENCES "maternity_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_planning_enrollments" ADD CONSTRAINT "family_planning_enrollments_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pmtct_follow_ups" ADD CONSTRAINT "pmtct_follow_ups_maternityProfileId_fkey" FOREIGN KEY ("maternityProfileId") REFERENCES "maternity_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "neonatal_care_entries" ADD CONSTRAINT "neonatal_care_entries_neonatalRecordId_fkey" FOREIGN KEY ("neonatalRecordId") REFERENCES "neonatal_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maternal_death_reviews" ADD CONSTRAINT "maternal_death_reviews_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fertility_assessments" ADD CONSTRAINT "fertility_assessments_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyIoTDevice" ADD CONSTRAINT "PharmacyIoTDevice_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "PharmacyWarehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyRequisition" ADD CONSTRAINT "PharmacyRequisition_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyTransfer" ADD CONSTRAINT "PharmacyTransfer_destinationId_fkey" FOREIGN KEY ("destinationId") REFERENCES "PharmacyWarehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyTransfer" ADD CONSTRAINT "PharmacyTransfer_medicationId_fkey" FOREIGN KEY ("medicationId") REFERENCES "pharmacy_inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyTransfer" ADD CONSTRAINT "PharmacyTransfer_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "PharmacyWarehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyColdChainLog" ADD CONSTRAINT "PharmacyColdChainLog_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "pharmacy_stock_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "code_mappings" ADD CONSTRAINT "code_mappings_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "terminology_concepts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_chat_conversations" ADD CONSTRAINT "ai_chat_conversations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_chat_turns" ADD CONSTRAINT "ai_chat_turns_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "ai_chat_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dental_encounters" ADD CONSTRAINT "dental_encounters_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dental_tooth_findings" ADD CONSTRAINT "dental_tooth_findings_dentalEncounterId_fkey" FOREIGN KEY ("dentalEncounterId") REFERENCES "dental_encounters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dental_perio_measurements" ADD CONSTRAINT "dental_perio_measurements_dentalEncounterId_fkey" FOREIGN KEY ("dentalEncounterId") REFERENCES "dental_encounters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dental_lab_orders" ADD CONSTRAINT "dental_lab_orders_dentalEncounterId_fkey" FOREIGN KEY ("dentalEncounterId") REFERENCES "dental_encounters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dental_treatment_plan_items" ADD CONSTRAINT "dental_treatment_plan_items_dentalEncounterId_fkey" FOREIGN KEY ("dentalEncounterId") REFERENCES "dental_encounters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dental_consents" ADD CONSTRAINT "dental_consents_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dental_consents" ADD CONSTRAINT "dental_consents_dentalEncounterId_fkey" FOREIGN KEY ("dentalEncounterId") REFERENCES "dental_encounters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eye_encounters" ADD CONSTRAINT "eye_encounters_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eye_refraction_exams" ADD CONSTRAINT "eye_refraction_exams_eyeEncounterId_fkey" FOREIGN KEY ("eyeEncounterId") REFERENCES "eye_encounters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eye_iop_measurements" ADD CONSTRAINT "eye_iop_measurements_eyeEncounterId_fkey" FOREIGN KEY ("eyeEncounterId") REFERENCES "eye_encounters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eye_anatomical_drawings" ADD CONSTRAINT "eye_anatomical_drawings_eyeEncounterId_fkey" FOREIGN KEY ("eyeEncounterId") REFERENCES "eye_encounters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eye_optical_prescriptions" ADD CONSTRAINT "eye_optical_prescriptions_eyeEncounterId_fkey" FOREIGN KEY ("eyeEncounterId") REFERENCES "eye_encounters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eye_telemetry_scans" ADD CONSTRAINT "eye_telemetry_scans_eyeEncounterId_fkey" FOREIGN KEY ("eyeEncounterId") REFERENCES "eye_encounters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nmrs_patient_mappings" ADD CONSTRAINT "nmrs_patient_mappings_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nmrs_encounter_records" ADD CONSTRAINT "nmrs_encounter_records_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nmrs_encounter_records" ADD CONSTRAINT "nmrs_encounter_records_form_schema_id_fkey" FOREIGN KEY ("form_schema_id") REFERENCES "nmrs_form_schemas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dms_form_submissions" ADD CONSTRAINT "dms_form_submissions_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "dms_digital_forms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dms_workflows" ADD CONSTRAINT "dms_workflows_doc_id_fkey" FOREIGN KEY ("doc_id") REFERENCES "dms_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dms_signatures" ADD CONSTRAINT "dms_signatures_doc_id_fkey" FOREIGN KEY ("doc_id") REFERENCES "dms_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

