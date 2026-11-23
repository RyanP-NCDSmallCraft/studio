
// src/actions/registrations.ts
'use server';

import { collection, getDocs, Timestamp, doc, DocumentReference, addDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Registration, Owner, ProofOfOwnershipDoc, User, EngineDetail } from '@/types';
import {
  normalizeEnum,
  propulsionTypeMap,
  hullMaterialMap,
  craftUseMap,
  fuelTypeMap,
  vesselTypeMap,
} from '@/lib/enum-normalization';

// Helper function to safely convert a Firestore Timestamp, JS Date, or Firestore-like object to a JS Date object.
// Returns undefined if input is null/undefined or cannot be converted.
const ensureSerializableDate = (dateValue: any): Date | undefined => {
  if (!dateValue) return undefined;
  if (dateValue instanceof Timestamp) {
    return dateValue.toDate();
  }
  if (dateValue instanceof Date) {
    return dateValue; // Already a JS Date
  }
  if (typeof dateValue === 'object' && dateValue !== null && typeof dateValue.seconds === 'number' && typeof dateValue.nanoseconds === 'number') {
    try {
      return new Timestamp(dateValue.seconds, dateValue.nanoseconds).toDate();
    } catch (e) {
      console.warn('Failed to convert object to Timestamp then to Date:', dateValue, e);
      return undefined;
    }
  }
  if (typeof dateValue === 'string') {
    const parsedDate = new Date(dateValue);
    if (!isNaN(parsedDate.getTime())) {
      return parsedDate;
    }
  }
  if (typeof dateValue === 'number') {
      const parsedDate = new Date(dateValue);
      if (!isNaN(parsedDate.getTime())) {
          return parsedDate;
      }
  }
  console.warn(`Could not convert field to a serializable Date:`, dateValue);
  return undefined;
};


