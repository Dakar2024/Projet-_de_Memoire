import { createFileRoute } from '@tanstack/react-router'
import { Trans, useLingui } from '@lingui/react/macro'
import { LegalPage } from '@/features/legal/components/LegalPage'
import { PUBLISHER } from '@/features/legal/publisher'

export const Route = createFileRoute('/$lang/privacy')({
  head: () => ({ meta: [{ title: 'Confidentialité · Genomica' }] }),
  component: PrivacyPage,
})

/** Privacy policy (GDPR art. 13): written from what the backend actually stores, not from a template. */
function PrivacyPage() {
  const { t } = useLingui()
  const { name, address, email, host } = PUBLISHER
  return (
    <LegalPage title={<Trans>Politique de confidentialité</Trans>} updated={t`12 décembre 2026`}>
      <section>
        <h2>
          <Trans>Qui traite vos données</Trans>
        </h2>
        <p>
          <Trans>
            Genomica est un projet réalisé dans le cadre d'un mémoire de Master 2 Intelligence Artificielle (Data
            Engineering). Le responsable du traitement est {name}, {address}. Pour toute question sur vos données :{' '}
            <a href={`mailto:${email}`} className="text-foreground underline underline-offset-4">
              {email}
            </a>.
          </Trans>
        </p>
      </section>

      <section>
        <h2>
          <Trans>Ce que nous ne collectons pas</Trans>
        </h2>
        <ul>
          <li>
            <Trans>
              <strong>Aucune donnée de patient.</strong> L'outil interroge des bases publiques ; il est interdit d'y saisir
              une information permettant d'identifier une personne.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Aucune adresse IP conservée.</strong> Elle sert seulement, pendant une minute, à limiter le nombre de
              requêtes.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Aucun traceur publicitaire ni outil de mesure d'audience.</strong> Les journaux techniques ne
              contiennent ni vos questions, ni les réponses.
            </Trans>
          </li>
        </ul>
      </section>

      <section>
        <h2>
          <Trans>Les données que nous conservons</Trans>
        </h2>
        <ul>
          <li>
            <Trans>
              <strong>Votre compte :</strong> adresse e-mail, nom, mot de passe (stocké haché avec Argon2, jamais en
              clair), fonction, établissement et usage prévu, dates de création, de validation et de dernière connexion,
              date d'acceptation des présentes règles.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Votre photo de profil</strong>, si vous en ajoutez une : réduite à 256 pixels, sans ses métadonnées
              (lieu, appareil).
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Vos conversations :</strong> questions, réponses, sources citées et avis que vous donnez sur une
              réponse.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Des compteurs d'usage :</strong> nombre de questions par jour (pour le quota), résultat et coût de
              chaque question, type et date des événements de compte (connexion, déconnexion, question posée).
            </Trans>
          </li>
        </ul>
      </section>

      <section>
        <h2>
          <Trans>Pourquoi</Trans>
        </h2>
        <ul>
          <li>
            <Trans>Fournir le service : créer et valider votre compte, répondre à vos questions, garder votre historique.</Trans>
          </li>
          <li>
            <Trans>Protéger le service : limiter les abus, respecter les quotas, tracer les actions des administrateurs.</Trans>
          </li>
          <li>
            <Trans>Mesurer la qualité des réponses, de façon agrégée.</Trans>
          </li>
        </ul>
        <p>
          <Trans>
            Ces traitements reposent sur l'exécution des conditions d'utilisation que vous acceptez, et sur l'intérêt
            légitime à assurer la sécurité et la qualité du service.
          </Trans>
        </p>
      </section>

      <section>
        <h2>
          <Trans>Qui reçoit quoi</Trans>
        </h2>
        <ul>
          <li>
            <Trans>
              <strong>Groq</strong> (États-Unis) reçoit le texte de chaque question pour l'analyser et rédiger la réponse.
              Il ne reçoit ni votre nom, ni votre adresse e-mail.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Resend</strong> (États-Unis) envoie les e-mails du service (confirmation d'adresse, mot de passe
              oublié, décision sur votre accès) et reçoit donc votre adresse e-mail.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>L'hébergeur du site :</strong> {host}, en Allemagne (Union européenne), qui héberge l'application et la base de données.
            </Trans>
          </li>
        </ul>
        <p>
          <Trans>
            Les transferts vers les États-Unis s'appuient sur les garanties prévues par le RGPD (clauses contractuelles
            types ou cadre de protection des données UE–États-Unis, selon le prestataire).
          </Trans>
        </p>
      </section>

      <section>
        <h2>
          <Trans>Combien de temps</Trans>
        </h2>
        <ul>
          <li>
            <Trans>Le compte, jusqu'à ce que vous le supprimiez.</Trans>
          </li>
          <li>
            <Trans>
              Les conversations, jusqu'à ce que vous les supprimiez : elles disparaissent aussitôt de l'écran et sont
              effacées définitivement la nuit suivante. Un administrateur peut fixer une durée maximale plus courte.
            </Trans>
          </li>
          <li>
            <Trans>
              Les liens de confirmation et de réinitialisation, jusqu'à leur expiration, puis ils sont effacés chaque nuit.
            </Trans>
          </li>
          <li>
            <Trans>
              À la suppression du compte, tout ce qui vous concerne est effacé. Seuls restent, sans lien avec vous, les
              coûts agrégés et les entrées du journal d'administration.
            </Trans>
          </li>
        </ul>
      </section>

      <section>
        <h2>
          <Trans>Cookies</Trans>
        </h2>
        <p>
          <Trans>
            Genomica n'utilise que des cookies nécessaires : le cookie de session, qui vous garde connecté (jusqu'à la
            fermeture du navigateur, ou 30 jours si vous cochez « Se souvenir de moi », 8 heures pour un administrateur),
            et des cookies de préférence (langue, couleur d'accent). Ils ne servent à aucun suivi, et ne demandent donc pas
            de consentement.
          </Trans>
        </p>
      </section>

      <section>
        <h2>
          <Trans>Vos droits</Trans>
        </h2>
        <p>
          <Trans>
            Vous pouvez accéder à vos données, les corriger, les exporter, vous opposer à un traitement ou en demander la
            limitation. Vous pouvez supprimer chaque conversation depuis l'historique, et exporter une conversation avec ses
            sources. Pour supprimer votre compte ou pour toute autre demande, écrivez à l'adresse de contact ci-dessus. Si vous estimez que vos droits
            ne sont pas respectés, vous pouvez saisir la CNIL (cnil.fr).
          </Trans>
        </p>
      </section>
    </LegalPage>
  )
}
