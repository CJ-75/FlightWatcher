/**
 * Pages légales publiques — Privacy / CGU / Mentions.
 * Contenu soft-launch ; à faire valider juridiquement avant scale.
 * Shell fixe : header + footer toujours visibles, scroll au milieu.
 */
import { Link, useLocation } from 'react-router-dom'
import { BrandWordmark } from '../components/BrandMark'
import { SiteFooter } from '../components/SiteFooter'

type DocId = 'privacy' | 'terms' | 'legal'

const DOCS: Record<
  DocId,
  { title: string; updated: string; sections: { h: string; p: string[] }[] }
> = {
  privacy: {
    title: 'Politique de confidentialité',
    updated: '5 novembre 2026',
    sections: [
      {
        h: 'Qui sommes-nous',
        p: [
          'WayPop (« nous ») propose une application et un site pour trouver des week-ends abordables (vols, séjours, organisation de voyage).',
          'Contact : hello@waypop.co',
        ],
      },
      {
        h: 'Données collectées',
        p: [
          'Compte : adresse e-mail, identifiant technique, éventuellement nom affiché via Google.',
          'Usage : recherches, favoris, voyages / planner, brouillons « Mon voyage », réservations d’hôtel initiées dans l’app.',
          'Technique : logs serveur, événements analytiques internes (parcours de réservation), données de session.',
          'Paiement hôtel : traité par LiteAPI / partenaires de paiement. Nous ne stockons pas le numéro de carte.',
        ],
      },
      {
        h: 'Finalités',
        p: [
          'Fournir le service (recherche, planner, réservation hôtel, synchronisation web/app).',
          'Sécuriser le compte et prévenir la fraude.',
          'Améliorer le produit (statistiques agrégées).',
          'Répondre aux obligations légales.',
        ],
      },
      {
        h: 'Base légale & conservation',
        p: [
          'Exécution du contrat / intérêt légitime pour le fonctionnement du service ; consentement le cas échéant.',
          'Les données de compte sont conservées tant que le compte existe. Tu peux demander la suppression depuis Compte → Sécurité.',
          'Les réservations peuvent être conservées le temps nécessaire aux obligations comptables / litiges.',
        ],
      },
      {
        h: 'Partage',
        p: [
          'Prestataires techniques : hébergement, auth (Supabase), e-mails transactionnels, LiteAPI pour l’hôtel, compagnies / partenaires pour les vols (redirection hors app).',
          'Pas de vente de données personnelles.',
        ],
      },
      {
        h: 'Tes droits',
        p: [
          'Accès, rectification, suppression, opposition, portabilité, selon la réglementation applicable (ex. RGPD).',
          'Pour exercer un droit : hello@waypop.co, ou suppression de compte dans l’app (Sécurité).',
        ],
      },
    ],
  },
  terms: {
    title: 'Conditions générales d’utilisation',
    updated: '5 novembre 2026',
    sections: [
      {
        h: 'Objet',
        p: [
          'Les présentes CGU régissent l’accès à WayPop (web et application mobile).',
          'En créant un compte ou en utilisant le service, tu acceptes ces conditions.',
        ],
      },
      {
        h: 'Service',
        p: [
          'WayPop aide à comparer des offres de voyage et à organiser un séjour. Les prix et disponibilités peuvent changer jusqu’à la confirmation chez le partenaire.',
          'Les vols sont généralement réservés chez la compagnie ou un partenaire (hors app). Les hôtels peuvent être réservés via LiteAPI dans l’app lorsque le paiement est activé.',
        ],
      },
      {
        h: 'Compte',
        p: [
          'Tu es responsable de la confidentialité de ton accès. Un usage frauduleux ou abusif peut entraîner la suspension du compte.',
          'Tu peux supprimer ton compte depuis Compte → Sécurité.',
        ],
      },
      {
        h: 'Réservations & paiements',
        p: [
          'Vol et hôtel sont des prestations distinctes. Les conditions d’annulation / remboursement de l’hôtel s’appliquent selon la politique affichée au moment de la réservation.',
          'WayPop n’est pas la compagnie aérienne ; pour un vol, le contrat est conclu avec le partenaire de réservation.',
        ],
      },
      {
        h: 'Limitation',
        p: [
          'Le service est fourni « en l’état ». Nous mettons tout en œuvre pour afficher des infos exactes, sans garantir l’absence d’erreurs de partenaires tiers.',
          'Dans les limites autorisées par la loi, notre responsabilité est limitée aux dommages directs liés à un manquement prouvé au service WayPop.',
        ],
      },
      {
        h: 'Contact',
        p: ['hello@waypop.co'],
      },
    ],
  },
  legal: {
    title: 'Mentions légales',
    updated: '5 novembre 2026',
    sections: [
      {
        h: 'Éditeur',
        p: [
          'WayPop : application et site de recherche / organisation de voyages.',
          'Contact : hello@waypop.co',
          'Les informations d’éditeur / siège seront complétées dès formalisation de la structure juridique.',
        ],
      },
      {
        h: 'Hébergement',
        p: [
          'Le site et l’API sont hébergés via des prestataires cloud (infra applicative / base de données). Les détails d’hébergeur seront listés ici à la mise en production publique.',
        ],
      },
      {
        h: 'Propriété intellectuelle',
        p: [
          'Marque, interface et contenus WayPop sont protégés. Toute reproduction non autorisée est interdite.',
        ],
      },
    ],
  },
}