export async function getRegistrations(): Promise<Registration[]> {
  try {
    const registrationsCol = collection(db, "registrations");
    const registrationSnapshot = await getDocs(registrationsCol);

    const registrations = registrationSnapshot.docs.map(docSnapshot => {
      const data = docSnapshot.data();

      const mapOwner = (ownerData: any): Owner => ({
        ownerId: ownerData.ownerId || '',
        role: ownerData.role || 'Primary',
        ownerType: ownerData.ownerType || 'Private',
        surname: ownerData.surname || '',
        firstName: ownerData.firstName || '',
        dob: ensureSerializableDate(ownerData.dob),
        sex: ownerData.sex || 'Male',
        phone: ownerData.phone || '',
        fax: ownerData.fax,
        email: ownerData.email,
        postalAddress: ownerData.postalAddress || '',
        townDistrict: ownerData.townDistrict || '',
        llg: ownerData.llg || '',
        wardVillage: ownerData.wardVillage || '',
        companyName: ownerData.companyName,
        companyRegNo: ownerData.companyRegNo,
        companyAddress: ownerData.companyAddress,
      });

      const mapProofDoc = (docData: any): ProofOfOwnershipDoc => ({
        docId: docData.docId || '',
        description: docData.description || '',
        fileName: docData.fileName || '',
        fileUrl: docData.fileUrl || '',
        uploadedAt: ensureSerializableDate(docData.uploadedAt) || new Date(),
      });

      const mapEngineDetail = (engineData: any): EngineDetail => ({
        engineId: engineData.engineId || crypto.randomUUID(),
        make: engineData.make,
        horsepower: engineData.horsepower,
        serialNumber: engineData.serialNumber,
      });

      return {
        registrationId: docSnapshot.id,
        scaRegoNo: data.scaRegoNo,
        interimRegoNo: data.interimRegoNo,
        registrationType: data.registrationType || 'New',
        previousScaRegoNo: data.previousScaRegoNo,
        status: data.status || 'Draft',
        submittedAt: ensureSerializableDate(data.submittedAt),
        approvedAt: ensureSerializableDate(data.approvedAt),
        effectiveDate: ensureSerializableDate(data.effectiveDate),
        expiryDate: ensureSerializableDate(data.expiryDate),
        paymentMethod: data.paymentMethod,
        paymentReceiptNumber: data.paymentReceiptNumber,
        bankStampRef: data.bankStampRef,
        paymentAmount: data.paymentAmount,
        paymentDate: ensureSerializableDate(data.paymentDate),
        safetyCertNumber: data.safetyCertNumber,
        safetyEquipIssued: data.safetyEquipIssued || false,
        safetyEquipReceiptNumber: data.safetyEquipReceiptNumber,
        owners: Array.isArray(data.owners) ? data.owners.map(mapOwner) : [],
        proofOfOwnershipDocs: Array.isArray(data.proofOfOwnershipDocs) ? data.proofOfOwnershipDocs.map(mapProofDoc) : [],
        craftMake: data.craftMake || "",
        craftModel: data.craftModel || "",
        craftYear: data.craftYear || new Date().getFullYear(),
        craftColor: data.craftColor || "",
        hullIdNumber: data.hullIdNumber || "",
        craftLength: data.craftLength || 0,
        lengthUnits: data.lengthUnits || 'm',
        passengerCapacity: data.passengerCapacity,
        distinguishingFeatures: data.distinguishingFeatures,
        craftImageUrl: data.craftImageUrl,
        engines: Array.isArray(data.engines) ? data.engines.map(mapEngineDetail) : [],
        propulsionType: (normalizeEnum(data.propulsionType, propulsionTypeMap, 'Outboard') as Registration['propulsionType']),
        propulsionOtherDesc: data.propulsionOtherDesc,
        hullMaterial: (normalizeEnum(data.hullMaterial, hullMaterialMap, 'Fiberglass') as Registration['hullMaterial']),
        hullMaterialOtherDesc: data.hullMaterialOtherDesc,
        craftUse: (normalizeEnum(data.craftUse, craftUseMap, 'Pleasure') as Registration['craftUse']),
        craftUseOtherDesc: data.craftUseOtherDesc,
        fuelType: (normalizeEnum(data.fuelType, fuelTypeMap, 'Petrol') as Registration['fuelType']),
        fuelTypeOtherDesc: data.fuelTypeOtherDesc,
        vesselType: (normalizeEnum(data.vesselType, vesselTypeMap, 'OpenBoat') as Registration['vesselType']),
        vesselTypeOtherDesc: data.vesselTypeOtherDesc,
        certificateGeneratedAt: ensureSerializableDate(data.certificateGeneratedAt),
        certificateFileName: data.certificateFileName,
        certificateFileUrl: data.certificateFileUrl,
        lastUpdatedByRef: (data.lastUpdatedByRef instanceof DocumentReference) ? data.lastUpdatedByRef.id : data.lastUpdatedByRef,
        lastUpdatedAt: ensureSerializableDate(data.lastUpdatedAt),
        createdByRef: (data.createdByRef instanceof DocumentReference) ? data.createdByRef.id : data.createdByRef,
        createdAt: ensureSerializableDate(data.createdAt),
      } as Registration;
    });
    return registrations;
  } catch (error: any) {
    const originalErrorMessage = error.message || "Unknown Firebase error";
    const originalErrorCode = error.code || "N/A";
    console.error(
      `Error fetching registrations in Server Action. Original Error Code: ${originalErrorCode}, Message: ${originalErrorMessage}`,
      error
    );
    throw new Error(
      `Failed to fetch registrations from server. Original error: [${originalErrorCode}] ${originalErrorMessage}`
    );
  }
}


export interface RegistrationImportData {
  scaRegoNo?: string;
  effectiveDate?: string; // Expect YYYY-MM-DD string
  expiryDate?: string;    // Expect YYYY-MM-DD string
  status?: string;        // "Draft" | "Submitted" | "PendingReview" | "Approved" | "Active" | "Expired" etc.
  registrationType: "New" | "Renewal";
  previousScaRegoNo?: string;
  craftMake: string;
  craftModel: string;
  craftYear: string; // Expect string from CSV, convert to number
  craftColor: string;
  hullIdNumber: string;
  craftLength: string; // Expect string from CSV, convert to number
  lengthUnits: "m" | "ft";
  passengerCapacity?: string; // Expect string from CSV, convert to number
  distinguishingFeatures?: string;
  propulsionType: "Inboard" | "Outboard" | "Both" | "Sail" | "Other";
  propulsionOtherDesc?: string;
  hullMaterial: "Wood" | "Fiberglass" | "Metal" | "Inflatable" | "Other";
  hullMaterialOtherDesc?: string;
  craftUse: "Pleasure" | "Passenger" | "Fishing" | "Cargo" | "Mixed Use" | "Other";
  craftUseOtherDesc?: string;
  fuelType: "Electric" | "Petrol" | "Diesel" | "Other";
  fuelTypeOtherDesc?: string;
  vesselType: "OpenBoat" | "CabinCruiser" | "Sailboat" | "PWC" | "Other";
  vesselTypeOtherDesc?: string;
  engine1_make?: string;
  engine1_horsepower?: string; // Expect string from CSV, convert to number
  engine1_serialNumber?: string;
  engine2_make?: string;
  engine2_horsepower?: string; // Expect string from CSV, convert to number
  engine2_serialNumber?: string;
  
