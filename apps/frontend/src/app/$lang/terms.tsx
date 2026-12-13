import { createFileRoute } from '@tanstack/react-router'
import { Trans, useLingui } from '@lingui/react/macro'
import { LegalPage } from '@/features/legal/components/LegalPage'
import { PUBLISHER } from '@/features/legal/publisher'
import { LocalizedLink } from '@/shared/components/LocalizedLink'

export const Route = createFileRoute('/$lang/terms')({
  head: () => ({ meta: [{ title: "Conditions d'utilisation · Genomica" }] }),
  component: TermsPage,
})

/** Terms of use: what the service is, what it is not, and the user's commitments (accepted at sign-up). */
function TermsPage() {
  const { t } = useLingui()
  const { name } = PUBLISHER
  return (
    <LegalPage title={<Trans>Conditions d'utilisation</Trans>} updated={t`12 décembre 2026`}>
      <section>
        <h2>
          <Trans>Le service</Trans>
        </h2>
        <p>
          <Trans>
            Genomica aide à consulter des bases publiques de génétique médicale (ClinVar, NCBI Gene, MedGen, HPO, RefSeq)
            pour un panel de gènes du cancer du sein et de la drépanocytose. L'assistant répond en citant les fiches
            d'origine ; l'explorateur analytique donne une vue d'ensemble des mêmes données. Les sources sont mises à jour
            chaque mois. Le service est édité par {name}, étudiant en Master 2 Intelligence Artificielle (Data
            Engineering), dans le cadre de son mémoire de Master.
          </Trans>
        </p>
      </section>

      <section>
        <h2>
          <Trans>Ce que le service n'est pas</Trans>
        </h2>
        <ul>
          <li>
            <Trans>
              <strong>Ni un diagnostic, ni un avis médical.</strong> Genomica restitue les classifications déposées dans
              les bases publiques ; l'interprétation clinique reste l'acte d'un biologiste ou d'un médecin.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Ni une source exhaustive.</strong> Seuls les gènes du panel et les données publiques de l'archive
              indiquée sont couverts. Quand l'information manque, l'assistant le dit plutôt que de compléter.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Ni infaillible.</strong> Les réponses sont contrôlées automatiquement avant l'affichage, mais elles
              peuvent contenir des erreurs : vérifiez toujours la fiche d'origine, dont le lien est donné.
            </Trans>
          </li>
        </ul>
      </section>

      <section>
        <h2>
          <Trans>Accès</Trans>
        </h2>
        <p>
          <Trans>
            L'accès est réservé aux professionnels et étudiants du domaine. Chaque demande est examinée par un
            administrateur, qui peut la refuser, suspendre un compte en cas d'usage contraire à ces conditions, ou fixer un
            nombre maximal de questions par jour. Vos identifiants sont personnels : ne les partagez pas.
          </Trans>
        </p>
      </section>

      <section>
        <h2>
          <Trans>Vos engagements</Trans>
        </h2>
        <ul>
          <li>
            <Trans>
              <strong>Ne saisir aucune donnée de patient</strong> ni aucune information permettant d'identifier une
              personne.
            </Trans>
          </li>
          <li>
            <Trans>Ne pas chercher à contourner les quotas, les contrôles ou la sécurité du service.</Trans>
          </li>
          <li>
            <Trans>Ne pas présenter une réponse de Genomica comme un résultat d'analyse ou un compte rendu médical.</Trans>
          </li>
        </ul>
      </section>

      <section>
        <h2>
          <Trans>Données et sources</Trans>
        </h2>
        <p>
          <Trans>
            Les données affichées proviennent des bases publiques du NCBI (ClinVar, NCBI Gene, MedGen, RefSeq) et de la
            Human Phenotype Ontology, selon leurs propres conditions. Le traitement de vos données personnelles est décrit
            dans la <LocalizedLink to="/privacy" className="text-foreground underline underline-offset-4">politique de
            confidentialité</LocalizedLink>.
          </Trans>
        </p>
      </section>

      <section>
        <h2>
          <Trans>Disponibilité et évolution</Trans>
        </h2>
        <p>
          <Trans>
            Le service est fourni gratuitement et sans garantie de disponibilité. Ces conditions peuvent évoluer ; la date
            de mise à jour figure en haut de la page. Le droit français s'applique.
          </Trans>
        </p>
      </section>
    </LegalPage>
  )
}
