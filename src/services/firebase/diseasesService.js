import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebaseConfig';

const COLLECTION = 'diseases';
const diseasesRef = collection(db, COLLECTION);

// The model's output label and the admin-entered label must match exactly,
// so both sides go through this: "Leaf Spot", "leaf-spot", "leaf_spot" -> "leaf_spot".
export const normalizeLabel = (label) =>
  String(label || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

// Firestore rejects a write containing `undefined` ("Unsupported field
// value: undefined"), so every optional field falls back to an empty value
// instead of passing through whatever the form left unset.
const toList = (value) => (Array.isArray(value) ? value.filter((item) => String(item || '').trim()) : []);

const toPayload = (entry) => ({
  name: String(entry.name || '').trim(),
  classificationLabel: normalizeLabel(entry.classificationLabel),
  category: entry.category || '',
  severity: entry.severity || '',
  symptoms: toList(entry.symptoms),
  protocols: toList(entry.protocols), // treatment steps
  prevention: toList(entry.prevention),
  sampleTreatment: entry.sampleTreatment || '',
  updatedAt: serverTimestamp(),
});

// A nameless entry would vanish from subscribeToAllDiseases (orderBy('name')
// skips docs without the field), and an empty label can never match a scan.
function assertRequiredFields(payload) {
  if (!payload.name) throw new Error('Enter a disease name.');
  if (!payload.classificationLabel) throw new Error('Enter the classification label the model outputs.');
}

const fromDoc = (snapshot) => ({ id: snapshot.id, ...snapshot.data() });

export function subscribeToAllDiseases(onChange, onError) {
  const q = query(diseasesRef, orderBy('name'));
  return onSnapshot(
    q,
    (snapshot) => onChange(snapshot.docs.map(fromDoc)),
    (error) => {
      console.warn('[diseasesService] subscription failed:', error.message);
      onError?.(error);
    }
  );
}

// Two entries with the same label would make scan results ambiguous.
async function assertLabelIsUnique(label, ignoreId) {
  const snapshot = await getDocs(
    query(diseasesRef, where('classificationLabel', '==', label), limit(2))
  );
  const clash = snapshot.docs.find((d) => d.id !== ignoreId);
  if (clash) {
    throw new Error(`"${clash.data().name}" already uses the label "${label}".`);
  }
}

export async function addDisease(entry) {
  const payload = toPayload(entry);
  assertRequiredFields(payload);
  await assertLabelIsUnique(payload.classificationLabel);
  const ref = await addDoc(diseasesRef, { ...payload, createdAt: serverTimestamp() });
  return ref.id;
}

export async function updateDisease(id, entry) {
  const payload = toPayload(entry);
  assertRequiredFields(payload);
  await assertLabelIsUnique(payload.classificationLabel, id);
  await updateDoc(doc(db, COLLECTION, id), payload);
}

export function deleteDisease(id) {
  return deleteDoc(doc(db, COLLECTION, id));
}

// One-off lookup (e.g. when saving a scan record). Screens should prefer
// the DiseasesContext, which is already loaded and live.
export async function getDiseaseByLabel(label) {
  const snapshot = await getDocs(
    query(diseasesRef, where('classificationLabel', '==', normalizeLabel(label)), limit(1))
  );
  return snapshot.empty ? null : fromDoc(snapshot.docs[0]);
}