  // Owner 1 fields
  owner1_role: "Primary" | "CoOwner";
  owner1_ownerType?: "Private" | "Company";
  owner1_surname?: string;
  owner1_firstName?: string;
  owner1_dob?: string; // Expect YYYY-MM-DD string
  owner1_sex?: "Male" | "Female" | "Other";
  owner1_companyName?: string;
  owner1_companyRegNo?: string;
  owner1_companyAddress?: string;
  owner1_phone: string;
  owner1_email?: string;
  owner1_postalAddress: string;
  owner1_townDistrict: string;
  owner1_llg: string;
  owner1_wardVillage: string;

  // Owner 2 fields
  owner2_role?: "CoOwner";
  owner2_ownerType?: "Private" | "Company";
  owner2_surname?: string;
  owner2_firstName?: string;
  owner2_dob?: string; // Expect YYYY-MM-DD string
  owner2_sex?: "Male" | "Female" | "Other";
  owner2_companyName?: string;
  owner2_companyRegNo?: string;
  owner2_companyAddress?: string;
  owner2_phone?: string;
  owner2_email?: string;
  owner2_postalAddress?: string;
  owner2_townDistrict?: string;
  owner2_llg?: string;
  owner2_wardVillage?: string;
}

const parseDateString = (dateStr: string | undefined): Date | null => {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  return d;
};

const parseHorsepower = (hpStr: string | undefined): number | undefined => {
  if (!hpStr) return undefined;
  const parsed = parseInt(hpStr, 10);
  return isNaN(parsed) ? undefined : parsed;
};

/**
 * Recursively removes any keys with `undefined` values from an object or array.
 * Firestore `addDoc` / `setDoc` throws an error if any field in the document is `undefined`.
 */
function cleanUndefined<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) {
    return obj.map(cleanUndefined) as unknown as T;
  }
  if (typeof obj === 'object' && !(obj instanceof Date) && !(obj instanceof Timestamp) && !(obj instanceof DocumentReference)) {
    const cleaned: any = {};
    for (const [key, value] of Object.entries(obj)) {
      if (value !== undefined) {
        cleaned[key] = cleanUndefined(value);
      }
    }
    return cleaned;
  }
  return obj;
}

