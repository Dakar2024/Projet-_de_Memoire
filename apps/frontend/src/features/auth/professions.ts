import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'
import type { Profession } from '@/shared/api/contracts'

/** Same wording as the admin notification e-mail (backend `emails._PROFESSION_LABELS`). */
export const PROFESSION_LABELS: Record<Profession, MessageDescriptor> = {
  medical_biologist: msg`Biologiste médical (génétique, hématologie)`,
  clinical_geneticist: msg`Médecin généticien`,
  genetic_counselor: msg`Conseiller en génétique`,
  oncologist: msg`Oncologue`,
  hematologist: msg`Hématologue`,
  pediatrician: msg`Pédiatre`,
  bioinformatician: msg`Bio-informaticien`,
  researcher: msg`Chercheur`,
  lab_technician: msg`Technicien de laboratoire`,
  intern: msg`Interne (médecine, pharmacie)`,
  teacher: msg`Enseignant`,
  student: msg`Étudiant`,
  other: msg`Autre`,
}

/** Short names for tables and lists of the back office, where the full label does not fit. */
export const PROFESSION_SHORT_LABELS: Record<Profession, MessageDescriptor> = {
  ...PROFESSION_LABELS,
  medical_biologist: msg`Biologiste médical`,
  intern: msg`Interne`,
  other: msg`Autre fonction`,
}
