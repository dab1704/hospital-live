/** Ranks hospitals using whatever the crew has picked right now. */
import { findArea, findPatientType } from '../../shared/constants.js';
import { driveMinutes } from '../../shared/geo.js';
import { rankHospitals } from '../../shared/ranking.js';
import { state } from '../state.js';

export const currentPatient = () => findPatientType(state.patientKey);
export const currentArea = () => findArea(state.areaKey);

export function rankForCurrentPatient() {
  return {
    patient: currentPatient(),
    ...rankHospitals({
      hospitals: state.hospitals,
      patient: currentPatient(),
      pickup: currentArea(),
      night: state.night,
      trip: state.trip,
    }),
  };
}

export const etaMinutes = (hospital) => driveMinutes(currentArea(), hospital, { night: state.night });