export async function importRegistrations_serverAction(
  records: RegistrationImportData[],
  currentUserId: string // Assuming you pass this from a client component with auth
): Promise<{ success: boolean; message: string; details?: { successful: number; failed: number; errors: string[] } }> {
  if (!currentUserId) {
    return { success: false, message: "User not authenticated for import." };
  }
  if (!records || records.length === 0) {
    return { success: false, message: "No records provided for import." };
  }

  const createdByRef = doc(db, "users", currentUserId) as DocumentReference<User>;
  const registrationsCol = collection(db, "registrations");
  let successfulCount = 0;
  let failedCount = 0;
  const errorMessages: string[] = [];

  for (let i = 0; i < records.length; i++) {
    const record = records[i];
    
    // Skip empty / blank placeholder rows that have no craft, rego, or owner data
    const hasRego = (record.scaRegoNo && String(record.scaRegoNo).trim() !== '');
    const hasCraft = (record.craftMake && String(record.craftMake).trim() !== '') || (record.craftModel && String(record.craftModel).trim() !== '');
    const hasOwner = (record.owner1_surname && String(record.owner1_surname).trim() !== '') || (record.owner1_companyName && String(record.owner1_companyName).trim() !== '');
    if (!hasRego && !hasCraft && !hasOwner) {
      console.log(`importRegistrations_serverAction: Skipping empty row ${i + 2}`);
      continue;
    }

    try {
      const owners: Owner[] = [];
      
      // Determine Owner 1 Type (defaults to Private if not explicit, but Company if companyName is provided)
      const owner1Type = record.owner1_ownerType || (record.owner1_companyName ? "Company" : "Private");
      
      // Owner 1 (import whatever is present; missing values dealable before final submission)
      if (owner1Type === "Company") {
        owners.push({
          ownerId: crypto.randomUUID(),
          role: record.owner1_role || "Primary",
          ownerType: "Company",
          companyName: record.owner1_companyName || record.owner1_surname || "Unnamed Company",
          companyRegNo: record.owner1_companyRegNo || "",
          companyAddress: record.owner1_companyAddress || "",
          phone: record.owner1_phone || "",
          email: record.owner1_email || "",
          postalAddress: record.owner1_postalAddress || "",
          townDistrict: record.owner1_townDistrict || "",
          llg: record.owner1_llg || "",
          wardVillage: record.owner1_wardVillage || "",
        });
      } else {
        let dob: any = undefined;
        if (record.owner1_dob) {
          const dobDate = parseDateString(record.owner1_dob);
          if (dobDate) {
            dob = Timestamp.fromDate(dobDate);
          }
        }
        owners.push({
          ownerId: crypto.randomUUID(),
          role: record.owner1_role || "Primary",
          ownerType: "Private",
          surname: record.owner1_surname || record.owner1_companyName || "Unknown",
          firstName: record.owner1_firstName || "",
          ...(dob ? { dob } : {}),
          sex: record.owner1_sex || "Male",
          phone: record.owner1_phone || "",
          email: record.owner1_email || "",
          postalAddress: record.owner1_postalAddress || "",
          townDistrict: record.owner1_townDistrict || "",
          llg: record.owner1_llg || "",
          wardVillage: record.owner1_wardVillage || "",
        });
      }

      // Owner 2 (optional)
      const hasOwner2 = Boolean(
        record.owner2_companyName ||
        record.owner2_surname ||
        record.owner2_firstName ||
        record.owner2_phone ||
        record.owner2_email
      );

      if (hasOwner2) {
        const owner2Type = record.owner2_ownerType || (record.owner2_companyName ? "Company" : "Private");
        if (owner2Type === "Company") {
          owners.push({
            ownerId: crypto.randomUUID(),
            role: record.owner2_role || "CoOwner",
            ownerType: "Company",
            companyName: record.owner2_companyName || record.owner2_surname || "Unnamed Co-Owner Company",
            companyRegNo: record.owner2_companyRegNo || "",
            companyAddress: record.owner2_companyAddress || "",
            phone: record.owner2_phone || "",
            email: record.owner2_email || "",
            postalAddress: record.owner2_postalAddress || "",
            townDistrict: record.owner2_townDistrict || "",
            llg: record.owner2_llg || "",
            wardVillage: record.owner2_wardVillage || "",
          });
        } else {
          let dob: any = undefined;
          if (record.owner2_dob) {
            const dobDate = parseDateString(record.owner2_dob);
            if (dobDate) {
              dob = Timestamp.fromDate(dobDate);
            }
          }
          owners.push({
            ownerId: crypto.randomUUID(),
            role: record.owner2_role || "CoOwner",
            ownerType: "Private",
            surname: record.owner2_surname || record.owner2_companyName || "Unknown",
            firstName: record.owner2_firstName || "",
            ...(dob ? { dob } : {}),
            sex: record.owner2_sex || "Male",
            phone: record.owner2_phone || "",
            email: record.owner2_email || "",
            postalAddress: record.owner2_postalAddress || "",
            townDistrict: record.owner2_townDistrict || "",
            llg: record.owner2_llg || "",
            wardVillage: record.owner2_wardVillage || "",
          });
        }
      }
      
      const engines: EngineDetail[] = [];
      if (record.engine1_make || record.engine1_horsepower || record.engine1_serialNumber) {
        const hp = parseHorsepower(record.engine1_horsepower);
        engines.push({
          engineId: crypto.randomUUID(),
          make: record.engine1_make || "",
          ...(hp !== undefined ? { horsepower: hp } : {}),
          serialNumber: record.engine1_serialNumber || "",
        });
      }
      if (record.engine2_make || record.engine2_horsepower || record.engine2_serialNumber) {
        const hp = parseHorsepower(record.engine2_horsepower);
        engines.push({
          engineId: crypto.randomUUID(),
          make: record.engine2_make || "",
          ...(hp !== undefined ? { horsepower: hp } : {}),
          serialNumber: record.engine2_serialNumber || "",
        });
      }

      const parsedCapacity = record.passengerCapacity ? parseInt(record.passengerCapacity, 10) : NaN;
      const passengerCapacity = isNaN(parsedCapacity) ? undefined : parsedCapacity;

      let effectiveDateTimestamp: Timestamp | undefined = undefined;
      if (record.effectiveDate) {
        const d = parseDateString(record.effectiveDate);
        if (d) {
          effectiveDateTimestamp = Timestamp.fromDate(d);
        }
      }

      let expiryDateTimestamp: Timestamp | undefined = undefined;
      if (record.expiryDate) {
        const d = parseDateString(record.expiryDate);
        if (d) {
          expiryDateTimestamp = Timestamp.fromDate(d);
        }
      }

      const validStatuses = ["Draft", "Submitted", "PendingReview", "Approved", "Rejected", "Expired", "RequiresInfo", "Suspended", "Revoked"];
      let statusToUse: any = "Draft";
      if (record.status) {
        const normalized = record.status.trim();
        if (normalized.toLowerCase() === "active") {
          statusToUse = "Approved";
        } else {
          const match = validStatuses.find(s => s.toLowerCase() === normalized.toLowerCase());
          if (match) {
            statusToUse = match;
          }
        }
      } else if (effectiveDateTimestamp) {
        statusToUse = "Approved";
      }

      const rawDoc: any = {
        scaRegoNo: record.scaRegoNo || "",
        effectiveDate: effectiveDateTimestamp,
        expiryDate: expiryDateTimestamp,
        registrationType: record.registrationType || "New",
        previousScaRegoNo: record.previousScaRegoNo || "",
        status: statusToUse,
        owners,
        proofOfOwnershipDocs: [], // Not handled in this CSV import
        craftMake: record.craftMake || "",
        craftModel: record.craftModel || "",
        craftYear: record.craftYear ? (parseInt(record.craftYear, 10) || new Date().getFullYear()) : new Date().getFullYear(),
        craftColor: record.craftColor || "",
        hullIdNumber: record.hullIdNumber || "",
        craftLength: record.craftLength ? (parseFloat(record.craftLength) || 0) : 0,
        lengthUnits: record.lengthUnits || "m",
        passengerCapacity,
        distinguishingFeatures: record.distinguishingFeatures || "",
        engines,
        propulsionType: normalizeEnum(record.propulsionType as string, propulsionTypeMap, 'Outboard'),
        propulsionOtherDesc: record.propulsionOtherDesc || "",
        hullMaterial: normalizeEnum(record.hullMaterial as string, hullMaterialMap, 'Fiberglass'),
        hullMaterialOtherDesc: record.hullMaterialOtherDesc || "",
        craftUse: normalizeEnum(record.craftUse as string, craftUseMap, 'Pleasure'),
        craftUseOtherDesc: record.craftUseOtherDesc || "",
        fuelType: normalizeEnum(record.fuelType as string, fuelTypeMap, 'Petrol'),
        fuelTypeOtherDesc: record.fuelTypeOtherDesc || "",
        vesselType: normalizeEnum(record.vesselType as string, vesselTypeMap, 'OpenBoat'),
        vesselTypeOtherDesc: record.vesselTypeOtherDesc || "",
        createdAt: Timestamp.now(),
        createdByRef: createdByRef,
        lastUpdatedAt: Timestamp.now(),
        lastUpdatedByRef: createdByRef,
      };

      if (statusToUse === "Approved" && !effectiveDateTimestamp) {
        rawDoc.effectiveDate = Timestamp.now();
        if (!expiryDateTimestamp) {
          const oneYearLater = new Date();
          oneYearLater.setFullYear(oneYearLater.getFullYear() + 1);
          rawDoc.expiryDate = Timestamp.fromDate(oneYearLater);
        }
      }

      const registrationDoc = cleanUndefined(rawDoc);

      await addDoc(registrationsCol, registrationDoc);
      successfulCount++;
    } catch (error: any) {
      failedCount++;
      let errorMessage = `Row ${i + 2}: ${error.message || "Unknown error during import."}`;
      if (error.code === 'permission-denied') {
          errorMessage = `Row ${i + 2}: Firestore permission denied. Original: ${error.message}`;
      }
      errorMessages.push(errorMessage);
      console.error(`Error importing record at row ${i + 2}:`, error, record);
    }
  }

  const message = `Import complete. Successfully imported: ${successfulCount}. Failed: ${failedCount}.`;
  return {
    success: failedCount === 0,
    message,
    details: { successful: successfulCount, failed: failedCount, errors: errorMessages },
  };
}
    
