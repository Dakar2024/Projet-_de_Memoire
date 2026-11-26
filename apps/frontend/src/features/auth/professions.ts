import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'
import type { Profession } from '@/shared/api/contracts'

export const PROFESSION_LABELS: Record<Profession, MessageDescriptor> = {
  medical_biologist: msg`Biologiste médical (laboratoire de génétique, d'hématologie)`,
  clinical_geneticist: msg`Généticien clinique / médecin généticien`,
  bioinformatician: msg`Bio-informaticien`,
  genetic_counselor: msg`Conseiller en génétique`,
  researcher: msg`Chercheur en génétique ou en santé publique`,
  oncology_hematology_pediatrics: msg`Oncologue, hématologue ou pédiatre`,
  student_teacher: msg`Étudiant ou enseignant (médecine, pharmacie, biologie, bio-informatique)`,
  lab_intern_technician: msg`Interne ou technicien de laboratoire`,
  other: msg`Autre`,
}