function docFromPath(pathname: string): DocId {
  if (pathname.includes('privacy') || pathname.includes('confidentialite')) return 'privacy'
  if (pathname.includes('terms') || pathname.includes('cgu')) return 'terms'
  return 'legal'
}

const LEGAL_TABS = [
  { id: 'privacy' as const, to: '/privacy', label: 'Confidentialité' },
  { id: 'terms' as const, to: '/terms', label: 'CGU' },
  { id: 'legal' as const, to: '/legal', label: 'Mentions' },
]

export default function Legal() {
  const { pathname } = useLocation()
  const id = docFromPath(pathname)
  const doc = DOCS[id]

  return (
    <div className="flex h-[100dvh] max-h-[100dvh] flex-col overflow-hidden bg-[#FFF9F5]">
      <header className="shrink-0 border-b border-[#E8CDB8]/80 bg-[#FFF9F5]/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link
            to="/vols"
            className="inline-flex items-center rounded-xl -ml-1 px-1 py-0.5 transition-opacity hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-300"
            aria-label="Retour à WayPop"
          >
            <BrandWordmark size="md" />
          </Link>
          <nav
            aria-label="Documents légaux"
            className="flex shrink-0 items-center gap-1 rounded-full border border-[#E8CDB8]/90 bg-white/80 p-1"
          >
            {LEGAL_TABS.map((tab) => {
              const on = id === tab.id
              return (
                <Link
                  key={tab.id}
                  to={tab.to}
                  className={`rounded-full px-2.5 py-1.5 text-[11px] font-bold tracking-tight no-underline transition-colors sm:px-3 sm:text-xs ${
                    on
                      ? 'bg-[#1A120E] text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </Link>
              )
            })}
          </nav>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-10">
          <p className="app-kicker mb-2">Légal</p>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
            {doc.title}
          </h1>
          <p className="mt-2 text-sm text-muted">
            Dernière mise à jour : {doc.updated}
          </p>

          <div className="mt-8 space-y-8 pb-4">
            {doc.sections.map((s) => (
              <section key={s.h} className="space-y-2">
                <h2 className="text-lg font-extrabold text-ink">{s.h}</h2>
                {s.p.map((para) => (
                  <p
                    key={para.slice(0, 48)}
                    className="text-sm leading-relaxed text-ink-soft"
                  >
                    {para}
                  </p>
                ))}
              </section>
            ))}
          </div>
        </div>
      </main>

      <div className="shrink-0 border-t border-[#E8CDB8]/60 bg-[#FFF9F5]">
        <SiteFooter />
      </div>
    </div>
  )
}
